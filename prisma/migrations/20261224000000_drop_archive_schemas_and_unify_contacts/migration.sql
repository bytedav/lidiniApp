-- Consolidación de fuente única de verdad para clientes/contactos (public.store_customers)
-- y eliminación de tablas/esquemas de respaldo legacy en PostgreSQL.

-- 1. Eliminar esquemas de respaldo históricos y sus 30 tablas heredadas
DROP SCHEMA IF EXISTS archivo_20261112 CASCADE;
DROP SCHEMA IF EXISTS archivo_20261120 CASCADE;

-- 2. Normalizar teléfonos locales en store_customers anteponiendo el código de país numérico (ej. +51 + 963793190 -> 51963793190)
DO $$
DECLARE
  r RECORD;
  v_dial text;
  v_digits text;
  v_full text;
BEGIN
  FOR r IN
    SELECT id, "storeId", phone, "countryCode"
    FROM public.store_customers
    WHERE phone IS NOT NULL AND btrim(phone) <> ''
  LOOP
    v_digits := regexp_replace(r.phone, '\D', '', 'g');
    v_dial := regexp_replace(COALESCE(r."countryCode", '+51'), '\D', '', 'g');
    IF v_dial = '' THEN
      v_dial := '51';
    END IF;

    IF length(v_digits) = 9 AND left(v_digits, 1) = '9' AND v_dial = '51' THEN
      v_full := v_dial || v_digits;
    ELSIF length(v_digits) BETWEEN 7 AND 9 AND NOT starts_with(v_digits, v_dial) THEN
      v_full := v_dial || v_digits;
    ELSE
      v_full := v_digits;
    END IF;

    IF v_full <> '' AND v_full IS DISTINCT FROM r.phone THEN
      IF NOT EXISTS (
        SELECT 1
        FROM public.store_customers other
        WHERE other."storeId" = r."storeId"
          AND other.id <> r.id
          AND other.phone = v_full
      ) THEN
        UPDATE public.store_customers
        SET phone = v_full, "updatedAt" = NOW()
        WHERE id = r.id;
      END IF;
    END IF;
  END LOOP;
END $$;

-- 3. Vincular pedidos reales existentes sin customerId al contacto único de store_customers por teléfono normalizado o últimos 9 dígitos
UPDATE public.orders o
SET "customerId" = matched.cust_id
FROM (
  SELECT DISTINCT ON (ord.id)
    ord.id AS order_id,
    sc.id AS cust_id
  FROM public.orders ord
  JOIN public.store_customers sc
    ON sc."storeId" = ord."storeId"
   AND sc.phone IS NOT NULL
   AND btrim(sc.phone) <> ''
  WHERE ord."customerId" IS NULL
    AND ord."isTestOrder" = false
    AND ord."customerPhone" IS NOT NULL
    AND length(regexp_replace(ord."customerPhone", '\D', '', 'g')) >= 8
    AND (
      regexp_replace(sc.phone, '\D', '', 'g') = regexp_replace(ord."customerPhone", '\D', '', 'g')
      OR right(regexp_replace(sc.phone, '\D', '', 'g'), 9) = right(regexp_replace(ord."customerPhone", '\D', '', 'g'), 9)
    )
  ORDER BY ord.id, sc."createdAt" ASC
) matched
WHERE o.id = matched.order_id;

-- 4. Recalcular estadísticas de compras (ordersCount, totalSpent, lastOrderAt) desde la fuente única
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'recompute_store_customer_stats'
  ) THEN
    PERFORM public.recompute_store_customer_stats(id)
    FROM public.store_customers;
  END IF;
END $$;
