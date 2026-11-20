-- Rollback de 20261215000000_orders_workflow_stage_stock_and_pending_payment

UPDATE public.orders o
SET
  "paidAmount" = b."paidAmount",
  "pendingPaymentAmount" = b."pendingPaymentAmount"
FROM archivo_20261120.orders_payment_stage_backup_20261215 b
WHERE o.id = b.id;

DROP FUNCTION IF EXISTS public.order_stage_commits_stock(text, text);

CREATE OR REPLACE FUNCTION public.orders_before_insert_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_jwt_role TEXT := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '');
BEGIN
  IF v_jwt_role = 'anon' THEN
    NEW.status := 'Pendiente';
  ELSIF v_jwt_role <> '' AND NOT (public.owns_store(NEW."storeId"::text) OR public.is_admin()) THEN
    NEW.status := 'Pendiente';
  END IF;
  IF COALESCE(NEW."isTestOrder", false) THEN
    NEW."stockCommitted" := false;
  ELSE
    NEW."stockCommitted" := public.order_status_commits_stock(NEW.status::text);
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.orders_after_status_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_item RECORD;
  v_new  TEXT := NEW.status::text;
BEGIN
  IF COALESCE(NEW."isTestOrder", false) THEN
    IF NEW."stockCommitted" THEN
      FOR v_item IN SELECT id FROM public.order_items WHERE "orderId"::text = NEW.id::text LOOP
        PERFORM public.restore_item_stock(v_item.id::text);
      END LOOP;
      UPDATE public.orders SET "stockCommitted" = false WHERE id::text = NEW.id::text;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW."isTestOrder" IS NOT DISTINCT FROM OLD."isTestOrder" THEN
    RETURN NEW;
  END IF;

  IF public.order_status_commits_stock(v_new) AND NOT NEW."stockCommitted" THEN
    FOR v_item IN SELECT id FROM public.order_items WHERE "orderId"::text = NEW.id::text LOOP
      PERFORM public.deduct_item_stock(v_item.id::text);
    END LOOP;
    UPDATE public.orders SET "stockCommitted" = true WHERE id::text = NEW.id::text;
  ELSIF v_new IN ('Pendiente', 'Cancelado', 'Rechazado') AND NEW."stockCommitted" THEN
    FOR v_item IN SELECT id FROM public.order_items WHERE "orderId"::text = NEW.id::text LOOP
      PERFORM public.restore_item_stock(v_item.id::text);
    END LOOP;
    UPDATE public.orders SET "stockCommitted" = false WHERE id::text = NEW.id::text;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.orders_before_delete_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_item RECORD;
BEGIN
  IF OLD.status::text IN ('Confirmado', 'Cobrado', 'Enviado') THEN
    FOR v_item IN SELECT id FROM public.order_items WHERE "orderId"::text = OLD.id::text LOOP
      PERFORM public.restore_item_stock(v_item.id::text);
    END LOOP;
  END IF;
  RETURN OLD;
END;
$function$;

CREATE OR REPLACE FUNCTION public.order_items_before_delete_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_status TEXT;
BEGIN
  IF COALESCE(OLD."stockDeducted", 0) <= 0
     AND COALESCE(OLD."optionStockDeducted", '{}'::jsonb) = '{}'::jsonb THEN
    RETURN OLD;
  END IF;

  SELECT status::text INTO v_status FROM public.orders WHERE id::text = OLD."orderId"::text;
  IF v_status IN ('Confirmado', 'Cobrado', 'Enviado') THEN
    PERFORM public.restore_item_stock(OLD.id::text, false);
  END IF;
  RETURN OLD;
END;
$function$;

CREATE OR REPLACE FUNCTION public.recompute_store_customer_stats(p_customer_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF p_customer_id IS NULL OR TRIM(p_customer_id) = '' THEN
    RETURN;
  END IF;
  UPDATE public.store_customers sc
  SET
    "ordersCount" = sub.cnt,
    "totalSpent"  = sub.spent,
    "lastOrderAt" = sub.last_dt,
    "lastActivityAt" = CASE
      WHEN sub.last_dt IS NOT NULL AND (sc."lastActivityAt" IS NULL OR sub.last_dt > sc."lastActivityAt")
      THEN sub.last_dt
      ELSE sc."lastActivityAt"
    END,
    "updatedAt" = NOW()
  FROM (
    SELECT
      COUNT(o.id) FILTER (
        WHERE COALESCE(o."isTestOrder", false) = false
          AND o.status::text NOT IN ('Cancelado', 'Rechazado')
      )::int AS cnt,
      COALESCE(SUM(o.amount) FILTER (
        WHERE COALESCE(o."isTestOrder", false) = false
          AND o.status::text NOT IN ('Cancelado', 'Rechazado')
      ), 0.00)::numeric(10,2) AS spent,
      MAX(o."createdAt") FILTER (
        WHERE COALESCE(o."isTestOrder", false) = false
          AND o.status::text NOT IN ('Cancelado', 'Rechazado')
      ) AS last_dt
    FROM public.orders o
    WHERE o."customerId" = p_customer_id
  ) sub
  WHERE sc.id = p_customer_id;
END;
$function$;
