-- Campos adicionales del pedido:
--  * "systemKey": identifica los 5 campos base (nombre, pago, entrega, direccion, aclaraciones)
--    sin depender de su nombre visible, para que el nombre pueda cambiar sin romper la lógica.
--  * "optionNotes": nota opcional de cada opción de una "Selección única" (en paralelo a "options").
ALTER TABLE public.order_fields
  ADD COLUMN IF NOT EXISTS "systemKey" TEXT,
  ADD COLUMN IF NOT EXISTS "optionNotes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE public.order_fields SET "systemKey" = CASE lower(name)
  WHEN 'nombre completo'          THEN 'nombre'
  WHEN 'forma de pago'            THEN 'pago'
  WHEN 'método de entrega'        THEN 'entrega'
  WHEN 'dirección de envío'       THEN 'direccion'
  WHEN 'aclaraciones del pedido'  THEN 'aclaraciones'
  ELSE NULL END
WHERE "systemKey" IS NULL;

-- El método de entrega siempre guarda sus dos opciones fijas.
UPDATE public.order_fields
SET options = ARRAY['Retiro en el comercio', 'Envío a domicilio'], type = 'radio'
WHERE "systemKey" = 'entrega' AND (options IS NULL OR cardinality(options) = 0);

-- Solo la opción "Costo fijo" lleva monto; las demás lo dejan vacío.
UPDATE public.order_fields
SET "fixedShippingCost" = NULL
WHERE "systemKey" = 'entrega' AND COALESCE("shippingService", '') <> 'costo-fijo';

-- Un solo campo base de cada tipo por tienda (los personalizados tienen systemKey NULL).
CREATE UNIQUE INDEX IF NOT EXISTS order_fields_store_system_key_uniq
  ON public.order_fields ("storeId", "systemKey");
