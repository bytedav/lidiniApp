-- 1. Wholesale configuration fields on products
ALTER TABLE "products"
  ADD COLUMN IF NOT EXISTS "wholesaleMinQuantity" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "wholesaleMinMessage" TEXT,
  ADD COLUMN IF NOT EXISTS "wholesaleSumVariants" BOOLEAN NOT NULL DEFAULT true;

-- 2. Optional photo URL on product variant options
ALTER TABLE "product_variant_options"
  ADD COLUMN IF NOT EXISTS "imageUrl" TEXT;

-- 3. Wholesale quantity price tiers per product
CREATE TABLE IF NOT EXISTS "product_wholesale_tiers" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
  "productId" TEXT NOT NULL,
  "minQuantity" INTEGER NOT NULL,
  "unitPrice" DECIMAL(10, 2) NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "product_wholesale_tiers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "product_wholesale_tiers_productId_minQuantity_key"
  ON "product_wholesale_tiers"("productId", "minQuantity");

CREATE INDEX IF NOT EXISTS "product_wholesale_tiers_productId_sortOrder_idx"
  ON "product_wholesale_tiers"("productId", "sortOrder");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'product_wholesale_tiers_productId_fkey'
  ) THEN
    ALTER TABLE "product_wholesale_tiers"
      ADD CONSTRAINT "product_wholesale_tiers_productId_fkey"
      FOREIGN KEY ("productId") REFERENCES "products"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
