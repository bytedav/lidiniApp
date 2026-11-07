-- =========================================================================
-- MIGRATION: 20261107100000_peru_only_atomic_balance
-- 1. Eliminar datos de tiendas de otros países, dejando exclusivamente Perú
-- 2. Asegurar que el balance nunca pueda ser negativo a nivel de restricción SQL
-- 3. Función transaccional pay_plan_with_balance con cláusula atómica:
--    UPDATE stores SET balance = balance - amount WHERE username = $1 AND balance >= amount
-- =========================================================================

-- 1. Eliminar registros de tiendas que no correspondan a Perú
DELETE FROM "stores" WHERE "country" != 'Perú';

-- Asegurar que el valor por defecto sea 'Perú'
ALTER TABLE "stores" ALTER COLUMN "country" SET DEFAULT 'Perú';

-- 2. Restricción de integridad: balance nunca negativo
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'stores_balance_non_negative'
  ) THEN
    ALTER TABLE "stores" ADD CONSTRAINT "stores_balance_non_negative" CHECK ("balance" >= 0.00);
  END IF;
END $$;

-- 3. Procedimiento almacenado / función atómica para cobro de planes con saldo en una sola transacción
CREATE OR REPLACE FUNCTION pay_plan_with_balance(
  p_username TEXT,
  p_amount DECIMAL(10,2),
  p_tx_id TEXT,
  p_tx_title TEXT,
  p_plan_name TEXT,
  p_billing_cycle TEXT,
  p_expiry_date TEXT
) RETURNS JSONB AS $$
DECLARE
  v_store_id TEXT;
  v_new_balance DECIMAL(10,2);
BEGIN
  -- UPDATE atómico con WHERE balance >= p_amount en la misma consulta
  -- Evita que dos transacciones simultáneas dejen el saldo en negativo
  UPDATE "stores"
  SET "balance" = "balance" - p_amount,
      "updatedAt" = CURRENT_TIMESTAMP
  WHERE "username" = p_username AND "balance" >= p_amount
  RETURNING "id", "balance" INTO v_store_id, v_new_balance;

  -- Si ninguna fila fue afectada, el saldo es insuficiente o la tienda no existe
  IF v_store_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false, 
      'error', 'Saldo insuficiente o transacción concurrente rechazada'
    );
  END IF;

  -- Registrar la transacción en balance_transactions dentro de la misma transacción
  INSERT INTO "balance_transactions" (
    "id",
    "storeId",
    "type",
    "title",
    "amount",
    "currency",
    "status",
    "planName",
    "createdAt"
  ) VALUES (
    p_tx_id,
    v_store_id,
    'pago_plan'::"BalanceTransactionType",
    p_tx_title,
    -p_amount,
    'PEN',
    'completado'::"BalanceTransactionStatus",
    p_plan_name,
    CURRENT_TIMESTAMP
  );

  -- Actualizar el estado de la suscripción de la tienda
  UPDATE "subscriptions"
  SET "planName" = CASE 
        WHEN p_plan_name ILIKE '%COMERCIAL%' THEN 'PLAN_COMERCIAL'::"PlanName"
        WHEN p_plan_name ILIKE '%PREMIUM%' THEN 'PLAN_PREMIUM'::"PlanName"
        ELSE 'PLAN_INICIAL'::"PlanName"
      END,
      "billingCycle" = p_billing_cycle::"BillingCycle",
      "planExpiryDate" = p_expiry_date,
      "planIsActive" = true,
      "isCancelled" = false
  WHERE "storeId" = v_store_id;

  RETURN jsonb_build_object(
    'success', true,
    'newBalance', v_new_balance,
    'txId', p_tx_id
  );
END;
$$ LANGUAGE plpgsql;
