-- Cobertura completa de Realtime para que TODO se refleje sin recargar la página.
-- Las políticas RLS siguen aplicando: cada tienda solo recibe sus propios cambios
-- y el panel admin solo recibe lo que sus políticas le permiten leer.

-- 1) Tablas que faltaban en la publicación supabase_realtime
DO $$
DECLARE t text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RAISE NOTICE 'Publicación supabase_realtime inexistente: se omite (entorno sin Supabase Realtime).';
    RETURN;
  END IF;

  FOREACH t IN ARRAY ARRAY[
    'stores', 'balance_transactions', 'products', 'product_variants', 'product_variant_options',
    'categories', 'orders', 'order_items', 'day_schedules', 'time_ranges', 'store_payment_methods',
    'coupons', 'order_fields', 'subscriptions', 'news', 'plans', 'feedbacks', 'admin_audit_logs'
  ] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = t)
       AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;

-- 2) REPLICA IDENTITY FULL en las tablas filtradas por storeId:
--    sin esto, los DELETE no incluyen "storeId" y el filtro de Realtime los descarta
--    (p. ej. borrar un producto o una categoría no se vería en otras pestañas/dispositivos).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'products', 'categories', 'orders', 'store_payment_methods', 'day_schedules',
    'coupons', 'order_fields', 'subscriptions', 'balance_transactions'
  ] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = t) THEN
      EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', t);
    END IF;
  END LOOP;
END $$;

-- 3) Variantes y opciones son legibles públicamente (catálogo público), así que no se escuchan
--    sin filtro desde el panel. En su lugar, cualquier cambio en ellas "toca" el producto padre
--    y el evento llega por el canal filtrado de products (storeId = tienda).
CREATE OR REPLACE FUNCTION public.touch_product_from_variant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE pid text;
BEGIN
  pid := COALESCE(NEW."productId", OLD."productId");
  UPDATE public.products SET "updatedAt" = now() WHERE id::text = pid;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE OR REPLACE FUNCTION public.touch_product_from_variant_option()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE vid text;
BEGIN
  vid := COALESCE(NEW."variantId", OLD."variantId");
  UPDATE public.products p SET "updatedAt" = now()
  WHERE p.id::text = (SELECT v."productId" FROM public.product_variants v WHERE v.id::text = vid);
  RETURN COALESCE(NEW, OLD);
END $$;

REVOKE ALL ON FUNCTION public.touch_product_from_variant() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.touch_product_from_variant_option() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='product_variants') THEN
    DROP TRIGGER IF EXISTS trg_touch_product_from_variant ON public.product_variants;
    CREATE TRIGGER trg_touch_product_from_variant
      AFTER INSERT OR UPDATE OR DELETE ON public.product_variants
      FOR EACH ROW EXECUTE FUNCTION public.touch_product_from_variant();
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='product_variant_options') THEN
    DROP TRIGGER IF EXISTS trg_touch_product_from_variant_option ON public.product_variant_options;
    CREATE TRIGGER trg_touch_product_from_variant_option
      AFTER INSERT OR UPDATE OR DELETE ON public.product_variant_options
      FOR EACH ROW EXECUTE FUNCTION public.touch_product_from_variant_option();
  END IF;
END $$;
