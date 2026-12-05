-- Migración SQL idempotente (PostgreSQL / Supabase) para:
-- Módulo Mayorista con Variantes y SKUs (Modelo Shopify en 2 Capas)
-- 1. Enum WholesaleDiscountType ('fixed' | 'percent')
-- 2. Campo wholesaleStepQuantity en products (default 1)
-- 3. Campos discountType y discountPercent en product_wholesale_tiers
-- 4. Tabla dispersa product_sku_wholesale_tiers + políticas RLS equivalentes a product_wholesale_tiers

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'WholesaleDiscountType') THEN
    CREATE TYPE "WholesaleDiscountType" AS ENUM ('fixed', 'percent');
  END IF;
END $$;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS "wholesaleStepQuantity" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.product_wholesale_tiers
  ADD COLUMN IF NOT EXISTS "discountType" "WholesaleDiscountType" NOT NULL DEFAULT 'fixed',
  ADD COLUMN IF NOT EXISTS "discountPercent" DECIMAL(5, 2);

CREATE TABLE IF NOT EXISTS public.product_sku_wholesale_tiers (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "productSkuId" TEXT NOT NULL,
  "minQuantity" INTEGER NOT NULL,
  "discountType" "WholesaleDiscountType" NOT NULL DEFAULT 'fixed',
  "unitPrice" DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  "discountPercent" DECIMAL(5, 2),
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "product_sku_wholesale_tiers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "product_sku_wholesale_tiers_productSkuId_fkey"
    FOREIGN KEY ("productSkuId") REFERENCES public.product_skus("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "product_sku_wholesale_tiers_productSkuId_minQuantity_key"
  ON public.product_sku_wholesale_tiers ("productSkuId", "minQuantity");

CREATE INDEX IF NOT EXISTS "product_sku_wholesale_tiers_productSkuId_sortOrder_idx"
  ON public.product_sku_wholesale_tiers ("productSkuId", "sortOrder");

ALTER TABLE public.product_sku_wholesale_tiers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "product_sku_wholesale_tiers_public_select" ON public.product_sku_wholesale_tiers;
CREATE POLICY "product_sku_wholesale_tiers_public_select"
  ON public.product_sku_wholesale_tiers
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.product_skus ps
      JOIN public.products p ON p.id = ps."productId"
      JOIN public.stores s ON s.id = p."storeId"
      WHERE ps.id = product_sku_wholesale_tiers."productSkuId"
        AND (
          (s."isDisabled" = false AND p."isArchived" = false AND p."productType" <> 'Oculto:')
          OR s."userId" = auth.uid()::text
        )
    )
  );

DROP POLICY IF EXISTS "product_sku_wholesale_tiers_owner_manage" ON public.product_sku_wholesale_tiers;
CREATE POLICY "product_sku_wholesale_tiers_owner_manage"
  ON public.product_sku_wholesale_tiers
  FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM public.product_skus ps
      JOIN public.products p ON p.id = ps."productId"
      JOIN public.stores s ON s.id = p."storeId"
      WHERE ps.id = product_sku_wholesale_tiers."productSkuId"
        AND s."userId" = auth.uid()::text
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.product_skus ps
      JOIN public.products p ON p.id = ps."productId"
      JOIN public.stores s ON s.id = p."storeId"
      WHERE ps.id = product_sku_wholesale_tiers."productSkuId"
        AND s."userId" = auth.uid()::text
    )
  );
