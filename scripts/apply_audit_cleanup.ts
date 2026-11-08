import dotenv from 'dotenv';
dotenv.config();

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('🚀 INICIANDO APLICACIÓN DE LIMPIEZA DE SCHEMA AUDITADO...\n');

  // 1. Actualizar protect_user_auth_fields
  console.log('1. Actualizando trigger function protect_user_auth_fields()...');
  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION public.protect_user_auth_fields()
    RETURNS TRIGGER AS $$
    BEGIN
      IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
        IF NEW.email IS DISTINCT FROM OLD.email THEN
          RAISE EXCEPTION 'El correo se cambia desde la autenticación, no desde la tabla de usuarios.';
        END IF;
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
  `);

  // 2. Actualizar handle_new_user
  console.log('2. Actualizando trigger function handle_new_user()...');
  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION public.handle_new_user()
    RETURNS TRIGGER AS $$
    BEGIN
      INSERT INTO public.users (id, email, role, "isActive", "createdAt", "updatedAt")
      VALUES (NEW.id::text, LOWER(NEW.email), 'user', true, NOW(), NOW())
      ON CONFLICT (id) DO UPDATE
        SET email = EXCLUDED.email,
            "updatedAt" = NOW();
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
  `);

  // 3. Actualizar handle_auth_user_updated
  console.log('3. Actualizando trigger function handle_auth_user_updated()...');
  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION public.handle_auth_user_updated()
    RETURNS TRIGGER AS $$
    BEGIN
      UPDATE public.users u
         SET email          = LOWER(NEW.email),
             "lastLoginAt"  = COALESCE(NEW.last_sign_in_at, u."lastLoginAt"),
             "updatedAt"    = NOW()
       WHERE u.id = NEW.id::text
         AND (   u.email          IS DISTINCT FROM LOWER(NEW.email)
              OR u."lastLoginAt"  IS DISTINCT FROM COALESCE(NEW.last_sign_in_at, u."lastLoginAt"));

      IF LOWER(NEW.email) IS DISTINCT FROM LOWER(OLD.email) THEN
        UPDATE public.stores s
           SET email = LOWER(NEW.email),
               "updatedAt" = NOW()
         WHERE s."userId"::text = NEW.id::text
           AND LOWER(s.email) = LOWER(OLD.email);
      END IF;

      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
  `);

  // 4. Actualizar protect_store_admin_fields (remover planConfigId)
  console.log('4. Actualizando trigger function protect_store_admin_fields()...');
  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION public.protect_store_admin_fields()
    RETURNS TRIGGER AS $$
    BEGIN
      IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
        IF NEW."isDisabled" IS DISTINCT FROM OLD."isDisabled"
           OR NEW."disabledReason" IS DISTINCT FROM OLD."disabledReason"
           OR NEW."adminNotes" IS DISTINCT FROM OLD."adminNotes"
           OR NEW."deletedAt" IS DISTINCT FROM OLD."deletedAt"
           OR NEW."userId" IS DISTINCT FROM OLD."userId" THEN
          RAISE EXCEPTION 'Acción denegada: estos campos solo los gestiona un administrador.';
        END IF;
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
  `);

  // 5. Actualizar admin_add_balance (remover totalCredit de INSERT)
  console.log('5. Actualizando RPC admin_add_balance()...');
  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION public.admin_add_balance(
      p_store_id text,
      p_amount numeric,
      p_bonus numeric DEFAULT 0,
      p_reason text DEFAULT ''::text,
      p_user_agent text DEFAULT NULL::text
    ) RETURNS jsonb AS $$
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
        NOW()::text,
        'completado'::"BalanceTransactionStatus",
        p_reason,
        v_admin_id,
        NOW()::text,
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
  `);

  // 6. Actualizar admin_review_recharge (calcular crédito sin depender de columna totalCredit)
  console.log('6. Actualizando RPC admin_review_recharge()...');
  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION public.admin_review_recharge(
      p_tx_id text,
      p_approve boolean,
      p_notes text DEFAULT ''::text,
      p_user_agent text DEFAULT NULL::text,
      p_badge text DEFAULT 'AVISO'::text
    ) RETURNS jsonb AS $$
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
            END || ' fue rechazado.' || E'\\n\\n' ||
            'Motivo / Observación: ' || v_clean_notes || E'\\n\\n' ||
            'Por favor verifica los datos o sube un nuevo comprobante legible desde la sección de Saldo.';
        ELSE
          v_news_desc := 'Tu comprobante de recarga por S/ ' || TO_CHAR(v_tx.amount, 'FM999990.00') || 
            CASE WHEN v_tx."operationCode" IS NOT NULL AND v_tx."operationCode" <> '' 
              THEN ' (Operación: ' || v_tx."operationCode" || ')' 
              ELSE '' 
            END || ' fue rechazado por el administrador.' || E'\\n\\n' ||
            'Por favor verifica tus datos o envía un nuevo comprobante legible desde la sección de Saldo.';
        END IF;

        INSERT INTO public.news (
          id, badge, "dateStr", title, description, "targetAudience", "isPublished", "authorId", "storeId", "createdAt", "updatedAt"
        ) VALUES (
          v_news_id, v_badge, TO_CHAR(NOW(), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          v_news_title, v_news_desc, 'todos'::"NewsTargetAudience", TRUE, v_admin_id, v_tx."storeId", NOW(), NOW()
        );
      END IF;

      UPDATE public.balance_transactions
      SET status = v_new_status,
          "approvedAt" = CASE WHEN p_approve THEN NOW()::text ELSE NULL END,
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
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
  `);

  // 7. Actualizar pay_plan_with_balance (remover totalCredit de INSERT)
  console.log('7. Actualizando RPC pay_plan_with_balance()...');
  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION public.pay_plan_with_balance(
      p_username text,
      p_amount numeric,
      p_tx_id text DEFAULT NULL::text,
      p_tx_title text DEFAULT NULL::text,
      p_plan_name text DEFAULT 'PLAN_INICIAL'::text,
      p_billing_cycle text DEFAULT 'mensual'::text,
      p_expiry_date timestamp with time zone DEFAULT NULL::timestamp with time zone
    ) RETURNS jsonb AS $$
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
        v_product_limit := NULL;
      ELSIF LOWER(p_plan_name) LIKE '%comercial%' THEN
        v_enum_plan := 'PLAN_COMERCIAL'::"PlanName";
        v_plan_key := 'comercial';
        v_product_limit := 50;
      ELSIF LOWER(p_plan_name) LIKE '%inicial%' THEN
        v_enum_plan := 'PLAN_INICIAL'::"PlanName";
        v_plan_key := 'inicial';
        v_product_limit := 25;
      ELSE
        v_enum_plan := 'PRUEBA_GRATUITA'::"PlanName";
        v_plan_key := 'gratuito';
        v_product_limit := 15;
      END IF;

      SELECT id, "productLimit" INTO v_plan_record
      FROM public.plans
      WHERE LOWER("planKey") = v_plan_key
      LIMIT 1;

      IF v_plan_record.id IS NOT NULL THEN
        v_plan_id := v_plan_record.id;
        IF v_plan_record."productLimit" IS NOT NULL THEN
          v_product_limit := v_plan_record."productLimit";
        END IF;
      END IF;

      v_cycle_lower := LOWER(TRIM(COALESCE(p_billing_cycle, 'mensual')));
      IF v_cycle_lower = 'anual' THEN
        v_enum_cycle := 'anual'::"BillingCycle";
      ELSIF v_cycle_lower = 'trimestral' THEN
        v_enum_cycle := 'trimestral'::"BillingCycle";
      ELSE
        v_enum_cycle := 'mensual'::"BillingCycle";
      END IF;

      IF p_expiry_date IS NOT NULL THEN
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
        id,
        "storeId",
        type,
        title,
        amount,
        date,
        status,
        "planName",
        "createdAt"
      ) VALUES (
        v_tx_id,
        v_store.id,
        'pago_plan'::"BalanceTransactionType",
        COALESCE(NULLIF(p_tx_title, ''), 'Pago ' || v_enum_plan::TEXT || ' (Saldo)'),
        -p_amount,
        NOW()::TEXT,
        'completado'::"BalanceTransactionStatus",
        v_enum_plan::TEXT,
        NOW()
      );

      INSERT INTO public.subscriptions (
        id,
        "storeId",
        "planName",
        "billingCycle",
        "planExpiryDate",
        "planIsActive",
        "isCancelled",
        "productLimit",
        "planConfigId"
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
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
  `);

  // 8. Actualizar register_store (ambas sobrecargas: omitir planConfigId en stores y totalCredit en tx)
  console.log('8. Actualizando RPC register_store()...');
  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION public.register_store(
      p_username text,
      p_business_name text,
      p_whatsapp_number text,
      p_email text,
      p_country text DEFAULT 'Perú'::text
    ) RETURNS jsonb AS $$
    DECLARE
      v_user_id TEXT := auth.uid()::text;
      v_store_id TEXT := gen_random_uuid()::TEXT;
      v_clean_username TEXT := LOWER(TRIM(p_username));
      v_bonus NUMERIC := 29.60;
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
        id, "storeId", type, title, amount, "bonusAmount", date, status, "approvedAt", "createdAt"
      ) VALUES (
        'TX-BONO-' || FLOOR(100000 + RANDOM() * 900000)::TEXT,
        v_store_id, 'recarga_manual_admin'::"BalanceTransactionType", 'Bono de Bienvenida LIDINI',
        v_bonus, v_bonus, NOW()::text, 'completado'::"BalanceTransactionStatus", NOW()::text, NOW()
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
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
  `);

  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION public.register_store(
      p_username text,
      p_business_name text,
      p_category text DEFAULT 'General'::text,
      p_country text DEFAULT 'Perú'::text,
      p_whatsapp text DEFAULT ''::text,
      p_phone text DEFAULT ''::text
    ) RETURNS jsonb AS $$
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

      IF EXISTS (SELECT 1 FROM public.stores WHERE LOWER(username) = v_clean_username) THEN
        RAISE EXCEPTION 'El enlace "%" ya se encuentra registrado. Elige otro por favor.', v_clean_username;
      END IF;

      SELECT email INTO v_user_email FROM auth.users WHERE id = auth.uid();
      IF v_user_email IS NULL THEN
        SELECT email INTO v_user_email FROM public.users WHERE id = v_user_id;
      END IF;

      SELECT value->>'welcome_bonus' INTO v_settings_bonus 
      FROM public.platform_settings 
      WHERE key = 'platform_defaults';

      IF v_settings_bonus IS NOT NULL AND (v_settings_bonus::text)::numeric > 0 THEN
        v_bonus := (v_settings_bonus::text)::numeric;
      END IF;

      INSERT INTO public.users (id, email, role, "isActive", "createdAt", "updatedAt")
      VALUES (v_user_id, LOWER(COALESCE(v_user_email, '')), 'user', true, NOW(), NOW())
      ON CONFLICT (id) DO NOTHING;

      PERFORM set_config('app.allow_balance_update', 'true', true);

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

      INSERT INTO public.balance_transactions (
        id,
        "storeId",
        type,
        title,
        amount,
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
        NOW()::text,
        'completado'::"BalanceTransactionStatus",
        'Acreditación automática por registro de tienda en plataforma.',
        NOW()
      );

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
  `);

  // 9. Migrar datos antes de eliminar columnas
  console.log('9. Migrando datos existentes (images[] y accountHolder)...');
  await prisma.$executeRawUnsafe(`
    UPDATE public.products
    SET images = ARRAY["imageUrl"]
    WHERE ("imageUrl" IS NOT NULL AND "imageUrl" <> '')
      AND (images IS NULL OR array_length(images, 1) = 0 OR array_length(images, 1) IS NULL);
  `);

  await prisma.$executeRawUnsafe(`
    UPDATE public.store_payment_methods
    SET "accountHolder" = COALESCE("accountHolder", "holderName")
    WHERE "holderName" IS NOT NULL AND ("accountHolder" IS NULL OR "accountHolder" = '');
  `);

  // 10. DROP de columnas confirmadas sin uso / redundantes / duplicadas
  console.log('10. Eliminando columnas confirmadas de la base de datos...');
  await prisma.$executeRawUnsafe('ALTER TABLE public.users DROP COLUMN IF EXISTS "passwordHash";');
  await prisma.$executeRawUnsafe('ALTER TABLE public.users DROP COLUMN IF EXISTS "notes";');
  await prisma.$executeRawUnsafe('ALTER TABLE public.order_fields DROP COLUMN IF EXISTS "optionsWithNotes";');
  await prisma.$executeRawUnsafe('ALTER TABLE public.stores DROP COLUMN IF EXISTS "planConfigId";');
  await prisma.$executeRawUnsafe('ALTER TABLE public.store_payment_methods DROP COLUMN IF EXISTS "holderName";');
  await prisma.$executeRawUnsafe('ALTER TABLE public.products DROP COLUMN IF EXISTS "imageUrl";');
  await prisma.$executeRawUnsafe('ALTER TABLE public.balance_transactions DROP COLUMN IF EXISTS "totalCredit";');

  console.log('\n✅ MIGRACIÓN EN BASE DE DATOS COMPLETADA CON ÉXITO!');
}

main().catch(console.error).finally(() => prisma.$disconnect());
