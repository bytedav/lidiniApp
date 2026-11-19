-- FASE 4 — Normalización incremental (Expand -> Backfill -> Verify), RLS, Índices, Bitácoras y Corrección RPC admin_delete_store
-- Migración reversible: ver rollback.sql en la misma carpeta para revertir de forma segura.

-- ============================================================================
-- 1. EXPAND: Columnas incrementales en modelos existentes
-- ============================================================================
ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'PEN';

ALTER TABLE public.store_customers
  ADD COLUMN IF NOT EXISTS "memorySummary" TEXT,
  ADD COLUMN IF NOT EXISTS "memoryUpdatedAt" TIMESTAMPTZ(6);

ALTER TABLE public.chatbot_templates
  ADD COLUMN IF NOT EXISTS "shortcut" TEXT,
  ADD COLUMN IF NOT EXISTS "category" TEXT NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS "chatbot_templates_storeId_isActive_sortOrder_idx"
  ON public.chatbot_templates ("storeId", "isActive", "sortOrder");

-- ============================================================================
-- 2. MODELO EXPLICITO Y SEGURIDAD RLS PARA chatbot_agent_configs
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.chatbot_agent_configs (
  "storeId" TEXT NOT NULL,
  "draftJson" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "publishedJson" JSONB,
  "publishedAt" TEXT,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "chatbot_agent_configs_pkey" PRIMARY KEY ("storeId"),
  CONSTRAINT "chatbot_agent_configs_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Eliminar filas huérfanas preexistentes antes de asegurar integridad referencial si alguna quedó de DDL previo
DELETE FROM public.chatbot_agent_configs cac
WHERE NOT EXISTS (SELECT 1 FROM public.stores s WHERE s.id = cac."storeId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chatbot_agent_configs_storeId_fkey'
  ) THEN
    ALTER TABLE public.chatbot_agent_configs
      ADD CONSTRAINT "chatbot_agent_configs_storeId_fkey"
      FOREIGN KEY ("storeId") REFERENCES public.stores("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE public.chatbot_agent_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chatbot_agent_configs_tenant_all" ON public.chatbot_agent_configs;
CREATE POLICY "chatbot_agent_configs_tenant_all"
  ON public.chatbot_agent_configs
  FOR ALL
  TO authenticated
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.chatbot_agent_configs TO authenticated, service_role;

-- ============================================================================
-- 3. BACKFILL IDEMPOTENTE: ChatbotConversation -> StoreCustomer (Fuente única CRM)
-- ============================================================================
INSERT INTO public.store_customers (
  id,
  "storeId",
  name,
  phone,
  "countryCode",
  email,
  channel,
  country,
  language,
  "optInStatus",
  "optInSource",
  "lastActivityAt",
  "createdAt",
  "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  cc."storeId",
  COALESCE(NULLIF(TRIM(cc."customerName"), ''), COALESCE(NULLIF(regexp_replace(COALESCE(cc."realPhone", cc."customerPhone"), '\D', '', 'g'), ''), cc."customerPhone")),
  COALESCE(NULLIF(regexp_replace(COALESCE(cc."realPhone", cc."customerPhone"), '\D', '', 'g'), ''), cc."customerPhone"),
  '+51',
  NULLIF(TRIM(cc."contactEmail"), ''),
  cc.channel,
  NULLIF(TRIM(cc."contactCountry"), ''),
  NULLIF(TRIM(cc."contactLanguage"), ''),
  CASE
    WHEN cc.unsubscribed THEN 'de_baja'::"ContactOptInStatus"
    WHEN cc."contactPermission" THEN 'confirmado'::"ContactOptInStatus"
    ELSE 'sin_confirmar'::"ContactOptInStatus"
  END,
  'chatbot_backfill',
  cc."lastMessageAt",
  cc."createdAt",
  NOW()
FROM public.chatbot_conversations cc
WHERE cc."customerId" IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.store_customers sc
    WHERE sc."storeId" = cc."storeId"
      AND sc.phone = COALESCE(NULLIF(regexp_replace(COALESCE(cc."realPhone", cc."customerPhone"), '\D', '', 'g'), ''), cc."customerPhone")
  );

UPDATE public.chatbot_conversations cc
SET "customerId" = sc.id
FROM public.store_customers sc
WHERE cc."customerId" IS NULL
  AND sc."storeId" = cc."storeId"
  AND sc.phone = COALESCE(NULLIF(regexp_replace(COALESCE(cc."realPhone", cc."customerPhone"), '\D', '', 'g'), ''), cc."customerPhone");

-- Enriquecer campos faltantes en StoreCustomer sin sobrescribir datos maestros existentes
UPDATE public.store_customers sc
SET
  email = COALESCE(NULLIF(TRIM(sc.email), ''), NULLIF(TRIM(cc."contactEmail"), '')),
  country = COALESCE(NULLIF(TRIM(sc.country), ''), NULLIF(TRIM(cc."contactCountry"), '')),
  language = COALESCE(NULLIF(TRIM(sc.language), ''), NULLIF(TRIM(cc."contactLanguage"), ''))
FROM public.chatbot_conversations cc
WHERE cc."customerId" = sc.id
  AND (
    (NULLIF(TRIM(sc.email), '') IS NULL AND NULLIF(TRIM(cc."contactEmail"), '') IS NOT NULL) OR
    (NULLIF(TRIM(sc.country), '') IS NULL AND NULLIF(TRIM(cc."contactCountry"), '') IS NOT NULL) OR
    (NULLIF(TRIM(sc.language), '') IS NULL AND NULLIF(TRIM(cc."contactLanguage"), '') IS NOT NULL)
  );

-- ============================================================================
-- 4. NUEVAS TABLAS DE TRAZABILIDAD, VERSIONADO Y AUDITORIA IA + RLS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.chatbot_agent_config_versions (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "versionNumber" INTEGER NOT NULL,
  "snapshotJson" JSONB NOT NULL,
  "changeSummary" TEXT,
  "actorLabel" TEXT NOT NULL DEFAULT 'Tienda',
  "publishedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "chatbot_agent_config_versions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chatbot_agent_config_versions_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "chatbot_agent_config_versions_storeId_versionNumber_key"
  ON public.chatbot_agent_config_versions ("storeId", "versionNumber");
CREATE INDEX IF NOT EXISTS "chatbot_agent_config_versions_storeId_publishedAt_idx"
  ON public.chatbot_agent_config_versions ("storeId", "publishedAt" DESC);

ALTER TABLE public.chatbot_agent_config_versions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "chatbot_agent_config_versions_tenant_all" ON public.chatbot_agent_config_versions;
CREATE POLICY "chatbot_agent_config_versions_tenant_all"
  ON public.chatbot_agent_config_versions
  FOR ALL
  TO authenticated
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chatbot_agent_config_versions TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.product_price_history (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "variantOptionId" TEXT,
  "oldPrice" DECIMAL(10, 2) NOT NULL,
  "newPrice" DECIMAL(10, 2) NOT NULL,
  "actorType" TEXT NOT NULL DEFAULT 'panel',
  "actorLabel" TEXT NOT NULL DEFAULT 'Tienda',
  "reason" TEXT,
  "batchId" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "product_price_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "product_price_history_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "product_price_history_productId_fkey" FOREIGN KEY ("productId") REFERENCES public.products("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "product_price_history_storeId_createdAt_idx"
  ON public.product_price_history ("storeId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "product_price_history_productId_createdAt_idx"
  ON public.product_price_history ("productId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "product_price_history_batchId_idx"
  ON public.product_price_history ("batchId");

ALTER TABLE public.product_price_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "product_price_history_tenant_all" ON public.product_price_history;
CREATE POLICY "product_price_history_tenant_all"
  ON public.product_price_history
  FOR ALL
  TO authenticated
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());
GRANT SELECT, INSERT ON public.product_price_history TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.stock_movements (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "variantOptionId" TEXT,
  "orderId" TEXT,
  "delta" INTEGER NOT NULL,
  "previousQty" INTEGER,
  "newQty" INTEGER,
  "movementType" TEXT NOT NULL,
  "actorType" TEXT NOT NULL DEFAULT 'panel',
  "actorLabel" TEXT NOT NULL DEFAULT 'Tienda',
  "notes" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "stock_movements_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "stock_movements_productId_fkey" FOREIGN KEY ("productId") REFERENCES public.products("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "stock_movements_storeId_createdAt_idx"
  ON public.stock_movements ("storeId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "stock_movements_productId_createdAt_idx"
  ON public.stock_movements ("productId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "stock_movements_orderId_idx"
  ON public.stock_movements ("orderId");

ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "stock_movements_tenant_all" ON public.stock_movements;
CREATE POLICY "stock_movements_tenant_all"
  ON public.stock_movements
  FOR ALL
  TO authenticated
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());
GRANT SELECT, INSERT ON public.stock_movements TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.ai_action_logs (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "userId" TEXT,
  "mode" TEXT NOT NULL DEFAULT 'administracion',
  "channel" TEXT NOT NULL DEFAULT 'panel',
  "conversationId" TEXT,
  "toolName" TEXT NOT NULL,
  "argsJson" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "beforeJson" JSONB,
  "afterJson" JSONB,
  "summary" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'executed',
  "reversible" BOOLEAN NOT NULL DEFAULT false,
  "revertedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "ai_action_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ai_action_logs_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "ai_action_logs_storeId_createdAt_idx"
  ON public.ai_action_logs ("storeId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "ai_action_logs_storeId_toolName_idx"
  ON public.ai_action_logs ("storeId", "toolName");
CREATE INDEX IF NOT EXISTS "ai_action_logs_storeId_status_idx"
  ON public.ai_action_logs ("storeId", "status");

ALTER TABLE public.ai_action_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ai_action_logs_tenant_all" ON public.ai_action_logs;
CREATE POLICY "ai_action_logs_tenant_all"
  ON public.ai_action_logs
  FOR ALL
  TO authenticated
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());
GRANT SELECT, INSERT, UPDATE ON public.ai_action_logs TO authenticated, service_role;

-- ============================================================================
-- 5. INDICES DE RENDIMIENTO FALTANTES (Hallazgo d5 de AUDITORIA_DB.md)
-- ============================================================================
CREATE INDEX IF NOT EXISTS "products_storeId_isAvailable_isArchived_idx"
  ON public.products ("storeId", "isAvailable", "isArchived");
CREATE INDEX IF NOT EXISTS "products_storeId_sortOrder_idx"
  ON public.products ("storeId", "sortOrder");
CREATE INDEX IF NOT EXISTS "product_variant_options_variantId_idx"
  ON public.product_variant_options ("variantId");
CREATE INDEX IF NOT EXISTS "product_variant_options_sku_idx"
  ON public.product_variant_options ("sku");
CREATE INDEX IF NOT EXISTS "product_variant_options_barcode_idx"
  ON public.product_variant_options ("barcode");
CREATE INDEX IF NOT EXISTS "balance_transactions_storeId_createdAt_idx"
  ON public.balance_transactions ("storeId", "createdAt");
CREATE INDEX IF NOT EXISTS "orders_storeId_isTestOrder_createdAt_idx"
  ON public.orders ("storeId", "isTestOrder", "createdAt");
CREATE INDEX IF NOT EXISTS "orders_storeId_customerPhone_idx"
  ON public.orders ("storeId", "customerPhone");
CREATE INDEX IF NOT EXISTS "orders_storeId_trackingCode_idx"
  ON public.orders ("storeId", "trackingCode");
CREATE INDEX IF NOT EXISTS "orders_storeId_status_createdAt_idx"
  ON public.orders ("storeId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "feedbacks_userId_idx"
  ON public.feedbacks ("userId");
CREATE INDEX IF NOT EXISTS "feedbacks_createdAt_idx"
  ON public.feedbacks ("createdAt");
CREATE INDEX IF NOT EXISTS "news_isPublished_createdAt_idx"
  ON public.news ("isPublished", "createdAt");
CREATE INDEX IF NOT EXISTS "promotion_history_storeId_targetPromotionId_idx"
  ON public.promotion_history ("storeId", "targetPromotionId");
CREATE INDEX IF NOT EXISTS "campaigns_storeId_status_idx"
  ON public.campaigns ("storeId", "status");

-- ============================================================================
-- 6. CORRECCION CRITICA RPC admin_delete_store() ("pickupDayId" + nuevas tablas)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_delete_store(
  p_store_id text,
  p_hard_delete boolean DEFAULT false,
  p_user_agent text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_store_username TEXT;
  v_store_user_id TEXT;
  v_store_user_email TEXT;
  v_is_owner_admin BOOLEAN := FALSE;
  v_user_deleted BOOLEAN := FALSE;
  v_real_ip TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT s.username,
         s."userId",
         COALESCE(u.email, NULLIF(TRIM(s.email), '')),
         COALESCE(u.role IN ('admin', 'superadmin'), FALSE) OR (s."userId" = v_admin_id)
  INTO v_store_username, v_store_user_id, v_store_user_email, v_is_owner_admin
  FROM public.stores s
  LEFT JOIN public.users u ON u.id = s."userId"
  WHERE s.id = p_store_id;

  IF v_store_username IS NULL THEN
    RAISE EXCEPTION 'Tienda no encontrada.';
  END IF;

  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  IF p_hard_delete THEN
    -- 0. Agente IA y auditoría Fase 4
    DELETE FROM public.ai_action_logs WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_agent_config_versions WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_agent_configs WHERE "storeId" = p_store_id;
    DELETE FROM public.stock_movements WHERE "storeId" = p_store_id;
    DELETE FROM public.product_price_history WHERE "storeId" = p_store_id;

    -- 1. Chatbot WhatsApp & Multicanal
    DELETE FROM public.chatbot_messages WHERE "conversationId" IN (
      SELECT id FROM public.chatbot_conversations WHERE "storeId" = p_store_id
    );
    DELETE FROM public.chatbot_conversation_tags WHERE "conversationId" IN (
      SELECT id FROM public.chatbot_conversations WHERE "storeId" = p_store_id
    );
    DELETE FROM public.chatbot_conversations WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_payment_requests WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_templates WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_pause_rules WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_channel_configs WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_configs WHERE "storeId" = p_store_id;

    -- 2. Campañas & CRM Contactos
    DELETE FROM public.campaign_recipients WHERE "campaignId" IN (
      SELECT id FROM public.campaigns WHERE "storeId" = p_store_id
    );
    DELETE FROM public.campaigns WHERE "storeId" = p_store_id;
    DELETE FROM public.campaign_template_buttons WHERE "templateId" IN (
      SELECT id FROM public.campaign_templates WHERE "storeId" = p_store_id
    );
    DELETE FROM public.campaign_template_variables WHERE "templateId" IN (
      SELECT id FROM public.campaign_templates WHERE "storeId" = p_store_id
    );
    DELETE FROM public.campaign_templates WHERE "storeId" = p_store_id;
    DELETE FROM public.campaign_custom_columns WHERE "storeId" = p_store_id;

    DELETE FROM public.store_customer_field_values WHERE "customerId" IN (
      SELECT id FROM public.store_customers WHERE "storeId" = p_store_id
    );
    DELETE FROM public.contact_custom_fields WHERE "storeId" = p_store_id;
    DELETE FROM public.store_customer_events WHERE "storeId" = p_store_id;
    DELETE FROM public.store_customer_tags WHERE "customerId" IN (
      SELECT id FROM public.store_customers WHERE "storeId" = p_store_id
    );
    DELETE FROM public.chatbot_tags WHERE "storeId" = p_store_id;
    DELETE FROM public.contact_segment_conditions WHERE "groupId" IN (
      SELECT g.id FROM public.contact_segment_groups g
      JOIN public.contact_segments s ON g."segmentId" = s.id
      WHERE s."storeId" = p_store_id
    );
    DELETE FROM public.contact_segment_groups WHERE "segmentId" IN (
      SELECT id FROM public.contact_segments WHERE "storeId" = p_store_id
    );
    DELETE FROM public.contact_segments WHERE "storeId" = p_store_id;

    -- 3. Visitas y feedbacks
    DELETE FROM public.store_visits WHERE "storeId" = p_store_id;
    DELETE FROM public.feedbacks
    WHERE "storeId" = p_store_id
       OR (NOT v_is_owner_admin AND v_store_user_id IS NOT NULL AND "userId" = v_store_user_id);

    -- 4. Pedidos e historial
    UPDATE public.order_items
    SET "productId" = NULL
    WHERE "productId" IN (SELECT id FROM public.products WHERE "storeId" = p_store_id);
    DELETE FROM public.order_history WHERE "orderId" IN (
      SELECT id FROM public.orders WHERE "storeId" = p_store_id
    );
    DELETE FROM public.order_items WHERE "orderId" IN (
      SELECT id FROM public.orders WHERE "storeId" = p_store_id
    );
    DELETE FROM public.orders WHERE "storeId" = p_store_id;
    DELETE FROM public.store_customers WHERE "storeId" = p_store_id;

    -- 5. Promociones normalizadas
    DELETE FROM public.promotion_history WHERE "storeId" = p_store_id;
    DELETE FROM public.promotion_products WHERE "promotionId" IN (
      SELECT id FROM public.promotions WHERE "storeId" = p_store_id
    );
    DELETE FROM public.promotion_categories WHERE "promotionId" IN (
      SELECT id FROM public.promotions WHERE "storeId" = p_store_id
    );
    DELETE FROM public.promotions WHERE "storeId" = p_store_id;

    -- 6. Productos, variantes y categorías
    DELETE FROM public.product_variant_options WHERE "variantId" IN (
      SELECT pv.id FROM public.product_variants pv
      JOIN public.products p ON pv."productId" = p.id
      WHERE p."storeId" = p_store_id
    );
    DELETE FROM public.product_variants WHERE "productId" IN (
      SELECT id FROM public.products WHERE "storeId" = p_store_id
    );
    DELETE FROM public.products WHERE "storeId" = p_store_id;
    DELETE FROM public.categories WHERE "storeId" = p_store_id;

    -- 7. Horarios, envíos y métodos de pago normalizados (fix "pickupDayId")
    DELETE FROM public.time_ranges WHERE "scheduleId" IN (
      SELECT id FROM public.day_schedules WHERE "storeId" = p_store_id
    );
    DELETE FROM public.day_schedules WHERE "storeId" = p_store_id;

    DELETE FROM public.shipping_pickup_time_slots WHERE "pickupDayId" IN (
      SELECT spds.id FROM public.shipping_pickup_day_schedules spds
      JOIN public.shipping_delivery_types sdt ON spds."deliveryTypeId" = sdt.id
      JOIN public.shipping_zones sz ON sdt."zoneId" = sz.id
      WHERE sz."storeId" = p_store_id
    );
    DELETE FROM public.shipping_pickup_day_schedules WHERE "deliveryTypeId" IN (
      SELECT sdt.id FROM public.shipping_delivery_types sdt
      JOIN public.shipping_zones sz ON sdt."zoneId" = sz.id
      WHERE sz."storeId" = p_store_id
    );
    DELETE FROM public.shipping_schedule_promises WHERE "deliveryTypeId" IN (
      SELECT sdt.id FROM public.shipping_delivery_types sdt
      JOIN public.shipping_zones sz ON sdt."zoneId" = sz.id
      WHERE sz."storeId" = p_store_id
    );
    DELETE FROM public.shipping_delivery_types WHERE "zoneId" IN (
      SELECT id FROM public.shipping_zones WHERE "storeId" = p_store_id
    );
    DELETE FROM public.shipping_zones WHERE "storeId" = p_store_id;
    DELETE FROM public.store_shipping_integrations WHERE "storeId" = p_store_id;

    DELETE FROM public.store_manual_payment_methods WHERE "storeId" = p_store_id;
    DELETE FROM public.store_payment_configs WHERE "storeId" = p_store_id;

    -- 8. Suscripciones, saldo y novedades
    DELETE FROM public.subscriptions WHERE "storeId" = p_store_id;
    DELETE FROM public.balance_transactions WHERE "storeId" = p_store_id;
    DELETE FROM public.news
    WHERE "storeId" = p_store_id
       OR (NOT v_is_owner_admin AND v_store_user_id IS NOT NULL AND "authorId" = v_store_user_id);

    -- 9. Eliminar la tienda raíz
    DELETE FROM public.stores WHERE id = p_store_id;

    -- 10. Eliminar usuario dueño si no es administrador ni tiene otras tiendas
    IF NOT v_is_owner_admin AND v_store_user_id IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.stores WHERE "userId" = v_store_user_id) THEN
        UPDATE public.balance_transactions SET "adminUserId" = NULL WHERE "adminUserId" = v_store_user_id;
        UPDATE public.chatbot_payment_requests SET "reviewedByUserId" = NULL WHERE "reviewedByUserId" = v_store_user_id;
        UPDATE public.admin_audit_logs SET "adminUserId" = NULL WHERE "adminUserId" = v_store_user_id;
        IF v_store_user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
          BEGIN
            DELETE FROM auth.users WHERE id = v_store_user_id::uuid;
          EXCEPTION WHEN OTHERS THEN
            NULL;
          END;
        END IF;
        DELETE FROM public.users WHERE id = v_store_user_id;
        IF v_store_user_email IS NOT NULL AND TRIM(v_store_user_email) <> '' THEN
          UPDATE public.balance_transactions
          SET "adminUserId" = NULL
          WHERE "adminUserId" IN (
            SELECT id FROM public.users WHERE LOWER(email) = LOWER(v_store_user_email) AND role = 'user'
          );
          UPDATE public.chatbot_payment_requests
          SET "reviewedByUserId" = NULL
          WHERE "reviewedByUserId" IN (
            SELECT id FROM public.users WHERE LOWER(email) = LOWER(v_store_user_email) AND role = 'user'
          );
          UPDATE public.admin_audit_logs
          SET "adminUserId" = NULL
          WHERE "adminUserId" IN (
            SELECT id FROM public.users WHERE LOWER(email) = LOWER(v_store_user_email) AND role = 'user'
          );
          DELETE FROM public.feedbacks
          WHERE "userId" IN (
            SELECT u.id FROM public.users u
            WHERE LOWER(u.email) = LOWER(v_store_user_email)
              AND u.role = 'user'
              AND NOT EXISTS (SELECT 1 FROM public.stores s2 WHERE s2."userId" = u.id)
          );
          DELETE FROM public.news
          WHERE "authorId" IN (
            SELECT u.id FROM public.users u
            WHERE LOWER(u.email) = LOWER(v_store_user_email)
              AND u.role = 'user'
              AND NOT EXISTS (SELECT 1 FROM public.stores s2 WHERE s2."userId" = u.id)
          );
          BEGIN
            DELETE FROM auth.users
            WHERE id::text IN (
              SELECT u.id FROM public.users u
              WHERE LOWER(u.email) = LOWER(v_store_user_email)
                AND u.role = 'user'
                AND NOT EXISTS (SELECT 1 FROM public.stores s2 WHERE s2."userId" = u.id)
            );
          EXCEPTION WHEN OTHERS THEN
            NULL;
          END;
          DELETE FROM public.users u
          WHERE LOWER(u.email) = LOWER(v_store_user_email)
            AND u.role = 'user'
            AND NOT EXISTS (SELECT 1 FROM public.stores s2 WHERE s2."userId" = u.id);
          IF NOT EXISTS (SELECT 1 FROM public.users WHERE LOWER(email) = LOWER(v_store_user_email))
             AND NOT EXISTS (SELECT 1 FROM public.stores WHERE LOWER(email) = LOWER(v_store_user_email)) THEN
            BEGIN
              DELETE FROM auth.users WHERE LOWER(email) = LOWER(v_store_user_email);
            EXCEPTION WHEN OTHERS THEN
              NULL;
            END;
          END IF;
        END IF;
        v_user_deleted := TRUE;
      END IF;
    END IF;
  ELSE
    UPDATE public.stores
    SET "deletedAt" = NOW(),
        "isDisabled" = true,
        "disabledReason" = 'Eliminada por el administrador',
        "updatedAt" = NOW()
    WHERE id = p_store_id;
  END IF;

  INSERT INTO public.admin_audit_logs (
    id,
    "adminUserId",
    action,
    "targetEntity",
    "targetId",
    "targetName",
    details,
    ip,
    "userAgent",
    "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_admin_id,
    'ELIMINAR_EMPRESA'::"AdminAuditAction",
    'Store'::"AdminAuditTargetEntity",
    p_store_id,
    v_store_username,
    jsonb_build_object(
      'hardDelete', p_hard_delete,
      'cascade', true,
      'userDeleted', v_user_deleted,
      'userEmail', v_store_user_email,
      'deletedAt', NOW()
    ),
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true, 'userDeleted', v_user_deleted);
END;
$function$;
