-- =========================================================================
-- MIGRATION: 20261114000000_normalize_schema_and_remove_redundancies
-- Auditoría y normalización integral de esquema PostgreSQL:
--  1. products: elimina "categoryName" (3FN; fuente única: "categoryId" -> categories.name)
--  2. subscriptions: elimina "productLimit" (fuente única: "planConfigId" -> plans."productLimit")
--     y asegura "planConfigId" NOT NULL + ON DELETE RESTRICT; elimina trigger obsoleto
--  3. stores: elimina "deliveryCost" (obsoleto; fuente única: order_fields."fixedShippingCost")
--     y recrea vista public_stores sin "deliveryCost"
--  4. plans: elimina columnas calculadas derivadas "trimestralMonthlyRatePEN" y "anualMonthlyRatePEN"
--  5. Enums: elimina 'PRUEBA_GRATUITA' de PlanName y sinónimos duplicados en AdminAuditTargetEntity
--  6. RPCs: elimina sobrecargas duplicadas y repara pay_plan_with_balance / register_store
--  7. Índices: elimina 10 índices B-Tree redundantes (prefijos de índices compuestos/únicos)
--  8. RLS: elimina políticas legadas duplicadas "Public read access" (USING true)
-- Idempotente donde es posible.
-- =========================================================================

-- -------------------------------------------------------------------------
-- 1. Backfill de integridad referencial antes de eliminar columnas
-- -------------------------------------------------------------------------
INSERT INTO public.categories (id, "storeId", name, "sortOrder")
SELECT DISTINCT ON (p."storeId", COALESCE(NULLIF(TRIM(p."categoryName"), ''), 'General'))
  gen_random_uuid()::text,
  p."storeId",
  COALESCE(NULLIF(TRIM(p."categoryName"), ''), 'General'),
  0
FROM public.products p
WHERE p."categoryId" IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.categories c
    WHERE c."storeId" = p."storeId"
      AND LOWER(TRIM(c.name)) = LOWER(COALESCE(NULLIF(TRIM(p."categoryName"), ''), 'General'))
  );

UPDATE public.products p
SET "categoryId" = c.id
FROM public.categories c
WHERE p."categoryId" IS NULL
  AND c."storeId" = p."storeId"
  AND LOWER(TRIM(c.name)) = LOWER(COALESCE(NULLIF(TRIM(p."categoryName"), ''), 'General'));

-- Normalizar suscripciones hacia PLAN_GRATUITO y asegurar planConfigId
UPDATE public.subscriptions s
SET "planName" = 'PLAN_GRATUITO'::"PlanName",
    "planExpiryDate" = NULL,
    "planIsActive" = true,
    "isCancelled" = false
WHERE s."planName"::text = 'PRUEBA_GRATUITA';

UPDATE public.subscriptions s
SET "planConfigId" = COALESCE(
  (SELECT p.id FROM public.plans p
   WHERE LOWER(p."planKey") = LOWER(REPLACE(s."planName"::text, 'PLAN_', ''))
   LIMIT 1),
  (SELECT p.id FROM public.plans p WHERE LOWER(p."planKey") = 'gratuito' LIMIT 1),
  'plan_gratuito'
)
WHERE s."planConfigId" IS NULL
   OR NOT EXISTS (SELECT 1 FROM public.plans p WHERE p.id = s."planConfigId");

-- -------------------------------------------------------------------------
-- 2. Recrear vista public_stores sin stores."deliveryCost" y eliminar columnas redundantes
-- -------------------------------------------------------------------------
DROP VIEW IF EXISTS public.public_stores;

ALTER TABLE public.stores DROP COLUMN IF EXISTS "deliveryCost";

CREATE VIEW public.public_stores AS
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
  "minOrderGeneral",
  "minOrderPickup",
  "minOrderDelivery",
  "isDisabled",
  "disabledReason",
  "createdAt"
FROM public.stores
WHERE ("deletedAt" IS NULL);

REVOKE ALL ON public.public_stores FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_stores TO anon, authenticated, service_role;

-- products: eliminar categoryName redundante
ALTER TABLE public.products DROP COLUMN IF EXISTS "categoryName";

-- subscriptions: eliminar trigger obsoleto y productLimit redundante; planConfigId NOT NULL + RESTRICT
DROP TRIGGER IF EXISTS trg_sync_plan_limits_to_subscriptions ON public.plans;
DROP FUNCTION IF EXISTS public.sync_plan_limits_on_plan_change();

ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS "subscriptions_planConfigId_fkey";
ALTER TABLE public.subscriptions ALTER COLUMN "planConfigId" SET DEFAULT 'plan_gratuito';
ALTER TABLE public.subscriptions ALTER COLUMN "planConfigId" SET NOT NULL;
ALTER TABLE public.subscriptions
  ADD CONSTRAINT "subscriptions_planConfigId_fkey"
  FOREIGN KEY ("planConfigId") REFERENCES public.plans(id)
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE public.subscriptions DROP COLUMN IF EXISTS "productLimit";

-- plans: eliminar columnas derivadas (total / 3 y total / 12)
ALTER TABLE public.plans
  DROP COLUMN IF EXISTS "trimestralMonthlyRatePEN",
  DROP COLUMN IF EXISTS "anualMonthlyRatePEN";

-- -------------------------------------------------------------------------
-- 3. Limpiar Enums (PlanName sin PRUEBA_GRATUITA, AdminAuditTargetEntity sin sinónimos)
-- -------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'PlanName' AND e.enumlabel = 'PRUEBA_GRATUITA'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'archivo_20261112' AND table_name = 'subscriptions' AND column_name = 'planName'
    ) THEN
      ALTER TABLE archivo_20261112.subscriptions ALTER COLUMN "planName" DROP DEFAULT;
      ALTER TABLE archivo_20261112.subscriptions ALTER COLUMN "planName" TYPE text USING "planName"::text;
    END IF;

    ALTER TABLE public.subscriptions ALTER COLUMN "planName" DROP DEFAULT;
    CREATE TYPE "PlanName_new" AS ENUM ('PLAN_GRATUITO', 'PLAN_INICIAL', 'PLAN_COMERCIAL', 'PLAN_PREMIUM');
    ALTER TABLE public.subscriptions
      ALTER COLUMN "planName" TYPE "PlanName_new"
      USING (
        CASE WHEN "planName"::text = 'PRUEBA_GRATUITA' THEN 'PLAN_GRATUITO'
             ELSE "planName"::text
        END::"PlanName_new"
      );
    DROP TYPE "PlanName";
    ALTER TYPE "PlanName_new" RENAME TO "PlanName";
    ALTER TABLE public.subscriptions ALTER COLUMN "planName" SET DEFAULT 'PLAN_GRATUITO'::"PlanName";
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'AdminAuditTargetEntity' AND e.enumlabel IN ('PlanConfig', 'NewsItem')
  ) THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'archivo_20261112' AND table_name = 'admin_audit_logs' AND column_name = 'targetEntity'
    ) THEN
      ALTER TABLE archivo_20261112.admin_audit_logs ALTER COLUMN "targetEntity" TYPE text USING "targetEntity"::text;
    END IF;

    CREATE TYPE "AdminAuditTargetEntity_new" AS ENUM ('Store', 'Plan', 'News', 'User', 'BalanceTransaction');
    ALTER TABLE public.admin_audit_logs
      ALTER COLUMN "targetEntity" TYPE "AdminAuditTargetEntity_new"
      USING (
        CASE
          WHEN "targetEntity"::text = 'NewsItem' THEN 'News'
          WHEN "targetEntity"::text = 'PlanConfig' THEN 'Plan'
          ELSE "targetEntity"::text
        END::"AdminAuditTargetEntity_new"
      );
    DROP TYPE "AdminAuditTargetEntity";
    ALTER TYPE "AdminAuditTargetEntity_new" RENAME TO "AdminAuditTargetEntity";
  END IF;
END $$;

-- -------------------------------------------------------------------------
-- 4. Eliminar sobrecargas duplicadas de RPCs y actualizar funciones canónicas
-- -------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.register_store(text, text, text, text, text);
DROP FUNCTION IF EXISTS public.admin_review_recharge(text, boolean, text, text);
DROP FUNCTION IF EXISTS public.admin_save_news(text, text, text, text, text, boolean, text);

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

  SELECT s."planName"::text AS "planName", s."planIsActive", s."isCancelled", s."planConfigId"
  INTO v_sub
  FROM public.subscriptions s
  WHERE s."storeId" = NEW."storeId"
  LIMIT 1;

  IF NOT FOUND
     OR v_sub."isCancelled" = true
     OR v_sub."planIsActive" = false
     OR v_sub."planName" = 'PLAN_GRATUITO' THEN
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
  ELSIF v_plan_key = 'premium' THEN
    v_limit := NULL;
    v_plan_name := 'PLAN PREMIUM';
  ELSE
    v_limit := 25;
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

CREATE OR REPLACE FUNCTION public.sync_store_product_limits(p_store_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_sub RECORD;
  v_plan RECORD;
  v_plan_key TEXT;
  v_limit INT;
  v_total_prods INT;
  v_archived_count INT := 0;
BEGIN
  SELECT "planName", "planIsActive", "isCancelled", "planConfigId"
  INTO v_sub
  FROM public.subscriptions
  WHERE "storeId" = p_store_id
  LIMIT 1;

  IF NOT FOUND
     OR v_sub."isCancelled" = true
     OR v_sub."planIsActive" = false
     OR v_sub."planName"::text = 'PLAN_GRATUITO' THEN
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
    v_limit := 25;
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
$function$;

CREATE OR REPLACE FUNCTION public.admin_update_plan(
  p_plan_id text,
  p_plan_data jsonb,
  p_user_agent text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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
    "trimestralTotalPricePEN" = CASE WHEN p_plan_data ? 'trimestralTotalPricePEN' THEN (p_plan_data->>'trimestralTotalPricePEN')::NUMERIC ELSE "trimestralTotalPricePEN" END,
    "trimestralOriginalPricePEN" = CASE WHEN p_plan_data ? 'trimestralOriginalPricePEN' THEN (p_plan_data->>'trimestralOriginalPricePEN')::NUMERIC ELSE "trimestralOriginalPricePEN" END,
    "trimestralDiscountPercent" = CASE WHEN p_plan_data ? 'trimestralDiscountPercent' THEN (p_plan_data->>'trimestralDiscountPercent')::INT ELSE "trimestralDiscountPercent" END,
    "anualTotalPricePEN" = CASE WHEN p_plan_data ? 'anualTotalPricePEN' THEN (p_plan_data->>'anualTotalPricePEN')::NUMERIC ELSE "anualTotalPricePEN" END,
    "anualOriginalPricePEN" = CASE WHEN p_plan_data ? 'anualOriginalPricePEN' THEN (p_plan_data->>'anualOriginalPricePEN')::NUMERIC ELSE "anualOriginalPricePEN" END,
    "anualDiscountPercent" = CASE WHEN p_plan_data ? 'anualDiscountPercent' THEN (p_plan_data->>'anualDiscountPercent')::INT ELSE "anualDiscountPercent" END,
    "features" = CASE
      WHEN p_plan_data ? 'features' THEN ARRAY(SELECT jsonb_array_elements_text(p_plan_data->'features'))
      ELSE "features"
    END,
    "isActive" = CASE WHEN p_plan_data ? 'isActive' THEN (p_plan_data->>'isActive')::BOOLEAN ELSE "isActive" END,
    "updatedAt" = NOW()
  WHERE id = v_plan.id;

  -- Asegurar que todas las suscripciones de este plan apunten al planConfigId y re-sincronizar límites
  UPDATE public.subscriptions s
  SET "planConfigId" = v_plan.id
  WHERE s."planConfigId" IS DISTINCT FROM v_plan.id
    AND (
      (LOWER(v_plan."planKey") = 'gratuito' AND s."planName"::text = 'PLAN_GRATUITO')
      OR (LOWER(v_plan."planKey") = 'inicial' AND s."planName"::text = 'PLAN_INICIAL')
      OR (LOWER(v_plan."planKey") = 'comercial' AND s."planName"::text = 'PLAN_COMERCIAL')
      OR (LOWER(v_plan."planKey") = 'premium' AND s."planName"::text = 'PLAN_PREMIUM')
    );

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
$function$;

CREATE OR REPLACE FUNCTION public.cancel_and_downgrade_to_free_plan(p_store_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_free_plan RECORD;
  v_free_limit INT;
BEGIN
  SELECT id, "productLimit", name
  INTO v_free_plan
  FROM public.plans
  WHERE LOWER("planKey") = 'gratuito'
  LIMIT 1;

  v_free_limit := v_free_plan."productLimit";

  UPDATE public.subscriptions
  SET "planName" = 'PLAN_GRATUITO'::"PlanName",
      "billingCycle" = 'mensual'::"BillingCycle",
      "planExpiryDate" = NULL,
      "planIsActive" = true,
      "isCancelled" = false,
      "planConfigId" = COALESCE(v_free_plan.id, 'plan_gratuito')
  WHERE "storeId" = p_store_id;

  IF NOT FOUND THEN
    INSERT INTO public.subscriptions (
      id, "storeId", "planName", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "planConfigId"
    ) VALUES (
      'sub_' || p_store_id, p_store_id, 'PLAN_GRATUITO'::"PlanName", 'mensual'::"BillingCycle", NULL, true, false, COALESCE(v_free_plan.id, 'plan_gratuito')
    );
  END IF;

  PERFORM public.sync_store_product_limits(p_store_id);

  RETURN jsonb_build_object(
    'success', true,
    'storeId', p_store_id,
    'planName', 'PLAN_GRATUITO',
    'planConfigId', COALESCE(v_free_plan.id, 'plan_gratuito'),
    'planConfigName', COALESCE(v_free_plan.name, 'PLAN GRATUITO'),
    'productLimit', v_free_limit
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.pay_plan_with_balance(
  p_username text,
  p_amount numeric,
  p_tx_id text DEFAULT NULL::text,
  p_tx_title text DEFAULT NULL::text,
  p_plan_name text DEFAULT 'PLAN_INICIAL'::text,
  p_billing_cycle text DEFAULT 'mensual'::text,
  p_expiry_date timestamp with time zone DEFAULT NULL::timestamp with time zone
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_caller_id TEXT := auth.uid()::text;
  v_store RECORD;
  v_plan_record RECORD;
  v_plan_id TEXT;
  v_new_balance NUMERIC;
  v_tx_id TEXT;
  v_expiry_timestamp TIMESTAMP WITH TIME ZONE;
  v_enum_plan "PlanName";
  v_enum_cycle "BillingCycle";
  v_cycle_lower TEXT;
  v_plan_key TEXT;
  v_product_limit INT;
  v_official_price NUMERIC;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Acceso denegado: Se requiere autenticación.';
  END IF;

  SELECT id, "userId", balance, username INTO v_store
  FROM public.stores
  WHERE LOWER(username) = LOWER(TRIM(p_username))
    AND "deletedAt" IS NULL
  LIMIT 1
  FOR UPDATE;

  IF v_store.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Tienda no encontrada con el identificador: ' || COALESCE(p_username, ''));
  END IF;

  IF NOT public.is_admin() AND v_store."userId" IS DISTINCT FROM v_caller_id THEN
    RAISE EXCEPTION 'Acceso denegado: No tienes permisos para administrar esta tienda.';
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

  v_cycle_lower := LOWER(TRIM(COALESCE(p_billing_cycle, 'mensual')));
  IF v_cycle_lower = 'anual' THEN
    v_enum_cycle := 'anual'::"BillingCycle";
  ELSIF v_cycle_lower = 'trimestral' THEN
    v_enum_cycle := 'trimestral'::"BillingCycle";
  ELSE
    v_enum_cycle := 'mensual'::"BillingCycle";
  END IF;

  SELECT id, "productLimit", "monthlyRatePEN", "trimestralTotalPricePEN", "anualTotalPricePEN"
  INTO v_plan_record
  FROM public.plans
  WHERE LOWER("planKey") = v_plan_key
  LIMIT 1;

  IF v_plan_record.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Plan no encontrado en la base de datos.');
  END IF;

  v_plan_id := v_plan_record.id;
  v_product_limit := v_plan_record."productLimit";

  v_official_price := CASE
    WHEN v_enum_plan = 'PLAN_GRATUITO'::"PlanName" THEN 0
    WHEN v_enum_cycle = 'anual'::"BillingCycle" THEN COALESCE(v_plan_record."anualTotalPricePEN", 0)
    WHEN v_enum_cycle = 'trimestral'::"BillingCycle" THEN COALESCE(v_plan_record."trimestralTotalPricePEN", 0)
    ELSE COALESCE(v_plan_record."monthlyRatePEN", 0)
  END;

  IF p_amount IS NULL OR p_amount < v_official_price THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'El monto enviado (S/ ' || ROUND(COALESCE(p_amount, 0), 2)::TEXT || ') es menor al precio oficial del plan (S/ ' || ROUND(v_official_price, 2)::TEXT || ').'
    );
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
    id, "storeId", type, title, amount, status, "planName", "approvedAt", "createdAt"
  ) VALUES (
    v_tx_id,
    v_store.id,
    'pago_plan'::"BalanceTransactionType",
    COALESCE(NULLIF(p_tx_title, ''), 'Pago ' || v_enum_plan::TEXT || ' (Saldo)'),
    -p_amount,
    'completado'::"BalanceTransactionStatus",
    v_enum_plan::TEXT,
    NOW()::TEXT,
    NOW()
  );

  INSERT INTO public.subscriptions (
    id, "storeId", "planName", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "planConfigId"
  ) VALUES (
    'sub_' || v_store.id,
    v_store.id,
    v_enum_plan,
    v_enum_cycle,
    v_expiry_timestamp::TEXT,
    true,
    false,
    v_plan_id
  )
  ON CONFLICT ("storeId") DO UPDATE
  SET "planName" = EXCLUDED."planName",
      "billingCycle" = EXCLUDED."billingCycle",
      "planExpiryDate" = EXCLUDED."planExpiryDate",
      "planIsActive" = true,
      "isCancelled" = false,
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
$function$;

CREATE OR REPLACE FUNCTION public.register_store(
  p_username text,
  p_business_name text,
  p_category text DEFAULT 'General'::text,
  p_country text DEFAULT 'Perú'::text,
  p_whatsapp text DEFAULT ''::text,
  p_phone text DEFAULT ''::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id TEXT := auth.uid()::text;
  v_user_email TEXT;
  v_clean_username TEXT := LOWER(TRIM(p_username));
  v_clean_business TEXT := TRIM(p_business_name);
  v_store_id TEXT := gen_random_uuid()::text;
  v_bonus NUMERIC := 15.00;
  v_free_plan_id TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Acceso denegado: Se requiere autenticación para crear una tienda.';
  END IF;
  IF LENGTH(v_clean_username) < 3 THEN
    RAISE EXCEPTION 'El enlace de la tienda debe tener al menos 3 caracteres.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.stores WHERE LOWER(username) = v_clean_username AND "deletedAt" IS NULL) THEN
    RAISE EXCEPTION 'El enlace "%" ya se encuentra registrado. Elige otro por favor.', v_clean_username;
  END IF;

  SELECT email INTO v_user_email FROM auth.users WHERE id = auth.uid();
  IF v_user_email IS NULL THEN
    SELECT email INTO v_user_email FROM public.users WHERE id = v_user_id;
  END IF;

  INSERT INTO public.users (id, email, role, "isActive", "createdAt", "updatedAt")
  VALUES (v_user_id, LOWER(COALESCE(v_user_email, '')), 'user', true, NOW(), NOW())
  ON CONFLICT (id) DO NOTHING;

  SELECT id INTO v_free_plan_id FROM public.plans WHERE LOWER("planKey") = 'gratuito' LIMIT 1;

  PERFORM set_config('app.allow_balance_update', 'true', true);
  INSERT INTO public.stores (
    id, "userId", username, "businessName", description, category, keywords,
    country, "whatsappNumber", "isWhatsappVerified", "personalPhone", "isPersonalPhoneVerified",
    email, address, "highlightMessage", "isDisabled", "hasBusinessHours", "businessHoursTimezone",
    "primaryColor", balance, "createdAt", "updatedAt"
  ) VALUES (
    v_store_id, v_user_id, v_clean_username, v_clean_business,
    'Bienvenido a ' || v_clean_business || '. Explora nuestro catálogo y haz pedidos por WhatsApp.',
    COALESCE(NULLIF(p_category, ''), 'General'),
    COALESCE(NULLIF(p_category, ''), 'General'),
    COALESCE(NULLIF(p_country, ''), 'Perú'),
    COALESCE(p_whatsapp, ''),
    true,
    COALESCE(NULLIF(p_phone, ''), COALESCE(p_whatsapp, '')),
    true,
    LOWER(COALESCE(v_user_email, '')),
    '',
    '¡Bienvenido a nuestra tienda online!',
    false,
    false,
    'America/Lima',
    '#1e5144',
    v_bonus,
    NOW(),
    NOW()
  );

  INSERT INTO public.subscriptions (
    id, "storeId", "planName", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "planConfigId"
  ) VALUES (
    'sub_' || v_store_id,
    v_store_id,
    'PLAN_GRATUITO'::"PlanName",
    'mensual'::"BillingCycle",
    NULL,
    true,
    false,
    COALESCE(v_free_plan_id, 'plan_gratuito')
  );

  INSERT INTO public.balance_transactions (
    id, "storeId", type, title, amount, status, "approvedAt", "adminNotes", "createdAt"
  ) VALUES (
    'tx_bono_' || SUBSTRING(v_store_id FROM 1 FOR 8),
    v_store_id,
    'recarga_manual_admin'::"BalanceTransactionType",
    'Bono promocional de bienvenida',
    v_bonus,
    'completado'::"BalanceTransactionStatus",
    NOW()::text,
    'Acreditación automática por registro de tienda en plataforma.',
    NOW()
  );

  IF p_category IS NOT NULL AND TRIM(p_category) <> '' THEN
    INSERT INTO public.categories (id, "storeId", name, "sortOrder")
    VALUES (gen_random_uuid()::text, v_store_id, TRIM(p_category), 0)
    ON CONFLICT ("storeId", name) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'username', v_clean_username,
    'storeId', v_store_id,
    'initialBalance', v_bonus
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_save_news(
  p_news_id text,
  p_badge text,
  p_title text,
  p_description text,
  p_target_audience text DEFAULT 'todos'::text,
  p_is_published boolean DEFAULT true,
  p_user_agent text DEFAULT NULL::text,
  p_store_id text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_action "AdminAuditAction";
  v_id TEXT := COALESCE(NULLIF(p_news_id, ''), gen_random_uuid()::TEXT);
  v_real_ip TEXT;
  v_badge "NewsBadge";
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  BEGIN
    IF p_badge IS NOT NULL AND p_badge <> '' THEN
      v_badge := UPPER(TRIM(p_badge))::"NewsBadge";
    ELSE
      v_badge := 'NUEVO'::"NewsBadge";
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_badge := 'NUEVO'::"NewsBadge";
  END;

  IF p_news_id IS NOT NULL AND p_news_id <> '' THEN
    v_action := 'EDITAR_NOVEDAD'::"AdminAuditAction";
    UPDATE public.news
    SET badge = COALESCE(v_badge, badge),
        title = COALESCE(p_title, title),
        description = COALESCE(p_description, description),
        "targetAudience" = COALESCE(p_target_audience::"NewsTargetAudience", "targetAudience"),
        "isPublished" = COALESCE(p_is_published, "isPublished"),
        "storeId" = p_store_id,
        "updatedAt" = NOW()
    WHERE id = p_news_id;
  ELSE
    v_action := 'CREAR_NOVEDAD'::"AdminAuditAction";
    INSERT INTO public.news (
      id, badge, title, description, "targetAudience", "isPublished", "authorId", "storeId", "createdAt", "updatedAt"
    ) VALUES (
      v_id,
      v_badge,
      p_title,
      p_description,
      COALESCE(p_target_audience::"NewsTargetAudience", 'todos'::"NewsTargetAudience"),
      COALESCE(p_is_published, TRUE),
      v_admin_id,
      p_store_id,
      NOW(),
      NOW()
    );
  END IF;

  INSERT INTO public.admin_audit_logs (
    id, "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_admin_id,
    v_action,
    'News'::"AdminAuditTargetEntity",
    v_id,
    p_title,
    jsonb_build_object(
      'badge', v_badge::TEXT,
      'title', p_title,
      'targetAudience', p_target_audience,
      'isPublished', p_is_published,
      'storeId', p_store_id
    ),
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'id', v_id,
    'badge', v_badge::TEXT,
    'action', v_action::TEXT
  );
END;
$function$;

-- -------------------------------------------------------------------------
-- 5. Eliminar 10 índices B-Tree redundantes (cubiertos por índices compuestos/únicos)
-- -------------------------------------------------------------------------
DROP INDEX IF EXISTS public."products_storeId_idx";
DROP INDEX IF EXISTS public."categories_storeId_idx";
DROP INDEX IF EXISTS public."coupons_storeId_idx";
DROP INDEX IF EXISTS public."day_schedules_storeId_idx";
DROP INDEX IF EXISTS public."order_fields_storeId_idx";
DROP INDEX IF EXISTS public."store_payment_methods_storeId_idx";
DROP INDEX IF EXISTS public."orders_storeId_idx";
DROP INDEX IF EXISTS public."balance_transactions_storeId_idx";
DROP INDEX IF EXISTS public."product_variants_productId_idx";
DROP INDEX IF EXISTS public."product_variant_options_variantId_idx";

-- -------------------------------------------------------------------------
-- 6. Eliminar políticas RLS legadas duplicadas "Public read access"
-- -------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public read access" ON public.stores;
DROP POLICY IF EXISTS "Public read access" ON public.categories;
DROP POLICY IF EXISTS "Public read access" ON public.coupons;
DROP POLICY IF EXISTS "Public read access" ON public.day_schedules;
DROP POLICY IF EXISTS "Public read access" ON public.order_fields;
DROP POLICY IF EXISTS "Public read access" ON public.product_variant_options;
DROP POLICY IF EXISTS "Public read access" ON public.product_variants;
DROP POLICY IF EXISTS "Public read access" ON public.products;
DROP POLICY IF EXISTS "Public read access" ON public.store_payment_methods;
DROP POLICY IF EXISTS "Public read access" ON public.time_ranges;
