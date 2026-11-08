-- Habilita Realtime para que el saldo y los movimientos se reflejen sin recargar la página.
-- Las políticas RLS existentes siguen aplicando: cada tienda solo recibe sus propios cambios.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'stores'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.stores;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'balance_transactions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.balance_transactions;
  END IF;
END $$;
