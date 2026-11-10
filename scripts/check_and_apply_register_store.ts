import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
dotenv.config();

const prisma = new PrismaClient();

async function main() {
  console.log('Checking register_store in Postgres...');
  const res: any = await prisma.$queryRaw`
    SELECT routine_name 
    FROM information_schema.routines 
    WHERE routine_schema = 'public' AND routine_name = 'register_store'
  `;
  
  if (res.length > 0) {
    console.log('✅ register_store already exists!');
  } else {
    console.log('Creating register_store RPC function...');
    const registerStoreSql = `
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
  v_bonus NUMERIC := 15.00;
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

  -- Crear suscripción inicial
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
`;
    await prisma.$executeRawUnsafe(registerStoreSql);
    await prisma.$executeRawUnsafe(`GRANT EXECUTE ON FUNCTION public.register_store TO authenticated;`);
    console.log('✅ register_store created and granted to authenticated!');
  }

  // Also verify all functions in information_schema.routines
  const allRoutines: any = await prisma.$queryRaw`
    SELECT routine_name 
    FROM information_schema.routines 
    WHERE routine_schema = 'public'
    ORDER BY routine_name
  `;
  console.log('Available public functions:', allRoutines.map((r: any) => r.routine_name));
}

main().catch(console.error).finally(() => prisma.$disconnect());
