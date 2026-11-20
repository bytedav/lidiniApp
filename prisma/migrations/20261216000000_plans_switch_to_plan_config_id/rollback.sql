-- Rollback de 20261216000000_plans_switch_to_plan_config_id

DROP INDEX IF EXISTS "balance_transactions_planConfigId_idx";
ALTER TABLE public.balance_transactions DROP CONSTRAINT IF EXISTS "balance_transactions_planConfigId_fkey";
ALTER TABLE public.balance_transactions DROP COLUMN IF EXISTS "planConfigId";

-- Nota: las funciones anteriores dependían de subscriptions."planName"; ver rollback de 20261217000000 para restauración completa si se revierte también el drop de columna.
