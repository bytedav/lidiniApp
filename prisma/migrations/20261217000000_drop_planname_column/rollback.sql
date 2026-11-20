-- Rollback de 20261217000000_drop_planname_column

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PlanName') THEN
    CREATE TYPE "PlanName" AS ENUM ('PLAN_GRATUITO', 'PLAN_INICIAL', 'PLAN_COMERCIAL', 'PLAN_PREMIUM');
  END IF;
END $$;

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS "planName" "PlanName" NOT NULL DEFAULT 'PLAN_GRATUITO'::"PlanName";

ALTER TABLE public.balance_transactions
  ADD COLUMN IF NOT EXISTS "planName" TEXT;

UPDATE public.subscriptions s
SET "planName" = COALESCE(b."planName"::"PlanName", ('PLAN_' || UPPER(COALESCE(p."planKey", 'gratuito')))::"PlanName")
FROM public.plans p
LEFT JOIN archivo_20261120.subscriptions_planname_backup_20261217 b ON true
WHERE s."planConfigId" = p.id AND (b.id = s.id OR b.id IS NULL);

UPDATE public.balance_transactions bt
SET "planName" = b."planName"
FROM archivo_20261120.bt_planname_backup_20261217 b
WHERE bt.id = b.id;
