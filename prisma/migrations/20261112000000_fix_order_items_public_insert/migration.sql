-- Fix: los pedidos del catálogo público se guardaban SIN productos.
--
-- Causa: la política "order_items_public_insert" validaba con
--   EXISTS (SELECT 1 FROM public.orders ...)
-- pero el rol anon NO tiene política SELECT sobre orders (solo INSERT), así que la
-- subconsulta siempre devolvía 0 filas y TODO insert en order_items era rechazado.
-- El panel entonces no encontraba productos y mostraba una línea genérica "Pedido ORD-XXXX".
--
-- Solución: validar mediante una función SECURITY DEFINER (que sí puede leer orders),
-- permitiendo agregar líneas solo a pedidos recién creados de una tienda pública.

CREATE OR REPLACE FUNCTION public.can_add_items_to_order(p_order_id TEXT)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id::text = p_order_id
      AND public.is_public_store(o."storeId"::text)
      AND o."createdAt" > now() - interval '1 hour'
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.can_add_items_to_order(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_add_items_to_order(TEXT) TO anon, authenticated, service_role;

GRANT INSERT ON public.order_items TO anon, authenticated;

DROP POLICY IF EXISTS "order_items_public_insert" ON public.order_items;
CREATE POLICY "order_items_public_insert" ON public.order_items FOR INSERT
  WITH CHECK (public.can_add_items_to_order("orderId"::text));
