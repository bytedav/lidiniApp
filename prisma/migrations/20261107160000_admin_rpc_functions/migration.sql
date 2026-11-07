-- =========================================================================
-- MIGRATION: 20261107160000_admin_rpc_functions
-- FASE 4: Funciones SQL de Administración Seguras en el Servidor (RPC)
-- =========================================================================

-- 1. Agregar columna deletedAt para Soft Delete en stores
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "stores_deletedAt_idx" ON "stores"("deletedAt");

-- Actualizar vista pública para excluir tiendas eliminadas
CREATE OR REPLACE VIEW public.public_stores WITH (security_invoker = true) AS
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
  "isDisabled",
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
  "planConfigId",
  "createdAt"
FROM public.stores
WHERE "isDisabled" = false AND "deletedAt" IS NULL;

-- 2. admin_add_balance: Agregar o ajustar saldo a una tienda
CREATE OR REPLACE FUNCTION public.admin_add_balance(
  p_store_id TEXT,
  p_amount NUMERIC,
  p_bonus NUMERIC DEFAULT 0,
  p_reason TEXT DEFAULT '',
  p_ip TEXT DEFAULT NULL,
  p_user_agent TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_total_credit NUMERIC := ROUND(COALESCE(p_amount, 0) + COALESCE(p_bonus, 0), 2);
  v_new_balance NUMERIC;
  v_store_username TEXT;
  v_tx_id TEXT := 'ADM-' || FLOOR(100000 + RANDOM() * 900000)::TEXT;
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

  -- Habilitar temporalmente la modificación autorizada de balance en esta transacción
  PERFORM set_config('app.allow_balance_update', 'true', true);

  -- Modificar balance con increment/decrement atómico garantizando saldo no negativo
  UPDATE public.stores
  SET balance = balance + v_total_credit,
      "updatedAt" = NOW()
  WHERE id = p_store_id AND (v_total_credit >= 0 OR balance >= ABS(v_total_credit))
  RETURNING balance INTO v_new_balance;

  IF v_new_balance IS NULL THEN
    RAISE EXCEPTION 'Saldo insuficiente en la tienda para realizar el ajuste negativo.';
  END IF;

  -- Registrar en balance_transactions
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

  -- Registrar en admin_audit_logs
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
    p_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object(
    'success', true,
    'newBalance', v_new_balance,
    'txId', v_tx_id
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 3. admin_review_recharge: Revisión y aprobación de recargas con bloqueo pesimista
CREATE OR REPLACE FUNCTION public.admin_review_recharge(
  p_tx_id TEXT,
  p_approve BOOLEAN,
  p_notes TEXT DEFAULT '',
  p_ip TEXT DEFAULT NULL,
  p_user_agent TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_tx RECORD;
  v_credit_to_add NUMERIC;
  v_new_balance NUMERIC;
  v_new_status "BalanceTransactionStatus";
  v_action "AdminAuditAction";
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  -- Bloqueo pesimista FOR UPDATE para evitar doble aprobación o condición de carrera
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
    RAISE EXCEPTION 'La transacción ya fue procesada anteriormente con estado: %', v_tx.status;
  END IF;

  PERFORM set_config('app.allow_balance_update', 'true', true);

  IF p_approve THEN
    v_new_status := 'completado'::"BalanceTransactionStatus";
    v_action := 'APROBAR_RECARGA'::"AdminAuditAction";
    v_credit_to_add := ROUND(COALESCE(v_tx."totalCredit", v_tx.amount), 2);

    -- Acreditar saldo en stores
    UPDATE public.stores
    SET balance = balance + v_credit_to_add,
        "updatedAt" = NOW()
    WHERE id = v_tx."storeId"
    RETURNING balance INTO v_new_balance;

    -- Actualizar transacción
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

  -- Registrar en admin_audit_logs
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
    p_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object(
    'success', true,
    'status', v_new_status,
    'newBalance', v_new_balance
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 4. admin_toggle_store: Desactivar o Activar tienda
CREATE OR REPLACE FUNCTION public.admin_toggle_store(
  p_store_id TEXT,
  p_disabled BOOLEAN,
  p_reason TEXT DEFAULT '',
  p_ip TEXT DEFAULT NULL,
  p_user_agent TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_store_username TEXT;
  v_action "AdminAuditAction";
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT username INTO v_store_username FROM public.stores WHERE id = p_store_id;
  IF v_store_username IS NULL THEN
    RAISE EXCEPTION 'Tienda no encontrada.';
  END IF;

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
    p_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true, 'isDisabled', p_disabled);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5. admin_delete_store: Eliminación de tienda (con soft delete)
CREATE OR REPLACE FUNCTION public.admin_delete_store(
  p_store_id TEXT,
  p_hard_delete BOOLEAN DEFAULT FALSE,
  p_ip TEXT DEFAULT NULL,
  p_user_agent TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_store_username TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT username INTO v_store_username FROM public.stores WHERE id = p_store_id;
  IF v_store_username IS NULL THEN
    RAISE EXCEPTION 'Tienda no encontrada.';
  END IF;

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
    p_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 6. admin_update_plan: Edición de planes por administración
CREATE OR REPLACE FUNCTION public.admin_update_plan(
  p_plan_id TEXT,
  p_plan_data JSONB,
  p_ip TEXT DEFAULT NULL,
  p_user_agent TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_plan_name TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  UPDATE public.plans
  SET name = COALESCE((p_plan_data->>'name')::TEXT, name),
      "maxProducts" = COALESCE((p_plan_data->>'maxProducts')::TEXT, "maxProducts"),
      "productLimit" = CASE WHEN p_plan_data ? 'productLimit' THEN (p_plan_data->>'productLimit')::INT ELSE "productLimit" END,
      "monthlyRatePEN" = COALESCE((p_plan_data->>'monthlyRatePEN')::NUMERIC, "monthlyRatePEN"),
      "trimestralMonthlyRatePEN" = COALESCE((p_plan_data->>'trimestralMonthlyRatePEN')::NUMERIC, "trimestralMonthlyRatePEN"),
      "trimestralTotalPricePEN" = COALESCE((p_plan_data->>'trimestralTotalPricePEN')::NUMERIC, "trimestralTotalPricePEN"),
      "trimestralOriginalPricePEN" = COALESCE((p_plan_data->>'trimestralOriginalPricePEN')::NUMERIC, "trimestralOriginalPricePEN"),
      "trimestralDiscountPercent" = COALESCE((p_plan_data->>'trimestralDiscountPercent')::INT, "trimestralDiscountPercent"),
      "anualMonthlyRatePEN" = COALESCE((p_plan_data->>'anualMonthlyRatePEN')::NUMERIC, "anualMonthlyRatePEN"),
      "anualTotalPricePEN" = COALESCE((p_plan_data->>'anualTotalPricePEN')::NUMERIC, "anualTotalPricePEN"),
      "anualOriginalPricePEN" = COALESCE((p_plan_data->>'anualOriginalPricePEN')::NUMERIC, "anualOriginalPricePEN"),
      "anualDiscountPercent" = COALESCE((p_plan_data->>'anualDiscountPercent')::INT, "anualDiscountPercent"),
      "isActive" = COALESCE((p_plan_data->>'isActive')::BOOLEAN, "isActive"),
      "updatedAt" = NOW()
  WHERE id = p_plan_id
  RETURNING name INTO v_plan_name;

  IF v_plan_name IS NULL THEN
    RAISE EXCEPTION 'Plan no encontrado.';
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
    'EDITAR_PLAN'::"AdminAuditAction",
    'PlanConfig'::"AdminAuditTargetEntity",
    p_plan_id,
    v_plan_name,
    p_plan_data,
    p_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 7. admin_save_news y admin_delete_news: Publicación y eliminación de novedades
CREATE OR REPLACE FUNCTION public.admin_save_news(
  p_news_id TEXT DEFAULT NULL,
  p_badge TEXT DEFAULT 'NUEVO',
  p_title TEXT DEFAULT '',
  p_description TEXT DEFAULT '',
  p_target_audience TEXT DEFAULT 'todos',
  p_is_published BOOLEAN DEFAULT TRUE,
  p_ip TEXT DEFAULT NULL,
  p_user_agent TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_id TEXT;
  v_action "AdminAuditAction";
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  IF p_news_id IS NULL OR p_news_id = '' THEN
    v_id := gen_random_uuid()::TEXT;
    v_action := 'CREAR_NOVEDAD'::"AdminAuditAction";

    INSERT INTO public.news (
      id,
      badge,
      title,
      description,
      "dateStr",
      "targetAudience",
      "isPublished",
      "authorId",
      "createdAt",
      "updatedAt"
    ) VALUES (
      v_id,
      p_badge,
      p_title,
      p_description,
      NOW(),
      p_target_audience::"NewsTargetAudience",
      p_is_published,
      v_admin_id,
      NOW(),
      NOW()
    );
  ELSE
    v_id := p_news_id;
    v_action := 'EDITAR_NOVEDAD'::"AdminAuditAction";

    UPDATE public.news
    SET badge = p_badge,
        title = p_title,
        description = p_description,
        "targetAudience" = p_target_audience::"NewsTargetAudience",
        "isPublished" = p_is_published,
        "updatedAt" = NOW()
    WHERE id = v_id;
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
    'NewsItem'::"AdminAuditTargetEntity",
    v_id,
    p_title,
    jsonb_build_object('badge', p_badge, 'targetAudience', p_target_audience, 'isPublished', p_is_published),
    p_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true, 'id', v_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.admin_delete_news(
  p_news_id TEXT,
  p_ip TEXT DEFAULT NULL,
  p_user_agent TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_title TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT title INTO v_title FROM public.news WHERE id = p_news_id;
  IF v_title IS NULL THEN
    RAISE EXCEPTION 'Novedad no encontrada.';
  END IF;

  DELETE FROM public.news WHERE id = p_news_id;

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
    'ELIMINAR_NOVEDAD'::"AdminAuditAction",
    'NewsItem'::"AdminAuditTargetEntity",
    p_news_id,
    v_title,
    jsonb_build_object('deletedAt', NOW()),
    p_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
