import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
dotenv.config();

const prisma = new PrismaClient();

async function main() {
  console.log('1. Updating column default on public.stores...');
  await prisma.$executeRawUnsafe(`ALTER TABLE public.stores ALTER COLUMN balance SET DEFAULT 15.00;`);
  console.log('✅ Column default updated to 15.00');

  console.log('2. Updating register_store function (5 args)...');
  await prisma.$executeRawUnsafe(`
CREATE OR REPLACE FUNCTION public.register_store(
  p_username text, 
  p_business_name text, 
  p_whatsapp_number text, 
  p_email text, 
  p_country text DEFAULT 'Perú'::text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $func5$
    DECLARE
      v_user_id TEXT := auth.uid()::text;
      v_store_id TEXT := gen_random_uuid()::TEXT;
      v_clean_username TEXT := LOWER(TRIM(p_username));
      v_bonus NUMERIC := 15.00;
      v_initial_limit INT := 25;
      v_initial_plan_id TEXT := 'plan_inicial';
    BEGIN
      IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Acceso denegado: Usuario no autenticado en Supabase Auth.';
      END IF;

      IF EXISTS (SELECT 1 FROM public.stores WHERE LOWER(username) = v_clean_username AND "deletedAt" IS NULL) THEN
        RETURN jsonb_build_object('success', false, 'error', 'El nombre de usuario/enlace ya se encuentra registrado por otra tienda.');
      END IF;

      PERFORM set_config('app.allow_balance_update', 'true', true);

      INSERT INTO public.stores (
        id, "userId", username, "businessName", "whatsappNumber", email, country,
        category, description, personal_phone, address, "highlightMessage", keywords,
        "hasBusinessHours", "businessHoursTimezone", "primaryColor", balance, "createdAt", "updatedAt"
      ) VALUES (
        v_store_id, v_user_id, v_clean_username, TRIM(p_business_name), TRIM(p_whatsapp_number),
        LOWER(TRIM(p_email)), COALESCE(NULLIF(TRIM(p_country), ''), 'Perú'),
        '', '', '', '', '', '', false, 'America/Lima', '#1e5144', v_bonus, NOW(), NOW()
      );

      INSERT INTO public.subscriptions (
        id, "storeId", "planName", "billingCycle", "planExpiryDate", "planIsActive", "planConfigId", "productLimit", "createdAt", "updatedAt"
      ) VALUES (
        'sub_' || v_store_id, v_store_id, 'PRUEBA_GRATUITA'::"PlanName", 'trimestral'::"BillingCycle",
        (NOW() + INTERVAL '15 days')::TIMESTAMP(3), true, v_initial_plan_id, v_initial_limit, NOW(), NOW()
      );

      INSERT INTO public.balance_transactions (
        id, "storeId", type, title, amount, status, "approvedAt", "createdAt"
      ) VALUES (
        'TX-BONO-' || FLOOR(100000 + RANDOM() * 900000)::TEXT,
        v_store_id, 'recarga_manual_admin'::"BalanceTransactionType", 'Bono promocional de bienvenida',
        v_bonus, 'completado'::"BalanceTransactionStatus", NOW()::text, NOW()
      );

      INSERT INTO public.categories (id, "storeId", name, "sortOrder")
      VALUES (gen_random_uuid()::TEXT, v_store_id, 'General', 0);

      RETURN jsonb_build_object(
        'success', true,
        'storeId', v_store_id,
        'username', v_clean_username,
        'balance', v_bonus,
        'productLimit', v_initial_limit
      );
    END;
$func5$;
  `);
  console.log('✅ Overload 1 updated');

  console.log('3. Updating register_store function (6 args)...');
  await prisma.$executeRawUnsafe(`
CREATE OR REPLACE FUNCTION public.register_store(
  p_username text, 
  p_business_name text, 
  p_category text DEFAULT 'General'::text, 
  p_country text DEFAULT 'Perú'::text, 
  p_whatsapp text DEFAULT ''::text, 
  p_phone text DEFAULT ''::text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $func6$
    DECLARE
      v_user_id TEXT := auth.uid()::text;
      v_user_email TEXT;
      v_clean_username TEXT := LOWER(TRIM(p_username));
      v_clean_business TEXT := TRIM(p_business_name);
      v_store_id TEXT := gen_random_uuid()::text;
      v_bonus NUMERIC := 15.00;
    BEGIN
      IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Acceso denegado: Se requiere autenticación para crear una tienda.';
      END IF;

      IF LENGTH(v_clean_username) < 3 THEN
        RAISE EXCEPTION 'El enlace de la tienda debe tener al menos 3 caracteres.';
      END IF;

      IF EXISTS (SELECT 1 FROM public.stores WHERE LOWER(username) = v_clean_username) THEN
        RAISE EXCEPTION 'El enlace "%" ya se encuentra registrado. Elige otro por favor.', v_clean_username;
      END IF;

      SELECT email INTO v_user_email FROM auth.users WHERE id = auth.uid();
      IF v_user_email IS NULL THEN
        SELECT email INTO v_user_email FROM public.users WHERE id = v_user_id;
      END IF;

      INSERT INTO public.users (id, email, role, "isActive", "createdAt", "updatedAt")
      VALUES (v_user_id, LOWER(COALESCE(v_user_email, '')), 'user', true, NOW(), NOW())
      ON CONFLICT (id) DO NOTHING;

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

      INSERT INTO public.subscriptions (
        id, "storeId", "planName", "billingCycle", "planExpiryDate", "planIsActive", "createdAt", "updatedAt"
      ) VALUES (
        'sub_' || v_store_id, v_store_id, 'PRUEBA_GRATUITA'::"PlanName", 'trimestral'::"BillingCycle",
        (NOW() + INTERVAL '15 days')::TIMESTAMP(3), true, NOW(), NOW()
      );

      INSERT INTO public.balance_transactions (
        id, "storeId", type, title, amount, status, "adminNotes", "createdAt"
      ) VALUES (
        'tx_bono_' || SUBSTRING(v_store_id FROM 1 FOR 8),
        v_store_id,
        'recarga_manual_admin'::"BalanceTransactionType",
        'Bono promocional de bienvenida',
        v_bonus,
        'completado'::"BalanceTransactionStatus",
        'Acreditación automática por registro de tienda en plataforma.',
        NOW()
      );

      IF p_category IS NOT NULL AND TRIM(p_category) <> '' THEN
        INSERT INTO public.categories (id, "storeId", name, "sortOrder", "createdAt", "updatedAt")
        VALUES (gen_random_uuid()::text, v_store_id, TRIM(p_category), 0, NOW(), NOW());
      END IF;

      RETURN jsonb_build_object(
        'success', true,
        'username', v_clean_username,
        'storeId', v_store_id,
        'initialBalance', v_bonus
      );
    END;
$func6$;
  `);
  console.log('✅ Overload 2 updated');

  console.log('4. Granting execute on functions...');
  await prisma.$executeRawUnsafe(`GRANT EXECUTE ON FUNCTION public.register_store(text, text, text, text, text) TO authenticated, service_role;`);
  await prisma.$executeRawUnsafe(`GRANT EXECUTE ON FUNCTION public.register_store(text, text, text, text, text, text) TO authenticated, service_role;`);

  console.log('5. Updating kaelos test store balance and transaction...');
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL app.allow_balance_update = 'true';`);
    await tx.$executeRawUnsafe(`UPDATE public.stores SET balance = 15.00 WHERE username = 'kaelos';`);
    await tx.$executeRawUnsafe(`
      UPDATE public.balance_transactions 
      SET amount = 15.00, "bonusAmount" = NULL 
      WHERE "storeId" IN (SELECT id FROM public.stores WHERE username = 'kaelos');
    `);
  });
  console.log('✅ kaelos updated to 15.00');

  console.log('🎉 Migration script completed successfully!');
}

main().catch(console.error).finally(() => prisma.$disconnect());
