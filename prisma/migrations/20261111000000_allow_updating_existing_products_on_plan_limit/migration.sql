-- Migración para permitir la actualización / edición de productos existentes sin que el trigger de límite de plan bloquee la operación (por ejemplo en INSERT ... ON CONFLICT / upsert)
CREATE OR REPLACE FUNCTION public.enforce_store_product_limit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
    DECLARE
      v_limit INT;
      v_current_count INT;
      v_plan_name TEXT;
    BEGIN
      -- Si el producto ya existe en la base de datos (por ejemplo, en un INSERT ... ON CONFLICT / upsert), es una actualización y no debe bloquearse
      IF NEW.id IS NOT NULL AND EXISTS (SELECT 1 FROM public.products WHERE id = NEW.id) THEN
        RETURN NEW;
      END IF;

      -- Obtener el límite de productos de la suscripción activa
      SELECT s."productLimit", s."planName"::text 
      INTO v_limit, v_plan_name
      FROM public.subscriptions s
      WHERE s."storeId" = NEW."storeId"
        AND s."planIsActive" = true
        AND s."isCancelled" = false
      LIMIT 1;

      -- Si no tiene productLimit explícito en subscriptions, verificar si tiene planConfigId o nombre de plan
      IF v_limit IS NULL THEN
        SELECT p."productLimit", p.name
        INTO v_limit, v_plan_name
        FROM public.subscriptions s
        JOIN public.plans p ON (p.id = s."planConfigId" OR LOWER(p."planKey") = LOWER(REPLACE(s."planName"::text, 'PLAN_', '')))
        WHERE s."storeId" = NEW."storeId"
          AND s."planIsActive" = true
          AND s."isCancelled" = false
        LIMIT 1;
      END IF;

      -- Si aún es nulo y es prueba gratuita, obtener el límite del plan inicial
      IF v_limit IS NULL THEN
        SELECT s."planName"::text INTO v_plan_name
        FROM public.subscriptions s
        WHERE s."storeId" = NEW."storeId"
        LIMIT 1;
        
        IF v_plan_name = 'PRUEBA_GRATUITA' THEN
          SELECT p."productLimit" INTO v_limit
          FROM public.plans p
          WHERE p."planKey" = 'inicial'
          LIMIT 1;
        END IF;
      END IF;

      -- Si hay un límite definido (por ejemplo 25 o 50)
      IF v_limit IS NOT NULL AND v_limit > 0 THEN
        SELECT COUNT(*) INTO v_current_count
        FROM public.products
        WHERE "storeId" = NEW."storeId";

        IF v_current_count >= v_limit THEN
          RAISE EXCEPTION 'Has alcanzado el límite de % productos permitido para tu plan actual (%). Para publicar más productos, mejora tu plan.',
            v_limit, COALESCE(v_plan_name, 'actual');
        END IF;
      END IF;

      RETURN NEW;
    END;
$function$;
