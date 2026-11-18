-- Normalize chatbot_conversations CRM metadata fields, create chatbot_templates table,
-- and bring promotions & promotion_history under Prisma schema management with FKs, RLS, GRANTs & Realtime.

-- 1. Normalized CRM / pause columns on chatbot_conversations
ALTER TABLE public.chatbot_conversations
  ADD COLUMN IF NOT EXISTS "isSale" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "pauseReason" "ChatbotPauseRuleKey",
  ADD COLUMN IF NOT EXISTS "unsubscribed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "contactEmail" TEXT,
  ADD COLUMN IF NOT EXISTS "contactCountry" TEXT,
  ADD COLUMN IF NOT EXISTS "contactLanguage" TEXT,
  ADD COLUMN IF NOT EXISTS "contactPermission" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS "chatbot_conversations_storeId_isSale_idx"
  ON public.chatbot_conversations ("storeId", "isSale");

-- Backfill normalized CRM columns from cartData->'crmMeta' where present
UPDATE public.chatbot_conversations
SET
  "isSale" = COALESCE(("cartData"->'crmMeta'->>'isSale')::boolean, "isSale", false),
  "pauseReason" = CASE
    WHEN ("cartData"->'crmMeta'->>'pauseReason') IN ('manual', 'handoff', 'sale', 'cell_reply', 'history')
      THEN ("cartData"->'crmMeta'->>'pauseReason')::"ChatbotPauseRuleKey"
    ELSE "pauseReason"
  END,
  "unsubscribed" = COALESCE(("cartData"->'crmMeta'->>'unsubscribed')::boolean, "unsubscribed", false),
  "contactEmail" = COALESCE(NULLIF(TRIM("cartData"->'crmMeta'->>'contactEmail'), ''), "contactEmail"),
  "contactCountry" = COALESCE(NULLIF(TRIM("cartData"->'crmMeta'->>'contactCountry'), ''), "contactCountry"),
  "contactLanguage" = COALESCE(NULLIF(TRIM("cartData"->'crmMeta'->>'contactLanguage'), ''), "contactLanguage"),
  "contactPermission" = CASE
    WHEN ("cartData"->'crmMeta' ? 'contactPermission')
      THEN COALESCE(("cartData"->'crmMeta'->>'contactPermission')::boolean, true)
    ELSE "contactPermission"
  END
WHERE "cartData" ? 'crmMeta';

-- 2. Normalized chatbot_templates table
CREATE TABLE IF NOT EXISTS public.chatbot_templates (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  name TEXT NOT NULL,
  content TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chatbot_templates_pkey" PRIMARY KEY (id),
  CONSTRAINT "chatbot_templates_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "chatbot_templates_storeId_createdAt_idx"
  ON public.chatbot_templates ("storeId", "createdAt");

-- Backfill templates stored in store_shipping_integrations (provider = 'chatbot_templates_v1')
INSERT INTO public.chatbot_templates (id, "storeId", name, content, "createdAt", "updatedAt")
SELECT
  COALESCE(NULLIF(TRIM(tpl->>'id'), ''), (gen_random_uuid())::text),
  ssi."storeId",
  LEFT(TRIM(tpl->>'name'), 80),
  LEFT(TRIM(tpl->>'content'), 2000),
  COALESCE(NULLIF(tpl->>'createdAt', '')::timestamp, CURRENT_TIMESTAMP),
  CURRENT_TIMESTAMP
FROM public.store_shipping_integrations ssi
CROSS JOIN LATERAL jsonb_array_elements(
  CASE
    WHEN jsonb_typeof(ssi.config->'templates') = 'array' THEN ssi.config->'templates'
    ELSE '[]'::jsonb
  END
) AS tpl
WHERE ssi.provider = 'chatbot_templates_v1'
  AND NULLIF(TRIM(tpl->>'name'), '') IS NOT NULL
  AND NULLIF(TRIM(tpl->>'content'), '') IS NOT NULL
ON CONFLICT (id) DO NOTHING;

-- Remove temporary workaround rows from store_shipping_integrations after migration
DELETE FROM public.store_shipping_integrations
WHERE provider = 'chatbot_templates_v1';

ALTER TABLE public.chatbot_templates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "chatbot_templates_owner_all" ON public.chatbot_templates;
CREATE POLICY "chatbot_templates_owner_all"
  ON public.chatbot_templates FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.chatbot_templates TO authenticated, service_role;

-- 3. Ensure promotions and promotion_history have FKs, RLS, GRANTs & Realtime
CREATE TABLE IF NOT EXISTS public.promotions (
  id text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  "storeId" text NOT NULL,
  name text NOT NULL,
  type text NOT NULL DEFAULT 'descuento',
  "discountMode" text DEFAULT 'porcentaje',
  "discountValue" numeric(10,2) DEFAULT 0,
  "minPurchase" numeric(10,2),
  "maxDiscountCap" numeric(10,2),
  "buyQuantity" integer,
  "payQuantity" integer,
  "giftDescription" text,
  scope text NOT NULL DEFAULT 'todo_catalogo',
  "productIds" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "tagFilterMode" text NOT NULL DEFAULT 'todos',
  "categoryNames" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "excludedProductIds" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "firstPurchaseOnly" boolean NOT NULL DEFAULT false,
  code text,
  "startDate" text,
  "endDate" text,
  "maxTotalUses" integer,
  "maxUsesPerCustomer" integer,
  "isActive" boolean NOT NULL DEFAULT true,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "promotions_store_idx"
  ON public.promotions ("storeId", "createdAt" DESC);

CREATE TABLE IF NOT EXISTS public.promotion_history (
  id text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  "storeId" text NOT NULL,
  action text NOT NULL,
  summary text NOT NULL,
  "actorLabel" text NOT NULL DEFAULT 'Tú · desde el panel',
  "targetPromotionId" text NOT NULL,
  "previousPromotion" jsonb,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "promotion_history_store_idx"
  ON public.promotion_history ("storeId", "createdAt" DESC);

-- Clean up any orphaned promotion rows before adding FK constraints
DELETE FROM public.promotions p
WHERE NOT EXISTS (SELECT 1 FROM public.stores s WHERE s.id = p."storeId");

DELETE FROM public.promotion_history ph
WHERE NOT EXISTS (SELECT 1 FROM public.stores s WHERE s.id = ph."storeId");

DO $$ BEGIN
  ALTER TABLE public.promotions
    ADD CONSTRAINT "promotions_storeId_fkey"
    FOREIGN KEY ("storeId") REFERENCES public.stores(id)
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.promotion_history
    ADD CONSTRAINT "promotion_history_storeId_fkey"
    FOREIGN KEY ("storeId") REFERENCES public.stores(id)
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "promotions_owner_all" ON public.promotions;
CREATE POLICY "promotions_owner_all"
  ON public.promotions FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());

ALTER TABLE public.promotion_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "promotion_history_owner_all" ON public.promotion_history;
CREATE POLICY "promotion_history_owner_all"
  ON public.promotion_history FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.promotions TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.promotion_history TO authenticated, service_role;

-- 4. Supabase Realtime coverage
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chatbot_templates') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.chatbot_templates;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'promotions') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.promotions;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'promotion_history') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.promotion_history;
    END IF;
  END IF;
  ALTER TABLE public.chatbot_templates REPLICA IDENTITY FULL;
  ALTER TABLE public.promotions REPLICA IDENTITY FULL;
  ALTER TABLE public.promotion_history REPLICA IDENTITY FULL;
END $$;
