import dotenv from 'dotenv';
dotenv.config();

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('1. Adding isArchived column...');
  await prisma.$executeRawUnsafe(`
    ALTER TABLE public.products 
    ADD COLUMN IF NOT EXISTS "isArchived" BOOLEAN NOT NULL DEFAULT false;
  `);

  console.log('2. Adding index...');
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "products_storeId_isArchived_idx" 
    ON public.products("storeId", "isArchived");
  `);

  console.log('3. Updating PRUEBA_GRATUITA subscriptions to productLimit = 15...');
  await prisma.$executeRawUnsafe(`
    UPDATE public.subscriptions
    SET "productLimit" = 15
    WHERE "planName" = 'PRUEBA_GRATUITA' AND ("productLimit" IS NULL OR "productLimit" > 15);
  `);

  console.log('4. Creating sync_store_product_limits function...');
  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION public.sync_store_product_limits(p_store_id TEXT)
    RETURNS JSONB
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
    DECLARE
      v_sub RECORD;
      v_limit INT;
      v_total_prods INT;
      v_archived_count INT := 0;
    BEGIN
      SELECT "planName", "planIsActive", "isCancelled", "productLimit"
      INTO v_sub
      FROM public.subscriptions
      WHERE "storeId" = p_store_id
      LIMIT 1;

      IF NOT FOUND OR v_sub."isCancelled" = true OR v_sub."planIsActive" = false OR v_sub."planName" = 'PRUEBA_GRATUITA' THEN
        v_limit := 15;
      ELSIF v_sub."planName" = 'PLAN_INICIAL' THEN
        v_limit := COALESCE(v_sub."productLimit", 25);
      ELSIF v_sub."planName" = 'PLAN_COMERCIAL' THEN
        v_limit := COALESCE(v_sub."productLimit", 50);
      ELSIF v_sub."planName" = 'PLAN_PREMIUM' THEN
        v_limit := NULL;
      ELSE
        v_limit := COALESCE(v_sub."productLimit", 15);
      END IF;

      SELECT COUNT(*) INTO v_total_prods FROM public.products WHERE "storeId" = p_store_id;

      IF v_limit IS NULL THEN
        UPDATE public.products
        SET "isArchived" = false
        WHERE "storeId" = p_store_id AND "isArchived" = true;
      ELSE
        WITH ranked AS (
          SELECT id, ROW_NUMBER() OVER (ORDER BY "createdAt" ASC, "sortOrder" ASC, id ASC) as rn
          FROM public.products
          WHERE "storeId" = p_store_id
        )
        UPDATE public.products p
        SET "isArchived" = (r.rn > v_limit)
        FROM ranked r
        WHERE p.id = r.id;

        SELECT COUNT(*) INTO v_archived_count FROM public.products WHERE "storeId" = p_store_id AND "isArchived" = true;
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
  `);

  await prisma.$executeRawUnsafe(`
    REVOKE EXECUTE ON FUNCTION public.sync_store_product_limits(TEXT) FROM PUBLIC;
  `);
  await prisma.$executeRawUnsafe(`
    GRANT EXECUTE ON FUNCTION public.sync_store_product_limits(TEXT) TO authenticated, service_role, anon;
  `);

  console.log('5. Creating cancel_and_downgrade_to_free_plan function...');
  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION public.cancel_and_downgrade_to_free_plan(p_store_id TEXT)
    RETURNS JSONB
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
    BEGIN
      UPDATE public.subscriptions
      SET "planName" = 'PRUEBA_GRATUITA',
          "billingCycle" = 'mensual',
          "productLimit" = 15,
          "planIsActive" = true,
          "isCancelled" = true,
          "planConfigId" = NULL,
          "updatedAt" = NOW()
      WHERE "storeId" = p_store_id;

      IF NOT FOUND THEN
        INSERT INTO public.subscriptions (
          id, "storeId", "planName", "billingCycle", "productLimit", "planIsActive", "isCancelled", "createdAt", "updatedAt"
        ) VALUES (
          'sub_' || p_store_id, p_store_id, 'PRUEBA_GRATUITA', 'mensual', 15, true, true, NOW(), NOW()
        );
      END IF;

      PERFORM public.sync_store_product_limits(p_store_id);

      RETURN jsonb_build_object(
        'success', true,
        'storeId', p_store_id,
        'planName', 'PRUEBA_GRATUITA',
        'productLimit', 15
      );
    END;
    $$;
  `);

  await prisma.$executeRawUnsafe(`
    REVOKE EXECUTE ON FUNCTION public.cancel_and_downgrade_to_free_plan(TEXT) FROM PUBLIC;
  `);
  await prisma.$executeRawUnsafe(`
    GRANT EXECUTE ON FUNCTION public.cancel_and_downgrade_to_free_plan(TEXT) TO authenticated, service_role;
  `);

  console.log('6. Cleaning legacy pay_plan_with_balance overloads and updating...');
  await prisma.$executeRawUnsafe(`
    DROP FUNCTION IF EXISTS public.pay_plan_with_balance(text, text, text, text, text, text);
  `);
  await prisma.$executeRawUnsafe(`
    DROP FUNCTION IF EXISTS public.pay_plan_with_balance(text, numeric, text, text, text, text, timestamp with time zone);
  `);

  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION public.pay_plan_with_balance(
      p_slug TEXT,
      p_cost NUMERIC,
      p_cycle TEXT,
      p_plan_key TEXT,
      p_payment_method TEXT DEFAULT 'saldo',
      p_receipt_url TEXT DEFAULT NULL,
      p_receipt_name TEXT DEFAULT NULL,
      p_operation_code TEXT DEFAULT NULL,
      p_expiry_date TIMESTAMP WITH TIME ZONE DEFAULT NULL
    )
    RETURNS JSONB AS $$
    DECLARE
      v_store RECORD;
      v_plan RECORD;
      v_new_balance NUMERIC;
      v_tx_id TEXT;
      v_expiry_timestamp TIMESTAMP WITH TIME ZONE;
      v_enum_plan "PlanName";
      v_enum_cycle "BillingCycle";
      v_product_limit INT;
    BEGIN
      SELECT id, username, balance INTO v_store
      FROM public.stores
      WHERE LOWER(username) = LOWER(p_slug)
      LIMIT 1;

      IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'Tienda no encontrada con el slug proporcionado.');
      END IF;

      SELECT id, "planKey", name, "productLimit" INTO v_plan
      FROM public.plans
      WHERE LOWER("planKey") = LOWER(p_plan_key)
      LIMIT 1;

      IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'El plan seleccionado no existe.');
      END IF;

      IF LOWER(p_plan_key) = 'inicial' THEN
        v_enum_plan := 'PLAN_INICIAL'::"PlanName";
        v_product_limit := 25;
      ELSIF LOWER(p_plan_key) = 'comercial' THEN
        v_enum_plan := 'PLAN_COMERCIAL'::"PlanName";
        v_product_limit := 50;
      ELSIF LOWER(p_plan_key) = 'premium' THEN
        v_enum_plan := 'PLAN_PREMIUM'::"PlanName";
        v_product_limit := NULL;
      ELSE
        v_enum_plan := 'PRUEBA_GRATUITA'::"PlanName";
        v_product_limit := 15;
      END IF;

      IF v_plan."productLimit" IS NOT NULL THEN
        v_product_limit := v_plan."productLimit";
      END IF;

      IF LOWER(p_cycle) = 'anual' THEN
        v_enum_cycle := 'anual'::"BillingCycle";
      ELSIF LOWER(p_cycle) = 'mensual' THEN
        v_enum_cycle := 'mensual'::"BillingCycle";
      ELSE
        v_enum_cycle := 'trimestral'::"BillingCycle";
      END IF;

      IF p_expiry_date IS NOT NULL THEN
        v_expiry_timestamp := p_expiry_date;
      ELSE
        IF v_enum_cycle = 'anual' THEN
          v_expiry_timestamp := NOW() + INTERVAL '1 year';
        ELSIF v_enum_cycle = 'mensual' THEN
          v_expiry_timestamp := NOW() + INTERVAL '1 month';
        ELSE
          v_expiry_timestamp := NOW() + INTERVAL '3 months';
        END IF;
      END IF;

      IF v_store.balance < p_cost THEN
        RETURN jsonb_build_object('success', false, 'error', 'Saldo insuficiente para activar el plan.');
      END IF;

      v_new_balance := v_store.balance - p_cost;
      UPDATE public.stores
      SET balance = v_new_balance,
          "updatedAt" = NOW()
      WHERE id = v_store.id;

      v_tx_id := 'tx_' || gen_random_uuid()::TEXT;
      INSERT INTO public.balance_transactions (
        id, "storeId", type, title, amount, status, "receiptUrl", "receiptName", "operationCode", date, "createdAt"
      ) VALUES (
        v_tx_id,
        v_store.id,
        'pago_plan'::"BalanceTransactionType",
        'Pago de ' || v_plan.name || ' (' || UPPER(p_cycle) || ')',
        -p_cost,
        'completado'::"BalanceTransactionStatus",
        p_receipt_url,
        p_receipt_name,
        p_operation_code,
        NOW()::TEXT,
        NOW()
      );

      INSERT INTO public.subscriptions (
        id, "storeId", "planName", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "productLimit", "planConfigId"
      ) VALUES (
        gen_random_uuid()::TEXT,
        v_store.id,
        v_enum_plan,
        v_enum_cycle,
        v_expiry_timestamp::TEXT,
        true,
        false,
        v_product_limit,
        v_plan.id
      )
      ON CONFLICT ("storeId") DO UPDATE
      SET "planName" = EXCLUDED."planName",
          "billingCycle" = EXCLUDED."billingCycle",
          "planExpiryDate" = EXCLUDED."planExpiryDate",
          "planIsActive" = true,
          "isCancelled" = false,
          "productLimit" = EXCLUDED."productLimit",
          "planConfigId" = EXCLUDED."planConfigId",
          "updatedAt" = NOW();

      PERFORM public.sync_store_product_limits(v_store.id);

      RETURN jsonb_build_object(
        'success', true,
        'newBalance', v_new_balance,
        'txId', v_tx_id,
        'expiryDate', v_expiry_timestamp::TEXT,
        'planName', v_enum_plan,
        'productLimit', v_product_limit
      );
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
  `);

  await prisma.$executeRawUnsafe(`
    REVOKE EXECUTE ON FUNCTION public.pay_plan_with_balance(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMP WITH TIME ZONE) FROM PUBLIC;
  `);
  await prisma.$executeRawUnsafe(`
    GRANT EXECUTE ON FUNCTION public.pay_plan_with_balance(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMP WITH TIME ZONE) TO authenticated, service_role;
  `);

  console.log('7. Running sync_store_product_limits on all existing stores...');
  const stores = await prisma.$queryRawUnsafe<any[]>(`SELECT id, username FROM public.stores;`);
  for (const st of stores) {
    const res = await prisma.$queryRawUnsafe<any[]>(`SELECT public.sync_store_product_limits($1) as result;`, st.id);
    console.log(`Store ${st.username} synced:`, res[0]?.result);
  }

  console.log('🎉 Migration completed successfully!');
}

main()
  .then(() => prisma.$disconnect())
  .catch((err) => {
    console.error('Error during migration:', err);
    prisma.$disconnect();
    process.exit(1);
  });
