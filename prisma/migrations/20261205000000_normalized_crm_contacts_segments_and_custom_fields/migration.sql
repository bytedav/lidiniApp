-- Normalized CRM Contacts, Tags, Activity Events, Custom Columns, and Saved Segments
-- Unifies store_customers + chatbot_conversations + chatbot_tags + orders with FKs, RLS, GRANTs & Realtime.

-- 1. Create ContactOptInStatus enum idempotently
DO $$ BEGIN
  CREATE TYPE "ContactOptInStatus" AS ENUM ('sin_confirmar', 'confirmado', 'de_baja');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Extend store_customers with normalized CRM columns
ALTER TABLE public.store_customers
  ADD COLUMN IF NOT EXISTS channel "ChatbotChannel" NOT NULL DEFAULT 'whatsapp',
  ADD COLUMN IF NOT EXISTS country TEXT,
  ADD COLUMN IF NOT EXISTS language TEXT,
  ADD COLUMN IF NOT EXISTS "optInStatus" "ContactOptInStatus" NOT NULL DEFAULT 'sin_confirmar',
  ADD COLUMN IF NOT EXISTS "optInSource" TEXT,
  ADD COLUMN IF NOT EXISTS "optInAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "lastActivityAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "repurchaseCycleDays" INTEGER,
  ADD COLUMN IF NOT EXISTS "nextRepurchaseAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "store_customers_storeId_optInStatus_idx"
  ON public.store_customers ("storeId", "optInStatus");
CREATE INDEX IF NOT EXISTS "store_customers_storeId_lastActivityAt_idx"
  ON public.store_customers ("storeId", "lastActivityAt");

-- 3. Link chatbot_conversations.customerId -> store_customers.id
ALTER TABLE public.chatbot_conversations
  ADD COLUMN IF NOT EXISTS "customerId" TEXT;

DO $$ BEGIN
  ALTER TABLE public.chatbot_conversations
    ADD CONSTRAINT "chatbot_conversations_customerId_fkey"
    FOREIGN KEY ("customerId") REFERENCES public.store_customers(id)
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "chatbot_conversations_customerId_idx"
  ON public.chatbot_conversations ("customerId");

-- 4. Normalized store_customer_tags (M:N between store_customers and chatbot_tags)
CREATE TABLE IF NOT EXISTS public.store_customer_tags (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "customerId" TEXT NOT NULL,
  "tagId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "store_customer_tags_pkey" PRIMARY KEY (id),
  CONSTRAINT "store_customer_tags_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES public.store_customers(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "store_customer_tags_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES public.chatbot_tags(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "store_customer_tags_customerId_tagId_key"
  ON public.store_customer_tags ("customerId", "tagId");
CREATE INDEX IF NOT EXISTS "store_customer_tags_customerId_idx"
  ON public.store_customer_tags ("customerId");
CREATE INDEX IF NOT EXISTS "store_customer_tags_tagId_idx"
  ON public.store_customer_tags ("tagId");

-- 5. Normalized store_customer_events (timeline history per contact)
CREATE TABLE IF NOT EXISTS public.store_customer_events (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  title TEXT NOT NULL,
  details TEXT,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "store_customer_events_pkey" PRIMARY KEY (id),
  CONSTRAINT "store_customer_events_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES public.store_customers(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "store_customer_events_customerId_occurredAt_idx"
  ON public.store_customer_events ("customerId", "occurredAt");
CREATE INDEX IF NOT EXISTS "store_customer_events_storeId_occurredAt_idx"
  ON public.store_customer_events ("storeId", "occurredAt");

-- 6. Normalized custom columns (contact_custom_fields + store_customer_field_values)
CREATE TABLE IF NOT EXISTS public.contact_custom_fields (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  key TEXT NOT NULL,
  label TEXT NOT NULL,
  "fieldType" TEXT NOT NULL DEFAULT 'text',
  "isVisible" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "contact_custom_fields_pkey" PRIMARY KEY (id),
  CONSTRAINT "contact_custom_fields_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "contact_custom_fields_storeId_key_key"
  ON public.contact_custom_fields ("storeId", key);
CREATE INDEX IF NOT EXISTS "contact_custom_fields_storeId_sortOrder_idx"
  ON public.contact_custom_fields ("storeId", "sortOrder");

CREATE TABLE IF NOT EXISTS public.store_customer_field_values (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "customerId" TEXT NOT NULL,
  "fieldId" TEXT NOT NULL,
  value TEXT NOT NULL DEFAULT '',
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "store_customer_field_values_pkey" PRIMARY KEY (id),
  CONSTRAINT "store_customer_field_values_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES public.store_customers(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "store_customer_field_values_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES public.contact_custom_fields(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "store_customer_field_values_customerId_fieldId_key"
  ON public.store_customer_field_values ("customerId", "fieldId");
CREATE INDEX IF NOT EXISTS "store_customer_field_values_customerId_idx"
  ON public.store_customer_field_values ("customerId");
CREATE INDEX IF NOT EXISTS "store_customer_field_values_fieldId_idx"
  ON public.store_customer_field_values ("fieldId");

-- 7. Normalized saved segments (contact_segments -> contact_segment_groups -> contact_segment_conditions)
CREATE TABLE IF NOT EXISTS public.contact_segments (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  name TEXT NOT NULL,
  "groupOperator" TEXT NOT NULL DEFAULT 'AND',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "contact_segments_pkey" PRIMARY KEY (id),
  CONSTRAINT "contact_segments_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "contact_segments_storeId_name_key"
  ON public.contact_segments ("storeId", name);
CREATE INDEX IF NOT EXISTS "contact_segments_storeId_createdAt_idx"
  ON public.contact_segments ("storeId", "createdAt");

CREATE TABLE IF NOT EXISTS public.contact_segment_groups (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "segmentId" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "logicOp" TEXT NOT NULL DEFAULT 'AND',
  CONSTRAINT "contact_segment_groups_pkey" PRIMARY KEY (id),
  CONSTRAINT "contact_segment_groups_segmentId_fkey" FOREIGN KEY ("segmentId") REFERENCES public.contact_segments(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "contact_segment_groups_segmentId_sortOrder_idx"
  ON public.contact_segment_groups ("segmentId", "sortOrder");

CREATE TABLE IF NOT EXISTS public.contact_segment_conditions (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "groupId" TEXT NOT NULL,
  "fieldKey" TEXT NOT NULL,
  operator TEXT NOT NULL,
  value TEXT NOT NULL DEFAULT '',
  "logicOp" TEXT NOT NULL DEFAULT 'AND',
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "contact_segment_conditions_pkey" PRIMARY KEY (id),
  CONSTRAINT "contact_segment_conditions_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES public.contact_segment_groups(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "contact_segment_conditions_groupId_sortOrder_idx"
  ON public.contact_segment_conditions ("groupId", "sortOrder");

-- 8. Row Level Security & GRANTs
ALTER TABLE public.store_customer_tags ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "store_customer_tags_owner_all" ON public.store_customer_tags;
CREATE POLICY "store_customer_tags_owner_all"
  ON public.store_customer_tags FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.store_customers sc
      WHERE sc.id = "customerId" AND (public.owns_store(sc."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.store_customers sc
      WHERE sc.id = "customerId" AND (public.owns_store(sc."storeId"::text) OR public.is_admin())
    )
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_customer_tags TO authenticated, service_role;

ALTER TABLE public.store_customer_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "store_customer_events_owner_all" ON public.store_customer_events;
CREATE POLICY "store_customer_events_owner_all"
  ON public.store_customer_events FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_customer_events TO authenticated, service_role;

ALTER TABLE public.contact_custom_fields ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "contact_custom_fields_owner_all" ON public.contact_custom_fields;
CREATE POLICY "contact_custom_fields_owner_all"
  ON public.contact_custom_fields FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_custom_fields TO authenticated, service_role;

ALTER TABLE public.store_customer_field_values ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "store_customer_field_values_owner_all" ON public.store_customer_field_values;
CREATE POLICY "store_customer_field_values_owner_all"
  ON public.store_customer_field_values FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.store_customers sc
      WHERE sc.id = "customerId" AND (public.owns_store(sc."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.store_customers sc
      WHERE sc.id = "customerId" AND (public.owns_store(sc."storeId"::text) OR public.is_admin())
    )
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_customer_field_values TO authenticated, service_role;

ALTER TABLE public.contact_segments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "contact_segments_owner_all" ON public.contact_segments;
CREATE POLICY "contact_segments_owner_all"
  ON public.contact_segments FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_segments TO authenticated, service_role;

ALTER TABLE public.contact_segment_groups ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "contact_segment_groups_owner_all" ON public.contact_segment_groups;
CREATE POLICY "contact_segment_groups_owner_all"
  ON public.contact_segment_groups FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.contact_segments seg
      WHERE seg.id = "segmentId" AND (public.owns_store(seg."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.contact_segments seg
      WHERE seg.id = "segmentId" AND (public.owns_store(seg."storeId"::text) OR public.is_admin())
    )
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_segment_groups TO authenticated, service_role;

ALTER TABLE public.contact_segment_conditions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "contact_segment_conditions_owner_all" ON public.contact_segment_conditions;
CREATE POLICY "contact_segment_conditions_owner_all"
  ON public.contact_segment_conditions FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.contact_segment_groups g
      JOIN public.contact_segments seg ON seg.id = g."segmentId"
      WHERE g.id = "groupId" AND (public.owns_store(seg."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.contact_segment_groups g
      JOIN public.contact_segments seg ON seg.id = g."segmentId"
      WHERE g.id = "groupId" AND (public.owns_store(seg."storeId"::text) OR public.is_admin())
    )
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_segment_conditions TO authenticated, service_role;

-- 9. Backfill & Unify existing conversations, customers, tags, and timeline events
-- 9a. Promote unique chatbot_conversations with valid phones that don't yet exist in store_customers
WITH conv_phones AS (
  SELECT DISTINCT ON (
    cc."storeId",
    regexp_replace(split_part(COALESCE(NULLIF(TRIM(cc."realPhone"), ''), cc."customerPhone"), '@', 1), '\D', '', 'g')
  )
    cc.id AS conv_id,
    cc."storeId",
    cc.channel,
    regexp_replace(split_part(COALESCE(NULLIF(TRIM(cc."realPhone"), ''), cc."customerPhone"), '@', 1), '\D', '', 'g') AS clean_phone,
    COALESCE(NULLIF(TRIM(cc."customerName"), ''), '') AS clean_name,
    NULLIF(TRIM(cc."contactEmail"), '') AS clean_email,
    NULLIF(TRIM(cc."contactCountry"), '') AS clean_country,
    NULLIF(TRIM(cc."contactLanguage"), '') AS clean_language,
    cc.unsubscribed,
    cc."contactPermission",
    cc."lastMessageAt",
    cc."createdAt"
  FROM public.chatbot_conversations cc
  WHERE length(regexp_replace(split_part(COALESCE(NULLIF(TRIM(cc."realPhone"), ''), cc."customerPhone"), '@', 1), '\D', '', 'g')) >= 6
    AND split_part(COALESCE(NULLIF(TRIM(cc."realPhone"), ''), cc."customerPhone"), '@', 1) NOT LIKE '%@lid%'
  ORDER BY
    cc."storeId",
    regexp_replace(split_part(COALESCE(NULLIF(TRIM(cc."realPhone"), ''), cc."customerPhone"), '@', 1), '\D', '', 'g'),
    cc."lastMessageAt" DESC
)
INSERT INTO public.store_customers (
  id,
  "storeId",
  name,
  phone,
  "countryCode",
  email,
  channel,
  country,
  language,
  "optInStatus",
  "optInSource",
  "optInAt",
  "lastActivityAt",
  "createdAt",
  "updatedAt"
)
SELECT
  (gen_random_uuid())::text,
  cp."storeId",
  cp.clean_name,
  cp.clean_phone,
  '+51',
  cp.clean_email,
  cp.channel,
  cp.clean_country,
  cp.clean_language,
  CASE
    WHEN cp.unsubscribed = true THEN 'de_baja'::"ContactOptInStatus"
    ELSE 'sin_confirmar'::"ContactOptInStatus"
  END,
  CASE
    WHEN cp.unsubscribed = true THEN 'whatsapp'
    ELSE NULL
  END,
  NULL,
  cp."lastMessageAt",
  cp."createdAt",
  CURRENT_TIMESTAMP
FROM conv_phones cp
WHERE NOT EXISTS (
  SELECT 1
  FROM public.store_customers sc
  WHERE sc."storeId" = cp."storeId"
    AND (
      regexp_replace(sc.phone, '\D', '', 'g') = cp.clean_phone
      OR (
        length(regexp_replace(sc.phone, '\D', '', 'g')) >= 8
        AND length(cp.clean_phone) >= 8
        AND right(regexp_replace(sc.phone, '\D', '', 'g'), 9) = right(cp.clean_phone, 9)
      )
    )
);

-- 9b. Backfill chatbot_conversations.customerId to matching store_customers row
UPDATE public.chatbot_conversations cc
SET "customerId" = matched.id
FROM (
  SELECT DISTINCT ON (c.id)
    c.id AS conv_id,
    sc.id
  FROM public.chatbot_conversations c
  JOIN public.store_customers sc ON sc."storeId" = c."storeId"
  WHERE c."customerId" IS NULL
    AND length(regexp_replace(split_part(COALESCE(NULLIF(TRIM(c."realPhone"), ''), c."customerPhone"), '@', 1), '\D', '', 'g')) >= 6
    AND (
      regexp_replace(sc.phone, '\D', '', 'g') = regexp_replace(split_part(COALESCE(NULLIF(TRIM(c."realPhone"), ''), c."customerPhone"), '@', 1), '\D', '', 'g')
      OR (
        length(regexp_replace(sc.phone, '\D', '', 'g')) >= 8
        AND length(regexp_replace(split_part(COALESCE(NULLIF(TRIM(c."realPhone"), ''), c."customerPhone"), '@', 1), '\D', '', 'g')) >= 8
        AND right(regexp_replace(sc.phone, '\D', '', 'g'), 9) = right(regexp_replace(split_part(COALESCE(NULLIF(TRIM(c."realPhone"), ''), c."customerPhone"), '@', 1), '\D', '', 'g'), 9)
      )
    )
  ORDER BY c.id, sc."ordersCount" DESC, sc."updatedAt" DESC
) matched
WHERE cc.id = matched.conv_id
  AND cc."customerId" IS NULL;

-- 9c. Sync enriched conversation fields onto existing store_customers
UPDATE public.store_customers sc
SET
  name = CASE
    WHEN (sc.name IS NULL OR TRIM(sc.name) = '' OR sc.name = sc.phone) AND NULLIF(TRIM(cc."customerName"), '') IS NOT NULL
      THEN TRIM(cc."customerName")
    ELSE sc.name
  END,
  email = COALESCE(sc.email, NULLIF(TRIM(cc."contactEmail"), '')),
  country = COALESCE(sc.country, NULLIF(TRIM(cc."contactCountry"), '')),
  language = COALESCE(sc.language, NULLIF(TRIM(cc."contactLanguage"), '')),
  "optInStatus" = CASE
    WHEN cc.unsubscribed = true THEN 'de_baja'::"ContactOptInStatus"
    ELSE sc."optInStatus"
  END,
  "lastActivityAt" = GREATEST(
    COALESCE(sc."lastActivityAt", sc."lastOrderAt", sc."createdAt"),
    COALESCE(cc."lastMessageAt", sc."createdAt")
  )
FROM public.chatbot_conversations cc
WHERE cc."customerId" = sc.id;

-- Ensure lastActivityAt is populated for customers without conversations
UPDATE public.store_customers
SET "lastActivityAt" = COALESCE("lastActivityAt", "lastOrderAt", "updatedAt", "createdAt")
WHERE "lastActivityAt" IS NULL;

-- 9d. Reconcile real non-cancelled/non-test order stats into store_customers where order_customers exist
WITH order_stats AS (
  SELECT
    o."customerId",
    COUNT(*)::int AS cnt,
    COALESCE(SUM(o.amount), 0)::numeric(10, 2) AS total_spent,
    MAX(o."createdAt") AS last_order_at
  FROM public.orders o
  WHERE o."customerId" IS NOT NULL
    AND o."isTestOrder" = false
    AND o.status NOT IN ('Cancelado', 'Rechazado')
  GROUP BY o."customerId"
)
UPDATE public.store_customers sc
SET
  "ordersCount" = GREATEST(sc."ordersCount", os.cnt),
  "totalSpent" = GREATEST(sc."totalSpent", os.total_spent),
  "lastOrderAt" = COALESCE(os.last_order_at, sc."lastOrderAt"),
  "lastActivityAt" = GREATEST(COALESCE(sc."lastActivityAt", sc."createdAt"), COALESCE(os.last_order_at, sc."createdAt"))
FROM order_stats os
WHERE sc.id = os."customerId";

-- 9e. Copy existing chatbot_conversation_tags to store_customer_tags
INSERT INTO public.store_customer_tags (id, "customerId", "tagId", "createdAt")
SELECT
  (gen_random_uuid())::text,
  cc."customerId",
  cct."tagId",
  cct."createdAt"
FROM public.chatbot_conversation_tags cct
JOIN public.chatbot_conversations cc ON cc.id = cct."conversationId"
WHERE cc."customerId" IS NOT NULL
ON CONFLICT ("customerId", "tagId") DO NOTHING;

-- 9f. Seed initial timeline events for contacts that have none yet
INSERT INTO public.store_customer_events (id, "storeId", "customerId", "eventType", title, "occurredAt")
SELECT
  (gen_random_uuid())::text,
  sc."storeId",
  sc.id,
  'contacto_creado',
  'Contacto creado',
  sc."createdAt"
FROM public.store_customers sc
WHERE NOT EXISTS (
  SELECT 1 FROM public.store_customer_events ev WHERE ev."customerId" = sc.id
);

INSERT INTO public.store_customer_events (id, "storeId", "customerId", "eventType", title, "occurredAt")
SELECT
  (gen_random_uuid())::text,
  sc."storeId",
  sc.id,
  'compra',
  'Última compra',
  sc."lastOrderAt"
FROM public.store_customers sc
WHERE sc."lastOrderAt" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.store_customer_events ev WHERE ev."customerId" = sc.id AND ev."eventType" = 'compra'
  );

-- 10. Enable Supabase Realtime + REPLICA IDENTITY FULL
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'store_customers') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.store_customers;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'store_customer_tags') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.store_customer_tags;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'store_customer_events') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.store_customer_events;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'contact_custom_fields') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.contact_custom_fields;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'store_customer_field_values') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.store_customer_field_values;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'contact_segments') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.contact_segments;
    END IF;
  END IF;
  ALTER TABLE public.store_customer_tags REPLICA IDENTITY FULL;
  ALTER TABLE public.store_customer_events REPLICA IDENTITY FULL;
  ALTER TABLE public.contact_custom_fields REPLICA IDENTITY FULL;
  ALTER TABLE public.store_customer_field_values REPLICA IDENTITY FULL;
  ALTER TABLE public.contact_segments REPLICA IDENTITY FULL;
  ALTER TABLE public.contact_segment_groups REPLICA IDENTITY FULL;
  ALTER TABLE public.contact_segment_conditions REPLICA IDENTITY FULL;
END $$;
