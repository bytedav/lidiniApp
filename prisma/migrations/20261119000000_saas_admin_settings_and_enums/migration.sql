-- Extend audit enums safely
ALTER TYPE "AdminAuditAction" ADD VALUE IF NOT EXISTS 'AJUSTAR_SALDO';
ALTER TYPE "AdminAuditAction" ADD VALUE IF NOT EXISTS 'MODIFICAR_SUSCRIPCION';
ALTER TYPE "AdminAuditAction" ADD VALUE IF NOT EXISTS 'EDITAR_NOTAS_EMPRESA';
ALTER TYPE "AdminAuditAction" ADD VALUE IF NOT EXISTS 'GESTIONAR_RUBRO';
ALTER TYPE "AdminAuditAction" ADD VALUE IF NOT EXISTS 'EDITAR_CONFIG_SAAS';
ALTER TYPE "AdminAuditAction" ADD VALUE IF NOT EXISTS 'GESTIONAR_ROL_ADMIN';

ALTER TYPE "AdminAuditTargetEntity" ADD VALUE IF NOT EXISTS 'Subscription';
ALTER TYPE "AdminAuditTargetEntity" ADD VALUE IF NOT EXISTS 'BusinessCategory';
ALTER TYPE "AdminAuditTargetEntity" ADD VALUE IF NOT EXISTS 'SaasSetting';

-- Create global SaaS settings singleton table
CREATE TABLE IF NOT EXISTS public.saas_settings (
  id TEXT NOT NULL DEFAULT 'default',
  "welcomeBonusPEN" DECIMAL(10, 2) NOT NULL DEFAULT 15.00,
  "yapeHolderName" TEXT NOT NULL DEFAULT 'Lidini Pagos S.A.C.',
  "yapePhone" TEXT NOT NULL DEFAULT '+51 987 654 321',
  "yapeEnabled" BOOLEAN NOT NULL DEFAULT true,
  "bankName" TEXT NOT NULL DEFAULT 'BCP',
  "bankAccountTitle" TEXT NOT NULL DEFAULT 'Lidini Soles Oficial (BCP)',
  "bankAccountNumber" TEXT NOT NULL DEFAULT '193-94827102-0-44',
  "bankCci" TEXT NOT NULL DEFAULT '0021930094827102044',
  "bankCurrencyLabel" TEXT NOT NULL DEFAULT 'Soles',
  "transferEnabled" BOOLEAN NOT NULL DEFAULT true,
  "rechargeTiers" JSONB NOT NULL DEFAULT '[{"amount":20,"bonus":0,"label":"Básico","isPopular":false},{"amount":50,"bonus":3,"label":"Popular","isPopular":true},{"amount":100,"bonus":10,"label":"Mejor Bono (+10%)","isPopular":false}]'::jsonb,
  "customTier50Bonus" DECIMAL(10, 2) NOT NULL DEFAULT 3.00,
  "customTier100Pct" DECIMAL(5, 2) NOT NULL DEFAULT 10.00,
  "supportWhatsapp" TEXT NOT NULL DEFAULT '',
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "saas_settings_pkey" PRIMARY KEY (id)
);

ALTER TABLE public.saas_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read saas settings" ON public.saas_settings;
CREATE POLICY "Public read saas settings"
  ON public.saas_settings
  FOR SELECT
  TO anon, authenticated
  USING (true);

GRANT SELECT ON public.saas_settings TO anon, authenticated;

INSERT INTO public.saas_settings (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

-- Update register_store to read dynamic welcomeBonusPEN from public.saas_settings
CREATE OR REPLACE FUNCTION public.register_store(
  p_username text,
  p_business_name text,
  p_category text DEFAULT 'General'::text,
  p_country text DEFAULT 'Perú'::text,
  p_whatsapp text DEFAULT ''::text,
  p_phone text DEFAULT ''::text
) RETURNS jsonb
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
