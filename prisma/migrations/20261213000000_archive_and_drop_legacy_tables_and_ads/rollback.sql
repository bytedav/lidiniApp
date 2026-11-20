-- ROLLBACK REVERSIBLE para 20261213000000_archive_and_drop_legacy_tables_and_ads

ALTER TABLE public.chatbot_conversations
  ADD COLUMN IF NOT EXISTS "adSource" text,
  ADD COLUMN IF NOT EXISTS "adTitle" text;

DO $$
BEGIN
  IF to_regclass('archivo_20261120.chatbot_conversations_ads') IS NOT NULL THEN
    UPDATE public.chatbot_conversations cv
    SET "adSource" = b."adSource",
        "adTitle" = b."adTitle"
    FROM archivo_20261120.chatbot_conversations_ads b
    WHERE b.id = cv.id;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.chatbot_templates (
  id text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  "storeId" text NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name text NOT NULL,
  content text NOT NULL,
  "createdAt" timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  shortcut text,
  category text NOT NULL DEFAULT 'general',
  "isActive" boolean NOT NULL DEFAULT true,
  "sortOrder" integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS "chatbot_templates_storeId_createdAt_idx" ON public.chatbot_templates("storeId", "createdAt");
CREATE INDEX IF NOT EXISTS "chatbot_templates_storeId_isActive_sortOrder_idx" ON public.chatbot_templates("storeId", "isActive", "sortOrder");
ALTER TABLE public.chatbot_templates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "chatbot_templates_owner_all" ON public.chatbot_templates;
CREATE POLICY "chatbot_templates_owner_all" ON public.chatbot_templates
  FOR ALL USING (public.owns_store("storeId") OR public.is_admin())
  WITH CHECK (public.owns_store("storeId") OR public.is_admin());

DO $$
BEGIN
  IF to_regclass('archivo_20261120.chatbot_templates') IS NOT NULL THEN
    INSERT INTO public.chatbot_templates SELECT * FROM archivo_20261120.chatbot_templates ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.store_shipping_integrations (
  id text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  "storeId" text NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  provider text NOT NULL,
  "isConnected" boolean NOT NULL DEFAULT false,
  "accountUser" text,
  "accountCode" text,
  "documentNumber" text,
  "originAgency" text,
  config jsonb,
  "connectedAt" timestamp(3) without time zone,
  "updatedAt" timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("storeId", provider)
);
ALTER TABLE public.store_shipping_integrations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "store_shipping_integrations_owner_all" ON public.store_shipping_integrations;
CREATE POLICY "store_shipping_integrations_owner_all" ON public.store_shipping_integrations
  FOR ALL USING (public.owns_store("storeId") OR public.is_admin())
  WITH CHECK (public.owns_store("storeId") OR public.is_admin());

DO $$
BEGIN
  IF to_regclass('archivo_20261120.store_shipping_integrations') IS NOT NULL THEN
    INSERT INTO public.store_shipping_integrations SELECT * FROM archivo_20261120.store_shipping_integrations ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;
