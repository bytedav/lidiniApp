-- Caja POS: Campos configurables por tienda ("Campos del pedido"),
-- tabla persistente de clientes (store_customers), enlace orders.customerId,
-- códigos SKU / barcode en productos y variantes para escáner de etiquetas,
-- políticas RLS, publicación Realtime y backfill desde pedidos existentes.

-- 1. Configuración de Caja en tabla stores ("Vale para todos en esta tienda")
ALTER TABLE "stores"
  ADD COLUMN IF NOT EXISTS "cajaAskName" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "cajaAskEmail" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "cajaAskNote" boolean NOT NULL DEFAULT false;

-- 2. SKU y Código de barras en productos y opciones de variante
ALTER TABLE "products"
  ADD COLUMN IF NOT EXISTS "sku" text,
  ADD COLUMN IF NOT EXISTS "barcode" text;

CREATE INDEX IF NOT EXISTS "products_storeId_barcode_idx"
  ON "products" ("storeId", "barcode");
CREATE INDEX IF NOT EXISTS "products_storeId_sku_idx"
  ON "products" ("storeId", "sku");

ALTER TABLE "product_variant_options"
  ADD COLUMN IF NOT EXISTS "sku" text,
  ADD COLUMN IF NOT EXISTS "barcode" text;

-- 3. Tabla persistente de clientes por tienda (store_customers)
CREATE TABLE IF NOT EXISTS "store_customers" (
  "id" text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  "storeId" text NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" text NOT NULL DEFAULT '',
  "phone" text NOT NULL DEFAULT '',
  "countryCode" text NOT NULL DEFAULT '+51',
  "email" text,
  "docType" text,
  "docNumber" text,
  "notes" text,
  "ordersCount" integer NOT NULL DEFAULT 0,
  "totalSpent" numeric(10,2) NOT NULL DEFAULT 0.00,
  "lastOrderAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "store_customers_storeId_name_idx"
  ON "store_customers" ("storeId", "name");
CREATE INDEX IF NOT EXISTS "store_customers_storeId_phone_idx"
  ON "store_customers" ("storeId", "phone");
CREATE UNIQUE INDEX IF NOT EXISTS "store_customers_storeId_phone_nonempty_key"
  ON "store_customers" ("storeId", "phone")
  WHERE "phone" <> '';

-- 4. Enlace de orders -> store_customers
ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "customerId" text;

DO $$ BEGIN
  ALTER TABLE "orders"
    ADD CONSTRAINT "orders_customerId_fkey"
    FOREIGN KEY ("customerId") REFERENCES "store_customers"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "orders_customerId_idx"
  ON "orders" ("customerId");

-- 5. RLS para store_customers (aislamiento por tienda)
ALTER TABLE "store_customers" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY "store_customers_owner_all" ON "store_customers"
    FOR ALL
    USING (public.owns_store("storeId") OR public.is_admin())
    WITH CHECK (public.owns_store("storeId") OR public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 6. Cobertura Realtime para store_customers
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'store_customers'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public."store_customers";
  END IF;
END $$;

ALTER TABLE public."store_customers" REPLICA IDENTITY FULL;

-- 7. Backfill inicial de clientes desde pedidos existentes (con teléfono válido)
WITH customer_agg AS (
  SELECT
    o."storeId" AS store_id,
    regexp_replace(COALESCE(o."customerPhone", ''), '\D', '', 'g') AS clean_phone,
    MAX(NULLIF(TRIM(COALESCE(o."customerName", '')), '')) FILTER (
      WHERE LOWER(TRIM(COALESCE(o."customerName", ''))) <> 'cliente mostrador'
    ) AS resolved_name,
    MAX(NULLIF(TRIM(COALESCE(o."customerEmail", '')), '')) AS resolved_email,
    MAX(NULLIF(TRIM(COALESCE(o."customerDocType", '')), '')) AS resolved_doc_type,
    MAX(NULLIF(TRIM(COALESCE(o."customerDocNumber", '')), '')) AS resolved_doc_number,
    COUNT(*)::int4 AS orders_count,
    COALESCE(SUM(o.amount), 0)::numeric(10,2) AS total_spent,
    MAX(o."createdAt") AS last_order_at,
    MIN(o."createdAt") AS first_order_at
  FROM "orders" o
  WHERE o.status::text NOT IN ('Cancelado', 'Rechazado')
    AND COALESCE(o."isTestOrder", false) = false
    AND LENGTH(regexp_replace(COALESCE(o."customerPhone", ''), '\D', '', 'g')) >= 5
  GROUP BY o."storeId", regexp_replace(COALESCE(o."customerPhone", ''), '\D', '', 'g')
)
INSERT INTO "store_customers" (
  "id", "storeId", "name", "phone", "countryCode", "email", "docType", "docNumber",
  "ordersCount", "totalSpent", "lastOrderAt", "createdAt", "updatedAt"
)
SELECT
  (gen_random_uuid())::text,
  ca.store_id,
  COALESCE(ca.resolved_name, ''),
  ca.clean_phone,
  '+51',
  ca.resolved_email,
  ca.resolved_doc_type,
  ca.resolved_doc_number,
  ca.orders_count,
  ca.total_spent,
  ca.last_order_at,
  COALESCE(ca.first_order_at, now()),
  COALESCE(ca.last_order_at, now())
FROM customer_agg ca
ON CONFLICT ("storeId", "phone") WHERE "phone" <> '' DO NOTHING;

-- Vincular orders.customerId con store_customers por teléfono normalizado
UPDATE "orders" o
SET "customerId" = sc.id
FROM "store_customers" sc
WHERE o."storeId" = sc."storeId"
  AND o."customerId" IS NULL
  AND sc."phone" <> ''
  AND regexp_replace(COALESCE(o."customerPhone", ''), '\D', '', 'g') = sc."phone";
