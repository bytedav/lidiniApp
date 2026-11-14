-- Backfill systemKey on legacy default order_fields rows that were saved without systemKey
WITH mapped AS (
  SELECT
    id,
    "storeId",
    CASE
      WHEN lower(trim(name)) IN ('nombre completo') THEN 'nombre'
      WHEN lower(trim(name)) IN ('forma de pago', 'método de pago', 'metodo de pago') THEN 'pago'
      WHEN lower(trim(name)) IN ('método de entrega', 'metodo de entrega') THEN 'entrega'
      WHEN lower(trim(name)) IN ('dirección de envío', 'direccion de envio', 'dirección de envio', 'direccion de envío') THEN 'direccion'
      WHEN lower(trim(name)) IN ('aclaraciones del pedido') THEN 'aclaraciones'
      ELSE NULL
    END AS target_key
  FROM public.order_fields
  WHERE "systemKey" IS NULL
)
UPDATE public.order_fields AS o
SET
  "systemKey" = m.target_key,
  type = CASE
    WHEN m.target_key IN ('pago', 'entrega') THEN 'radio'::"OrderFieldType"
    WHEN m.target_key = 'aclaraciones' THEN 'textarea'::"OrderFieldType"
    WHEN m.target_key IN ('nombre', 'direccion') THEN 'text'::"OrderFieldType"
    ELSE o.type
  END,
  options = CASE
    WHEN m.target_key = 'entrega' THEN ARRAY['Retiro en el comercio', 'Envío a domicilio']::text[]
    ELSE o.options
  END,
  "shippingService" = CASE
    WHEN m.target_key = 'entrega' AND o."shippingService" IS NULL THEN 'costo-fijo'
    ELSE o."shippingService"
  END
FROM mapped AS m
WHERE o.id = m.id
  AND m.target_key IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM public.order_fields AS existing
    WHERE existing."storeId" = m."storeId"
      AND existing."systemKey" = m.target_key
  );
