-- Normalización completa de Flujos y Reglas del Agente IA + Sesiones persistentes del Copiloto Maya + RLS
-- Migración idempotente (Expand + Indexes + Constraints + RLS)

-- ============================================================================
-- 1. COLUMNAS ADICIONALES EN chatbot_agent_configs
-- ============================================================================
ALTER TABLE public.chatbot_agent_configs
  ADD COLUMN IF NOT EXISTS "canvasMode" TEXT NOT NULL DEFAULT 'flujo',
  ADD COLUMN IF NOT EXISTS "copilotAutoApply" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "copilotAutoApplyExpiresAt" TIMESTAMPTZ(6);

-- ============================================================================
-- 2. agent_flow_nodes
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.agent_flow_nodes (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "isPublished" BOOLEAN NOT NULL DEFAULT false,
  "nodeKey" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'flow',
  "presetKey" TEXT,
  "title" TEXT NOT NULL,
  "subtitle" TEXT NOT NULL DEFAULT '',
  "categoryBadge" TEXT NOT NULL DEFAULT 'Flujo',
  "iconKind" TEXT NOT NULL DEFAULT 'sparkle',
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "accessibleFromAnywhere" BOOLEAN NOT NULL DEFAULT false,
  "accessibleCondition" TEXT,
  "prompt" TEXT NOT NULL DEFAULT '',
  "stepsInstructions" TEXT NOT NULL DEFAULT '',
  "additionalInstructions" TEXT NOT NULL DEFAULT '',
  "sendMode" TEXT NOT NULL DEFAULT 'texto',
  "greetingSendMode" TEXT NOT NULL DEFAULT 'adapted',
  "greetingFallbackMessage" TEXT,
  "askSlotsMode" TEXT NOT NULL DEFAULT 'uno_por_uno',
  "presentationMode" TEXT NOT NULL DEFAULT 'detalle',
  "photoCaptionMode" TEXT NOT NULL DEFAULT 'nombre_precio',
  "minPhotos" INTEGER NOT NULL DEFAULT 1,
  "maxPhotos" INTEGER NOT NULL DEFAULT 5,
  "activeCheckoutVariationId" TEXT,
  "posX" INTEGER NOT NULL DEFAULT 250,
  "posY" INTEGER NOT NULL DEFAULT 112,
  "orderCreationPosX" INTEGER,
  "orderCreationPosY" INTEGER,
  "messages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "agent_flow_nodes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agent_flow_nodes_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "agent_flow_nodes_storeId_isPublished_nodeKey_key"
  ON public.agent_flow_nodes ("storeId", "isPublished", "nodeKey");
CREATE INDEX IF NOT EXISTS "agent_flow_nodes_storeId_isPublished_sortOrder_idx"
  ON public.agent_flow_nodes ("storeId", "isPublished", "sortOrder");

ALTER TABLE public.agent_flow_nodes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "agent_flow_nodes_tenant_all" ON public.agent_flow_nodes;
CREATE POLICY "agent_flow_nodes_tenant_all"
  ON public.agent_flow_nodes
  FOR ALL
  TO authenticated
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_flow_nodes TO authenticated, service_role;

-- ============================================================================
-- 3. agent_flow_edges
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.agent_flow_edges (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "isPublished" BOOLEAN NOT NULL DEFAULT false,
  "edgeKey" TEXT NOT NULL,
  "fromNodeKey" TEXT NOT NULL,
  "toNodeKey" TEXT NOT NULL,
  "fromNodeId" TEXT,
  "toNodeId" TEXT,
  "condition" TEXT NOT NULL DEFAULT '',
  "conditionType" TEXT NOT NULL DEFAULT 'ai_conversation',
  "autoSkipMatch" TEXT NOT NULL DEFAULT 'all',
  "structuredRulesJson" JSONB,
  "autoSkipRulesJson" JSONB,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "agent_flow_edges_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agent_flow_edges_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "agent_flow_edges_fromNodeId_fkey" FOREIGN KEY ("fromNodeId") REFERENCES public.agent_flow_nodes("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "agent_flow_edges_toNodeId_fkey" FOREIGN KEY ("toNodeId") REFERENCES public.agent_flow_nodes("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "agent_flow_edges_storeId_isPublished_edgeKey_key"
  ON public.agent_flow_edges ("storeId", "isPublished", "edgeKey");
CREATE INDEX IF NOT EXISTS "agent_flow_edges_storeId_isPublished_sortOrder_idx"
  ON public.agent_flow_edges ("storeId", "isPublished", "sortOrder");
CREATE INDEX IF NOT EXISTS "agent_flow_edges_fromNodeId_idx" ON public.agent_flow_edges ("fromNodeId");
CREATE INDEX IF NOT EXISTS "agent_flow_edges_toNodeId_idx" ON public.agent_flow_edges ("toNodeId");

ALTER TABLE public.agent_flow_edges ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "agent_flow_edges_tenant_all" ON public.agent_flow_edges;
CREATE POLICY "agent_flow_edges_tenant_all"
  ON public.agent_flow_edges
  FOR ALL
  TO authenticated
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_flow_edges TO authenticated, service_role;

-- ============================================================================
-- 4. agent_flow_data_slots
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.agent_flow_data_slots (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "nodeId" TEXT NOT NULL,
  "slotKey" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "slotType" TEXT NOT NULL DEFAULT 'Texto',
  "required" BOOLEAN NOT NULL DEFAULT false,
  "description" TEXT NOT NULL DEFAULT '',
  "options" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "agent_flow_data_slots_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agent_flow_data_slots_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES public.agent_flow_nodes("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "agent_flow_data_slots_nodeId_slotKey_key"
  ON public.agent_flow_data_slots ("nodeId", "slotKey");
CREATE INDEX IF NOT EXISTS "agent_flow_data_slots_nodeId_sortOrder_idx"
  ON public.agent_flow_data_slots ("nodeId", "sortOrder");

ALTER TABLE public.agent_flow_data_slots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "agent_flow_data_slots_tenant_all" ON public.agent_flow_data_slots;
CREATE POLICY "agent_flow_data_slots_tenant_all"
  ON public.agent_flow_data_slots
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.agent_flow_nodes n
      WHERE n.id = "nodeId" AND (public.owns_store(n."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.agent_flow_nodes n
      WHERE n.id = "nodeId" AND (public.owns_store(n."storeId"::text) OR public.is_admin())
    )
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_flow_data_slots TO authenticated, service_role;

-- ============================================================================
-- 5. agent_flow_auto_rules
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.agent_flow_auto_rules (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "nodeId" TEXT NOT NULL,
  "ruleKey" TEXT NOT NULL,
  "whenCondition" TEXT NOT NULL DEFAULT '',
  "actionType" TEXT NOT NULL DEFAULT 'send_product',
  "productId" TEXT,
  "categoryId" TEXT,
  "categoryName" TEXT,
  "customInstruction" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "agent_flow_auto_rules_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agent_flow_auto_rules_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES public.agent_flow_nodes("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "agent_flow_auto_rules_productId_fkey" FOREIGN KEY ("productId") REFERENCES public.products("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "agent_flow_auto_rules_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES public.categories("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "agent_flow_auto_rules_nodeId_ruleKey_key"
  ON public.agent_flow_auto_rules ("nodeId", "ruleKey");
CREATE INDEX IF NOT EXISTS "agent_flow_auto_rules_nodeId_sortOrder_idx"
  ON public.agent_flow_auto_rules ("nodeId", "sortOrder");
CREATE INDEX IF NOT EXISTS "agent_flow_auto_rules_productId_idx" ON public.agent_flow_auto_rules ("productId");
CREATE INDEX IF NOT EXISTS "agent_flow_auto_rules_categoryId_idx" ON public.agent_flow_auto_rules ("categoryId");

ALTER TABLE public.agent_flow_auto_rules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "agent_flow_auto_rules_tenant_all" ON public.agent_flow_auto_rules;
CREATE POLICY "agent_flow_auto_rules_tenant_all"
  ON public.agent_flow_auto_rules
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.agent_flow_nodes n
      WHERE n.id = "nodeId" AND (public.owns_store(n."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.agent_flow_nodes n
      WHERE n.id = "nodeId" AND (public.owns_store(n."storeId"::text) OR public.is_admin())
    )
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_flow_auto_rules TO authenticated, service_role;

-- ============================================================================
-- 6. agent_flow_media_items
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.agent_flow_media_items (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "nodeId" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'attachment',
  "itemKey" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'text',
  "text" TEXT,
  "url" TEXT,
  "name" TEXT,
  "mimeType" TEXT,
  "sizeLabel" TEXT,
  "durationSec" INTEGER,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "agent_flow_media_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agent_flow_media_items_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES public.agent_flow_nodes("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "agent_flow_media_items_nodeId_itemKey_key"
  ON public.agent_flow_media_items ("nodeId", "itemKey");
CREATE INDEX IF NOT EXISTS "agent_flow_media_items_nodeId_role_sortOrder_idx"
  ON public.agent_flow_media_items ("nodeId", "role", "sortOrder");

ALTER TABLE public.agent_flow_media_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "agent_flow_media_items_tenant_all" ON public.agent_flow_media_items;
CREATE POLICY "agent_flow_media_items_tenant_all"
  ON public.agent_flow_media_items
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.agent_flow_nodes n
      WHERE n.id = "nodeId" AND (public.owns_store(n."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.agent_flow_nodes n
      WHERE n.id = "nodeId" AND (public.owns_store(n."storeId"::text) OR public.is_admin())
    )
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_flow_media_items TO authenticated, service_role;

-- ============================================================================
-- 7. agent_checkout_variations & agent_checkout_variation_deliveries
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.agent_checkout_variations (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "nodeId" TEXT NOT NULL,
  "variationKey" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "isSystem" BOOLEAN NOT NULL DEFAULT false,
  "onlinePaymentEnabled" BOOLEAN NOT NULL DEFAULT false,
  "paymentTimeoutValue" INTEGER NOT NULL DEFAULT 1,
  "paymentTimeoutUnit" TEXT NOT NULL DEFAULT 'Días',
  "orderSummaryTemplate" TEXT,
  "responseExample" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "agent_checkout_variations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agent_checkout_variations_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES public.agent_flow_nodes("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "agent_checkout_variations_nodeId_variationKey_key"
  ON public.agent_checkout_variations ("nodeId", "variationKey");
CREATE INDEX IF NOT EXISTS "agent_checkout_variations_nodeId_sortOrder_idx"
  ON public.agent_checkout_variations ("nodeId", "sortOrder");

ALTER TABLE public.agent_checkout_variations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "agent_checkout_variations_tenant_all" ON public.agent_checkout_variations;
CREATE POLICY "agent_checkout_variations_tenant_all"
  ON public.agent_checkout_variations
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.agent_flow_nodes n
      WHERE n.id = "nodeId" AND (public.owns_store(n."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.agent_flow_nodes n
      WHERE n.id = "nodeId" AND (public.owns_store(n."storeId"::text) OR public.is_admin())
    )
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_checkout_variations TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.agent_checkout_variation_deliveries (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "variationId" TEXT NOT NULL,
  "deliveryTypeId" TEXT NOT NULL,
  CONSTRAINT "agent_checkout_variation_deliveries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agent_checkout_variation_deliveries_variationId_fkey" FOREIGN KEY ("variationId") REFERENCES public.agent_checkout_variations("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "agent_checkout_variation_deliveries_deliveryTypeId_fkey" FOREIGN KEY ("deliveryTypeId") REFERENCES public.shipping_delivery_types("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "agent_checkout_variation_deliveries_variationId_deliveryTypeId_key"
  ON public.agent_checkout_variation_deliveries ("variationId", "deliveryTypeId");
CREATE INDEX IF NOT EXISTS "agent_checkout_variation_deliveries_deliveryTypeId_idx"
  ON public.agent_checkout_variation_deliveries ("deliveryTypeId");

ALTER TABLE public.agent_checkout_variation_deliveries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "agent_checkout_variation_deliveries_tenant_all" ON public.agent_checkout_variation_deliveries;
CREATE POLICY "agent_checkout_variation_deliveries_tenant_all"
  ON public.agent_checkout_variation_deliveries
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.agent_checkout_variations v
      JOIN public.agent_flow_nodes n ON n.id = v."nodeId"
      WHERE v.id = "variationId" AND (public.owns_store(n."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.agent_checkout_variations v
      JOIN public.agent_flow_nodes n ON n.id = v."nodeId"
      WHERE v.id = "variationId" AND (public.owns_store(n."storeId"::text) OR public.is_admin())
    )
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_checkout_variation_deliveries TO authenticated, service_role;

-- ============================================================================
-- 8. agent_copilot_sessions & agent_copilot_messages
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.agent_copilot_sessions (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "title" TEXT NOT NULL DEFAULT 'Conversación actual',
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "agent_copilot_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agent_copilot_sessions_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "agent_copilot_sessions_storeId_updatedAt_idx"
  ON public.agent_copilot_sessions ("storeId", "updatedAt" DESC);

ALTER TABLE public.agent_copilot_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "agent_copilot_sessions_tenant_all" ON public.agent_copilot_sessions;
CREATE POLICY "agent_copilot_sessions_tenant_all"
  ON public.agent_copilot_sessions
  FOR ALL
  TO authenticated
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_copilot_sessions TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.agent_copilot_messages (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "sessionId" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'user',
  "text" TEXT NOT NULL,
  "timeLabel" TEXT NOT NULL DEFAULT '',
  "isError" BOOLEAN NOT NULL DEFAULT false,
  "appliedSummary" TEXT,
  "pendingOperationsJson" JSONB,
  "suggestedProductIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "agent_copilot_messages_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agent_copilot_messages_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES public.agent_copilot_sessions("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "agent_copilot_messages_sessionId_createdAt_idx"
  ON public.agent_copilot_messages ("sessionId", "createdAt");

ALTER TABLE public.agent_copilot_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "agent_copilot_messages_tenant_all" ON public.agent_copilot_messages;
CREATE POLICY "agent_copilot_messages_tenant_all"
  ON public.agent_copilot_messages
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.agent_copilot_sessions s
      WHERE s.id = "sessionId" AND (public.owns_store(s."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.agent_copilot_sessions s
      WHERE s.id = "sessionId" AND (public.owns_store(s."storeId"::text) OR public.is_admin())
    )
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_copilot_messages TO authenticated, service_role;
