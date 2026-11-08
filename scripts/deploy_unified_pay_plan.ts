import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';

dotenv.config();

const prisma = new PrismaClient();

async function main() {
  console.log('1. Dropping all existing overloads of pay_plan_with_balance...');
  
  // Drop any existing overloads
  await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public.pay_plan_with_balance(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMP WITH TIME ZONE);`);
  await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public.pay_plan_with_balance(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TIMESTAMP WITH TIME ZONE);`);
  await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public.pay_plan_with_balance(TEXT, DECIMAL, TEXT, TEXT, TEXT, TEXT, TIMESTAMP WITH TIME ZONE);`);
  await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public.pay_plan_with_balance(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT);`);
  await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public.pay_plan_with_balance(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);`);

  console.log('2. Creating unified, hardened pay_plan_with_balance function...');
  await prisma.$executeRawUnsafe(`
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
      -- 1. Buscar la tienda por slug / username
      SELECT id, "userId", balance, username INTO v_store
      FROM public.stores
      WHERE LOWER(username) = LOWER(TRIM(p_username))
        AND "deletedAt" IS NULL
      LIMIT 1;

      IF v_store.id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'Tienda no encontrada con el identificador: ' || COALESCE(p_username, ''));
      END IF;

      -- 2. Validación de seguridad / pertenencia
      IF v_caller_id IS NOT NULL AND NOT public.is_admin() AND v_store."userId" IS DISTINCT FROM v_caller_id THEN
        RETURN jsonb_build_object('success', false, 'error', 'Acceso denegado: No tienes permisos para administrar esta tienda.');
      END IF;

      -- 3. Mapear enumeración del plan y límite de productos por defecto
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

      -- Buscar configuración en tabla plans si existe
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

      -- 4. Mapear ciclo de facturación
      v_cycle_lower := LOWER(TRIM(COALESCE(p_billing_cycle, 'mensual')));
      IF v_cycle_lower = 'anual' THEN
        v_enum_cycle := 'anual'::"BillingCycle";
      ELSIF v_cycle_lower = 'trimestral' THEN
        v_enum_cycle := 'trimestral'::"BillingCycle";
      ELSE
        v_enum_cycle := 'mensual'::"BillingCycle";
      END IF;

      -- 5. Calcular fecha de vencimiento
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

      -- 6. Validar saldo suficiente
      IF v_store.balance < p_amount THEN
        RETURN jsonb_build_object(
          'success', false, 
          'error', 'Saldo insuficiente. Tu saldo actual es S/ ' || ROUND(v_store.balance, 2)::TEXT || ' y el plan cuesta S/ ' || ROUND(p_amount, 2)::TEXT || '.'
        );
      END IF;

      -- 7. Descontar saldo de la tienda de forma segura a través del candado de seguridad
      PERFORM set_config('app.allow_balance_update', 'true', true);

      UPDATE public.stores
      SET balance = balance - p_amount,
          "updatedAt" = NOW()
      WHERE id = v_store.id
      RETURNING balance INTO v_new_balance;

      PERFORM set_config('app.allow_balance_update', 'false', true);

      -- 8. Registrar la transacción contable
      v_tx_id := COALESCE(NULLIF(p_tx_id, ''), 'TX-' || FLOOR(100000 + RANDOM() * 900000)::TEXT);
      INSERT INTO public.balance_transactions (
        id,
        "storeId",
        type,
        title,
        amount,
        "totalCredit",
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
        -p_amount,
        NOW()::TEXT,
        'completado'::"BalanceTransactionStatus",
        v_enum_plan::TEXT,
        NOW()
      );

      -- 9. Insertar o actualizar la suscripción (SOLO columnas existentes en public.subscriptions)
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

      -- 10. Sincronizar automáticamente el archivado/desarchivado de productos según el límite del plan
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
  `);

  console.log('3. Granting execution permissions...');
  await prisma.$executeRawUnsafe(`REVOKE EXECUTE ON FUNCTION public.pay_plan_with_balance(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TIMESTAMP WITH TIME ZONE) FROM PUBLIC;`);
  await prisma.$executeRawUnsafe(`GRANT EXECUTE ON FUNCTION public.pay_plan_with_balance(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TIMESTAMP WITH TIME ZONE) TO authenticated, service_role, anon;`);

  console.log('Unified pay_plan_with_balance deployed successfully!');
}

main()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
  });
