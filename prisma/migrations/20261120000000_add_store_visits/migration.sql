-- Create store_visits table for real session-based storefront visit tracking
CREATE TABLE IF NOT EXISTS public.store_visits (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "sessionKey" TEXT,
  "visitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "store_visits_pkey" PRIMARY KEY (id),
  CONSTRAINT "store_visits_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "store_visits_storeId_visitedAt_idx"
  ON public.store_visits ("storeId", "visitedAt");

CREATE UNIQUE INDEX IF NOT EXISTS "store_visits_store_session_uniq"
  ON public.store_visits ("storeId", "sessionKey")
  WHERE "sessionKey" IS NOT NULL;

ALTER TABLE public.store_visits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "store_visits_select_owner" ON public.store_visits;
CREATE POLICY "store_visits_select_owner"
  ON public.store_visits
  FOR SELECT
  USING (public.owns_store("storeId"::text) OR public.is_admin());

DROP POLICY IF EXISTS "store_visits_public_insert" ON public.store_visits;
CREATE POLICY "store_visits_public_insert"
  ON public.store_visits
  FOR INSERT
  WITH CHECK (public.is_public_store("storeId"::text));

GRANT SELECT, INSERT ON public.store_visits TO anon, authenticated, service_role;

-- Realtime support
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'store_visits'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.store_visits;
  END IF;
  ALTER TABLE public.store_visits REPLICA IDENTITY FULL;
END $$;

-- RPC helper for public storefront apps (ignores store owner visits and deduplicates per sessionKey)
CREATE OR REPLACE FUNCTION public.record_store_visit(
  p_store_slug_or_id TEXT,
  p_session_key TEXT DEFAULT NULL
) RETURNS JSONB
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
AS $$
DECLARE
  v_clean TEXT := LOWER(TRIM(COALESCE(p_store_slug_or_id, '')));
  v_store RECORD;
  v_uid TEXT := auth.uid()::text;
  v_clean_session TEXT := NULLIF(TRIM(COALESCE(p_session_key, '')), '');
  v_inserted_id TEXT;
BEGIN
  IF v_clean = '' THEN
    RETURN jsonb_build_object('success', false, 'recorded', false, 'error', 'Falta identificador de tienda');
  END IF;

  SELECT id, "userId", "isDisabled", "deletedAt"
  INTO v_store
  FROM public.stores
  WHERE "deletedAt" IS NULL
    AND (LOWER(username) = v_clean OR id::text = p_store_slug_or_id)
  ORDER BY CASE WHEN LOWER(username) = v_clean THEN 0 ELSE 1 END ASC
  LIMIT 1;

  IF v_store.id IS NULL OR v_store."isDisabled" = true THEN
    RETURN jsonb_build_object('success', false, 'recorded', false, 'reason', 'store_unavailable');
  END IF;

  -- Skip recording if the store owner is previewing their own store while authenticated
  IF v_uid IS NOT NULL AND v_store."userId"::text = v_uid THEN
    RETURN jsonb_build_object('success', true, 'recorded', false, 'reason', 'owner');
  END IF;

  IF v_clean_session IS NOT NULL THEN
    INSERT INTO public.store_visits ("storeId", "sessionKey", "visitedAt")
    VALUES (v_store.id, v_clean_session, NOW())
    ON CONFLICT ("storeId", "sessionKey") WHERE "sessionKey" IS NOT NULL DO NOTHING
    RETURNING id INTO v_inserted_id;
  ELSE
    INSERT INTO public.store_visits ("storeId", "sessionKey", "visitedAt")
    VALUES (v_store.id, NULL, NOW())
    RETURNING id INTO v_inserted_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'recorded', v_inserted_id IS NOT NULL,
    'id', v_inserted_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_store_visit(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_store_visit(TEXT, TEXT) TO anon, authenticated, service_role;
