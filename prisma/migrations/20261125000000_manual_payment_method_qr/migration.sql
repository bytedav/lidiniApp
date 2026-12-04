-- QR o imágenes opcionales por cada forma de pago manual (store_manual_payment_methods)

ALTER TABLE public.store_manual_payment_methods
  ADD COLUMN IF NOT EXISTS "qrAttachmentEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "qrImages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Migración idempotente: si una tienda tenía QR configurado a nivel general y ningún método manual tiene QR aún,
-- mueve ese QR al primer método manual compatible con QR (o al primero activo/ordenado).
WITH stores_to_backfill AS (
  SELECT
    spc."storeId",
    spc."qrAttachmentEnabled",
    spc."qrImages",
    (
      SELECT smm.id
      FROM public.store_manual_payment_methods smm
      WHERE smm."storeId" = spc."storeId"
      ORDER BY
        CASE WHEN LOWER(COALESCE(smm.category, '')) IN ('efectivo', 'cash', 'contraentrega', 'contra entrega') THEN 1 ELSE 0 END ASC,
        CASE WHEN smm."isActive" THEN 0 ELSE 1 END ASC,
        smm."sortOrder" ASC,
        smm."createdAt" ASC
      LIMIT 1
    ) AS target_method_id
  FROM public.store_payment_configs spc
  WHERE spc."qrAttachmentEnabled" = true
    AND COALESCE(array_length(spc."qrImages", 1), 0) > 0
    AND NOT EXISTS (
      SELECT 1
      FROM public.store_manual_payment_methods existing
      WHERE existing."storeId" = spc."storeId"
        AND (existing."qrAttachmentEnabled" = true OR COALESCE(array_length(existing."qrImages", 1), 0) > 0)
    )
)
UPDATE public.store_manual_payment_methods smm
SET
  "qrAttachmentEnabled" = stb."qrAttachmentEnabled",
  "qrImages" = stb."qrImages"
FROM stores_to_backfill stb
WHERE smm.id = stb.target_method_id
  AND stb.target_method_id IS NOT NULL;
