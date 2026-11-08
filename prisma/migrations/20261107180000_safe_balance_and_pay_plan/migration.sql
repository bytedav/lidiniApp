-- =========================================================================
-- MIGRATION: 20261107180000_safe_balance_and_pay_plan
-- 1. Trigger estricto anti-manipulación de saldo sin current_user/pg_has_role
-- 2. pay_plan_with_balance seguro con cálculo de precio desde tabla plans
-- 3. register_store RPC atómico con bono de bienvenida en el servidor
-- =========================================================================

-- 1. Trigger estricto anti-manipulación de saldo
CREATE OR REPLACE FUNCTION public.prevent_direct_store_balance_update()
RETURNS TRIGGER AS $$
BEGIN
  -- A. En INSERT: Si se intenta insertar un saldo distinto de 0 sin autorización, forzar a 0
  IF TG_OP = 'INSERT' THEN
    IF NEW.balance IS NOT NULL AND NEW.balance <> 0 THEN
      IF current_setting('app.allow_balance_update', true) IS DISTINCT FROM 'true' THEN
        NEW.balance := 0.00;
      END IF;
    ELSE
      NEW.balance := 0.00;
    END IF;
    RETURN NEW;
  END IF;

  -- B. En UPDATE: Bloquear absolutamente cualquier modificación de balance salvo que el flag transaccional esté activo
  IF TG_OP = 'UPDATE' THEN
    IF NEW.balance IS DISTINCT FROM OLD.balance THEN
      IF current_setting('app.allow_balance_update', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'Acción denegada: Modificación directa de saldo no autorizada. Utilice los procedimientos autorizados del servidor.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_direct_store_balance_update ON public.stores;
CREATE TRIGGER trg_prevent_direct_store_balance_update
  BEFORE INSERT OR UPDATE OF balance ON public.stores
  FOR EACH ROW EXECUTE FUNCTION public.prevent_direct_store_balance_update();

-- 2. Función segura pay_plan_with_balance
DROP FUNCTION IF EXISTS public.pay_plan_with_balance(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMP WITH TIME ZONE);
DROP FUNCTION IF EXISTS public.pay_plan_with_balance(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TIMESTAMP WITH TIME ZONE);
DROP FUNCTION IF EXISTS public.pay_plan_with_balance(TEXT, DECIMAL, TEXT, TEXT, TEXT, TEXT, TIMESTAMP WITH TIME ZONE);

CREATE OR REPLACE FUNCTION public.pay_plan_with_balance(
  p_username TEXT,
  p_amount NUMERIC,
  p_tx_id TEXT,
  p_tx_title TEXT,
  p_plan_name TEXT,
  p_billing_cycle TEXT,
  p_expiry_date TIMESTAMP WITH TIME ZONE DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_caller_id TEXT := auth.uid()::text;
  v_store RECORD;
  v_plan RECORD;
  v_expected_price NUMERIC;
  v_new_balance NUMERIC;
  v_cycle_lower TEXT := LOWER(TRIM(p_billing_cycle));
  v_plan_key TEXT;
  v_expiry_timestamp TIMESTAMP(3);
  v_tx_id TEXT := COALESCE(NULLIF(p_tx_id, ''), 'TX-' || FLOOR(100000 + RANDOM() * 900000)::TEXT);
BEGIN
  -- Exigir usuario autenticado
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Acceso denegado: Se requiere autenticación válida.';
  END IF;

  -- Validar tienda y propiedad
  SELECT id, "userId", balance, username INTO v_store
  FROM public.stores
  WHERE LOWER(username) = LOWER(TRIM(p_username))
    AND "deletedAt" IS NULL;

  IF v_store.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Tienda no encontrada.');
  END IF;

  IF v_store."userId" IS DISTINCT FROM v_caller_id AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: No tienes permisos para administrar esta tienda.';
  END IF;

  -- Mapear clave del plan
  IF LOWER(p_plan_name) LIKE '%comercial%' THEN
    v_plan_key := 'comercial';
  ELSIF LOWER(p_plan_name) LIKE '%premium%' THEN
    v_plan_key := 'premium';
  ELSE
    v_plan_key := 'inicial';
  END IF;

  -- Obtener tarifa oficial desde public.plans
  SELECT * INTO v_plan FROM public.plans WHERE LOWER("planKey") = v_plan_key;
  IF v_plan.id IS NULL THEN
    -- Si no existe en plans, buscar por nombre o usar valores de respaldo oficiales
    SELECT * INTO v_plan FROM public.plans LIMIT 1;
  END IF;

  -- Calcular precio oficial según ciclo
  IF v_cycle_lower = 'anual' THEN
    v_expected_price := ROUND(COALESCE(v_plan."anualTotalPricePEN", 270.00), 2);
  ELSIF v_cycle_lower = 'trimestral' THEN
    v_expected_price := ROUND(COALESCE(v_plan."trimestralTotalPricePEN", 76.50), 2);
  ELSE
    v_expected_price := ROUND(COALESCE(v_plan."monthlyRatePEN", 30.00), 2);
  END IF;

  -- Validar que el monto cobrado coincide con la tarifa real
  IF ROUND(p_amount, 2) < v_expected_price THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'El monto especificado (' || p_amount || ') es inferior a la tarifa oficial requerida (' || v_expected_price || ').'
    );
  END IF;

  -- Validar saldo suficiente
  IF v_store.balance < v_expected_price THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Saldo insuficiente. Se requieren S/ ' || v_expected_price || ' y tu saldo actual es S/ ' || v_store.balance
    );
  END IF;

  -- Calcular vencimiento si no viene dado
  IF p_expiry_date IS NOT NULL THEN
    v_expiry_timestamp := p_expiry_date::TIMESTAMP(3);
  ELSE
    IF v_cycle_lower = 'anual' THEN
      v_expiry_timestamp := (NOW() + INTERVAL '1 year')::TIMESTAMP(3);
    ELSIF v_cycle_lower = 'trimestral' THEN
      v_expiry_timestamp := (NOW() + INTERVAL '3 months')::TIMESTAMP(3);
    ELSE
      v_expiry_timestamp := (NOW() + INTERVAL '1 month')::TIMESTAMP(3);
    END IF;
  END IF;

  -- Activar flag en la transacción para permitir débito de saldo
  PERFORM set_config('app.allow_balance_update', 'true', true);

  -- Débito atómico garantizando saldo no negativo
  UPDATE public.stores
  SET balance = balance - v_expected_price,
      "updatedAt" = NOW()
  WHERE id = v_store.id AND balance >= v_expected_price
  RETURNING balance INTO v_new_balance;

  IF v_new_balance IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No se pudo debitar el saldo. Saldo insuficiente.');
  END IF;

  -- Registrar transacción contable de egreso
  INSERT INTO public.balance_transactions (
    id,
    "storeId",
    type,
    title,
    amount,
    "totalCredit",
    date,
    status,
    "adminNotes",
    "createdAt"
  ) VALUES (
    v_tx_id,
    v_store.id,
    'pago_plan'::"BalanceTransactionType",
    COALESCE(NULLIF(p_tx_title, ''), 'Pago de Plan ' || v_plan_key),
    v_expected_price,
    -v_expected_price,
    NOW(),
    'completado'::"BalanceTransactionStatus",
    'Pago debitado automáticamente de saldo. Vence: ' || v_expiry_timestamp::TEXT,
    NOW()
  );

  -- Actualizar o crear registro en subscriptions
  INSERT INTO public.subscriptions (
    id,
    "storeId",
    "planName",
    "billingCycle",
    "planExpiryDate",
    "planIsActive",
    "createdAt",
    "updatedAt"
  ) VALUES (
    'sub_' || v_store.id,
    v_store.id,
    CASE 
      WHEN v_plan_key = 'premium' THEN 'PLAN_PREMIUM'::"PlanName"
      WHEN v_plan_key = 'comercial' THEN 'PLAN_COMERCIAL'::"PlanName"
      ELSE 'PLAN_INICIAL'::"PlanName"
    END,
    CASE 
      WHEN v_cycle_lower = 'anual' THEN 'anual'::"BillingCycle"
      WHEN v_cycle_lower = 'mensual' THEN 'mensual'::"BillingCycle"
      ELSE 'trimestral'::"BillingCycle"
    END,
    v_expiry_timestamp,
    true,
    NOW(),
    NOW()
  )
  ON CONFLICT ("storeId") DO UPDATE
  SET "planName" = EXCLUDED."planName",
      "billingCycle" = EXCLUDED."billingCycle",
      "planExpiryDate" = EXCLUDED."planExpiryDate",
      "planIsActive" = true,
      "updatedAt" = NOW();

  RETURN jsonb_build_object(
    'success', true,
    'newBalance', v_new_balance,
    'txId', v_tx_id,
    'expiryDate', v_expiry_timestamp
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.pay_plan_with_balance(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TIMESTAMP WITH TIME ZONE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pay_plan_with_balance(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TIMESTAMP WITH TIME ZONE) TO authenticated, service_role;

-- 3. Función RPC atómica register_store
DROP FUNCTION IF EXISTS public.register_store(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);
CREATE OR REPLACE FUNCTION public.register_store(
  p_username TEXT,
  p_business_name TEXT,
  p_category TEXT DEFAULT 'General',
  p_country TEXT DEFAULT 'Perú',
  p_whatsapp TEXT DEFAULT '',
  p_phone TEXT DEFAULT ''
) RETURNS JSONB AS $$
DECLARE
  v_user_id TEXT := auth.uid()::text;
  v_user_email TEXT;
  v_clean_username TEXT := LOWER(TRIM(p_username));
  v_clean_business TEXT := TRIM(p_business_name);
  v_store_id TEXT := gen_random_uuid()::text;
  v_bonus NUMERIC := 29.60;
  v_settings_bonus JSONB;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Acceso denegado: Se requiere autenticación para crear una tienda.';
  END IF;

  IF LENGTH(v_clean_username) < 3 THEN
    RAISE EXCEPTION 'El enlace de la tienda debe tener al menos 3 caracteres.';
  END IF;

  -- Validar unicidad del enlace de la tienda
  IF EXISTS (SELECT 1 FROM public.stores WHERE LOWER(username) = v_clean_username) THEN
    RAISE EXCEPTION 'El enlace "%" ya se encuentra registrado. Elige otro por favor.', v_clean_username;
  END IF;

  -- Obtener email del usuario autenticado
  SELECT email INTO v_user_email FROM auth.users WHERE id = auth.uid();
  IF v_user_email IS NULL THEN
    SELECT email INTO v_user_email FROM public.users WHERE id = v_user_id;
  END IF;

  -- Consultar bono configurable si existe en platform_settings
  SELECT value->>'welcome_bonus' INTO v_settings_bonus 
  FROM public.platform_settings 
  WHERE key = 'platform_defaults';

  IF v_settings_bonus IS NOT NULL AND (v_settings_bonus::text)::numeric > 0 THEN
    v_bonus := (v_settings_bonus::text)::numeric;
  END IF;

  -- Asegurar usuario en public.users
  INSERT INTO public.users (id, email, role, "isActive", "createdAt", "updatedAt")
  VALUES (v_user_id, LOWER(COALESCE(v_user_email, '')), 'user', true, NOW(), NOW())
  ON CONFLICT (id) DO NOTHING;

  -- Habilitar actualización de balance
  PERFORM set_config('app.allow_balance_update', 'true', true);

  -- Crear tienda con balance inicial
  INSERT INTO public.stores (
    id,
    "userId",
    username,
    "businessName",
    description,
    category,
    keywords,
    country,
    "whatsappNumber",
    "isWhatsappVerified",
    "personalPhone",
    "isPersonalPhoneVerified",
    email,
    address,
    "highlightMessage",
    "isDisabled",
    "hasBusinessHours",
    "businessHoursTimezone",
    "primaryColor",
    balance,
    "createdAt",
    "updatedAt"
  ) VALUES (
    v_store_id,
    v_user_id,
    v_clean_username,
    v_clean_business,
    'Bienvenido a ' || v_clean_business || '. Explora nuestro catálogo y haz pedidos por WhatsApp.',
    COALESCE(NULLIF(p_category, ''), 'General'),
    COALESCE(NULLIF(p_category, ''), 'General'),
    COALESCE(NULLIF(p_country, ''), 'Perú'),
    COALESCE(p_whatsapp, ''),
    true,
    COALESCE(p_phone, ''),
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

  -- Crear suscripción de prueba gratuita
  INSERT INTO public.subscriptions (
    id,
    "storeId",
    "planName",
    "billingCycle",
    "planExpiryDate",
    "planIsActive",
    "createdAt",
    "updatedAt"
  ) VALUES (
    'sub_' || v_store_id,
    v_store_id,
    'PRUEBA_GRATUITA'::"PlanName",
    'trimestral'::"BillingCycle",
    (NOW() + INTERVAL '15 days')::TIMESTAMP(3),
    true,
    NOW(),
    NOW()
  );

  -- Registrar transacción contable del bono
  INSERT INTO public.balance_transactions (
    id,
    "storeId",
    type,
    title,
    amount,
    "totalCredit",
    date,
    status,
    "adminNotes",
    "createdAt"
  ) VALUES (
    'tx_bono_' || SUBSTRING(v_store_id FROM 1 FOR 8),
    v_store_id,
    'recarga_manual_admin'::"BalanceTransactionType",
    'Bono promocional de bienvenida',
    v_bonus,
    v_bonus,
    NOW(),
    'completado'::"BalanceTransactionStatus",
    'Acreditación automática por registro de tienda en plataforma.',
    NOW()
  );

  -- Crear categoría inicial si fue provista
  IF p_category IS NOT NULL AND TRIM(p_category) <> '' THEN
    INSERT INTO public.categories (
      id,
      "storeId",
      name,
      "sortOrder",
      "createdAt",
      "updatedAt"
    ) VALUES (
      gen_random_uuid()::text,
      v_store_id,
      TRIM(p_category),
      0,
      NOW(),
      NOW()
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'username', v_clean_username,
    'storeId', v_store_id,
    'initialBalance', v_bonus
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.register_store(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_store(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;
