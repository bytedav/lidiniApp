-- Perf & Index Optimization Migration:
-- 1. Normalized email column + trigger + index on stores (eliminates OR + LOWER(email) Seq Scan)
-- 2. Functional index on LOWER(username) for fast slug lookups
-- 3. Composite sort indexes on products, product_variants, product_variant_options, shipping_pickup_day_schedules

ALTER TABLE "stores"
  ADD COLUMN IF NOT EXISTS "emailNormalized" TEXT NOT NULL DEFAULT '';

UPDATE "stores"
SET "emailNormalized" = LOWER(BTRIM(COALESCE("email", '')))
WHERE "emailNormalized" <> LOWER(BTRIM(COALESCE("email", '')));

CREATE OR REPLACE FUNCTION public.sync_stores_email_normalized()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW."emailNormalized" := LOWER(BTRIM(COALESCE(NEW."email", '')));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_stores_sync_email_normalized ON "stores";
CREATE TRIGGER trg_stores_sync_email_normalized
BEFORE INSERT OR UPDATE OF "email" ON "stores"
FOR EACH ROW
EXECUTE FUNCTION public.sync_stores_email_normalized();

CREATE INDEX IF NOT EXISTS "stores_emailNormalized_idx"
  ON "stores" ("emailNormalized");

CREATE INDEX IF NOT EXISTS "stores_username_lower_idx"
  ON "stores" (LOWER("username"));

CREATE INDEX IF NOT EXISTS "products_storeId_sortOrder_createdAt_idx"
  ON "products" ("storeId", "sortOrder" ASC, "createdAt" ASC);

CREATE INDEX IF NOT EXISTS "product_variants_productId_sortOrder_idx"
  ON "product_variants" ("productId", "sortOrder" ASC);

CREATE INDEX IF NOT EXISTS "product_variant_options_variantId_sortOrder_idx"
  ON "product_variant_options" ("variantId", "sortOrder" ASC);

CREATE INDEX IF NOT EXISTS "shipping_pickup_day_schedules_deliveryTypeId_sortOrder_idx"
  ON "shipping_pickup_day_schedules" ("deliveryTypeId", "sortOrder" ASC);
