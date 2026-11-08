-- Habilita Realtime para que saldo, productos, variantes, categorías, pedidos y configuración se reflejen sin recargar.
-- Las políticas RLS siguen aplicando: cada tienda solo recibe sus propios cambios.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['stores', 'balance_transactions', 'products', 'product_variants', 'product_variant_options', 'categories', 'orders', 'order_items', 'day_schedules', 'time_ranges', 'store_payment_methods'] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=t)
       AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename=t) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;
