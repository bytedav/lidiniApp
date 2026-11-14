-- =========================================================================
-- MIGRATION: 20261113000000_plan_gratuito_and_dynamic_limits
-- 1. Agrega 'PLAN_GRATUITO' al enum PlanName (gratis es permanente, no prueba)
-- 2. Crea/asegura el registro 'plan_gratuito' en public.plans (25 productos, S/ 0)
-- 3. Migra suscripciones gratuitas a PLAN_GRATUITO sin fecha de vencimiento
-- 4. Sincroniza límites de todas las suscripciones con public.plans
-- 5. Actualiza todas las funciones/triggers para leer SIEMPRE desde public.plans
--    y propagar cambios al editar cualquier plan desde el Admin.
-- =========================================================================

-- Paso 1: Enum (debe ejecutarse fuera de transacción o antes de usar el valor)
ALTER TYPE "PlanName" ADD VALUE IF NOT EXISTS 'PLAN_GRATUITO';
ALTER TABLE public.subscriptions ALTER COLUMN "planName" SET DEFAULT 'PLAN_GRATUITO'::"PlanName";

-- Paso 2: Registrar PLAN GRATUITO en public.plans (editable desde Admin y BD)
INSERT INTO public.plans (
  id,
  "planKey",
  name,
  "productLimit",
  "badgeBg",
  "badgeText",
  "monthlyRatePEN",
  "trimestralMonthlyRatePEN",
  "trimestralTotalPricePEN",
  "trimestralOriginalPricePEN",
  "trimestralDiscountPercent",
  "anualMonthlyRatePEN",
  "anualTotalPricePEN",
  "anualOriginalPricePEN",
  "anualDiscountPercent",
  features,
  "isActive",
  "sortOrder",
  "createdAt",
  "updatedAt"
) VALUES (
  'plan_gratuito',
  'gratuito',
  'PLAN GRATUITO',
  25,
  'bg-emerald-100',
  'text-emerald-800',
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  ARRAY[
    'Pedidos ilimitados por WhatsApp',
    'Catálogo online y carrito de compras',
    'Variantes, control de stock y edición masiva',
    'Métodos de pago y código QR'
  ],
  true,
  0,
  NOW(),
  NOW()
)
ON CONFLICT ("planKey") DO UPDATE SET
  name = COALESCE(NULLIF(public.plans.name, ''), EXCLUDED.name),
  "productLimit" = COALESCE(public.plans."productLimit", EXCLUDED."productLimit"),
  "updatedAt" = NOW();

-- Paso 3: Migrar suscripciones gratuitas a PLAN_GRATUITO (permanente, sin fecha de vencimiento)
UPDATE public.subscriptions s
SET
  "planName" = 'PLAN_GRATUITO'::"PlanName",
  "planConfigId" = p.id,
  "productLimit" = p."productLimit",
  "planExpiryDate" = NULL,
  "planIsActive" = true,
  "isCancelled" = false
FROM public.plans p
WHERE p."planKey" = 'gratuito'
  AND s."planName"::text IN ('PRUEBA_GRATUITA', 'PLAN_GRATUITO');

-- Sincronizar suscripciones de planes pagos con los límites actuales de public.plans
UPDATE public.subscriptions s
SET
  "planConfigId" = p.id,
  "productLimit" = p."productLimit"
FROM public.plans p
WHERE s."planName"::text IN ('PLAN_INICIAL', 'PLAN_COMERCIAL', 'PLAN_PREMIUM')
  AND LOWER(p."planKey") = LOWER(REPLACE(s."planName"::text, 'PLAN_', ''));

-- Paso 4: sync_store_product_limits leyendo siempre public.plans
CREATE OR REPLACE FUNCTION public.sync_store_product_limits(p_store_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sub RECORD;
  v_plan RECORD;
  v_plan_key TEXT;
  v_limit INT;
  v_total_prods INT;
  v_archived_count INT := 0;
BEGIN
  SELECT "planName", "planIsActive", "isCancelled", "productLimit", "planConfigId"
  INTO v_sub
  FROM public.subscriptions
  WHERE "storeId" = p_store_id
  LIMIT 1;

  IF NOT FOUND
     OR v_sub."isCancelled" = true
     OR v_sub."planIsActive" = false
     OR v_sub."planName"::text IN ('PLAN_GRATUITO', 'PRUEBA_GRATUITA') THEN
    v_plan_key := 'gratuito';
  ELSE
    v_plan_key := LOWER(REPLACE(v_sub."planName"::text, 'PLAN_', ''));
  END IF;

  SELECT id, "productLimit"
  INTO v_plan
  FROM public.plans
  WHERE (v_plan_key <> 'gratuito' AND v_sub."planConfigId" IS NOT NULL AND id = v_sub."planConfigId")
     OR LOWER("planKey") = v_plan_key
  ORDER BY CASE WHEN id = v_sub."planConfigId" THEN 0 ELSE 1 END
  LIMIT 1;

  IF v_plan.id IS NOT NULL THEN
    v_limit := v_plan."productLimit";
  ELSIF v_plan_key = 'premium' THEN
    v_limit := NULL;
  ELSE
    v_limit := COALESCE(v_sub."productLimit", 25);
  END IF;

  SELECT COUNT(*) INTO v_total_prods FROM public.products WHERE "storeId" = p_store_id;

  IF v_limit IS NULL THEN
    UPDATE public.products
    SET "isArchived" = false
    WHERE "storeId" = p_store_id AND "isArchived" = true;
  ELSE
    WITH ranked AS (
      SELECT id, ROW_NUMBER() OVER (ORDER BY "createdAt" ASC, "sortOrder" ASC, id ASC) AS rn
      FROM public.products
      WHERE "storeId" = p_store_id
    )
    UPDATE public.products p
    SET "isArchived" = (r.rn > v_limit)
    FROM ranked r
    WHERE p.id = r.id;

    SELECT COUNT(*) INTO v_archived_count
    FROM public.products
    WHERE "storeId" = p_store_id AND "isArchived" = true;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'storeId', p_store_id,
    'effectiveLimit', v_limit,
    'totalProducts', v_total_prods,
    'archivedCount', v_archived_count
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.sync_store_product_limits(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_store_product_limits(TEXT) TO authenticated, service_role, anon;

-- Paso 5: cancel_and_downgrade_to_free_plan usando siempre public.plans ('gratuito')
CREATE OR REPLACE FUNCTION public.cancel_and_downgrade_to_free_plan(p_store_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_free_plan RECORD;
  v_free_limit INT;
BEGIN
  SELECT id, "productLimit", name
  INTO v_free_plan
  FROM public.plans
  WHERE LOWER("planKey") = 'gratuito'
  LIMIT 1;

  v_free_limit := COALESCE(v_free_plan."productLimit", 25);

  UPDATE public.subscriptions
  SET "planName" = 'PLAN_GRATUITO'::"PlanName",
      "billingCycle" = 'mensual'::"BillingCycle",
      "planExpiryDate" = NULL,
      "productLimit" = v_free_limit,
      "planIsActive" = true,
      "isCancelled" = false,
      "planConfigId" = v_free_plan.id
  WHERE "storeId" = p_store_id;

  IF NOT FOUND THEN
    INSERT INTO public.subscriptions (
      id, "storeId", "planName", "billingCycle", "planExpiryDate", "productLimit", "planIsActive", "isCancelled", "planConfigId"
    ) VALUES (
      'sub_' || p_store_id, p_store_id, 'PLAN_GRATUITO'::"PlanName", 'mensual'::"BillingCycle", NULL, v_free_limit, true, false, v_free_plan.id
    );
  END IF;

  PERFORM public.sync_store_product_limits(p_store_id);

  RETURN jsonb_build_object(
    'success', true,
    'storeId', p_store_id,
    'planName', 'PLAN_GRATUITO',
    'planConfigId', v_free_plan.id,
    'planConfigName', COALESCE(v_free_plan.name, 'PLAN GRATUITO'),
    'productLimit', v_free_limit
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cancel_and_downgrade_to_free_plan(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_and_downgrade_to_free_plan(TEXT) TO authenticated, service_role;

-- Paso 6: pay_plan_with_balance tomando límites exclusivamente desde public.plans
CREATE OR REPLACE FUNCTION public.pay_plan_with_balance(
  p_username TEXT,
  p_amount NUMERIC,
  p_tx_id TEXT DEFAULT NULL,
  p_tx_title TEXT DEFAULT NULL,
  p_plan_name TEXT DEFAULT 'PLAN_INICIAL',
  p_billing_cycle TEXT DEFAULT 'mensual',
  p_expiry_date TIMESTAMP WITH TIME ZONE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id TEXT := auth.uid()::text;
  v_store RECORD;
  v_plan_record RECORD;
  v_plan_id TEXT := NULL;
  v_new_balance NUMERIC;
  v_tx_id TEXT;
  v_expiry_timestamp TIMESTAMP WITH TIME ZONE;
  v_enum_plan "PlanName";
  v_enum_cycle "BillingCycle";
  v_cycle_lower TEXT;
  v_plan_key TEXT;
  v_product_limit INT;
BEGIN
  SELECT id, "userId", balance, username INTO v_store
  FROM public.stores
  WHERE LOWER(username) = LOWER(TRIM(p_username))
    AND "deletedAt" IS NULL
  LIMIT 1;

  IF v_store.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Tienda no encontrada con el identificador: ' || COALESCE(p_username, ''));
  END IF;

  IF v_caller_id IS NOT NULL AND NOT public.is_admin() AND v_store."userId" IS DISTINCT FROM v_caller_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Acceso denegado: No tienes permisos para administrar esta tienda.');
  END IF;

  IF LOWER(p_plan_name) LIKE '%premium%' THEN
    v_enum_plan := 'PLAN_PREMIUM'::"PlanName";
    v_plan_key := 'premium';
  ELSIF LOWER(p_plan_name) LIKE '%comercial%' THEN
    v_enum_plan := 'PLAN_COMERCIAL'::"PlanName";
    v_plan_key := 'comercial';
  ELSIF LOWER(p_plan_name) LIKE '%inicial%' THEN
    v_enum_plan := 'PLAN_INICIAL'::"PlanName";
    v_plan_key := 'inicial';
  ELSE
    v_enum_plan := 'PLAN_GRATUITO'::"PlanName";
    v_plan_key := 'gratuito';
  END IF;

  SELECT id, "productLimit" INTO v_plan_record
  FROM public.plans
  WHERE LOWER("planKey") = v_plan_key
  LIMIT 1;

  IF v_plan_record.id IS NOT NULL THEN
    v_plan_id := v_plan_record.id;
    v_product_limit := v_plan_record."productLimit";
  ELSE
    v_product_limit := CASE
      WHEN v_plan_key = 'premium' THEN NULL
      WHEN v_plan_key = 'comercial' THEN 100
      WHEN v_plan_key = 'inicial' THEN 50
      ELSE 25
    END;
  END IF;

  v_cycle_lower := LOWER(TRIM(COALESCE(p_billing_cycle, 'mensual')));
  IF v_cycle_lower = 'anual' THEN
    v_enum_cycle := 'anual'::"BillingCycle";
  ELSIF v_cycle_lower = 'trimestral' THEN
    v_enum_cycle := 'trimestral'::"BillingCycle";
  ELSE
    v_enum_cycle := 'mensual'::"BillingCycle";
  END IF;

  IF v_enum_plan = 'PLAN_GRATUITO'::"PlanName" THEN
    v_expiry_timestamp := NULL;
  ELSIF p_expiry_date IS NOT NULL THEN
    v_expiry_timestamp := p_expiry_date;
  ELSE
    IF v_enum_cycle = 'anual' THEN
      v_expiry_timestamp := NOW() + INTERVAL '1 year';
    ELSIF v_enum_cycle = 'trimestral' THEN
      v_expiry_timestamp := NOW() + INTERVAL '3 months';
    ELSE
      v_expiry_timestamp := NOW() + INTERVAL '1 month';
    END IF;
  END IF;

  IF v_store.balance < p_amount THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Saldo insuficiente. Tu saldo actual es S/ ' || ROUND(v_store.balance, 2)::TEXT || ' y el plan cuesta S/ ' || ROUND(p_amount, 2)::TEXT || '.'
    );
  END IF;

  PERFORM set_config('app.allow_balance_update', 'true', true);

  UPDATE public.stores
  SET balance = balance - p_amount,
      "updatedAt" = NOW()
  WHERE id = v_store.id
  RETURNING balance INTO v_new_balance;

  PERFORM set_config('app.allow_balance_update', 'false', true);

  v_tx_id := COALESCE(NULLIF(p_tx_id, ''), 'TX-' || FLOOR(100000 + RANDOM() * 900000)::TEXT);
  INSERT INTO public.balance_transactions (
    id, "storeId", type, title, amount, "totalCredit", date, status, "planName", "createdAt"
  ) VALUES (
    v_tx_id,
    v_store.id,
    'pago_plan'::"BalanceTransactionType",
    COALESCE(NULLIF(p_tx_title, ''), 'Pago ' || v_enum_plan::TEXT || ' (Saldo)'),
    -p_amount,
    -p_amount,
    NOW()::TEXT,
    'completado'::"BalanceTransactionStatus",
    v_enum_plan::TEXT,
    NOW()
  );

  INSERT INTO public.subscriptions (
    id, "storeId", "planName", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "productLimit", "planConfigId"
  ) VALUES (
    'sub_' || v_store.id,
    v_store.id,
    v_enum_plan,
    v_enum_cycle,
    v_expiry_timestamp::TEXT,
    true,
    false,
    v_product_limit,
    v_plan_id
  )
  ON CONFLICT ("storeId") DO UPDATE
  SET "planName" = EXCLUDED."planName",
      "billingCycle" = EXCLUDED."billingCycle",
      "planExpiryDate" = EXCLUDED."planExpiryDate",
      "planIsActive" = true,
      "isCancelled" = false,
      "productLimit" = EXCLUDED."productLimit",
      "planConfigId" = EXCLUDED."planConfigId";

  PERFORM public.sync_store_product_limits(v_store.id);

  RETURN jsonb_build_object(
    'success', true,
    'newBalance', v_new_balance,
    'txId', v_tx_id,
    'expiryDate', v_expiry_timestamp::TEXT,
    'planName', v_enum_plan::TEXT,
    'productLimit', v_product_limit
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.pay_plan_with_balance(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TIMESTAMP WITH TIME ZONE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pay_plan_with_balance(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TIMESTAMP WITH TIME ZONE) TO authenticated, service_role, anon;

-- Paso 7: enforce_store_product_limit consultando siempre public.plans
CREATE OR REPLACE FUNCTION public.enforce_store_product_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_sub RECORD;
  v_plan RECORD;
  v_plan_key TEXT;
  v_limit INT;
  v_current_count INT;
  v_plan_name TEXT;
BEGIN
  IF NEW.id IS NOT NULL AND EXISTS (SELECT 1 FROM public.products WHERE id = NEW.id) THEN
    RETURN NEW;
  END IF;

  SELECT s."productLimit", s."planName"::text AS "planName", s."planIsActive", s."isCancelled", s."planConfigId"
  INTO v_sub
  FROM public.subscriptions s
  WHERE s."storeId" = NEW."storeId"
  LIMIT 1;

  IF NOT FOUND
     OR v_sub."isCancelled" = true
     OR v_sub."planIsActive" = false
     OR v_sub."planName" IN ('PLAN_GRATUITO', 'PRUEBA_GRATUITA') THEN
    v_plan_key := 'gratuito';
  ELSE
    v_plan_key := LOWER(REPLACE(v_sub."planName", 'PLAN_', ''));
  END IF;

  SELECT p.id, p."productLimit", p.name
  INTO v_plan
  FROM public.plans p
  WHERE (v_plan_key <> 'gratuito' AND v_sub."planConfigId" IS NOT NULL AND p.id = v_sub."planConfigId")
     OR LOWER(p."planKey") = v_plan_key
  ORDER BY CASE WHEN p.id = v_sub."planConfigId" THEN 0 ELSE 1 END
  LIMIT 1;

  IF v_plan.id IS NOT NULL THEN
    v_limit := v_plan."productLimit";
    v_plan_name := v_plan.name;
  ELSE
    v_limit := v_sub."productLimit";
    v_plan_name := COALESCE(v_sub."planName", 'PLAN GRATUITO');
  END IF;

  IF v_limit IS NOT NULL AND v_limit > 0 THEN
    SELECT COUNT(*) INTO v_current_count
    FROM public.products
    WHERE "storeId" = NEW."storeId"
      AND ("isArchived" = false OR "isArchived" IS NULL);

    IF v_current_count >= v_limit THEN
      RAISE EXCEPTION 'Has alcanzado el límite de % productos permitido para tu plan actual (%). Para publicar más productos, mejora tu plan.',
        v_limit, COALESCE(v_plan_name, 'actual');
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- Paso 8: admin_update_plan actualiza public.plans y propaga productLimit a todas las suscripciones activas de ese plan
CREATE OR REPLACE FUNCTION public.admin_update_plan(
  p_plan_id TEXT,
  p_plan_data JSONB,
  p_user_agent TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_real_ip TEXT;
  v_plan RECORD;
  v_new_limit INT;
  v_store_rec RECORD;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT * INTO v_plan FROM public.plans WHERE id = p_plan_id OR "planKey" = p_plan_id;
  IF v_plan.id IS NULL THEN
    RAISE EXCEPTION 'Plan no encontrado.';
  END IF;

  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  v_new_limit := CASE
    WHEN p_plan_data ? 'productLimit' AND p_plan_data->>'productLimit' IS NOT NULL AND TRIM(p_plan_data->>'productLimit') <> ''
      THEN (p_plan_data->>'productLimit')::INT
    WHEN p_plan_data ? 'productLimit' AND (p_plan_data->>'productLimit' IS NULL OR TRIM(p_plan_data->>'productLimit') = '')
      THEN NULL
    ELSE v_plan."productLimit"
  END;

  UPDATE public.plans
  SET
    name = COALESCE(p_plan_data->>'name', name),
    "productLimit" = v_new_limit,
    "monthlyRatePEN" = CASE WHEN p_plan_data ? 'monthlyRatePEN' THEN (p_plan_data->>'monthlyRatePEN')::NUMERIC ELSE "monthlyRatePEN" END,
    "trimestralMonthlyRatePEN" = CASE WHEN p_plan_data ? 'trimestralMonthlyRatePEN' THEN (p_plan_data->>'trimestralMonthlyRatePEN')::NUMERIC ELSE "trimestralMonthlyRatePEN" END,
    "trimestralTotalPricePEN" = CASE WHEN p_plan_data ? 'trimestralTotalPricePEN' THEN (p_plan_data->>'trimestralTotalPricePEN')::NUMERIC ELSE "trimestralTotalPricePEN" END,
    "trimestralDiscountPercent" = CASE WHEN p_plan_data ? 'trimestralDiscountPercent' THEN (p_plan_data->>'trimestralDiscountPercent')::INT ELSE "trimestralDiscountPercent" END,
    "anualMonthlyRatePEN" = CASE WHEN p_plan_data ? 'anualMonthlyRatePEN' THEN (p_plan_data->>'anualMonthlyRatePEN')::NUMERIC ELSE "anualMonthlyRatePEN" END,
    "anualTotalPricePEN" = CASE WHEN p_plan_data ? 'anualTotalPricePEN' THEN (p_plan_data->>'anualTotalPricePEN')::NUMERIC ELSE "anualTotalPricePEN" END,
    "anualDiscountPercent" = CASE WHEN p_plan_data ? 'anualDiscountPercent' THEN (p_plan_data->>'anualDiscountPercent')::INT ELSE "anualDiscountPercent" END,
    "features" = CASE
      WHEN p_plan_data ? 'features' THEN ARRAY(SELECT jsonb_array_elements_text(p_plan_data->'features'))
      ELSE "features"
    END,
    "isActive" = CASE WHEN p_plan_data ? 'isActive' THEN (p_plan_data->>'isActive')::BOOLEAN ELSE "isActive" END,
    "updatedAt" = NOW()
  WHERE id = v_plan.id;

  -- Propagar el nuevo límite a todas las tiendas suscritas a este plan
  UPDATE public.subscriptions s
  SET "productLimit" = v_new_limit,
      "planConfigId" = v_plan.id
  WHERE s."planConfigId" = v_plan.id
     OR (LOWER(v_plan."planKey") = 'gratuito' AND s."planName"::text IN ('PLAN_GRATUITO', 'PRUEBA_GRATUITA'))
     OR (LOWER(v_plan."planKey") = 'inicial' AND s."planName"::text = 'PLAN_INICIAL')
     OR (LOWER(v_plan."planKey") = 'comercial' AND s."planName"::text = 'PLAN_COMERCIAL')
     OR (LOWER(v_plan."planKey") = 'premium' AND s."planName"::text = 'PLAN_PREMIUM');

  -- Re-sincronizar archivado/desarchivado de productos en las tiendas afectadas
  FOR v_store_rec IN
    SELECT "storeId" FROM public.subscriptions WHERE "planConfigId" = v_plan.id
  LOOP
    PERFORM public.sync_store_product_limits(v_store_rec."storeId");
  END LOOP;

  INSERT INTO public.admin_audit_logs (
    id, "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_admin_id,
    'EDITAR_PLAN'::"AdminAuditAction",
    'Plan'::"AdminAuditTargetEntity",
    v_plan.id,
    v_plan.name,
    p_plan_data,
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true, 'productLimit', v_new_limit);
END;
$$;

-- Paso 9: Sincronizar productos de todas las tiendas existentes
DO $$
DECLARE
  v_st RECORD;
BEGIN
  FOR v_st IN SELECT id FROM public.stores WHERE "deletedAt" IS NULL LOOP
    PERFORM public.sync_store_product_limits(v_st.id);
  END LOOP;
END $$;
