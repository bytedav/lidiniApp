-- ROLLBACK REVERSIBLE para 20261211000000_fase4_normalization_rls_and_audit_tables
-- Ejecutar únicamente si se requiere revertir los cambios de esquema de Fase 4.

DROP INDEX IF EXISTS public."campaigns_storeId_status_idx";
DROP INDEX IF EXISTS public."promotion_history_storeId_targetPromotionId_idx";
DROP INDEX IF EXISTS public."news_isPublished_createdAt_idx";
DROP INDEX IF EXISTS public."feedbacks_createdAt_idx";
DROP INDEX IF EXISTS public."feedbacks_userId_idx";
DROP INDEX IF EXISTS public."orders_storeId_status_createdAt_idx";
DROP INDEX IF EXISTS public."orders_storeId_trackingCode_idx";
DROP INDEX IF EXISTS public."orders_storeId_customerPhone_idx";
DROP INDEX IF EXISTS public."orders_storeId_isTestOrder_createdAt_idx";
DROP INDEX IF EXISTS public."balance_transactions_storeId_createdAt_idx";
DROP INDEX IF EXISTS public."product_variant_options_barcode_idx";
DROP INDEX IF EXISTS public."product_variant_options_sku_idx";
DROP INDEX IF EXISTS public."product_variant_options_variantId_idx";
DROP INDEX IF EXISTS public."products_storeId_sortOrder_idx";
DROP INDEX IF EXISTS public."products_storeId_isAvailable_isArchived_idx";
DROP INDEX IF EXISTS public."chatbot_templates_storeId_isActive_sortOrder_idx";

DROP TABLE IF EXISTS public.ai_action_logs CASCADE;
DROP TABLE IF EXISTS public.stock_movements CASCADE;
DROP TABLE IF EXISTS public.product_price_history CASCADE;
DROP TABLE IF EXISTS public.chatbot_agent_config_versions CASCADE;

DROP POLICY IF EXISTS "chatbot_agent_configs_tenant_all" ON public.chatbot_agent_configs;

ALTER TABLE public.chatbot_templates
  DROP COLUMN IF EXISTS "shortcut",
  DROP COLUMN IF EXISTS "category",
  DROP COLUMN IF EXISTS "isActive",
  DROP COLUMN IF EXISTS "sortOrder";

ALTER TABLE public.store_customers
  DROP COLUMN IF EXISTS "memorySummary",
  DROP COLUMN IF EXISTS "memoryUpdatedAt";

ALTER TABLE public.stores
  DROP COLUMN IF EXISTS "currency";
