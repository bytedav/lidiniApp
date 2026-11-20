-- Ítem 3 (Fase B: Contracción — Archivar y eliminar columnas duplicadas planName y enum PlanName)

CREATE SCHEMA IF NOT EXISTS archivo_20261120;

-- 1. Archivar valores anteriores antes de eliminar
CREATE TABLE IF NOT EXISTS archivo_20261120.subscriptions_planname_backup_20261217 AS
SELECT id, "storeId", "planName"::text AS "planName", "planConfigId", NOW() AS archived_at
FROM public.subscriptions;

CREATE TABLE IF NOT EXISTS archivo_20261120.bt_planname_backup_20261217 AS
SELECT id, "storeId", "planName", "planConfigId", NOW() AS archived_at
FROM public.balance_transactions
WHERE "planName" IS NOT NULL;

-- 2. Eliminar columnas redundantes y enum PlanName
ALTER TABLE public.subscriptions DROP COLUMN IF EXISTS "planName";
ALTER TABLE public.balance_transactions DROP COLUMN IF EXISTS "planName";
DROP TYPE IF EXISTS "PlanName";
