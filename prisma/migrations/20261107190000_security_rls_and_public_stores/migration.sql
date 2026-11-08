-- =========================================================================
-- MIGRATION: 20261107190000_security_rls_and_public_stores
-- 1. Vista pública segura public_stores (security_invoker = false)
-- 2. Revocación de SELECT directo en stores a anon y RLS estricto
-- 3. Inmutabilidad de admin_audit_logs (bloqueo UPDATE/DELETE)
-- 4. Extracción segura de IP en RPCs administrativas (x-forwarded-for)
-- 5. Restricciones en orders, feedbacks y users
-- =========================================================================

-- 1. Vista pública comercial public_stores (sin datos privados)
DROP VIEW IF EXISTS public.public_stores;
CREATE VIEW public.public_stores WITH (security_invoker = false) AS
SELECT 
  id,
  username,
  "businessName",
  description,
  category,
  keywords,
  country,
  "whatsappNumber",
  "isWhatsappVerified",
  address,
  "highlightMessage",
  "hasBusinessHours",
  "businessHoursTimezone",
  "facebookPage",
  "instagramUser",
  "twitterUser",
  "tiktokUser",
  "primaryColor",
  "isDarkMode",
  "hideDecimals",
  "groupingMode",
  "layoutBlock",
  "logoUrl",
  "bannerUrl",
  "mobileBannerUrl",
  "deliveryCost",
  "minOrderGeneral",
  "minOrderPickup",
  "minOrderDelivery",
  "createdAt"
FROM public.stores
WHERE "isDisabled" = false AND "deletedAt" IS NULL;

-- Conceder lectura de la vista pública a anónimos y autenticados
GRANT SELECT ON public.public_stores TO anon, authenticated;

-- 2. Revocar lectura directa de la tabla stores a usuarios anónimos
REVOKE SELECT ON public.stores FROM anon;

-- Asegurar RLS en stores: lectura completa solo para el dueño o administradores
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "stores_select_policy" ON public.stores;
CREATE POLICY "stores_select_policy" ON public.stores
  FOR SELECT
  USING (
    "userId" = auth.uid()::text 
    OR public.is_admin()
  );

-- 3. Inmutabilidad de admin_audit_logs
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_audit_logs_select_admin" ON public.admin_audit_logs;
CREATE POLICY "admin_audit_logs_select_admin" ON public.admin_audit_logs
  FOR SELECT
  USING (public.is_admin());

-- Trigger para impedir UPDATE y DELETE en registros de auditoría
CREATE OR REPLACE FUNCTION public.prevent_audit_log_modification()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Acción denegada: Los registros de auditoría son inmutables y no pueden modificarse ni eliminarse.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_audit_log_modification ON public.admin_audit_logs;
CREATE TRIGGER trg_prevent_audit_log_modification
  BEFORE UPDATE OR DELETE ON public.admin_audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_modification();

-- 4. Extracción segura de IP en RPCs administrativas desde request.headers
-- A. admin_add_balance seguro
CREATE OR REPLACE FUNCTION public.admin_add_balance(
  p_store_id TEXT,
  p_amount NUMERIC,
  p_bonus NUMERIC DEFAULT 0,
  p_reason TEXT DEFAULT '',
  p_user_agent TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_total_credit NUMERIC := ROUND(COALESCE(p_amount, 0) + COALESCE(p_bonus, 0), 2);
  v_new_balance NUMERIC;
  v_store_username TEXT;
  v_tx_id TEXT := 'ADM-' || FLOOR(100000 + RANDOM() * 900000)::TEXT;
  v_real_ip TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  IF v_total_credit = 0 THEN
    RAISE EXCEPTION 'El monto total a acreditar no puede ser 0.';
  END IF;

  SELECT username INTO v_store_username FROM public.stores WHERE id = p_store_id;
  IF v_store_username IS NULL THEN
    RAISE EXCEPTION 'La tienda indicada no existe.';
  END IF;

  -- Extraer IP real de las cabeceras HTTP de Supabase
  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  PERFORM set_config('app.allow_balance_update', 'true', true);

  UPDATE public.stores
  SET balance = balance + v_total_credit,
      "updatedAt" = NOW()
  WHERE id = p_store_id AND (v_total_credit >= 0 OR balance >= ABS(v_total_credit))
  RETURNING balance INTO v_new_balance;

  IF v_new_balance IS NULL THEN
    RAISE EXCEPTION 'Saldo insuficiente en la tienda para realizar el ajuste negativo.';
  END IF;

  INSERT INTO public.balance_transactions (
    id,
    "storeId",
    type,
    title,
    amount,
    "bonusAmount",
    "totalCredit",
    date,
    status,
    "adminNotes",
    "adminUserId",
    "approvedAt",
    "createdAt"
  ) VALUES (
    v_tx_id,
    p_store_id,
    'recarga_manual_admin'::"BalanceTransactionType",
    CASE WHEN v_total_credit >= 0 THEN 'Acreditación manual del Administrador' ELSE 'Ajuste de saldo del Administrador' END,
    p_amount,
    CASE WHEN p_bonus > 0 THEN p_bonus ELSE NULL END,
    v_total_credit,
    NOW(),
    'completado'::"BalanceTransactionStatus",
    p_reason,
    v_admin_id,
    NOW(),
    NOW()
  );

  INSERT INTO public.admin_audit_logs (
    id,
    "adminUserId",
    action,
    "targetEntity",
    "targetId",
    "targetName",
    details,
    ip,
    "userAgent",
    "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_admin_id,
    'AGREGAR_SALDO_MANUAL'::"AdminAuditAction",
    'Store'::"AdminAuditTargetEntity",
    p_store_id,
    v_store_username,
    jsonb_build_object(
      'amount', p_amount,
      'bonus', p_bonus,
      'totalCredit', v_total_credit,
      'newBalance', v_new_balance,
      'reason', p_reason
    ),
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true, 'newBalance', v_new_balance, 'txId', v_tx_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- B. admin_review_recharge seguro
CREATE OR REPLACE FUNCTION public.admin_review_recharge(
  p_tx_id TEXT,
  p_approve BOOLEAN,
  p_notes TEXT DEFAULT '',
  p_user_agent TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_tx RECORD;
  v_credit_to_add NUMERIC;
  v_new_balance NUMERIC;
  v_new_status "BalanceTransactionStatus";
  v_action "AdminAuditAction";
  v_real_ip TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT bt.*, s.username AS store_username
  INTO v_tx
  FROM public.balance_transactions bt
  JOIN public.stores s ON s.id = bt."storeId"
  WHERE bt.id = p_tx_id
  FOR UPDATE OF bt;

  IF v_tx.id IS NULL THEN
    RAISE EXCEPTION 'Transacción no encontrada.';
  END IF;

  IF v_tx.status != 'pendiente_verificacion' THEN
    RAISE EXCEPTION 'La transacción ya fue procesada anteriormente.';
  END IF;

  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  PERFORM set_config('app.allow_balance_update', 'true', true);

  IF p_approve THEN
    v_new_status := 'completado'::"BalanceTransactionStatus";
    v_action := 'APROBAR_RECARGA'::"AdminAuditAction";
    v_credit_to_add := ROUND(COALESCE(v_tx."totalCredit", v_tx.amount), 2);

    UPDATE public.stores
    SET balance = balance + v_credit_to_add,
        "updatedAt" = NOW()
    WHERE id = v_tx."storeId"
    RETURNING balance INTO v_new_balance;

    UPDATE public.balance_transactions
    SET status = v_new_status,
        "approvedAt" = NOW(),
        "adminNotes" = COALESCE(NULLIF(p_notes, ''), "adminNotes"),
        "adminUserId" = v_admin_id
    WHERE id = p_tx_id;
  ELSE
    v_new_status := 'rechazado'::"BalanceTransactionStatus";
    v_action := 'RECHAZAR_RECARGA'::"AdminAuditAction";

    UPDATE public.balance_transactions
    SET status = v_new_status,
        "adminNotes" = COALESCE(NULLIF(p_notes, ''), "adminNotes"),
        "adminUserId" = v_admin_id
    WHERE id = p_tx_id;
  END IF;

  INSERT INTO public.admin_audit_logs (
    id,
    "adminUserId",
    action,
    "targetEntity",
    "targetId",
    "targetName",
    details,
    ip,
    "userAgent",
    "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_admin_id,
    v_action,
    'BalanceTransaction'::"AdminAuditTargetEntity",
    p_tx_id,
    v_tx.store_username,
    jsonb_build_object(
      'amount', v_tx.amount,
      'bonus', v_tx."bonusAmount",
      'totalCredit', v_credit_to_add,
      'approved', p_approve,
      'newStatus', v_new_status,
      'newBalance', v_new_balance,
      'notes', p_notes
    ),
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true, 'status', v_new_status, 'newBalance', v_new_balance);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- C. admin_toggle_store seguro
CREATE OR REPLACE FUNCTION public.admin_toggle_store(
  p_store_id TEXT,
  p_disabled BOOLEAN,
  p_reason TEXT DEFAULT '',
  p_user_agent TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_store_username TEXT;
  v_action "AdminAuditAction";
  v_real_ip TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT username INTO v_store_username FROM public.stores WHERE id = p_store_id;
  IF v_store_username IS NULL THEN
    RAISE EXCEPTION 'Tienda no encontrada.';
  END IF;

  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  UPDATE public.stores
  SET "isDisabled" = p_disabled,
      "disabledReason" = CASE WHEN p_disabled THEN COALESCE(NULLIF(p_reason, ''), 'Desactivado por el administrador') ELSE NULL END,
      "updatedAt" = NOW()
  WHERE id = p_store_id;

  v_action := CASE WHEN p_disabled THEN 'DESACTIVAR_EMPRESA'::"AdminAuditAction" ELSE 'ACTIVAR_EMPRESA'::"AdminAuditAction" END;

  INSERT INTO public.admin_audit_logs (
    id,
    "adminUserId",
    action,
    "targetEntity",
    "targetId",
    "targetName",
    details,
    ip,
    "userAgent",
    "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_admin_id,
    v_action,
    'Store'::"AdminAuditTargetEntity",
    p_store_id,
    v_store_username,
    jsonb_build_object('isDisabled', p_disabled, 'reason', p_reason),
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true, 'isDisabled', p_disabled);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- D. admin_delete_store seguro
CREATE OR REPLACE FUNCTION public.admin_delete_store(
  p_store_id TEXT,
  p_hard_delete BOOLEAN DEFAULT FALSE,
  p_user_agent TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_store_username TEXT;
  v_real_ip TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT username INTO v_store_username FROM public.stores WHERE id = p_store_id;
  IF v_store_username IS NULL THEN
    RAISE EXCEPTION 'Tienda no encontrada.';
  END IF;

  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  IF p_hard_delete THEN
    DELETE FROM public.stores WHERE id = p_store_id;
  ELSE
    UPDATE public.stores
    SET "deletedAt" = NOW(),
        "isDisabled" = true,
        "disabledReason" = 'Eliminada por el administrador',
        "updatedAt" = NOW()
    WHERE id = p_store_id;
  END IF;

  INSERT INTO public.admin_audit_logs (
    id,
    "adminUserId",
    action,
    "targetEntity",
    "targetId",
    "targetName",
    details,
    ip,
    "userAgent",
    "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_admin_id,
    'ELIMINAR_EMPRESA'::"AdminAuditAction",
    'Store'::"AdminAuditTargetEntity",
    p_store_id,
    v_store_username,
    jsonb_build_object('hardDelete', p_hard_delete, 'deletedAt', NOW()),
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5. Restricciones de integridad en orders, feedbacks y users
-- A. orders: validar estado y monto mayor a 0
CREATE OR REPLACE FUNCTION public.validate_order_insert()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.totalAmount IS NOT NULL AND NEW.totalAmount < 0 THEN
    RAISE EXCEPTION 'El monto total del pedido no puede ser negativo.';
  END IF;
  IF NEW.status IS NULL OR NEW.status = '' THEN
    NEW.status := 'Pendiente';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_order_insert ON public.orders;
CREATE TRIGGER trg_validate_order_insert
  BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.validate_order_insert();

-- B. feedbacks: asignar userId seguro si está autenticado
CREATE OR REPLACE FUNCTION public.sanitize_feedback_insert()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW."userId" := auth.uid()::text;
  ELSE
    NEW."userId" := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sanitize_feedback_insert ON public.feedbacks;
CREATE TRIGGER trg_sanitize_feedback_insert
  BEFORE INSERT ON public.feedbacks
  FOR EACH ROW EXECUTE FUNCTION public.sanitize_feedback_insert();
