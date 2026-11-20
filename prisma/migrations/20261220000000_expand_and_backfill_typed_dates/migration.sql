-- Ítem 7 (Fase Expandir + Rellenar): columnas tipadas TIMESTAMPTZ(6) y DATE para reemplazar fechas en TEXT

CREATE SCHEMA IF NOT EXISTS archivo_20261120;

CREATE TABLE IF NOT EXISTS archivo_20261120.text_dates_backup_20261220 (
  table_name TEXT NOT NULL,
  row_id TEXT NOT NULL,
  col_name TEXT NOT NULL,
  raw_value TEXT,
  archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (table_name, row_id, col_name)
);

INSERT INTO archivo_20261120.text_dates_backup_20261220 (table_name, row_id, col_name, raw_value)
SELECT 'balance_transactions', id, 'approvedAt', "approvedAt" FROM public.balance_transactions WHERE "approvedAt" IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO archivo_20261120.text_dates_backup_20261220 (table_name, row_id, col_name, raw_value)
SELECT 'subscriptions', id, 'planExpiryDate', "planExpiryDate" FROM public.subscriptions WHERE "planExpiryDate" IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO archivo_20261120.text_dates_backup_20261220 (table_name, row_id, col_name, raw_value)
SELECT 'stores', id, 'lastPublishedAt', "lastPublishedAt" FROM public.stores WHERE COALESCE("lastPublishedAt", '') <> ''
ON CONFLICT DO NOTHING;

INSERT INTO archivo_20261120.text_dates_backup_20261220 (table_name, row_id, col_name, raw_value)
SELECT 'store_payment_configs', id, 'mercadoPagoConnectedAt', "mercadoPagoConnectedAt" FROM public.store_payment_configs WHERE "mercadoPagoConnectedAt" IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO archivo_20261120.text_dates_backup_20261220 (table_name, row_id, col_name, raw_value)
SELECT 'chatbot_agent_configs', "storeId", 'publishedAt', "publishedAt" FROM public.chatbot_agent_configs WHERE "publishedAt" IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO archivo_20261120.text_dates_backup_20261220 (table_name, row_id, col_name, raw_value)
SELECT 'promotions', id, 'startDate', "startDate" FROM public.promotions WHERE "startDate" IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO archivo_20261120.text_dates_backup_20261220 (table_name, row_id, col_name, raw_value)
SELECT 'promotions', id, 'endDate', "endDate" FROM public.promotions WHERE "endDate" IS NOT NULL
ON CONFLICT DO NOTHING;

-- Helper temporal de parseo seguro para fechas texto (ISO, Postgres text o formato corto '18 nov, 08:57')
CREATE OR REPLACE FUNCTION pg_temp.parse_legacy_lidini_ts(p_raw TEXT, p_fallback TIMESTAMPTZ DEFAULT NULL)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
AS $$
DECLARE
  v_clean TEXT := NULLIF(TRIM(COALESCE(p_raw, '')), '');
  v_match TEXT[];
  v_mon INT;
  v_year INT;
BEGIN
  IF v_clean IS NULL THEN
    RETURN NULL;
  END IF;

  -- Intentar parseo estándar (ISO-8601 o Postgres NOW()::text)
  BEGIN
    RETURN v_clean::timestamptz;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  -- Intentar formato corto en español: "18 nov, 08:57"
  v_match := regexp_match(LOWER(v_clean), '^(\d{1,2})\s+([a-z]{3}),?\s+(\d{1,2}):(\d{2})$');
  IF v_match IS NOT NULL THEN
    v_mon := CASE v_match[2]
      WHEN 'ene' THEN 1
      WHEN 'feb' THEN 2
      WHEN 'mar' THEN 3
      WHEN 'abr' THEN 4
      WHEN 'may' THEN 5
      WHEN 'jun' THEN 6
      WHEN 'jul' THEN 7
      WHEN 'ago' THEN 8
      WHEN 'sep' THEN 9
      WHEN 'oct' THEN 10
      WHEN 'nov' THEN 11
      WHEN 'dic' THEN 12
      ELSE NULL
    END;
    IF v_mon IS NOT NULL THEN
      v_year := COALESCE(EXTRACT(YEAR FROM p_fallback)::INT, 2026);
      RETURN make_timestamptz(
        v_year,
        v_mon,
        v_match[1]::INT,
        v_match[3]::INT,
        v_match[4]::INT,
        0,
        'America/Lima'
      );
    END IF;
  END IF;

  RETURN p_fallback;
END;
$$;

-- Expandir columnas tipadas
ALTER TABLE public.balance_transactions
  ADD COLUMN IF NOT EXISTS "approvedAt_ts" TIMESTAMPTZ(6);

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS "planExpiryDate_ts" TIMESTAMPTZ(6);

ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS "lastPublishedAt_ts" TIMESTAMPTZ(6);

ALTER TABLE public.store_payment_configs
  ADD COLUMN IF NOT EXISTS "mercadoPagoConnectedAt_ts" TIMESTAMPTZ(6);

ALTER TABLE public.chatbot_agent_configs
  ADD COLUMN IF NOT EXISTS "publishedAt_ts" TIMESTAMPTZ(6);

ALTER TABLE public.promotions
  ADD COLUMN IF NOT EXISTS "startDate_d" DATE,
  ADD COLUMN IF NOT EXISTS "endDate_d" DATE;

-- Rellenar columnas tipadas desde columnas TEXT existentes
UPDATE public.balance_transactions
SET "approvedAt_ts" = pg_temp.parse_legacy_lidini_ts("approvedAt", "createdAt")
WHERE "approvedAt" IS NOT NULL;

UPDATE public.subscriptions
SET "planExpiryDate_ts" = pg_temp.parse_legacy_lidini_ts("planExpiryDate", NULL)
WHERE "planExpiryDate" IS NOT NULL;

UPDATE public.stores
SET "lastPublishedAt_ts" = pg_temp.parse_legacy_lidini_ts("lastPublishedAt", "updatedAt")
WHERE NULLIF(TRIM(COALESCE("lastPublishedAt", '')), '') IS NOT NULL;

UPDATE public.store_payment_configs
SET "mercadoPagoConnectedAt_ts" = pg_temp.parse_legacy_lidini_ts("mercadoPagoConnectedAt", "updatedAt")
WHERE "mercadoPagoConnectedAt" IS NOT NULL;

UPDATE public.chatbot_agent_configs
SET "publishedAt_ts" = pg_temp.parse_legacy_lidini_ts("publishedAt", "updatedAt")
WHERE "publishedAt" IS NOT NULL;

UPDATE public.promotions
SET "startDate_d" = CASE
      WHEN NULLIF(TRIM(COALESCE("startDate", '')), '') IS NOT NULL THEN TRIM("startDate")::date
      ELSE NULL
    END,
    "endDate_d" = CASE
      WHEN NULLIF(TRIM(COALESCE("endDate", '')), '') IS NOT NULL THEN TRIM("endDate")::date
      ELSE NULL
    END;
