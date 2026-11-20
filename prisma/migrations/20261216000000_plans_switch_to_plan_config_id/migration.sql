-- Ítem 3 (Fase A: Expandir + Rellenar + Cambiar RPCs/Triggers a planConfigId / plans.planKey)

-- 1. Asegurar que toda fila en subscriptions tiene un planConfigId válido
UPDATE public.subscriptions s
SET "planConfigId" = p.id
FROM public.plans p
WHERE (s."planConfigId" IS NULL OR NOT EXISTS (SELECT 1 FROM public.plans p2 WHERE p2.id = s."planConfigId"))
  AND LOWER(p."planKey") = LOWER(REPLACE(COALESCE(s."planName"::text, 'PLAN_GRATUITO'), 'PLAN_', ''));

-- 2. Expandir balance_transactions con FK planConfigId hacia plans(id)
ALTER TABLE public.balance_transactions
  ADD COLUMN IF NOT EXISTS "planConfigId" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'balance_transactions_planConfigId_fkey'
  ) THEN
    ALTER TABLE public.balance_transactions
      ADD CONSTRAINT "balance_transactions_planConfigId_fkey"
      FOREIGN KEY ("planConfigId") REFERENCES public.plans(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "balance_transactions_planConfigId_idx"
  ON public.balance_transactions("planConfigId");

-- 3. Rellenar balance_transactions."planConfigId" desde "planName"
UPDATE public.balance_transactions bt
SET "planConfigId" = p.id
FROM public.plans p
WHERE bt."planConfigId" IS NULL
  AND bt."planName" IS NOT NULL
  AND LOWER(p."planKey") = LOWER(REPLACE(TRIM(bt."planName"), 'PLAN_', ''));

-- 4. Actualizar las 6 funciones/triggers SQL para usar planConfigId + plans.planKey exclusivamente

CREATE OR REPLACE FUNCTION public.admin_update_plan(p_plan_id text, p_plan_data jsonb, p_user_agent text DEFAULT NULL::text)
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
  SET "billingCycle" = 'mensual'::"BillingCycle",
      "planExpiryDate" = NULL,
      "planIsActive" = true,
      "isCancelled" = false,
      "planConfigId" = COALESCE(v_free_plan.id, 'plan_gratuito')
  WHERE "storeId" = p_store_id;

  IF NOT FOUND THEN
    INSERT INTO public.subscriptions (
      id, "storeId", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "planConfigId"
    ) VALUES (
      'sub_' || p_store_id, p_store_id, 'mensual'::"BillingCycle", NULL, true, false, COALESCE(v_free_plan.id, 'plan_gratuito')
    );
  END IF;

  PERFORM public.sync_store_product_limits(p_store_id);

  RETURN jsonb_build_object(
    'success', true,
    'storeId', p_store_id,
    'planName', 'PLAN_GRATUITO',
    'planKey', 'gratuito',
    'planConfigId', COALESCE(v_free_plan.id, 'plan_gratuito'),
    'planConfigName', COALESCE(v_free_plan.name, 'PLAN GRATUITO'),
    'productLimit', v_free_limit
  );
END;
$function$;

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

  SELECT s."planIsActive", s."isCancelled", s."planConfigId", p."planKey", p."productLimit", p.name AS "planTitle"
  INTO v_sub
  FROM public.subscriptions s
  LEFT JOIN public.plans p ON p.id = s."planConfigId"
  WHERE s."storeId" = NEW."storeId"
  LIMIT 1;

  IF NOT FOUND
     OR v_sub."isCancelled" = true
     OR v_sub."planIsActive" = false
     OR LOWER(COALESCE(v_sub."planKey", 'gratuito')) = 'gratuito' THEN
    v_plan_key := 'gratuito';
  ELSE
    v_plan_key := LOWER(v_sub."planKey");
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
    v_plan_name := COALESCE(v_sub."planTitle", 'PLAN GRATUITO');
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
  SELECT s."planIsActive", s."isCancelled", s."planConfigId", p."planKey"
  INTO v_sub
  FROM public.subscriptions s
  LEFT JOIN public.plans p ON p.id = s."planConfigId"
  WHERE s."storeId" = p_store_id
  LIMIT 1;

  IF NOT FOUND
     OR v_sub."isCancelled" = true
     OR v_sub."planIsActive" = false
     OR LOWER(COALESCE(v_sub."planKey", 'gratuito')) = 'gratuito' THEN
    v_plan_key := 'gratuito';
  ELSE
    v_plan_key := LOWER(v_sub."planKey");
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
    SET "isArchived" = false, "updatedAt" = NOW()
    WHERE "storeId" = p_store_id AND "isArchived" = true;
    RETURN jsonb_build_object('success', true, 'planKey', v_plan_key, 'limit', NULL, 'archivedCount', 0);
  END IF;

  WITH ranked AS (
    SELECT id,
           ROW_NUMBER() OVER (
             ORDER BY "sortOrder" ASC, "createdAt" ASC, id ASC
           ) AS rn
    FROM public.products
    WHERE "storeId" = p_store_id
  )
  UPDATE public.products p
  SET "isArchived" = (r.rn > v_limit),
      "updatedAt" = NOW()
  FROM ranked r
  WHERE p.id = r.id
    AND p."isArchived" IS DISTINCT FROM (r.rn > v_limit);

  SELECT COUNT(*) INTO v_archived_count
  FROM public.products
  WHERE "storeId" = p_store_id AND "isArchived" = true;

  RETURN jsonb_build_object(
    'success', true,
    'planKey', v_plan_key,
    'limit', v_limit,
    'totalProducts', v_total_prods,
    'archivedCount', v_archived_count
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.pay_plan_with_balance(p_username text, p_amount numeric, p_tx_id text DEFAULT NULL::text, p_tx_title text DEFAULT NULL::text, p_plan_name text DEFAULT 'PLAN_INICIAL'::text, p_billing_cycle text DEFAULT 'mensual'::text, p_expiry_date timestamp with time zone DEFAULT NULL::timestamp with time zone)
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
  v_enum_cycle "BillingCycle";
  v_cycle_lower TEXT;
  v_plan_key TEXT;
  v_product_limit INT;
  v_official_price NUMERIC;
  v_compat_plan_name TEXT;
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
    v_plan_key := 'premium';
  ELSIF LOWER(p_plan_name) LIKE '%comercial%' THEN
    v_plan_key := 'comercial';
  ELSIF LOWER(p_plan_name) LIKE '%inicial%' THEN
    v_plan_key := 'inicial';
  ELSE
    v_plan_key := 'gratuito';
  END IF;

  v_compat_plan_name := 'PLAN_' || UPPER(v_plan_key);

  v_cycle_lower := LOWER(TRIM(COALESCE(p_billing_cycle, 'mensual')));
  IF v_cycle_lower = 'anual' THEN
    v_enum_cycle := 'anual'::"BillingCycle";
  ELSIF v_cycle_lower = 'trimestral' THEN
    v_enum_cycle := 'trimestral'::"BillingCycle";
  ELSE
    v_enum_cycle := 'mensual'::"BillingCycle";
  END IF;

  SELECT id, "productLimit", "monthlyRatePEN", "trimestralTotalPricePEN", "anualTotalPricePEN", name
  INTO v_plan_record
  FROM public.plans
  WHERE LOWER("planKey") = v_plan_key OR id = p_plan_name
  LIMIT 1;

  IF v_plan_record.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Plan no encontrado en la base de datos.');
  END IF;

  v_plan_id := v_plan_record.id;
  v_product_limit := v_plan_record."productLimit";

  v_official_price := CASE
    WHEN v_plan_key = 'gratuito' THEN 0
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

  IF v_plan_key = 'gratuito' THEN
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
    id, "storeId", type, title, amount, status, "planConfigId", "approvedAt", "createdAt"
  ) VALUES (
    v_tx_id,
    v_store.id,
    'pago_plan'::"BalanceTransactionType",
    COALESCE(NULLIF(p_tx_title, ''), 'Pago ' || COALESCE(v_plan_record.name, v_compat_plan_name) || ' (Saldo)'),
    -p_amount,
    'completado'::"BalanceTransactionStatus",
    v_plan_id,
    NOW()::TEXT,
    NOW()
  );

  INSERT INTO public.subscriptions (
    id, "storeId", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "planConfigId"
  ) VALUES (
    'sub_' || v_store.id,
    v_store.id,
    v_enum_cycle,
    v_expiry_timestamp::TEXT,
    true,
    false,
    v_plan_id
  )
  ON CONFLICT ("storeId") DO UPDATE
  SET "billingCycle" = EXCLUDED."billingCycle",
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
    'planName', v_compat_plan_name,
    'planKey', v_plan_key,
    'planConfigId', v_plan_id,
    'productLimit', v_product_limit
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.register_store(p_username text, p_business_name text, p_category text DEFAULT 'General'::text, p_country text DEFAULT 'Perú'::text, p_whatsapp text DEFAULT ''::text, p_phone text DEFAULT ''::text)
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
      NOW()::text,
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
