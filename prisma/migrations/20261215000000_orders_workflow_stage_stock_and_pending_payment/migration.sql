-- Ítem 2: Normalizar consistencia de workflowStage, stockCommitted, paidAmount y pendingPaymentAmount en orders,
-- y actualizar triggers/RPCs (orders_after_status_stock, orders_before_delete_stock, track_order, get_public_order, etc.)

CREATE SCHEMA IF NOT EXISTS archivo_20261120;

-- 1. Backup de filas con valores inconsistentes o nulos en montos de pago / etapa
CREATE TABLE IF NOT EXISTS archivo_20261120.orders_payment_stage_backup_20261215 AS
SELECT
  id,
  "storeId",
  status::text AS status,
  "workflowStage"::text AS "workflowStage",
  "paymentCondition"::text AS "paymentCondition",
  amount,
  "paidAmount",
  "pendingPaymentAmount",
  "stockCommitted",
  NOW() AS archived_at
FROM public.orders
WHERE
  "paidAmount" IS NULL
  OR "pendingPaymentAmount" IS NULL
  OR ("paymentCondition"::text = 'completo' AND ("paidAmount" IS DISTINCT FROM amount OR "pendingPaymentAmount" IS DISTINCT FROM 0))
  OR ("paymentCondition"::text IN ('pendiente', 'contra_entrega', 'por_validar') AND ("paidAmount" IS DISTINCT FROM 0 OR "pendingPaymentAmount" IS DISTINCT FROM amount))
  OR ("paymentCondition"::text = 'parcial' AND ROUND(COALESCE("paidAmount", 0) + COALESCE("pendingPaymentAmount", 0), 2) IS DISTINCT FROM ROUND(COALESCE(amount, 0), 2));

-- 2. Rellenar paidAmount y pendingPaymentAmount de manera consistente con amount y paymentCondition
UPDATE public.orders
SET
  "paidAmount" = CASE
    WHEN "paymentCondition"::text = 'completo' THEN COALESCE(amount, 0)
    WHEN "paymentCondition"::text IN ('pendiente', 'contra_entrega', 'por_validar') THEN 0
    WHEN "paymentCondition"::text = 'parcial' THEN
      LEAST(COALESCE(amount, 0), GREATEST(0, COALESCE("paidAmount", COALESCE(amount, 0) - COALESCE("pendingPaymentAmount", 0), 0)))
    ELSE COALESCE("paidAmount", 0)
  END,
  "pendingPaymentAmount" = CASE
    WHEN "paymentCondition"::text = 'completo' THEN 0
    WHEN "paymentCondition"::text IN ('pendiente', 'contra_entrega', 'por_validar') THEN COALESCE(amount, 0)
    WHEN "paymentCondition"::text = 'parcial' THEN
      GREATEST(0, COALESCE(amount, 0) - LEAST(COALESCE(amount, 0), GREATEST(0, COALESCE("paidAmount", COALESCE(amount, 0) - COALESCE("pendingPaymentAmount", 0), 0))))
    ELSE COALESCE(amount, 0)
  END
WHERE
  "paidAmount" IS NULL
  OR "pendingPaymentAmount" IS NULL
  OR ("paymentCondition"::text = 'completo' AND ("paidAmount" IS DISTINCT FROM amount OR "pendingPaymentAmount" IS DISTINCT FROM 0))
  OR ("paymentCondition"::text IN ('pendiente', 'contra_entrega', 'por_validar') AND ("paidAmount" IS DISTINCT FROM 0 OR "pendingPaymentAmount" IS DISTINCT FROM amount))
  OR ("paymentCondition"::text = 'parcial' AND ROUND(COALESCE("paidAmount", 0) + COALESCE("pendingPaymentAmount", 0), 2) IS DISTINCT FROM ROUND(COALESCE(amount, 0), 2));

-- 3. Función auxiliar basada en workflowStage (fuente principal) con fallback a status legado
CREATE OR REPLACE FUNCTION public.order_stage_commits_stock(p_stage text, p_status text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
AS $function$
  SELECT CASE
    WHEN p_stage IS NOT NULL AND btrim(p_stage) <> '' THEN
      p_stage IN ('en_preparacion', 'listo_para_envio', 'enviado', 'entregado', 'finalizado')
    ELSE
      COALESCE(p_status, '') IN ('Confirmado', 'Cobrado', 'Enviado', 'Entregado')
  END;
$function$;

-- 4. Actualizar trigger BEFORE INSERT en orders
CREATE OR REPLACE FUNCTION public.orders_before_insert_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_jwt_role TEXT := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '');
  v_amt NUMERIC := GREATEST(0, COALESCE(NEW.amount, 0));
  v_paid NUMERIC;
BEGIN
  IF v_jwt_role = 'anon' THEN
    NEW.status := 'Pendiente';
    NEW."workflowStage" := 'en_validacion';
  ELSIF v_jwt_role <> '' AND NOT (public.owns_store(NEW."storeId"::text) OR public.is_admin()) THEN
    NEW.status := 'Pendiente';
    NEW."workflowStage" := 'en_validacion';
  END IF;

  -- Normalizar paidAmount y pendingPaymentAmount si llegan nulos o desfasados
  IF NEW."paymentCondition"::text = 'completo' THEN
    NEW."paidAmount" := v_amt;
    NEW."pendingPaymentAmount" := 0;
  ELSIF NEW."paymentCondition"::text IN ('pendiente', 'contra_entrega', 'por_validar') THEN
    NEW."paidAmount" := 0;
    NEW."pendingPaymentAmount" := v_amt;
  ELSIF NEW."paymentCondition"::text = 'parcial' THEN
    v_paid := LEAST(v_amt, GREATEST(0, COALESCE(NEW."paidAmount", v_amt - COALESCE(NEW."pendingPaymentAmount", 0), 0)));
    NEW."paidAmount" := v_paid;
    NEW."pendingPaymentAmount" := GREATEST(0, v_amt - v_paid);
  END IF;

  IF COALESCE(NEW."isTestOrder", false) THEN
    NEW."stockCommitted" := false;
  ELSE
    NEW."stockCommitted" := public.order_stage_commits_stock(NEW."workflowStage"::text, NEW.status::text);
  END IF;
  RETURN NEW;
END;
$function$;

-- 5. Actualizar trigger AFTER UPDATE en orders para escuchar workflowStage y status
CREATE OR REPLACE FUNCTION public.orders_after_status_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_item RECORD;
  v_new_stage TEXT := NEW."workflowStage"::text;
  v_new_status TEXT := NEW.status::text;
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

  IF NEW."workflowStage" IS NOT DISTINCT FROM OLD."workflowStage"
     AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW."isTestOrder" IS NOT DISTINCT FROM OLD."isTestOrder" THEN
    RETURN NEW;
  END IF;

  IF public.order_stage_commits_stock(v_new_stage, v_new_status) AND NOT NEW."stockCommitted" THEN
    FOR v_item IN SELECT id FROM public.order_items WHERE "orderId"::text = NEW.id::text LOOP
      PERFORM public.deduct_item_stock(v_item.id::text);
    END LOOP;
    UPDATE public.orders SET "stockCommitted" = true WHERE id::text = NEW.id::text;
  ELSIF (v_new_stage IN ('en_validacion', 'cancelado', 'rechazado')
         OR (v_new_stage IS NULL AND v_new_status IN ('Pendiente', 'Cancelado', 'Rechazado')))
        AND NEW."stockCommitted" THEN
    FOR v_item IN SELECT id FROM public.order_items WHERE "orderId"::text = NEW.id::text LOOP
      PERFORM public.restore_item_stock(v_item.id::text);
    END LOOP;
    UPDATE public.orders SET "stockCommitted" = false WHERE id::text = NEW.id::text;
  END IF;
  RETURN NEW;
END;
$function$;

-- 6. Corregir BUG en orders_before_delete_stock (antes omitía 'Entregado' / 'finalizado')
CREATE OR REPLACE FUNCTION public.orders_before_delete_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_item RECORD;
BEGIN
  IF COALESCE(OLD."stockCommitted", false) = true
     OR public.order_stage_commits_stock(OLD."workflowStage"::text, OLD.status::text) THEN
    FOR v_item IN SELECT id FROM public.order_items WHERE "orderId"::text = OLD.id::text LOOP
      PERFORM public.restore_item_stock(v_item.id::text);
    END LOOP;
  END IF;
  RETURN OLD;
END;
$function$;

-- 7. Corregir BUG en order_items_before_delete_stock (usar stockCommitted + workflowStage)
CREATE OR REPLACE FUNCTION public.order_items_before_delete_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_committed BOOLEAN;
  v_stage TEXT;
  v_status TEXT;
BEGIN
  IF COALESCE(OLD."stockDeducted", 0) <= 0
     AND COALESCE(OLD."optionStockDeducted", '{}'::jsonb) = '{}'::jsonb THEN
    RETURN OLD;
  END IF;

  SELECT "stockCommitted", "workflowStage"::text, status::text
    INTO v_committed, v_stage, v_status
    FROM public.orders
   WHERE id::text = OLD."orderId"::text;

  IF COALESCE(v_committed, false) OR public.order_stage_commits_stock(v_stage, v_status) THEN
    PERFORM public.restore_item_stock(OLD.id::text, false);
  END IF;
  RETURN OLD;
END;
$function$;

-- 8. Actualizar recompute_store_customer_stats para priorizar workflowStage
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
          AND COALESCE(o."workflowStage"::text, '') NOT IN ('cancelado', 'rechazado')
          AND o.status::text NOT IN ('Cancelado', 'Rechazado')
      )::int AS cnt,
      COALESCE(SUM(o.amount) FILTER (
        WHERE COALESCE(o."isTestOrder", false) = false
          AND COALESCE(o."workflowStage"::text, '') NOT IN ('cancelado', 'rechazado')
          AND o.status::text NOT IN ('Cancelado', 'Rechazado')
      ), 0.00)::numeric(10,2) AS spent,
      MAX(o."createdAt") FILTER (
        WHERE COALESCE(o."isTestOrder", false) = false
          AND COALESCE(o."workflowStage"::text, '') NOT IN ('cancelado', 'rechazado')
          AND o.status::text NOT IN ('Cancelado', 'Rechazado')
      ) AS last_dt
    FROM public.orders o
    WHERE o."customerId" = p_customer_id
  ) sub
  WHERE sc.id = p_customer_id;
END;
$function$;

-- 9. Actualizar RPC track_order y get_public_order para reflejar workflowStage y paymentCondition reales
CREATE OR REPLACE FUNCTION public.track_order(p_order_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_order RECORD;
  v_items JSONB;
  v_store JSONB;
  v_step  INT;
  v_stage TEXT;
  v_stage_label TEXT;
BEGIN
  SELECT o.*
    INTO v_order
    FROM public.orders o
    JOIN public.stores s ON s.id::text = o."storeId"::text
   WHERE o.id::text = upper(btrim(p_order_id))
     AND s."deletedAt" IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Pedido no encontrado. Verifica el código del pedido.');
  END IF;

  v_stage := COALESCE(v_order."workflowStage"::text, CASE v_order.status::text
    WHEN 'Pendiente'  THEN 'en_validacion'
    WHEN 'Confirmado' THEN 'en_preparacion'
    WHEN 'Cobrado'    THEN 'en_preparacion'
    WHEN 'Enviado'    THEN 'enviado'
    WHEN 'Entregado'  THEN 'entregado'
    WHEN 'Historico'  THEN 'finalizado'
    WHEN 'Cancelado'  THEN 'cancelado'
    WHEN 'Rechazado'  THEN 'rechazado'
    ELSE 'en_validacion'
  END);

  v_step := CASE v_stage
    WHEN 'en_validacion'    THEN 1
    WHEN 'en_preparacion'   THEN 2
    WHEN 'listo_para_envio' THEN 3
    WHEN 'enviado'          THEN 4
    WHEN 'entregado'        THEN 5
    WHEN 'finalizado'       THEN 5
    ELSE -1
  END;

  v_stage_label := CASE v_stage
    WHEN 'en_validacion'    THEN 'En validación'
    WHEN 'en_preparacion'   THEN 'En preparación'
    WHEN 'listo_para_envio' THEN 'Listo para envío'
    WHEN 'enviado'          THEN 'Enviado'
    WHEN 'entregado'        THEN 'Entregado'
    WHEN 'finalizado'       THEN 'Finalizado'
    WHEN 'cancelado'        THEN 'Cancelado'
    WHEN 'rechazado'        THEN 'Rechazado'
    ELSE v_order.status::text
  END;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', oi.id,
           'name', oi.name,
           'price', oi.price,
           'quantity', oi.quantity
         ) ORDER BY oi.id), '[]'::jsonb)
    INTO v_items
    FROM public.order_items oi
   WHERE oi."orderId"::text = v_order.id::text;

  SELECT jsonb_build_object(
           'id', s.id,
           'username', s.username,
           'businessName', s."businessName",
           'whatsappNumber', s."whatsappNumber",
           'logoUrl', s."logoUrl",
           'primaryColor', s."primaryColor"
         )
    INTO v_store
    FROM public.stores s
   WHERE s.id::text = v_order."storeId"::text;

  RETURN jsonb_build_object(
    'success', true,
    'order', jsonb_build_object(
      'id', v_order.id,
      'status', v_stage_label,
      'rawStatus', v_order.status::text,
      'workflowStage', v_stage,
      'stageLabel', v_stage_label,
      'paymentCondition', v_order."paymentCondition"::text,
      'paidAmount', v_order."paidAmount",
      'pendingPaymentAmount', v_order."pendingPaymentAmount",
      'step', v_step,
      'isCancelled', v_stage IN ('cancelado', 'rechazado'),
      'isTerminal', v_stage IN ('entregado', 'finalizado', 'cancelado', 'rechazado'),
      'amount', v_order.amount,
      'currency', COALESCE(v_order.currency, 'PEN'),
      'deliveryMethod', v_order."deliveryMethod",
      'paymentMethod', v_order."paymentMethod",
      'createdAt', v_order."createdAt",
      'items', v_items,
      'store', v_store
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_order(p_id text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'id',                   o.id::text,
    'status',               o.status::text,
    'workflowStage',        o."workflowStage"::text,
    'paymentCondition',     o."paymentCondition"::text,
    'paidAmount',           o."paidAmount",
    'pendingPaymentAmount', o."pendingPaymentAmount",
    'amount',               o.amount,
    'currency',             o.currency,
    'paymentMethod',        o."paymentMethod",
    'deliveryMethod',       o."deliveryMethod",
    'createdAt',            o."createdAt",
    'store', jsonb_build_object(
      'name',     s."businessName",
      'username', s.username,
      'logoUrl',  s."logoUrl",
      'whatsapp', s."whatsappNumber"
    ),
    'items', COALESCE((
      SELECT jsonb_agg(
               jsonb_build_object('name', i.name, 'price', i.price, 'quantity', i.quantity)
               ORDER BY i.id)
      FROM public.order_items i
      WHERE i."orderId"::text = o.id::text
    ), '[]'::jsonb)
  )
  FROM public.orders o
  JOIN public.stores s ON s.id::text = o."storeId"::text
  WHERE length(coalesce(p_id, '')) BETWEEN 1 AND 64
    AND upper(o.id::text) = upper(btrim(p_id))
    AND s."deletedAt" IS NULL
  LIMIT 1;
$function$;
