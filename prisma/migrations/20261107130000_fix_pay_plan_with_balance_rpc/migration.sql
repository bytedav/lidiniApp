-- =========================================================================
-- MIGRATION: 20261107130000_fix_pay_plan_with_balance_rpc
-- 1. Reemplazar función pay_plan_with_balance con soporte para TIMESTAMP(3)
-- 2. Eliminar columna inexistente 'currency' en balance_transactions
-- 3. Calcular fecha de vencimiento según billingCycle si p_expiry_date es NULL
-- 4. Retornar newBalance, txId, success y expiryDate
-- =========================================================================

CREATE OR REPLACE FUNCTION pay_plan_with_balance(
  p_username TEXT,
  p_amount DECIMAL(10,2),
  p_tx_id TEXT,
  p_tx_title TEXT,
  p_plan_name TEXT,
  p_billing_cycle TEXT,
  p_expiry_date TIMESTAMP WITH TIME ZONE DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_store_id TEXT;
  v_new_balance DECIMAL(10,2);
  v_expiry_date TIMESTAMP(3);
  v_plan_enum "PlanName";
  v_cycle_enum "BillingCycle";
BEGIN
  -- Validar monto positivo
  IF p_amount <= 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'El monto del plan debe ser mayor a 0'
    );
  END IF;

  -- 1. UPDATE atómico con WHERE balance >= p_amount en la misma consulta
  -- Evita condiciones de carrera y previene saldos negativos
  UPDATE "stores"
  SET "balance" = "balance" - p_amount,
      "updatedAt" = CURRENT_TIMESTAMP
  WHERE "username" = p_username AND "balance" >= p_amount
  RETURNING "id", "balance" INTO v_store_id, v_new_balance;

  -- Si ninguna fila fue afectada, el saldo es insuficiente o la tienda no existe
  IF v_store_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false, 
      'error', 'Saldo insuficiente o la tienda no existe'
    );
  END IF;

  -- 2. Determinar fecha de expiración si no fue provista
  IF p_expiry_date IS NOT NULL THEN
    v_expiry_date := p_expiry_date::TIMESTAMP(3);
  ELSE
    v_expiry_date := (CURRENT_TIMESTAMP + CASE 
      WHEN LOWER(p_billing_cycle) = 'anual' THEN INTERVAL '1 year'
      WHEN LOWER(p_billing_cycle) = 'trimestral' THEN INTERVAL '3 months'
      ELSE INTERVAL '1 month'
    END)::TIMESTAMP(3);
  END IF;

  -- Determinar enums
  v_plan_enum := CASE 
    WHEN p_plan_name ILIKE '%COMERCIAL%' THEN 'PLAN_COMERCIAL'::"PlanName"
    WHEN p_plan_name ILIKE '%PREMIUM%' THEN 'PLAN_PREMIUM'::"PlanName"
    ELSE 'PLAN_INICIAL'::"PlanName"
  END;

  v_cycle_enum := CASE 
    WHEN LOWER(p_billing_cycle) = 'anual' THEN 'anual'::"BillingCycle"
    WHEN LOWER(p_billing_cycle) = 'trimestral' THEN 'trimestral'::"BillingCycle"
    ELSE 'mensual'::"BillingCycle"
  END;

  -- 3. Registrar la transacción en balance_transactions (SIN columna 'currency')
  INSERT INTO "balance_transactions" (
    "id",
    "storeId",
    "type",
    "title",
    "amount",
    "date",
    "status",
    "planName",
    "createdAt"
  ) VALUES (
    p_tx_id,
    v_store_id,
    'pago_plan'::"BalanceTransactionType",
    p_tx_title,
    -p_amount,
    CURRENT_TIMESTAMP,
    'completado'::"BalanceTransactionStatus",
    p_plan_name,
    CURRENT_TIMESTAMP
  );

  -- 4. Actualizar o insertar el estado de la suscripción de la tienda
  INSERT INTO "subscriptions" (
    "id",
    "storeId",
    "planName",
    "billingCycle",
    "planExpiryDate",
    "planIsActive",
    "isCancelled"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_store_id,
    v_plan_enum,
    v_cycle_enum,
    v_expiry_date,
    true,
    false
  )
  ON CONFLICT ("storeId") DO UPDATE
  SET "planName" = v_plan_enum,
      "billingCycle" = v_cycle_enum,
      "planExpiryDate" = v_expiry_date,
      "planIsActive" = true,
      "isCancelled" = false;

  RETURN jsonb_build_object(
    'success', true,
    'newBalance', v_new_balance,
    'txId', p_tx_id,
    'expiryDate', v_expiry_date
  );
END;
$$ LANGUAGE plpgsql;
