-- Ítem 6: Sincronización limpia de nombres entre store_customers y chatbot_conversations
-- 1) Respaldar registros con diferencia o nombre igual al teléfono en archivo_20261120.
-- 2) Limpiar nombres placeholder iguales al teléfono (ej. '51916831637' -> '').
-- 3) Sincronizar cualquier diferencia real entre chatbot_conversations.customerName y store_customers.name.
-- 4) Endurecer triggers sync_chatbot_conv_to_customer y sync_store_customer_to_convs para evitar desfases e ignorar teléfonos usados como nombre.

CREATE SCHEMA IF NOT EXISTS archivo_20261120;

CREATE TABLE IF NOT EXISTS archivo_20261120.conv_customer_name_backup_20261219 AS
SELECT
  cv.id AS "conversationId",
  cv."storeId",
  cv."customerId",
  cv."customerName" AS "oldConvCustomerName",
  sc.name AS "oldCustomerName",
  sc.phone AS "customerPhone",
  NOW() AS archived_at
FROM public.chatbot_conversations cv
JOIN public.store_customers sc ON sc.id = cv."customerId"
WHERE NULLIF(TRIM(cv."customerName"), '') IS DISTINCT FROM NULLIF(TRIM(sc.name), '')
   OR (
     NULLIF(regexp_replace(TRIM(sc.name), '\D', '', 'g'), '') IS NOT NULL
     AND TRIM(sc.name) ~ '^\+?\d+$'
     AND regexp_replace(TRIM(sc.name), '\D', '', 'g') = regexp_replace(TRIM(sc.phone), '\D', '', 'g')
   );

-- Limpiar nombres que solo duplican el teléfono del cliente cuando la conversación no tiene nombre
UPDATE public.store_customers sc
SET name = '',
    "updatedAt" = NOW()
FROM public.chatbot_conversations cv
WHERE cv."customerId" = sc.id
  AND cv."customerName" IS NULL
  AND TRIM(sc.name) ~ '^\+?\d+$'
  AND regexp_replace(TRIM(sc.name), '\D', '', 'g') = regexp_replace(TRIM(sc.phone), '\D', '', 'g');

-- Si la conversación tiene nombre real y el cliente está vacío, rellenar store_customers.name
UPDATE public.store_customers sc
SET name = TRIM(cv."customerName"),
    "updatedAt" = NOW()
FROM public.chatbot_conversations cv
WHERE cv."customerId" = sc.id
  AND COALESCE(TRIM(sc.name), '') = ''
  AND COALESCE(TRIM(cv."customerName"), '') <> '';

-- Si el cliente tiene nombre real (distinto de su teléfono) y la conversación está vacía, rellenar chatbot_conversations.customerName
UPDATE public.chatbot_conversations cv
SET "customerName" = NULLIF(TRIM(sc.name), ''),
    "updatedAt" = NOW()
FROM public.store_customers sc
WHERE cv."customerId" = sc.id
  AND COALESCE(TRIM(cv."customerName"), '') = ''
  AND COALESCE(TRIM(sc.name), '') <> ''
  AND NOT (
    TRIM(sc.name) ~ '^\+?\d+$'
    AND regexp_replace(TRIM(sc.name), '\D', '', 'g') = regexp_replace(TRIM(sc.phone), '\D', '', 'g')
  );

-- Actualizar trigger de conversación -> cliente (en INSERT o UPDATE, y cuando se vincula customerId)
CREATE OR REPLACE FUNCTION public.sync_chatbot_conv_to_customer()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_clean_name TEXT;
  v_cust_phone TEXT;
BEGIN
  IF pg_trigger_depth() > 1 OR NEW."customerId" IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT'
     OR NEW."customerId" IS DISTINCT FROM OLD."customerId"
     OR NEW."customerName" IS DISTINCT FROM OLD."customerName"
     OR NEW."contactEmail" IS DISTINCT FROM OLD."contactEmail"
     OR NEW."contactCountry" IS DISTINCT FROM OLD."contactCountry"
     OR NEW."contactLanguage" IS DISTINCT FROM OLD."contactLanguage"
     OR NEW.unsubscribed IS DISTINCT FROM OLD.unsubscribed
     OR NEW."contactPermission" IS DISTINCT FROM OLD."contactPermission" THEN
    v_clean_name := NULLIF(TRIM(COALESCE(NEW."customerName", '')), '');
    SELECT phone INTO v_cust_phone FROM public.store_customers WHERE id = NEW."customerId";

    IF v_clean_name IS NOT NULL
       AND v_cust_phone IS NOT NULL
       AND v_clean_name ~ '^\+?\d+$'
       AND regexp_replace(v_clean_name, '\D', '', 'g') = regexp_replace(v_cust_phone, '\D', '', 'g') THEN
      v_clean_name := NULL;
    END IF;

    UPDATE public.store_customers
    SET
      name = CASE
        WHEN v_clean_name IS NOT NULL THEN v_clean_name
        WHEN TG_OP = 'UPDATE' AND OLD."customerName" IS NOT NULL AND NEW."customerName" IS NULL THEN ''
        ELSE name
      END,
      email = COALESCE(NEW."contactEmail", email),
      country = COALESCE(NEW."contactCountry", country),
      language = COALESCE(NEW."contactLanguage", language),
      "optInStatus" = CASE
        WHEN NEW.unsubscribed = true OR NEW."contactPermission" = false THEN 'de_baja'::"ContactOptInStatus"
        WHEN "optInStatus" = 'de_baja'::"ContactOptInStatus" AND NEW.unsubscribed = false AND NEW."contactPermission" = true THEN 'sin_confirmar'::"ContactOptInStatus"
        ELSE "optInStatus"
      END,
      "updatedAt" = NOW()
    WHERE id = NEW."customerId";
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_sync_chatbot_conv_to_customer ON public.chatbot_conversations;
CREATE TRIGGER trg_sync_chatbot_conv_to_customer
AFTER INSERT OR UPDATE ON public.chatbot_conversations
FOR EACH ROW EXECUTE FUNCTION public.sync_chatbot_conv_to_customer();

-- Actualizar trigger de cliente -> conversaciones (maneja también limpieza a '' -> NULL)
CREATE OR REPLACE FUNCTION public.sync_store_customer_to_convs()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_clean_name TEXT;
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;
  IF (
    NEW.name IS DISTINCT FROM OLD.name
    OR NEW.email IS DISTINCT FROM OLD.email
    OR NEW.country IS DISTINCT FROM OLD.country
    OR NEW.language IS DISTINCT FROM OLD.language
    OR NEW."optInStatus" IS DISTINCT FROM OLD."optInStatus"
  ) THEN
    v_clean_name := NULLIF(TRIM(COALESCE(NEW.name, '')), '');
    IF v_clean_name IS NOT NULL
       AND NEW.phone IS NOT NULL
       AND v_clean_name ~ '^\+?\d+$'
       AND regexp_replace(v_clean_name, '\D', '', 'g') = regexp_replace(NEW.phone, '\D', '', 'g') THEN
      v_clean_name := NULL;
    END IF;

    UPDATE public.chatbot_conversations
    SET
      "customerName" = v_clean_name,
      "contactEmail" = NEW.email,
      "contactCountry" = NEW.country,
      "contactLanguage" = NEW.language,
      unsubscribed = (NEW."optInStatus" = 'de_baja'::"ContactOptInStatus"),
      "contactPermission" = (NEW."optInStatus" <> 'de_baja'::"ContactOptInStatus"),
      "updatedAt" = NOW()
    WHERE "customerId" = NEW.id;
  END IF;
  RETURN NEW;
END;
$function$;
