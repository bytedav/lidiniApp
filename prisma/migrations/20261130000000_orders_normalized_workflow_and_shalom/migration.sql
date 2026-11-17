-- Normalized Pedidos workflow, payment condition, customer/delivery/billing/promotion metadata,
-- persistent order_history audit trail, store_shipping_integrations (Shalom Pro),
-- trigger hardening for direct server Prisma writes, and live data backfill.

DO $$ BEGIN
  CREATE TYPE "OrderWorkflowStage" AS ENUM (
    'en_validacion',
    'en_preparacion',
    'listo_para_envio',
    'enviado',
    'entregado',
    'finalizado',
    'rechazado',
    'cancelado'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "OrderPaymentCondition" AS ENUM (
    'pendiente',
    'parcial',
    'completo',
    'por_validar',
    'contra_entrega'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "orderNumber" text,
  ADD COLUMN IF NOT EXISTS "workflowStage" "OrderWorkflowStage" NOT NULL DEFAULT 'en_validacion',
  ADD COLUMN IF NOT EXISTS "paymentCondition" "OrderPaymentCondition" NOT NULL DEFAULT 'pendiente',
  ADD COLUMN IF NOT EXISTS "pendingPaymentAmount" numeric(10,2),
  ADD COLUMN IF NOT EXISTS "paidAmount" numeric(10,2),
  ADD COLUMN IF NOT EXISTS "salesChannel" text NOT NULL DEFAULT 'Página web',
  ADD COLUMN IF NOT EXISTS "orderOrigin" text NOT NULL DEFAULT 'Catálogo web',
  ADD COLUMN IF NOT EXISTS "isTestOrder" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "shippingCarrier" text,
  ADD COLUMN IF NOT EXISTS "shippingCost" numeric(10,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS "trackingCode" text,
  ADD COLUMN IF NOT EXISTS "trackingStatus" text,
  ADD COLUMN IF NOT EXISTS "trackingUrl" text,
  ADD COLUMN IF NOT EXISTS "customerEmail" text,
  ADD COLUMN IF NOT EXISTS "customerDocType" text,
  ADD COLUMN IF NOT EXISTS "customerDocNumber" text,
  ADD COLUMN IF NOT EXISTS "shippingDistrict" text,
  ADD COLUMN IF NOT EXISTS "shippingCity" text,
  ADD COLUMN IF NOT EXISTS "shippingRegion" text,
  ADD COLUMN IF NOT EXISTS "deliveryInstructions" text,
  ADD COLUMN IF NOT EXISTS "billingType" text,
  ADD COLUMN IF NOT EXISTS "billingCountry" text DEFAULT 'Perú',
  ADD COLUMN IF NOT EXISTS "billingName" text,
  ADD COLUMN IF NOT EXISTS "billingDocType" text,
  ADD COLUMN IF NOT EXISTS "billingDocNumber" text,
  ADD COLUMN IF NOT EXISTS "promotionId" text,
  ADD COLUMN IF NOT EXISTS "promotionName" text,
  ADD COLUMN IF NOT EXISTS "discountAmount" numeric(10,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS "rejectionReason" text,
  ADD COLUMN IF NOT EXISTS "rejectionComment" text,
  ADD COLUMN IF NOT EXISTS "updatedAt" timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS "orders_storeId_orderNumber_key"
  ON "orders" ("storeId", "orderNumber");
CREATE INDEX IF NOT EXISTS "orders_storeId_workflowStage_idx"
  ON "orders" ("storeId", "workflowStage");
CREATE INDEX IF NOT EXISTS "orders_storeId_createdAt_idx"
  ON "orders" ("storeId", "createdAt");

ALTER TABLE "order_items"
  ADD COLUMN IF NOT EXISTS "imageUrl" text;

CREATE TABLE IF NOT EXISTS "order_history" (
  "id" text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  "orderId" text NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "action" text NOT NULL,
  "fromStage" text,
  "toStage" text,
  "title" text NOT NULL,
  "details" text,
  "actor" text NOT NULL DEFAULT 'Tienda',
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "order_history_orderId_createdAt_idx"
  ON "order_history" ("orderId", "createdAt");

CREATE TABLE IF NOT EXISTS "store_shipping_integrations" (
  "id" text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  "storeId" text NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "provider" text NOT NULL,
  "isConnected" boolean NOT NULL DEFAULT false,
  "accountUser" text,
  "accountCode" text,
  "documentNumber" text,
  "originAgency" text,
  "config" jsonb,
  "connectedAt" timestamptz,
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "store_shipping_integrations_storeId_provider_key"
  ON "store_shipping_integrations" ("storeId", "provider");

-- RLS policies for new normalized tables
ALTER TABLE "order_history" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY "order_history_owner_all" ON "order_history"
    FOR ALL
    USING (EXISTS (
      SELECT 1 FROM "orders" o
      WHERE o.id = "order_history"."orderId"
        AND (public.owns_store(o."storeId") OR public.is_admin())
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM "orders" o
      WHERE o.id = "order_history"."orderId"
        AND (public.owns_store(o."storeId") OR public.is_admin())
    ));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "store_shipping_integrations" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY "store_shipping_integrations_owner_all" ON "store_shipping_integrations"
    FOR ALL
    USING (public.owns_store("storeId") OR public.is_admin())
    WITH CHECK (public.owns_store("storeId") OR public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Fix triggers so trusted backend PostgreSQL/Prisma connections (without PostgREST JWT context)
-- can insert confirmed/manual orders and owner-edited item prices safely while blocking PostgREST anon spoofing.
CREATE OR REPLACE FUNCTION public.orders_before_insert_stock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_jwt_role TEXT := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '');
BEGIN
  IF v_jwt_role = 'anon' THEN
    NEW.status := 'Pendiente';
  ELSIF v_jwt_role <> '' AND NOT (public.owns_store(NEW."storeId"::text) OR public.is_admin()) THEN
    NEW.status := 'Pendiente';
  END IF;
  NEW."stockCommitted" := public.order_status_commits_stock(NEW.status::text);
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.order_items_validate_price()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_base     NUMERIC;
  v_extra    NUMERIC;
  v_jwt_role TEXT := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '');
BEGIN
  NEW.quantity := GREATEST(1, COALESCE(NEW.quantity, 1));
  IF v_jwt_role = 'anon' AND NEW."productId" IS NOT NULL THEN
    SELECT p.price INTO v_base
      FROM public.products p
     WHERE p.id::text = NEW."productId"::text;
    IF FOUND THEN
      SELECT COALESCE(SUM(o.price), 0) INTO v_extra
        FROM public.product_variant_options o
       WHERE o.id::text = ANY (COALESCE(NEW."variantOptionIds", ARRAY[]::text[]));
      NEW.price := ROUND(v_base + v_extra, 2);
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

-- Backfill & normalize existing orders
WITH numbered AS (
  SELECT
    o.id,
    ROW_NUMBER() OVER (PARTITION BY o."storeId" ORDER BY o."createdAt" ASC, o.id ASC) AS seq
  FROM "orders" o
)
UPDATE "orders" o
SET
  "orderNumber" = COALESCE(
    NULLIF(o."orderNumber", ''),
    CASE
      WHEN o.id ~ '^\d{4,10}$' THEN o.id
      ELSE (177000 + n.seq)::text
    END
  ),
  "workflowStage" = CASE o.status::text
    WHEN 'Pendiente' THEN 'en_validacion'::"OrderWorkflowStage"
    WHEN 'Confirmado' THEN 'en_preparacion'::"OrderWorkflowStage"
    WHEN 'Cobrado' THEN 'en_preparacion'::"OrderWorkflowStage"
    WHEN 'Enviado' THEN 'enviado'::"OrderWorkflowStage"
    WHEN 'Entregado' THEN 'entregado'::"OrderWorkflowStage"
    WHEN 'Rechazado' THEN 'rechazado'::"OrderWorkflowStage"
    WHEN 'Cancelado' THEN 'cancelado'::"OrderWorkflowStage"
    WHEN 'Historico' THEN 'finalizado'::"OrderWorkflowStage"
    ELSE 'en_validacion'::"OrderWorkflowStage"
  END,
  "paymentCondition" = CASE
    WHEN o.status::text IN ('Cobrado', 'Entregado') THEN 'completo'::"OrderPaymentCondition"
    WHEN LOWER(COALESCE(o."paymentMethod", '')) ~ '(yape|plin|transfer|tarjeta|mercado)' AND o.status::text = 'Pendiente' THEN 'por_validar'::"OrderPaymentCondition"
    WHEN LOWER(COALESCE(o."paymentMethod", '')) ~ '(efectivo|contra)' THEN 'contra_entrega'::"OrderPaymentCondition"
    ELSE 'pendiente'::"OrderPaymentCondition"
  END,
  "paidAmount" = CASE
    WHEN o.status::text IN ('Cobrado', 'Entregado') THEN o.amount
    ELSE COALESCE(o."paidAmount", 0)
  END,
  "salesChannel" = CASE
    WHEN LOWER(COALESCE(o."additionalFieldValues"->>'Canal', o.notes, '')) LIKE '%whatsapp%' OR o."chatbotConversationId" IS NOT NULL THEN 'WhatsApp'
    WHEN LOWER(COALESCE(o."additionalFieldValues"->>'Canal', o.notes, '')) LIKE '%instagram%' THEN 'Instagram'
    WHEN LOWER(COALESCE(o."additionalFieldValues"->>'Canal', o.notes, '')) ~ '(física|fisica|caja|tienda)' THEN 'Tienda física'
    WHEN LOWER(COALESCE(o."additionalFieldValues"->>'Canal', o.notes, '')) ~ '(teléfono|telefono)' THEN 'Teléfono'
    ELSE COALESCE(NULLIF(o."salesChannel", ''), 'Página web')
  END,
  "orderOrigin" = CASE
    WHEN o."chatbotConversationId" IS NOT NULL THEN 'Atención de IA'
    WHEN LOWER(COALESCE(o."additionalFieldValues"->>'Origen', o.notes, '')) LIKE '%manual%' THEN 'Manual'
    ELSE COALESCE(NULLIF(o."orderOrigin", ''), 'Catálogo web')
  END,
  "updatedAt" = COALESCE(o."updatedAt", o."createdAt", now())
FROM numbered n
WHERE o.id = n.id;

-- Backfill imageUrl snapshot on order_items from linked products where empty
UPDATE "order_items" oi
SET "imageUrl" = p.images[1]
FROM "products" p
WHERE oi."productId" = p.id
  AND (oi."imageUrl" IS NULL OR oi."imageUrl" = '')
  AND array_length(p.images, 1) >= 1;

-- Backfill initial order_history rows for existing orders lacking history
INSERT INTO "order_history" ("id", "orderId", "action", "fromStage", "toStage", "title", "details", "actor", "createdAt")
SELECT
  (gen_random_uuid())::text,
  o.id,
  'created',
  NULL,
  o."workflowStage"::text,
  'Pedido registrado',
  'Pedido #' || COALESCE(o."orderNumber", o.id) || ' registrado vía ' || COALESCE(o."salesChannel", 'Página web') || ' (' || COALESCE(o."orderOrigin", 'Catálogo web') || ').',
  COALESCE(o."orderOrigin", 'Sistema'),
  COALESCE(o."createdAt", now())
FROM "orders" o
WHERE NOT EXISTS (
  SELECT 1 FROM "order_history" h WHERE h."orderId" = o.id
);
