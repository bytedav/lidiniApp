-- Normalized Conversaciones inbox, channel configs, pause/reactivation rules,
-- custom tags, conversation-tag N:M join table, lead temperature, ad attribution, and RLS/Realtime.

DO $$ BEGIN
  CREATE TYPE "ChatbotChannel" AS ENUM ('whatsapp', 'instagram', 'messenger', 'tiktok', 'telegram', 'webchat');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ChatbotLeadTemperature" AS ENUM ('frio', 'tibio', 'caliente');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ChatbotPauseRuleKey" AS ENUM ('manual', 'handoff', 'sale', 'cell_reply', 'history');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.chatbot_configs
  ADD COLUMN IF NOT EXISTS "sellerActive" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.chatbot_conversations
  ADD COLUMN IF NOT EXISTS "channel" "ChatbotChannel" NOT NULL DEFAULT 'whatsapp',
  ADD COLUMN IF NOT EXISTS "leadTemperature" "ChatbotLeadTemperature",
  ADD COLUMN IF NOT EXISTS "adSource" TEXT,
  ADD COLUMN IF NOT EXISTS "adTitle" TEXT,
  ADD COLUMN IF NOT EXISTS "autoResumeAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "chatbot_conversations_storeId_channel_idx"
  ON public.chatbot_conversations ("storeId", "channel");
CREATE INDEX IF NOT EXISTS "chatbot_conversations_storeId_leadTemperature_idx"
  ON public.chatbot_conversations ("storeId", "leadTemperature");

CREATE TABLE IF NOT EXISTS public.chatbot_channel_configs (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  channel "ChatbotChannel" NOT NULL,
  "isEnabled" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chatbot_channel_configs_pkey" PRIMARY KEY (id),
  CONSTRAINT "chatbot_channel_configs_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "chatbot_channel_configs_storeId_channel_key"
  ON public.chatbot_channel_configs ("storeId", channel);
CREATE INDEX IF NOT EXISTS "chatbot_channel_configs_storeId_idx"
  ON public.chatbot_channel_configs ("storeId");

CREATE TABLE IF NOT EXISTS public.chatbot_pause_rules (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "ruleKey" "ChatbotPauseRuleKey" NOT NULL,
  "whenOccurs" TEXT NOT NULL DEFAULT 'El vendedor se pausa',
  "resumeMode" TEXT NOT NULL DEFAULT 'Cuando quites la pausa manualmente',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chatbot_pause_rules_pkey" PRIMARY KEY (id),
  CONSTRAINT "chatbot_pause_rules_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "chatbot_pause_rules_storeId_ruleKey_key"
  ON public.chatbot_pause_rules ("storeId", "ruleKey");
CREATE INDEX IF NOT EXISTS "chatbot_pause_rules_storeId_idx"
  ON public.chatbot_pause_rules ("storeId");

CREATE TABLE IF NOT EXISTS public.chatbot_tags (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#164e43',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chatbot_tags_pkey" PRIMARY KEY (id),
  CONSTRAINT "chatbot_tags_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "chatbot_tags_storeId_name_key"
  ON public.chatbot_tags ("storeId", name);
CREATE INDEX IF NOT EXISTS "chatbot_tags_storeId_idx"
  ON public.chatbot_tags ("storeId");

CREATE TABLE IF NOT EXISTS public.chatbot_conversation_tags (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "conversationId" TEXT NOT NULL,
  "tagId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chatbot_conversation_tags_pkey" PRIMARY KEY (id),
  CONSTRAINT "chatbot_conversation_tags_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES public.chatbot_conversations(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "chatbot_conversation_tags_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES public.chatbot_tags(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "chatbot_conversation_tags_conversationId_tagId_key"
  ON public.chatbot_conversation_tags ("conversationId", "tagId");
CREATE INDEX IF NOT EXISTS "chatbot_conversation_tags_conversationId_idx"
  ON public.chatbot_conversation_tags ("conversationId");
CREATE INDEX IF NOT EXISTS "chatbot_conversation_tags_tagId_idx"
  ON public.chatbot_conversation_tags ("tagId");

-- Backfill normalized channel configs & pause rules for existing stores
INSERT INTO public.chatbot_channel_configs ("id", "storeId", "channel", "isEnabled", "createdAt", "updatedAt")
SELECT
  (gen_random_uuid())::text,
  s.id,
  ch.channel::"ChatbotChannel",
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM public.stores s
CROSS JOIN (
  VALUES ('whatsapp'), ('instagram'), ('messenger'), ('tiktok')
) AS ch(channel)
ON CONFLICT ("storeId", "channel") DO NOTHING;

INSERT INTO public.chatbot_pause_rules ("id", "storeId", "ruleKey", "whenOccurs", "resumeMode", "createdAt", "updatedAt")
SELECT
  (gen_random_uuid())::text,
  s.id,
  r.rule_key::"ChatbotPauseRuleKey",
  r.when_occurs,
  r.resume_mode,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM public.stores s
CROSS JOIN (
  VALUES
    ('manual', 'El vendedor se pausa', 'Cuando quites la pausa manualmente'),
    ('handoff', 'El vendedor se pausa', 'Cuando quites la pausa manualmente'),
    ('sale', 'No se pausa por este motivo', 'Cuando quites la pausa manualmente'),
    ('cell_reply', 'El vendedor se pausa', 'Cuando quites la pausa manualmente'),
    ('history', 'El vendedor se pausa', 'Cuando quites la pausa manualmente')
) AS r(rule_key, when_occurs, resume_mode)
ON CONFLICT ("storeId", "ruleKey") DO NOTHING;

-- RLS policies
ALTER TABLE public.chatbot_channel_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chatbot_pause_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chatbot_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chatbot_conversation_tags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chatbot_channel_configs_owner_all" ON public.chatbot_channel_configs;
CREATE POLICY "chatbot_channel_configs_owner_all"
  ON public.chatbot_channel_configs FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());

DROP POLICY IF EXISTS "chatbot_pause_rules_owner_all" ON public.chatbot_pause_rules;
CREATE POLICY "chatbot_pause_rules_owner_all"
  ON public.chatbot_pause_rules FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());

DROP POLICY IF EXISTS "chatbot_tags_owner_all" ON public.chatbot_tags;
CREATE POLICY "chatbot_tags_owner_all"
  ON public.chatbot_tags FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());

DROP POLICY IF EXISTS "chatbot_conversation_tags_owner_all" ON public.chatbot_conversation_tags;
CREATE POLICY "chatbot_conversation_tags_owner_all"
  ON public.chatbot_conversation_tags FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.chatbot_conversations cc
      WHERE cc.id = "conversationId"
        AND (public.owns_store(cc."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.chatbot_conversations cc
      WHERE cc.id = "conversationId"
        AND (public.owns_store(cc."storeId"::text) OR public.is_admin())
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.chatbot_channel_configs TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chatbot_pause_rules TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chatbot_tags TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chatbot_conversation_tags TO authenticated, service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chatbot_channel_configs') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.chatbot_channel_configs;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chatbot_pause_rules') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.chatbot_pause_rules;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chatbot_tags') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.chatbot_tags;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chatbot_conversation_tags') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.chatbot_conversation_tags;
    END IF;
  END IF;
  ALTER TABLE public.chatbot_channel_configs REPLICA IDENTITY FULL;
  ALTER TABLE public.chatbot_pause_rules REPLICA IDENTITY FULL;
  ALTER TABLE public.chatbot_tags REPLICA IDENTITY FULL;
  ALTER TABLE public.chatbot_conversation_tags REPLICA IDENTITY FULL;
END $$;
