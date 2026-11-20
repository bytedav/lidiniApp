-- Normalización integral derivada de docs/db/ (D5, D6, D7 #24/#28/#29/#30/#32 y drop chatbot_payment_requests)
-- Todas las operaciones DDL/DML son seguras, idempotentes y reversibles mediante rollback.sql.

-- =========================================================================
-- 1. D5: Control de stock real por opción de variante (ProductVariantOption.manageStock)
-- =========================================================================
ALTER TABLE public.product_variant_options
  ADD COLUMN IF NOT EXISTS "manageStock" BOOLEAN NOT NULL DEFAULT false;

UPDATE public.product_variant_options
SET "manageStock" = ("hasStock" = true AND "stockQuantity" IS NOT NULL),
    "hasStock" = CASE
      WHEN "hasStock" = true AND "stockQuantity" IS NOT NULL THEN ("stockQuantity" > 0)
      ELSE true
    END;

CREATE OR REPLACE FUNCTION public.deduct_item_stock(p_item_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_item     RECORD;
  v_stock    INTEGER;
  v_take     INTEGER;
  v_prod_ded INTEGER := 0;
  v_opt      RECORD;
  v_opt_ded  JSONB := '{}'::jsonb;
BEGIN
  SELECT id, "productId", quantity, "stockDeducted", "variantOptionIds", "optionStockDeducted"
    INTO v_item
    FROM public.order_items WHERE id::text = p_item_id FOR UPDATE;

  IF NOT FOUND OR v_item."productId" IS NULL THEN
    RETURN;
  END IF;
  IF v_item."stockDeducted" > 0 OR v_item."optionStockDeducted" <> '{}'::jsonb THEN
    RETURN;
  END IF;

  -- a) Producto: solo si tiene control de stock
  SELECT "stockQuantity" INTO v_stock
    FROM public.products
   WHERE id::text = v_item."productId"::text
     AND COALESCE("manageStock", false) = true
     AND "stockQuantity" IS NOT NULL
   FOR UPDATE;
  IF FOUND THEN
    v_take := LEAST(GREATEST(v_item.quantity, 0), GREATEST(v_stock, 0));
    IF v_take > 0 THEN
      UPDATE public.products
         SET "stockQuantity" = v_stock - v_take,
             "hasStock"      = (v_stock - v_take) > 0,
             "updatedAt"     = NOW()
       WHERE id::text = v_item."productId"::text;
      v_prod_ded := v_take;
    END IF;
  END IF;

  -- b) Opciones elegidas: solo las que tienen manageStock = true y pertenecen a ESTE producto
  FOR v_opt IN
    SELECT o.id, o."stockQuantity"
      FROM public.product_variant_options o
      JOIN public.product_variants v ON v.id::text = o."variantId"::text
     WHERE v."productId"::text = v_item."productId"::text
       AND o.id::text = ANY (COALESCE(v_item."variantOptionIds", '{}'))
       AND COALESCE(o."manageStock", false) = true
       AND o."stockQuantity" IS NOT NULL
     ORDER BY o.id
       FOR UPDATE OF o
  LOOP
    v_take := LEAST(GREATEST(v_item.quantity, 0), GREATEST(v_opt."stockQuantity", 0));
    IF v_take > 0 THEN
      UPDATE public.product_variant_options
         SET "stockQuantity" = v_opt."stockQuantity" - v_take,
             "hasStock"      = (v_opt."stockQuantity" - v_take) > 0
       WHERE id::text = v_opt.id::text;
      v_opt_ded := v_opt_ded || jsonb_build_object(v_opt.id::text, v_take);
    END IF;
  END LOOP;

  UPDATE public.order_items
     SET "stockDeducted" = v_prod_ded,
         "optionStockDeducted" = v_opt_ded
   WHERE id::text = p_item_id;

  IF v_opt_ded <> '{}'::jsonb OR v_prod_ded > 0 THEN
    UPDATE public.products SET "updatedAt" = NOW() WHERE id::text = v_item."productId"::text;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.deduct_item_stock(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.restore_item_stock(p_item_id text, p_clear_item boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_item RECORD;
  v_opt  RECORD;
BEGIN
  IF p_clear_item THEN
    SELECT id, "productId", "stockDeducted", "optionStockDeducted" INTO v_item
      FROM public.order_items WHERE id::text = p_item_id FOR UPDATE;
  ELSE
    SELECT id, "productId", "stockDeducted", "optionStockDeducted" INTO v_item
      FROM public.order_items WHERE id::text = p_item_id;
  END IF;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_item."productId" IS NOT NULL AND v_item."stockDeducted" > 0 THEN
    UPDATE public.products
       SET "stockQuantity" = "stockQuantity" + v_item."stockDeducted",
           "hasStock"      = true,
           "updatedAt"     = NOW()
     WHERE id::text = v_item."productId"::text
       AND "stockQuantity" IS NOT NULL;
  END IF;

  FOR v_opt IN SELECT key, value FROM jsonb_each_text(COALESCE(v_item."optionStockDeducted", '{}'::jsonb)) LOOP
    UPDATE public.product_variant_options
       SET "stockQuantity" = "stockQuantity" + v_opt.value::int,
           "hasStock"      = true
     WHERE id::text = v_opt.key
       AND COALESCE("manageStock", false) = true
       AND "stockQuantity" IS NOT NULL;
  END LOOP;

  IF v_item."productId" IS NOT NULL
     AND (v_item."stockDeducted" > 0 OR COALESCE(v_item."optionStockDeducted", '{}'::jsonb) <> '{}'::jsonb) THEN
    UPDATE public.products SET "updatedAt" = NOW() WHERE id::text = v_item."productId"::text;
  END IF;

  IF p_clear_item
     AND (COALESCE(v_item."stockDeducted", 0) > 0 OR COALESCE(v_item."optionStockDeducted", '{}'::jsonb) <> '{}'::jsonb) THEN
    UPDATE public.order_items
       SET "stockDeducted" = 0, "optionStockDeducted" = '{}'::jsonb
     WHERE id::text = p_item_id;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.restore_item_stock(text, boolean) FROM PUBLIC, anon, authenticated;

-- =========================================================================
-- 2. D7 #30: StoreSuspensionReason enum y protección de campos en stores
-- =========================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'StoreSuspensionReason') THEN
    CREATE TYPE "StoreSuspensionReason" AS ENUM ('owner_pause', 'admin_suspension', 'admin_deleted');
  END IF;
END $$;

ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS "suspensionReason" "StoreSuspensionReason";

UPDATE public.stores
SET "suspensionReason" = CASE
  WHEN "deletedAt" IS NOT NULL THEN 'admin_deleted'::"StoreSuspensionReason"
  WHEN "isDisabled" = true AND LOWER(TRIM(COALESCE("disabledReason", ''))) IN (
    'pausada por el dueño',
    'pausada por el dueno',
    'tienda pausada temporalmente'
  ) THEN 'owner_pause'::"StoreSuspensionReason"
  WHEN "isDisabled" = true THEN 'admin_suspension'::"StoreSuspensionReason"
  ELSE NULL
END;

CREATE OR REPLACE FUNCTION public.protect_store_admin_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    IF NEW."adminNotes" IS DISTINCT FROM OLD."adminNotes"
       OR NEW."deletedAt" IS DISTINCT FROM OLD."deletedAt"
       OR NEW."userId" IS DISTINCT FROM OLD."userId" THEN
      RAISE EXCEPTION 'Acción denegada: estos campos solo los gestiona un administrador.';
    END IF;

    IF NEW."isDisabled" IS DISTINCT FROM OLD."isDisabled"
       OR NEW."disabledReason" IS DISTINCT FROM OLD."disabledReason"
       OR NEW."suspensionReason" IS DISTINCT FROM OLD."suspensionReason" THEN
      -- Solo permitir auto-pausa / reactivación del dueño si la tienda NO fue suspendida o eliminada por admin
      IF OLD."suspensionReason" IN ('admin_suspension'::"StoreSuspensionReason", 'admin_deleted'::"StoreSuspensionReason") THEN
        RAISE EXCEPTION 'Acción denegada: solo un administrador puede reactivar una tienda suspendida.';
      END IF;

      IF NOT (
        (NEW."isDisabled" = true AND NEW."suspensionReason" = 'owner_pause'::"StoreSuspensionReason")
        OR (NEW."isDisabled" = false AND NEW."suspensionReason" IS NULL)
      ) THEN
        RAISE EXCEPTION 'Acción denegada: motivo de suspensión no permitido para el propietario.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

-- =========================================================================
-- 3. D7 #29: Mover showCampaignsModule / showMiWebModule de chatbot_configs a stores
-- =========================================================================
ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS "showCampaignsModule" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "showMiWebModule" BOOLEAN NOT NULL DEFAULT true;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'chatbot_configs' AND column_name = 'showCampaignsModule'
  ) THEN
    UPDATE public.stores s
    SET "showCampaignsModule" = COALESCE(cc."showCampaignsModule", true),
        "showMiWebModule" = COALESCE(cc."showMiWebModule", true)
    FROM public.chatbot_configs cc
    WHERE cc."storeId" = s.id;

    ALTER TABLE public.chatbot_configs
      DROP COLUMN IF EXISTS "showCampaignsModule",
      DROP COLUMN IF EXISTS "showMiWebModule";
  END IF;
END $$;

-- =========================================================================
-- 4. D6: Columnas de configuración del workspace en stores + lastSeenNewsAt
-- =========================================================================
ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS "moduleMayoristas" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "moduleAsesores" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "notifySoundEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "notifyEmailNewOrder" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "notifyEmailLowStock" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "notifyEmailDailySummary" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "notifyRecipientEmails" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "metricsConfigJson" JSONB,
  ADD COLUMN IF NOT EXISTS "lastSeenNewsAt" TIMESTAMPTZ(6);

-- =========================================================================
-- 5. D7 #24: FK opcional Store.businessCategoryId -> BusinessCategory(id)
-- =========================================================================
ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS "businessCategoryId" TEXT;

CREATE INDEX IF NOT EXISTS "stores_businessCategoryId_idx" ON public.stores ("businessCategoryId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'stores'
      AND constraint_name = 'stores_businessCategoryId_fkey'
  ) THEN
    ALTER TABLE public.stores
      ADD CONSTRAINT "stores_businessCategoryId_fkey"
      FOREIGN KEY ("businessCategoryId") REFERENCES public.business_categories(id)
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

UPDATE public.stores s
SET "businessCategoryId" = bc.id
FROM public.business_categories bc
WHERE s."businessCategoryId" IS NULL
  AND LOWER(TRIM(COALESCE(s.category, ''))) = LOWER(TRIM(bc.name));

-- Actualizar register_store (firma canónica 6 args) para poblar businessCategoryId y day_schedules iniciales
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
  v_clean_category TEXT := COALESCE(NULLIF(TRIM(p_category), ''), 'General');
  v_cat_id TEXT;
  v_store_id TEXT := gen_random_uuid()::text;
  v_bonus NUMERIC := 15.00;
  v_free_plan_id TEXT;
  v_day TEXT;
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

  SELECT COALESCE("welcomeBonusPEN", 15.00) INTO v_bonus
  FROM public.saas_settings
  WHERE id = 'default'
  LIMIT 1;
  v_bonus := GREATEST(0, COALESCE(v_bonus, 15.00));

  SELECT email INTO v_user_email FROM auth.users WHERE id = auth.uid();
  IF v_user_email IS NULL THEN
    SELECT email INTO v_user_email FROM public.users WHERE id = v_user_id;
  END IF;

  INSERT INTO public.users (id, email, role, "isActive", "createdAt", "updatedAt")
  VALUES (v_user_id, LOWER(COALESCE(v_user_email, '')), 'user', true, NOW(), NOW())
  ON CONFLICT (id) DO NOTHING;

  SELECT id INTO v_free_plan_id FROM public.plans WHERE LOWER("planKey") = 'gratuito' LIMIT 1;

  SELECT id INTO v_cat_id
  FROM public.business_categories
  WHERE LOWER(TRIM(name)) = LOWER(v_clean_category)
  LIMIT 1;

  PERFORM set_config('app.allow_balance_update', 'true', true);
  INSERT INTO public.stores (
    id, "userId", username, "businessName", description, category, "businessCategoryId", keywords,
    country, "whatsappNumber", "isWhatsappVerified", "personalPhone", "isPersonalPhoneVerified",
    email, address, "highlightMessage", "isDisabled", "hasBusinessHours", "businessHoursTimezone",
    "primaryColor", balance, "createdAt", "updatedAt"
  ) VALUES (
    v_store_id, v_user_id, v_clean_username, v_clean_business,
    'Bienvenido a ' || v_clean_business || '. Explora nuestro catálogo y haz pedidos por WhatsApp.',
    v_clean_category,
    v_cat_id,
    v_clean_category,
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
    id, "storeId", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "planConfigId"
  ) VALUES (
    'sub_' || v_store_id,
    v_store_id,
    'mensual'::"BillingCycle",
    NULL,
    true,
    false,
    COALESCE(v_free_plan_id, 'plan_gratuito')
  );

  FOREACH v_day IN ARRAY ARRAY['Lunes', 'Martes', 'Miercoles', 'Jueves', 'Viernes', 'Sabado', 'Domingo'] LOOP
    INSERT INTO public.day_schedules (id, "storeId", day, mode)
    VALUES (gen_random_uuid()::text, v_store_id, v_day::"DayOfWeek", 'abierto_24h'::"DayScheduleMode")
    ON CONFLICT ("storeId", day) DO NOTHING;
  END LOOP;

  IF v_bonus > 0 THEN
    INSERT INTO public.balance_transactions (
      id, "storeId", type, title, amount, status, "approvedAt", "adminNotes", "createdAt"
    ) VALUES (
      'tx_bono_' || SUBSTRING(v_store_id FROM 1 FOR 8),
      v_store_id,
      'recarga_manual_admin'::"BalanceTransactionType",
      'Bono promocional de bienvenida',
      v_bonus,
      'completado'::"BalanceTransactionStatus",
      NOW(),
      'Acreditación automática por registro de tienda en plataforma.',
      NOW()
    );
  END IF;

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

-- =========================================================================
-- 6. D6: 5 tablas normalizadas de configuración workspace multi-tenant con RLS
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.store_members (
  id TEXT PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'Operador',
  status TEXT NOT NULL DEFAULT 'active',
  "isOwner" BOOLEAN NOT NULL DEFAULT false,
  "invitedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "store_members_storeId_email_key" UNIQUE ("storeId", email)
);
CREATE INDEX IF NOT EXISTS "store_members_storeId_idx" ON public.store_members ("storeId");

CREATE TABLE IF NOT EXISTS public.store_maya_numbers (
  id TEXT PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE,
  label TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL,
  permissions TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  active BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "store_maya_numbers_storeId_idx" ON public.store_maya_numbers ("storeId");

CREATE TABLE IF NOT EXISTS public.store_billing_cards (
  id TEXT PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE,
  brand TEXT NOT NULL DEFAULT 'Visa',
  last4 TEXT NOT NULL,
  expiry TEXT NOT NULL,
  "holderName" TEXT NOT NULL DEFAULT '',
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "store_billing_cards_storeId_idx" ON public.store_billing_cards ("storeId");

CREATE TABLE IF NOT EXISTS public.store_api_keys (
  id TEXT PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE,
  name TEXT NOT NULL,
  prefix TEXT NOT NULL DEFAULT 'sk_live_',
  "secretPreview" TEXT NOT NULL,
  "keyHash" TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL DEFAULT 'Lectura y escritura',
  "lastUsedAt" TIMESTAMPTZ(6),
  active BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "store_api_keys_storeId_idx" ON public.store_api_keys ("storeId");

CREATE TABLE IF NOT EXISTS public.store_integrations (
  id TEXT PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "providerKey" TEXT NOT NULL,
  "isConnected" BOOLEAN NOT NULL DEFAULT false,
  "externalLabel" TEXT,
  "configJson" JSONB,
  "connectedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "store_integrations_storeId_providerKey_key" UNIQUE ("storeId", "providerKey")
);
CREATE INDEX IF NOT EXISTS "store_integrations_storeId_idx" ON public.store_integrations ("storeId");

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'store_members',
    'store_maya_numbers',
    'store_billing_cards',
    'store_api_keys',
    'store_integrations'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "%s_tenant_policy" ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY "%s_tenant_policy" ON public.%I FOR ALL TO authenticated USING (public.owns_store("storeId"::text) OR public.is_admin()) WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin())',
      t, t
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated, service_role', t);
  END LOOP;
END $$;

-- =========================================================================
-- 7. D7 #32: Convertir NewsItem.targetAudience a TEXT dinámico y eliminar enum
--    (Primero reemplazar admin_review_recharge y admin_save_news para quitar casts)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.admin_review_recharge(
  p_tx_id text,
  p_approve boolean,
  p_notes text DEFAULT ''::text,
  p_user_agent text DEFAULT NULL::text,
  p_badge text DEFAULT 'AVISO'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_tx RECORD;
  v_credit_to_add NUMERIC;
  v_new_balance NUMERIC;
  v_new_status "BalanceTransactionStatus";
  v_action "AdminAuditAction";
  v_real_ip TEXT;
  v_news_id TEXT;
  v_news_title TEXT;
  v_news_desc TEXT;
  v_badge "NewsBadge";
  v_clean_notes TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT bt.*, s.username AS store_username, s."businessName" AS store_business_name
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
  v_clean_notes := TRIM(COALESCE(p_notes, ''));

  IF p_approve THEN
    v_new_status := 'completado'::"BalanceTransactionStatus";
    v_action := 'APROBAR_RECARGA'::"AdminAuditAction";
    v_credit_to_add := ROUND(v_tx.amount + COALESCE(v_tx."bonusAmount", 0), 2);
    UPDATE public.stores
    SET balance = balance + v_credit_to_add,
        "updatedAt" = NOW()
    WHERE id = v_tx."storeId"
    RETURNING balance INTO v_new_balance;
  ELSE
    v_new_status := 'rechazado'::"BalanceTransactionStatus";
    v_action := 'RECHAZAR_RECARGA'::"AdminAuditAction";
    SELECT balance INTO v_new_balance FROM public.stores WHERE id = v_tx."storeId";

    BEGIN
      IF p_badge IS NOT NULL AND p_badge <> '' THEN
        v_badge := UPPER(TRIM(p_badge))::"NewsBadge";
      ELSE
        v_badge := 'AVISO'::"NewsBadge";
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_badge := 'AVISO'::"NewsBadge";
    END;

    v_news_id := gen_random_uuid()::TEXT;
    v_news_title := 'Recarga Rechazada (S/ ' || TO_CHAR(v_tx.amount, 'FM999990.00') || ')';
    IF v_clean_notes <> '' THEN
      v_news_desc := 'Tu comprobante de recarga por S/ ' || TO_CHAR(v_tx.amount, 'FM999990.00') ||
        CASE WHEN v_tx."operationCode" IS NOT NULL AND v_tx."operationCode" <> ''
          THEN ' (Operación: ' || v_tx."operationCode" || ')'
          ELSE ''
        END || ' fue rechazado.' || E'\n\n' ||
        'Motivo / Observación: ' || v_clean_notes || E'\n\n' ||
        'Por favor verifica los datos o sube un nuevo comprobante legible desde la sección de Saldo.';
    ELSE
      v_news_desc := 'Tu comprobante de recarga por S/ ' || TO_CHAR(v_tx.amount, 'FM999990.00') ||
        CASE WHEN v_tx."operationCode" IS NOT NULL AND v_tx."operationCode" <> ''
          THEN ' (Operación: ' || v_tx."operationCode" || ')'
          ELSE ''
        END || ' fue rechazado por el administrador.' || E'\n\n' ||
        'Por favor verifica tus datos o envía un nuevo comprobante legible desde la sección de Saldo.';
    END IF;

    INSERT INTO public.news (
      id, badge, title, description, "targetAudience", "isPublished", "authorId", "storeId", "createdAt", "updatedAt"
    ) VALUES (
      v_news_id, v_badge, v_news_title, v_news_desc, 'todos', TRUE, v_admin_id, v_tx."storeId", NOW(), NOW()
    );
  END IF;

  UPDATE public.balance_transactions
  SET status = v_new_status,
      "approvedAt" = CASE WHEN p_approve THEN NOW() ELSE NULL END,
      "adminNotes" = v_clean_notes,
      "adminUserId" = v_admin_id
  WHERE id = p_tx_id;

  INSERT INTO public.admin_audit_logs (
    id, "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT, v_admin_id, v_action, 'BalanceTransaction'::"AdminAuditTargetEntity",
    p_tx_id, v_tx.title,
    jsonb_build_object(
      'amount', v_tx.amount, 'approved', p_approve, 'notes', v_clean_notes,
      'newBalance', v_new_balance, 'storeId', v_tx."storeId", 'storeUsername', v_tx.store_username,
      'newsCreated', (NOT p_approve)
    ),
    v_real_ip, p_user_agent, NOW()
  );

  RETURN jsonb_build_object(
    'success', true,
    'status', v_new_status::text,
    'newBalance', v_new_balance,
    'newsId', v_news_id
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
  v_audience TEXT := LOWER(TRIM(COALESCE(NULLIF(p_target_audience, ''), 'todos')));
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
        "targetAudience" = COALESCE(NULLIF(v_audience, ''), "targetAudience"),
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
      v_audience,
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
      'targetAudience', v_audience,
      'isPublished', p_is_published,
      'storeId', p_store_id
    ),
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true, 'id', v_id);
END;
$function$;

ALTER TABLE public.news
  ALTER COLUMN "targetAudience" DROP DEFAULT,
  ALTER COLUMN "targetAudience" TYPE TEXT USING "targetAudience"::TEXT,
  ALTER COLUMN "targetAudience" SET DEFAULT 'todos';

DROP TYPE IF EXISTS "NewsTargetAudience" CASCADE;

-- =========================================================================
-- 8. D7 #28: Limpiar strings vacíos y crear índices únicos parciales
-- =========================================================================
UPDATE public.products
SET sku = NULLIF(BTRIM(sku), ''),
    barcode = NULLIF(BTRIM(barcode), '')
WHERE sku IS NOT NULL OR barcode IS NOT NULL;

-- Si hubiera duplicados históricos no vacíos en products.sku o barcode, conservar el más reciente/primero
WITH dup_sku AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY "storeId", sku ORDER BY "updatedAt" DESC, id ASC) AS rn
  FROM public.products
  WHERE sku IS NOT NULL
)
UPDATE public.products p
SET sku = NULL
FROM dup_sku d
WHERE p.id = d.id AND d.rn > 1;

WITH dup_barcode AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY "storeId", barcode ORDER BY "updatedAt" DESC, id ASC) AS rn
  FROM public.products
  WHERE barcode IS NOT NULL
)
UPDATE public.products p
SET barcode = NULL
FROM dup_barcode d
WHERE p.id = d.id AND d.rn > 1;

ALTER TABLE public.store_customers
  ALTER COLUMN phone DROP NOT NULL,
  ALTER COLUMN phone DROP DEFAULT;

UPDATE public.store_customers
SET phone = NULLIF(BTRIM(phone), '')
WHERE phone IS NOT NULL;

WITH dup_phone AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY "storeId", phone ORDER BY "ordersCount" DESC, "updatedAt" DESC, id ASC) AS rn
  FROM public.store_customers
  WHERE phone IS NOT NULL
)
UPDATE public.store_customers sc
SET phone = NULL
FROM dup_phone d
WHERE sc.id = d.id AND d.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS "products_storeId_sku_unique_idx"
  ON public.products ("storeId", sku)
  WHERE sku IS NOT NULL AND BTRIM(sku) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS "products_storeId_barcode_unique_idx"
  ON public.products ("storeId", barcode)
  WHERE barcode IS NOT NULL AND BTRIM(barcode) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS "store_customers_storeId_phone_unique_idx"
  ON public.store_customers ("storeId", phone)
  WHERE phone IS NOT NULL AND BTRIM(phone) <> '';

-- =========================================================================
-- 9. D7: Archivar y eliminar chatbot_payment_requests y actualizar admin_delete_store
-- =========================================================================
CREATE SCHEMA IF NOT EXISTS archivo_20261120;

DO $$
BEGIN
  IF to_regclass('public.chatbot_payment_requests') IS NOT NULL
     AND to_regclass('archivo_20261120.chatbot_payment_requests') IS NULL THEN
    CREATE TABLE archivo_20261120.chatbot_payment_requests AS TABLE public.chatbot_payment_requests;
  END IF;
END $$;

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT pubname, schemaname, tablename
    FROM pg_publication_tables
    WHERE schemaname = 'public'
      AND tablename = 'chatbot_payment_requests'
  LOOP
    EXECUTE format('ALTER PUBLICATION %I DROP TABLE %I.%I', r.pubname, r.schemaname, r.tablename);
  END LOOP;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

CREATE OR REPLACE FUNCTION public.admin_delete_store(
  p_store_id text,
  p_hard_delete boolean DEFAULT false,
  p_user_agent text DEFAULT NULL::text
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_store_username TEXT;
  v_store_user_id TEXT;
  v_store_user_email TEXT;
  v_is_owner_admin BOOLEAN := FALSE;
  v_user_deleted BOOLEAN := FALSE;
  v_real_ip TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT s.username,
         s."userId",
         COALESCE(u.email, NULLIF(TRIM(s.email), '')),
         COALESCE(u.role IN ('admin', 'superadmin'), FALSE) OR (s."userId" = v_admin_id)
  INTO v_store_username, v_store_user_id, v_store_user_email, v_is_owner_admin
  FROM public.stores s
  LEFT JOIN public.users u ON u.id = s."userId"
  WHERE s.id = p_store_id;

  IF v_store_username IS NULL THEN
    RAISE EXCEPTION 'Tienda no encontrada.';
  END IF;

  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  IF p_hard_delete THEN
    -- 0. Agente IA, auditoría Fase 4 y workspace
    DELETE FROM public.ai_action_logs WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_agent_config_versions WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_agent_configs WHERE "storeId" = p_store_id;
    DELETE FROM public.stock_movements WHERE "storeId" = p_store_id;
    DELETE FROM public.product_price_history WHERE "storeId" = p_store_id;
    DELETE FROM public.store_members WHERE "storeId" = p_store_id;
    DELETE FROM public.store_maya_numbers WHERE "storeId" = p_store_id;
    DELETE FROM public.store_billing_cards WHERE "storeId" = p_store_id;
    DELETE FROM public.store_api_keys WHERE "storeId" = p_store_id;
    DELETE FROM public.store_integrations WHERE "storeId" = p_store_id;
    DELETE FROM public.push_subscriptions WHERE "storeId" = p_store_id;

    -- 1. Chatbot WhatsApp
    DELETE FROM public.chatbot_messages WHERE "conversationId" IN (
      SELECT id FROM public.chatbot_conversations WHERE "storeId" = p_store_id
    );
    DELETE FROM public.chatbot_conversation_tags WHERE "conversationId" IN (
      SELECT id FROM public.chatbot_conversations WHERE "storeId" = p_store_id
    );
    DELETE FROM public.chatbot_conversations WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_pause_rules WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_channel_configs WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_configs WHERE "storeId" = p_store_id;

    -- 2. Campañas & CRM Contactos
    DELETE FROM public.campaign_recipients WHERE "campaignId" IN (
      SELECT id FROM public.campaigns WHERE "storeId" = p_store_id
    );
    DELETE FROM public.campaigns WHERE "storeId" = p_store_id;
    DELETE FROM public.campaign_template_buttons WHERE "templateId" IN (
      SELECT id FROM public.campaign_templates WHERE "storeId" = p_store_id
    );
    DELETE FROM public.campaign_template_variables WHERE "templateId" IN (
      SELECT id FROM public.campaign_templates WHERE "storeId" = p_store_id
    );
    DELETE FROM public.campaign_templates WHERE "storeId" = p_store_id;
    DELETE FROM public.campaign_custom_columns WHERE "storeId" = p_store_id;

    DELETE FROM public.store_customer_field_values WHERE "customerId" IN (
      SELECT id FROM public.store_customers WHERE "storeId" = p_store_id
    );
    DELETE FROM public.contact_custom_fields WHERE "storeId" = p_store_id;
    DELETE FROM public.store_customer_events WHERE "storeId" = p_store_id;
    DELETE FROM public.store_customer_tags WHERE "customerId" IN (
      SELECT id FROM public.store_customers WHERE "storeId" = p_store_id
    );
    DELETE FROM public.chatbot_tags WHERE "storeId" = p_store_id;
    DELETE FROM public.contact_segment_conditions WHERE "groupId" IN (
      SELECT g.id FROM public.contact_segment_groups g
      JOIN public.contact_segments s ON g."segmentId" = s.id
      WHERE s."storeId" = p_store_id
    );
    DELETE FROM public.contact_segment_groups WHERE "segmentId" IN (
      SELECT id FROM public.contact_segments WHERE "storeId" = p_store_id
    );
    DELETE FROM public.contact_segments WHERE "storeId" = p_store_id;

    -- 3. Visitas y feedbacks
    DELETE FROM public.store_visits WHERE "storeId" = p_store_id;
    DELETE FROM public.feedbacks
    WHERE "storeId" = p_store_id
       OR (NOT v_is_owner_admin AND v_store_user_id IS NOT NULL AND "userId" = v_store_user_id);

    -- 4. Pedidos e historial
    UPDATE public.order_items
    SET "productId" = NULL
    WHERE "productId" IN (SELECT id FROM public.products WHERE "storeId" = p_store_id);
    DELETE FROM public.order_history WHERE "orderId" IN (
      SELECT id FROM public.orders WHERE "storeId" = p_store_id
    );
    DELETE FROM public.order_items WHERE "orderId" IN (
      SELECT id FROM public.orders WHERE "storeId" = p_store_id
    );
    DELETE FROM public.orders WHERE "storeId" = p_store_id;
    DELETE FROM public.store_customers WHERE "storeId" = p_store_id;

    -- 5. Promociones normalizadas
    DELETE FROM public.promotion_history WHERE "storeId" = p_store_id;
    DELETE FROM public.promotion_products WHERE "promotionId" IN (
      SELECT id FROM public.promotions WHERE "storeId" = p_store_id
    );
    DELETE FROM public.promotion_categories WHERE "promotionId" IN (
      SELECT id FROM public.promotions WHERE "storeId" = p_store_id
    );
    DELETE FROM public.promotions WHERE "storeId" = p_store_id;

    -- 6. Productos, variantes y categorías
    DELETE FROM public.product_variant_options WHERE "variantId" IN (
      SELECT pv.id FROM public.product_variants pv
      JOIN public.products p ON pv."productId" = p.id
      WHERE p."storeId" = p_store_id
    );
    DELETE FROM public.product_variants WHERE "productId" IN (
      SELECT id FROM public.products WHERE "storeId" = p_store_id
    );
    DELETE FROM public.products WHERE "storeId" = p_store_id;
    DELETE FROM public.categories WHERE "storeId" = p_store_id;

    -- 7. Horarios, envíos y métodos de pago normalizados
    DELETE FROM public.time_ranges WHERE "scheduleId" IN (
      SELECT id FROM public.day_schedules WHERE "storeId" = p_store_id
    );
    DELETE FROM public.day_schedules WHERE "storeId" = p_store_id;

    DELETE FROM public.shipping_pickup_time_slots WHERE "pickupDayId" IN (
      SELECT spds.id FROM public.shipping_pickup_day_schedules spds
      JOIN public.shipping_delivery_types sdt ON spds."deliveryTypeId" = sdt.id
      JOIN public.shipping_zones sz ON sdt."zoneId" = sz.id
      WHERE sz."storeId" = p_store_id
    );
    DELETE FROM public.shipping_pickup_day_schedules WHERE "deliveryTypeId" IN (
      SELECT sdt.id FROM public.shipping_delivery_types sdt
      JOIN public.shipping_zones sz ON sdt."zoneId" = sz.id
      WHERE sz."storeId" = p_store_id
    );
    DELETE FROM public.shipping_schedule_promises WHERE "deliveryTypeId" IN (
      SELECT sdt.id FROM public.shipping_delivery_types sdt
      JOIN public.shipping_zones sz ON sdt."zoneId" = sz.id
      WHERE sz."storeId" = p_store_id
    );
    DELETE FROM public.shipping_delivery_types WHERE "zoneId" IN (
      SELECT id FROM public.shipping_zones WHERE "storeId" = p_store_id
    );
    DELETE FROM public.shipping_zones WHERE "storeId" = p_store_id;

    DELETE FROM public.store_manual_payment_methods WHERE "storeId" = p_store_id;
    DELETE FROM public.store_payment_configs WHERE "storeId" = p_store_id;

    -- 8. Suscripciones, saldo y novedades
    DELETE FROM public.subscriptions WHERE "storeId" = p_store_id;
    DELETE FROM public.balance_transactions WHERE "storeId" = p_store_id;
    DELETE FROM public.news
    WHERE "storeId" = p_store_id
       OR (NOT v_is_owner_admin AND v_store_user_id IS NOT NULL AND "authorId" = v_store_user_id);

    -- 9. Eliminar la tienda raíz
    DELETE FROM public.stores WHERE id = p_store_id;

    -- 10. Eliminar usuario dueño si no es administrador ni tiene otras tiendas
    IF NOT v_is_owner_admin AND v_store_user_id IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.stores WHERE "userId" = v_store_user_id) THEN
        UPDATE public.balance_transactions SET "adminUserId" = NULL WHERE "adminUserId" = v_store_user_id;
        UPDATE public.admin_audit_logs SET "adminUserId" = NULL WHERE "adminUserId" = v_store_user_id;
        IF v_store_user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
          BEGIN
            DELETE FROM auth.users WHERE id = v_store_user_id::uuid;
          EXCEPTION WHEN OTHERS THEN
            NULL;
          END;
        END IF;
        DELETE FROM public.users WHERE id = v_store_user_id;
        IF v_store_user_email IS NOT NULL AND TRIM(v_store_user_email) <> '' THEN
          UPDATE public.balance_transactions
          SET "adminUserId" = NULL
          WHERE "adminUserId" IN (
            SELECT id FROM public.users WHERE LOWER(email) = LOWER(v_store_user_email) AND role = 'user'
          );
          UPDATE public.admin_audit_logs
          SET "adminUserId" = NULL
          WHERE "adminUserId" IN (
            SELECT id FROM public.users WHERE LOWER(email) = LOWER(v_store_user_email) AND role = 'user'
          );
          DELETE FROM public.feedbacks
          WHERE "userId" IN (
            SELECT u.id FROM public.users u
            WHERE LOWER(u.email) = LOWER(v_store_user_email)
              AND u.role = 'user'
              AND NOT EXISTS (SELECT 1 FROM public.stores s2 WHERE s2."userId" = u.id)
          );
          DELETE FROM public.news
          WHERE "authorId" IN (
            SELECT u.id FROM public.users u
            WHERE LOWER(u.email) = LOWER(v_store_user_email)
              AND u.role = 'user'
              AND NOT EXISTS (SELECT 1 FROM public.stores s2 WHERE s2."userId" = u.id)
          );
          BEGIN
            DELETE FROM auth.users
            WHERE id::text IN (
              SELECT u.id FROM public.users u
              WHERE LOWER(u.email) = LOWER(v_store_user_email)
                AND u.role = 'user'
                AND NOT EXISTS (SELECT 1 FROM public.stores s2 WHERE s2."userId" = u.id)
            );
          EXCEPTION WHEN OTHERS THEN
            NULL;
          END;
          DELETE FROM public.users u
          WHERE LOWER(u.email) = LOWER(v_store_user_email)
            AND u.role = 'user'
            AND NOT EXISTS (SELECT 1 FROM public.stores s2 WHERE s2."userId" = u.id);
          IF NOT EXISTS (SELECT 1 FROM public.users WHERE LOWER(email) = LOWER(v_store_user_email))
             AND NOT EXISTS (SELECT 1 FROM public.stores WHERE LOWER(email) = LOWER(v_store_user_email)) THEN
            BEGIN
              DELETE FROM auth.users WHERE LOWER(email) = LOWER(v_store_user_email);
            EXCEPTION WHEN OTHERS THEN
              NULL;
            END;
          END IF;
        END IF;
        v_user_deleted := TRUE;
      END IF;
    END IF;
  ELSE
    UPDATE public.stores
    SET "deletedAt" = NOW(),
        "isDisabled" = true,
        "disabledReason" = 'Eliminada por el administrador',
        "suspensionReason" = 'admin_deleted'::"StoreSuspensionReason",
        "updatedAt" = NOW()
    WHERE id = p_store_id;
  END IF;

  INSERT INTO public.admin_audit_logs (
    id, "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_admin_id,
    'ELIMINAR_EMPRESA'::"AdminAuditAction",
    'Store'::"AdminAuditTargetEntity",
    p_store_id,
    v_store_username,
    jsonb_build_object(
      'hardDelete', p_hard_delete,
      'cascade', true,
      'userDeleted', v_user_deleted,
      'userEmail', v_store_user_email,
      'deletedAt', NOW()
    ),
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true, 'userDeleted', v_user_deleted);
END;
$function$;

DROP TABLE IF EXISTS public.chatbot_payment_requests CASCADE;
