-- Chatbot WhatsApp (Evolution API + IA) tables, enums, RLS & Realtime

DO $$ BEGIN
  CREATE TYPE "ChatbotPlanStatus" AS ENUM ('inactive', 'trial', 'active', 'expired', 'pending_payment');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ChatbotConnectionStatus" AS ENUM ('disconnected', 'connecting', 'qr', 'connected');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ChatbotConversationMode" AS ENUM ('IA', 'PERSONAL');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ChatbotMessageSender" AS ENUM ('client', 'bot', 'store');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ChatbotDeliveryStatus" AS ENUM ('sent', 'delivered', 'read', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS "chatbotConversationId" TEXT;

CREATE INDEX IF NOT EXISTS "orders_chatbotConversationId_idx"
  ON public.orders ("chatbotConversationId");

CREATE TABLE IF NOT EXISTS public.chatbot_configs (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "isEnabled" BOOLEAN NOT NULL DEFAULT false,
  "trialUsed" BOOLEAN NOT NULL DEFAULT false,
  "trialStartedAt" TIMESTAMP(3),
  "serviceExpiresAt" TIMESTAMP(3),
  "planStatus" "ChatbotPlanStatus" NOT NULL DEFAULT 'inactive',
  "evolutionInstanceName" TEXT,
  "connectionStatus" "ChatbotConnectionStatus" NOT NULL DEFAULT 'disconnected',
  "hasConnectedBefore" BOOLEAN NOT NULL DEFAULT false,
  "connectedPhone" TEXT,
  "lastQrCode" TEXT,
  "lastQrAt" TIMESTAMP(3),
  "lastHealthCheckAt" TIMESTAMP(3),
  "disconnectNotifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chatbot_configs_pkey" PRIMARY KEY (id),
  CONSTRAINT "chatbot_configs_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "chatbot_configs_storeId_key" ON public.chatbot_configs ("storeId");
CREATE UNIQUE INDEX IF NOT EXISTS "chatbot_configs_evolutionInstanceName_key" ON public.chatbot_configs ("evolutionInstanceName");

CREATE TABLE IF NOT EXISTS public.chatbot_payment_requests (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  amount DECIMAL(10, 2) NOT NULL,
  days INTEGER NOT NULL DEFAULT 30,
  "receiptUrl" TEXT,
  "receiptName" TEXT,
  "operationCode" TEXT,
  notes TEXT,
  status "BalanceTransactionStatus" NOT NULL DEFAULT 'pendiente_verificacion',
  "adminNotes" TEXT,
  "reviewedByUserId" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chatbot_payment_requests_pkey" PRIMARY KEY (id),
  CONSTRAINT "chatbot_payment_requests_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "chatbot_payment_requests_storeId_status_idx"
  ON public.chatbot_payment_requests ("storeId", status);

CREATE TABLE IF NOT EXISTS public.chatbot_conversations (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "customerPhone" TEXT NOT NULL,
  "customerName" TEXT,
  mode "ChatbotConversationMode" NOT NULL DEFAULT 'IA',
  completed BOOLEAN NOT NULL DEFAULT false,
  "unreadCount" INTEGER NOT NULL DEFAULT 0,
  "cartData" JSONB NOT NULL DEFAULT '{"items":[],"checkout":{},"step":"menu"}'::jsonb,
  "cartUpdatedAt" TIMESTAMP(3),
  "rateLimitWindowStart" TIMESTAMP(3),
  "rateLimitCount" INTEGER NOT NULL DEFAULT 0,
  "rateLimitBlockedUntil" TIMESTAMP(3),
  "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastMessagePreview" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chatbot_conversations_pkey" PRIMARY KEY (id),
  CONSTRAINT "chatbot_conversations_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "chatbot_conversations_storeId_customerPhone_key"
  ON public.chatbot_conversations ("storeId", "customerPhone");
CREATE INDEX IF NOT EXISTS "chatbot_conversations_storeId_lastMessageAt_idx"
  ON public.chatbot_conversations ("storeId", "lastMessageAt");

CREATE TABLE IF NOT EXISTS public.chatbot_messages (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "conversationId" TEXT NOT NULL,
  sender "ChatbotMessageSender" NOT NULL,
  text TEXT NOT NULL,
  "externalMessageId" TEXT,
  "deliveryStatus" "ChatbotDeliveryStatus" NOT NULL DEFAULT 'sent',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chatbot_messages_pkey" PRIMARY KEY (id),
  CONSTRAINT "chatbot_messages_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES public.chatbot_conversations(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "chatbot_messages_conversationId_createdAt_idx"
  ON public.chatbot_messages ("conversationId", "createdAt");
CREATE INDEX IF NOT EXISTS "chatbot_messages_externalMessageId_idx"
  ON public.chatbot_messages ("externalMessageId");

-- RLS policies
ALTER TABLE public.chatbot_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chatbot_payment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chatbot_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chatbot_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chatbot_configs_owner_all" ON public.chatbot_configs;
CREATE POLICY "chatbot_configs_owner_all"
  ON public.chatbot_configs FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());

DROP POLICY IF EXISTS "chatbot_payment_requests_owner_all" ON public.chatbot_payment_requests;
CREATE POLICY "chatbot_payment_requests_owner_all"
  ON public.chatbot_payment_requests FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());

DROP POLICY IF EXISTS "chatbot_conversations_owner_all" ON public.chatbot_conversations;
CREATE POLICY "chatbot_conversations_owner_all"
  ON public.chatbot_conversations FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());

DROP POLICY IF EXISTS "chatbot_messages_owner_all" ON public.chatbot_messages;
CREATE POLICY "chatbot_messages_owner_all"
  ON public.chatbot_messages FOR ALL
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

GRANT SELECT, INSERT, UPDATE, DELETE ON public.chatbot_configs TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chatbot_payment_requests TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chatbot_conversations TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chatbot_messages TO authenticated, service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chatbot_configs') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.chatbot_configs;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chatbot_conversations') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.chatbot_conversations;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chatbot_messages') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.chatbot_messages;
    END IF;
  END IF;
  ALTER TABLE public.chatbot_configs REPLICA IDENTITY FULL;
  ALTER TABLE public.chatbot_conversations REPLICA IDENTITY FULL;
  ALTER TABLE public.chatbot_messages REPLICA IDENTITY FULL;
END $$;
