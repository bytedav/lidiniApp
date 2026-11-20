-- Rollback de 20261222000000_docs_db_normalization_and_workspace_persistence

-- 1. Restaurar chatbot_payment_requests desde archivo si existía
DO $$
BEGIN
  IF to_regclass('archivo_20261120.chatbot_payment_requests') IS NOT NULL
     AND to_regclass('public.chatbot_payment_requests') IS NULL THEN
    CREATE TABLE public.chatbot_payment_requests AS TABLE archivo_20261120.chatbot_payment_requests;
  END IF;
END $$;

-- 2. Quitar índices únicos parciales
DROP INDEX IF EXISTS public."products_storeId_sku_unique_idx";
DROP INDEX IF EXISTS public."products_storeId_barcode_unique_idx";
DROP INDEX IF EXISTS public."store_customers_storeId_phone_unique_idx";

UPDATE public.store_customers SET phone = '' WHERE phone IS NULL;
ALTER TABLE public.store_customers
  ALTER COLUMN phone SET DEFAULT '',
  ALTER COLUMN phone SET NOT NULL;

-- 3. Restaurar NewsTargetAudience enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'NewsTargetAudience') THEN
    CREATE TYPE "NewsTargetAudience" AS ENUM ('todos', 'inicial', 'comercial', 'premium');
  END IF;
END $$;

UPDATE public.news
SET "targetAudience" = 'todos'
WHERE "targetAudience" NOT IN ('todos', 'inicial', 'comercial', 'premium');

ALTER TABLE public.news
  ALTER COLUMN "targetAudience" DROP DEFAULT,
  ALTER COLUMN "targetAudience" TYPE "NewsTargetAudience" USING "targetAudience"::"NewsTargetAudience",
  ALTER COLUMN "targetAudience" SET DEFAULT 'todos'::"NewsTargetAudience";

-- 4. Quitar tablas normalizadas de workspace
DROP TABLE IF EXISTS public.store_integrations CASCADE;
DROP TABLE IF EXISTS public.store_api_keys CASCADE;
DROP TABLE IF EXISTS public.store_billing_cards CASCADE;
DROP TABLE IF EXISTS public.store_maya_numbers CASCADE;
DROP TABLE IF EXISTS public.store_members CASCADE;

-- 5. Quitar FK businessCategoryId
ALTER TABLE public.stores DROP CONSTRAINT IF EXISTS "stores_businessCategoryId_fkey";
DROP INDEX IF EXISTS public."stores_businessCategoryId_idx";
ALTER TABLE public.stores DROP COLUMN IF EXISTS "businessCategoryId";

-- 6. Restaurar showCampaignsModule / showMiWebModule en chatbot_configs
ALTER TABLE public.chatbot_configs
  ADD COLUMN IF NOT EXISTS "showCampaignsModule" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "showMiWebModule" BOOLEAN NOT NULL DEFAULT true;

UPDATE public.chatbot_configs cc
SET "showCampaignsModule" = COALESCE(s."showCampaignsModule", true),
    "showMiWebModule" = COALESCE(s."showMiWebModule", true)
FROM public.stores s
WHERE s.id = cc."storeId";

ALTER TABLE public.stores
  DROP COLUMN IF EXISTS "showCampaignsModule",
  DROP COLUMN IF EXISTS "showMiWebModule",
  DROP COLUMN IF EXISTS "moduleMayoristas",
  DROP COLUMN IF EXISTS "moduleAsesores",
  DROP COLUMN IF EXISTS "notifySoundEnabled",
  DROP COLUMN IF EXISTS "notifyEmailNewOrder",
  DROP COLUMN IF EXISTS "notifyEmailLowStock",
  DROP COLUMN IF EXISTS "notifyEmailDailySummary",
  DROP COLUMN IF EXISTS "notifyRecipientEmails",
  DROP COLUMN IF EXISTS "metricsConfigJson",
  DROP COLUMN IF EXISTS "lastSeenNewsAt",
  DROP COLUMN IF EXISTS "suspensionReason";

DROP TYPE IF EXISTS "StoreSuspensionReason" CASCADE;

-- 7. Quitar manageStock de product_variant_options
ALTER TABLE public.product_variant_options
  DROP COLUMN IF EXISTS "manageStock";
