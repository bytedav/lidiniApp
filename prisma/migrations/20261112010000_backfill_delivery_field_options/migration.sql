-- LidiniStore dibuja solo lo que viene de order_fields. El campo "Método de entrega"
-- tenía `options` vacío en la base (el panel mostraba las opciones fijas en pantalla),
-- por eso la tienda no mostraba ninguna opción. Se guardan en BD.
UPDATE public.order_fields
SET options = ARRAY['Retiro en el comercio', 'Envío a domicilio'],
    type = 'radio'
WHERE lower(name) = 'método de entrega'
  AND (options IS NULL OR cardinality(options) = 0);
