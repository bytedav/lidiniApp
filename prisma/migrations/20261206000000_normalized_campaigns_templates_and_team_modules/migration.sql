-- Normalized Campaigns, WhatsApp/Meta Templates, Buttons, Variables, Recipients, Custom Columns & Team Module Flags
-- Connects Store, ContactSegment, StoreCustomer, and ChatbotConfig with FKs, RLS, GRANTs & Realtime.

-- 1. Create Campaign enums idempotently
DO $$ BEGIN
  CREATE TYPE "CampaignType" AS ENUM ('envio', 'automatizacion');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "CampaignStatus" AS ENUM ('activo', 'apagado', 'borrador', 'programado', 'enviado');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "CampaignTemplateStatus" AS ENUM ('borrador', 'pendiente', 'aprobada', 'rechazada', 'no_enviada');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "CampaignTemplateCategory" AS ENUM ('marketing', 'utilidad');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "CampaignRecipientStatus" AS ENUM ('pendiente', 'enviado', 'fallido', 'omitido');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Extend chatbot_configs with persisted "Tu equipo" module visibility flags
ALTER TABLE public.chatbot_configs
  ADD COLUMN IF NOT EXISTS "showCampaignsModule" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "showMiWebModule" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "showCommentsModule" BOOLEAN NOT NULL DEFAULT false;

-- 3. Normalized campaign_templates
CREATE TABLE IF NOT EXISTS public.campaign_templates (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "presetKey" TEXT,
  name TEXT NOT NULL,
  "metaName" TEXT NOT NULL,
  status "CampaignTemplateStatus" NOT NULL DEFAULT 'borrador',
  "statusReason" TEXT,
  category "CampaignTemplateCategory" NOT NULL DEFAULT 'marketing',
  language TEXT NOT NULL DEFAULT 'es',
  quality TEXT,
  "headerType" TEXT NOT NULL DEFAULT 'none',
  "headerText" TEXT NOT NULL DEFAULT '',
  "bodyText" TEXT NOT NULL DEFAULT '',
  "footerText" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "campaign_templates_pkey" PRIMARY KEY (id),
  CONSTRAINT "campaign_templates_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "campaign_templates_storeId_createdAt_idx"
  ON public.campaign_templates ("storeId", "createdAt");
CREATE INDEX IF NOT EXISTS "campaign_templates_storeId_metaName_idx"
  ON public.campaign_templates ("storeId", "metaName");

-- 4. Normalized campaign_template_buttons
CREATE TABLE IF NOT EXISTS public.campaign_template_buttons (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "templateId" TEXT NOT NULL,
  "buttonType" TEXT NOT NULL DEFAULT 'quick_reply',
  text TEXT NOT NULL DEFAULT '',
  url TEXT,
  "phoneNumber" TEXT,
  "exampleValue" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "campaign_template_buttons_pkey" PRIMARY KEY (id),
  CONSTRAINT "campaign_template_buttons_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES public.campaign_templates(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "campaign_template_buttons_templateId_sortOrder_idx"
  ON public.campaign_template_buttons ("templateId", "sortOrder");

-- 5. Normalized campaign_template_variables
CREATE TABLE IF NOT EXISTS public.campaign_template_variables (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "templateId" TEXT NOT NULL,
  "varKey" TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'external_api',
  "fallbackAction" TEXT NOT NULL DEFAULT 'use_fallback',
  "fallbackValue" TEXT NOT NULL DEFAULT '',
  "sampleValue" TEXT NOT NULL DEFAULT '',
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "campaign_template_variables_pkey" PRIMARY KEY (id),
  CONSTRAINT "campaign_template_variables_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES public.campaign_templates(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "campaign_template_variables_templateId_varKey_key"
  ON public.campaign_template_variables ("templateId", "varKey");
CREATE INDEX IF NOT EXISTS "campaign_template_variables_templateId_sortOrder_idx"
  ON public.campaign_template_variables ("templateId", "sortOrder");

-- 6. Normalized campaigns (envíos y automatizaciones)
CREATE TABLE IF NOT EXISTS public.campaigns (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  name TEXT NOT NULL,
  type "CampaignType" NOT NULL DEFAULT 'envio',
  "triggerKey" TEXT,
  status "CampaignStatus" NOT NULL DEFAULT 'borrador',
  "whenLabel" TEXT NOT NULL DEFAULT 'Envío manual',
  "segmentId" TEXT,
  "builtinSegmentKey" TEXT,
  "templateId" TEXT,
  "customMessage" TEXT,
  "configJson" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "recipientCount" INTEGER NOT NULL DEFAULT 0,
  "sentCount" INTEGER NOT NULL DEFAULT 0,
  "failedCount" INTEGER NOT NULL DEFAULT 0,
  "scheduledAt" TIMESTAMP(3),
  "sentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "campaigns_pkey" PRIMARY KEY (id),
  CONSTRAINT "campaigns_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "campaigns_segmentId_fkey" FOREIGN KEY ("segmentId") REFERENCES public.contact_segments(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "campaigns_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES public.campaign_templates(id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "campaigns_storeId_type_idx"
  ON public.campaigns ("storeId", type);
CREATE INDEX IF NOT EXISTS "campaigns_storeId_createdAt_idx"
  ON public.campaigns ("storeId", "createdAt");
CREATE INDEX IF NOT EXISTS "campaigns_segmentId_idx"
  ON public.campaigns ("segmentId");
CREATE INDEX IF NOT EXISTS "campaigns_templateId_idx"
  ON public.campaigns ("templateId");

-- 7. Normalized campaign_recipients
CREATE TABLE IF NOT EXISTS public.campaign_recipients (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "campaignId" TEXT NOT NULL,
  "customerId" TEXT,
  phone TEXT NOT NULL,
  "customerName" TEXT NOT NULL DEFAULT '',
  status "CampaignRecipientStatus" NOT NULL DEFAULT 'pendiente',
  "errorMessage" TEXT,
  "sentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "campaign_recipients_pkey" PRIMARY KEY (id),
  CONSTRAINT "campaign_recipients_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES public.campaigns(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "campaign_recipients_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES public.store_customers(id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "campaign_recipients_campaignId_status_idx"
  ON public.campaign_recipients ("campaignId", status);
CREATE INDEX IF NOT EXISTS "campaign_recipients_customerId_idx"
  ON public.campaign_recipients ("customerId");

-- 8. Normalized campaign_custom_columns
CREATE TABLE IF NOT EXISTS public.campaign_custom_columns (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "tableScope" TEXT NOT NULL DEFAULT 'campaigns',
  key TEXT NOT NULL,
  label TEXT NOT NULL,
  "isVisible" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "campaign_custom_columns_pkey" PRIMARY KEY (id),
  CONSTRAINT "campaign_custom_columns_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "campaign_custom_columns_storeId_tableScope_key_key"
  ON public.campaign_custom_columns ("storeId", "tableScope", key);
CREATE INDEX IF NOT EXISTS "campaign_custom_columns_storeId_tableScope_sortOrder_idx"
  ON public.campaign_custom_columns ("storeId", "tableScope", "sortOrder");

-- 9. Row Level Security & GRANTs
ALTER TABLE public.campaign_templates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "campaign_templates_owner_all" ON public.campaign_templates;
CREATE POLICY "campaign_templates_owner_all"
  ON public.campaign_templates FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_templates TO authenticated, service_role;

ALTER TABLE public.campaign_template_buttons ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "campaign_template_buttons_owner_all" ON public.campaign_template_buttons;
CREATE POLICY "campaign_template_buttons_owner_all"
  ON public.campaign_template_buttons FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.campaign_templates ct
      WHERE ct.id = "templateId" AND (public.owns_store(ct."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.campaign_templates ct
      WHERE ct.id = "templateId" AND (public.owns_store(ct."storeId"::text) OR public.is_admin())
    )
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_template_buttons TO authenticated, service_role;

ALTER TABLE public.campaign_template_variables ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "campaign_template_variables_owner_all" ON public.campaign_template_variables;
CREATE POLICY "campaign_template_variables_owner_all"
  ON public.campaign_template_variables FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.campaign_templates ct
      WHERE ct.id = "templateId" AND (public.owns_store(ct."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.campaign_templates ct
      WHERE ct.id = "templateId" AND (public.owns_store(ct."storeId"::text) OR public.is_admin())
    )
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_template_variables TO authenticated, service_role;

ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "campaigns_owner_all" ON public.campaigns;
CREATE POLICY "campaigns_owner_all"
  ON public.campaigns FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaigns TO authenticated, service_role;

ALTER TABLE public.campaign_recipients ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "campaign_recipients_owner_all" ON public.campaign_recipients;
CREATE POLICY "campaign_recipients_owner_all"
  ON public.campaign_recipients FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.campaigns cp
      WHERE cp.id = "campaignId" AND (public.owns_store(cp."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.campaigns cp
      WHERE cp.id = "campaignId" AND (public.owns_store(cp."storeId"::text) OR public.is_admin())
    )
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_recipients TO authenticated, service_role;

ALTER TABLE public.campaign_custom_columns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "campaign_custom_columns_owner_all" ON public.campaign_custom_columns;
CREATE POLICY "campaign_custom_columns_owner_all"
  ON public.campaign_custom_columns FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_custom_columns TO authenticated, service_role;

-- 10. Seed default "Seguimiento de envíos Shalom" automation & initial "Confirmación de pedido" template for existing stores
INSERT INTO public.campaigns (id, "storeId", name, type, "triggerKey", status, "whenLabel", "configJson")
SELECT
  (gen_random_uuid())::text,
  s.id,
  'Seguimiento de envíos Shalom',
  'automatizacion'::"CampaignType",
  'shalom_tracking',
  'apagado'::"CampaignStatus",
  'Al entregar el paquete a Shalom y al llegar a la agencia',
  jsonb_build_object(
    'notifyOnDispatch', true,
    'notifyOnArrival', true,
    'dispatchMessage', 'Hola {{name}}, tu pedido #{{order_number}} ya fue entregado a Shalom. Código de seguimiento: {{tracking_code}}.',
    'arrivalMessage', 'Hola {{name}}, tu pedido #{{order_number}} ya llegó a la agencia Shalom de destino. Recuerda llevar tu DNI para recogerlo.'
  )
FROM public.stores s
WHERE s."deletedAt" IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.campaigns c
    WHERE c."storeId" = s.id AND c."triggerKey" = 'shalom_tracking'
  );

INSERT INTO public.campaign_templates (id, "storeId", "presetKey", name, "metaName", status, "statusReason", category, language, "headerType", "headerText", "bodyText", "footerText")
SELECT
  (gen_random_uuid())::text,
  s.id,
  'order_confirm',
  'Confirmación de pedido',
  'confirmacion_de_pedido',
  'no_enviada'::"CampaignTemplateStatus",
  'Las credenciales de WhatsApp/Meta aún no están configuradas.',
  'utilidad'::"CampaignTemplateCategory",
  'es',
  'none',
  '',
  'Hola, {{name}}. Recibimos tu pedido {{order_name}}: {{products}} Total: {{total_price}} Te avisamos apenas salga el envío 📦',
  ''
FROM public.stores s
WHERE s."deletedAt" IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.campaign_templates ct
    WHERE ct."storeId" = s.id AND ct."metaName" = 'confirmacion_de_pedido'
  );

-- 11. Enable Supabase Realtime + REPLICA IDENTITY FULL
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'campaigns') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.campaigns;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'campaign_templates') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_templates;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'campaign_recipients') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_recipients;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'campaign_custom_columns') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_custom_columns;
    END IF;
  END IF;
  ALTER TABLE public.campaign_templates REPLICA IDENTITY FULL;
  ALTER TABLE public.campaign_template_buttons REPLICA IDENTITY FULL;
  ALTER TABLE public.campaign_template_variables REPLICA IDENTITY FULL;
  ALTER TABLE public.campaigns REPLICA IDENTITY FULL;
  ALTER TABLE public.campaign_recipients REPLICA IDENTITY FULL;
  ALTER TABLE public.campaign_custom_columns REPLICA IDENTITY FULL;
END $$;
