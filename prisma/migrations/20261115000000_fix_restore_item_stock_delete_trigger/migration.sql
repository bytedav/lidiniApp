-- =========================================================================
-- MIGRATION: 20261115000000_fix_restore_item_stock_delete_trigger
-- Evita el error PostgreSQL 27000 ("tuple to be deleted was already modified
-- by an operation triggered by the current command") al eliminar order_items
-- directamente cuando el pedido está en estado Confirmado / Cobrado / Enviado.
-- =========================================================================

DROP FUNCTION IF EXISTS public.restore_item_stock(text);

CREATE OR REPLACE FUNCTION public.restore_item_stock(
  p_item_id text,
  p_clear_item boolean DEFAULT true
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_item RECORD;
  v_opt  RECORD;
BEGIN
  IF p_clear_item THEN
    SELECT id, "productId", "stockDeducted", "optionStockDeducted" INTO v_item
      FROM public.order_items WHERE id::text = p_item_id FOR UPDATE;
  ELSE
    SELECT id, "productId", "stockDeducted", "optionStockDeducted" INTO v_item
      FROM public.order_items WHERE id::text = p_item_id;
  END IF;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_item."productId" IS NOT NULL AND v_item."stockDeducted" > 0 THEN
    UPDATE public.products
       SET "stockQuantity" = "stockQuantity" + v_item."stockDeducted",
           "hasStock"      = true,
           "updatedAt"     = NOW()
     WHERE id::text = v_item."productId"::text
       AND "stockQuantity" IS NOT NULL;
  END IF;

  FOR v_opt IN SELECT key, value FROM jsonb_each_text(COALESCE(v_item."optionStockDeducted", '{}'::jsonb)) LOOP
    UPDATE public.product_variant_options
       SET "stockQuantity" = "stockQuantity" + v_opt.value::int
     WHERE id::text = v_opt.key
       AND "hasStock" = true
       AND "stockQuantity" IS NOT NULL;
  END LOOP;

  IF v_item."productId" IS NOT NULL
     AND (v_item."stockDeducted" > 0 OR COALESCE(v_item."optionStockDeducted", '{}'::jsonb) <> '{}'::jsonb) THEN
    UPDATE public.products SET "updatedAt" = NOW() WHERE id::text = v_item."productId"::text;
  END IF;

  IF p_clear_item
     AND (COALESCE(v_item."stockDeducted", 0) > 0 OR COALESCE(v_item."optionStockDeducted", '{}'::jsonb) <> '{}'::jsonb) THEN
    UPDATE public.order_items
       SET "stockDeducted" = 0, "optionStockDeducted" = '{}'::jsonb
     WHERE id::text = p_item_id;
  END IF;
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
