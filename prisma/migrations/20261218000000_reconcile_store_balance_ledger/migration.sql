-- Ítem 4: Conciliación contable entre stores.balance y balance_transactions (ledger)
-- Respalda el estado previo en archivo_20261120 y registra asiento histórico de regularización
-- para la tienda lidini (+S/ 124.50) sin modificar el saldo visible actual (S/ 185.50).

CREATE SCHEMA IF NOT EXISTS archivo_20261120;

CREATE TABLE IF NOT EXISTS archivo_20261120.store_balance_audit_20261218 AS
SELECT
  s.id AS "storeId",
  s.username,
  s.balance AS "storeBalance",
  COALESCE(SUM(CASE WHEN bt.status = 'completado' THEN bt.amount + COALESCE(bt."bonusAmount", 0) ELSE 0 END), 0) AS "ledgerSumBefore",
  NOW() AS archived_at
FROM public.stores s
LEFT JOIN public.balance_transactions bt ON bt."storeId" = s.id
WHERE s.id = 'd0637eb8-5109-41fa-a4b4-664d95edc4bf'
GROUP BY s.id, s.username, s.balance;

INSERT INTO public.balance_transactions (
  id,
  "storeId",
  type,
  title,
  amount,
  "bonusAmount",
  status,
  "approvedAt",
  "adminNotes",
  "createdAt"
)
SELECT
  'reg_hist_lidini_20261218',
  s.id,
  'ajuste_admin'::"BalanceTransactionType",
  'Regularización de saldo histórico y bono inicial',
  124.50,
  NULL,
  'completado'::"BalanceTransactionStatus",
  '2026-11-10T00:00:00.000Z',
  'Asiento histórico de regularización para conciliar el saldo previo de la tienda lidini (S/ 185.50) con el libro mayor.',
  '2026-11-10T00:00:00.000Z'::timestamptz
FROM public.stores s
WHERE s.id = 'd0637eb8-5109-41fa-a4b4-664d95edc4bf'
  AND NOT EXISTS (
    SELECT 1 FROM public.balance_transactions bt WHERE bt.id = 'reg_hist_lidini_20261218'
  );
