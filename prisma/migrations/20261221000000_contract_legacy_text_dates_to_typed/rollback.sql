-- Rollback Ítem 7 (Fase Contraer): restaurar columnas TEXT desde backup y revertir RPCs a escritura TEXT

DROP INDEX IF EXISTS public."subscriptions_planExpiryDate_idx";

ALTER TABLE public.balance_transactions RENAME COLUMN "approvedAt" TO "approvedAt_ts";
ALTER TABLE public.balance_transactions ADD COLUMN IF NOT EXISTS "approvedAt" TEXT;
UPDATE public.balance_transactions bt
SET "approvedAt" = COALESCE(
  (SELECT b.raw_value FROM archivo_20261120.text_dates_backup_20261220 b WHERE b.table_name = 'balance_transactions' AND b.row_id = bt.id AND b.col_name = 'approvedAt'),
  to_char(bt."approvedAt_ts" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
)
WHERE bt."approvedAt_ts" IS NOT NULL;

ALTER TABLE public.subscriptions RENAME COLUMN "planExpiryDate" TO "planExpiryDate_ts";
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS "planExpiryDate" TEXT;
UPDATE public.subscriptions s
SET "planExpiryDate" = COALESCE(
  (SELECT b.raw_value FROM archivo_20261120.text_dates_backup_20261220 b WHERE b.table_name = 'subscriptions' AND b.row_id = s.id AND b.col_name = 'planExpiryDate'),
  to_char(s."planExpiryDate_ts" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
)
WHERE s."planExpiryDate_ts" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "subscriptions_planExpiryDate_idx" ON public.subscriptions ("planExpiryDate");

ALTER TABLE public.stores RENAME COLUMN "lastPublishedAt" TO "lastPublishedAt_ts";
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS "lastPublishedAt" TEXT NOT NULL DEFAULT '';
UPDATE public.stores st
SET "lastPublishedAt" = COALESCE(
  (SELECT b.raw_value FROM archivo_20261120.text_dates_backup_20261220 b WHERE b.table_name = 'stores' AND b.row_id = st.id AND b.col_name = 'lastPublishedAt'),
  CASE WHEN st."lastPublishedAt_ts" IS NOT NULL THEN to_char(st."lastPublishedAt_ts" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE '' END
);

ALTER TABLE public.store_payment_configs RENAME COLUMN "mercadoPagoConnectedAt" TO "mercadoPagoConnectedAt_ts";
ALTER TABLE public.store_payment_configs ADD COLUMN IF NOT EXISTS "mercadoPagoConnectedAt" TEXT;
UPDATE public.store_payment_configs spc
SET "mercadoPagoConnectedAt" = COALESCE(
  (SELECT b.raw_value FROM archivo_20261120.text_dates_backup_20261220 b WHERE b.table_name = 'store_payment_configs' AND b.row_id = spc.id AND b.col_name = 'mercadoPagoConnectedAt'),
  to_char(spc."mercadoPagoConnectedAt_ts" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
)
WHERE spc."mercadoPagoConnectedAt_ts" IS NOT NULL;

ALTER TABLE public.chatbot_agent_configs RENAME COLUMN "publishedAt" TO "publishedAt_ts";
ALTER TABLE public.chatbot_agent_configs ADD COLUMN IF NOT EXISTS "publishedAt" TEXT;
UPDATE public.chatbot_agent_configs cac
SET "publishedAt" = COALESCE(
  (SELECT b.raw_value FROM archivo_20261120.text_dates_backup_20261220 b WHERE b.table_name = 'chatbot_agent_configs' AND b.row_id = cac."storeId" AND b.col_name = 'publishedAt'),
  to_char(cac."publishedAt_ts" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
)
WHERE cac."publishedAt_ts" IS NOT NULL;

ALTER TABLE public.promotions RENAME COLUMN "startDate" TO "startDate_d";
ALTER TABLE public.promotions RENAME COLUMN "endDate" TO "endDate_d";
ALTER TABLE public.promotions ADD COLUMN IF NOT EXISTS "startDate" TEXT;
ALTER TABLE public.promotions ADD COLUMN IF NOT EXISTS "endDate" TEXT;
UPDATE public.promotions p
SET "startDate" = CASE WHEN p."startDate_d" IS NOT NULL THEN to_char(p."startDate_d", 'YYYY-MM-DD') ELSE NULL END,
    "endDate" = CASE WHEN p."endDate_d" IS NOT NULL THEN to_char(p."endDate_d", 'YYYY-MM-DD') ELSE NULL END;
