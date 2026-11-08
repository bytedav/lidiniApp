-- =========================================================================
-- MIGRATION: 20261108090000_stock_only_tracked_items_and_variants
-- Refina el descuento de stock por estado de pedido:
--   * Solo se descuenta de lo que TIENE control de stock:
--       - Producto : manageStock = true  y stockQuantity definido
--       - Opción   : hasStock   = true  y stockQuantity definido
--     Lo que no lo tiene (toggle "Incluir stock disponible" apagado, o cantidad
--     vacía) es ILIMITADO y nunca se toca.
--   * Variantes: order_items.variantOptionIds guarda las opciones elegidas;
--     cada opción con stock se descuenta/devuelve por su cuenta.
-- Los estados que descuentan/devuelven NO cambian (ver 20261108080000).
-- =========================================================================

-- 1. Columnas nuevas en order_items
ALTER TABLE public.order_items ADD COLUMN IF NOT EXISTS "variantOptionIds"    TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE public.order_items ADD COLUMN IF NOT EXISTS "optionStockDeducted" JSONB  NOT NULL DEFAULT '{}'::jsonb;

-- 2. Descontar una línea: producto (si lo controla) + cada opción elegida (si la controla)
CREATE OR REPLACE FUNCTION public.deduct_item_stock(p_item_id TEXT)
RETURNS VOID AS $$
DECLARE
  v_item     RECORD;
  v_stock    INTEGER;
  v_take     INTEGER;
  v_prod_ded INTEGER := 0;
  v_opt      RECORD;
  v_opt_ded  JSONB := '{}'::jsonb;
BEGIN
  SELECT id, "productId", quantity, "stockDeducted", "variantOptionIds", "optionStockDeducted"
    INTO v_item
    FROM public.order_items WHERE id::text = p_item_id FOR UPDATE;

  IF NOT FOUND OR v_item."productId" IS NULL THEN
    RETURN;
  END IF;
  -- Ya descontada: no repetir
  IF v_item."stockDeducted" > 0 OR v_item."optionStockDeducted" <> '{}'::jsonb THEN
    RETURN;
  END IF;

  -- a) Producto: solo si tiene control de stock
  SELECT "stockQuantity" INTO v_stock
    FROM public.products
   WHERE id::text = v_item."productId"::text
     AND COALESCE("manageStock", false) = true
     AND "stockQuantity" IS NOT NULL
   FOR UPDATE;
  IF FOUND THEN
    v_take := LEAST(GREATEST(v_item.quantity, 0), GREATEST(v_stock, 0));
    IF v_take > 0 THEN
      UPDATE public.products
         SET "stockQuantity" = v_stock - v_take,
             "hasStock"      = (v_stock - v_take) > 0,
             "updatedAt"     = NOW()
       WHERE id::text = v_item."productId"::text;
      v_prod_ded := v_take;
    END IF;
  END IF;

  -- b) Opciones elegidas: solo las que tienen control de stock y pertenecen a ESTE producto
  FOR v_opt IN
    SELECT o.id, o."stockQuantity"
      FROM public.product_variant_options o
      JOIN public.product_variants v ON v.id::text = o."variantId"::text
     WHERE v."productId"::text = v_item."productId"::text
       AND o.id::text = ANY (COALESCE(v_item."variantOptionIds", '{}'))
       AND o."hasStock" = true
       AND o."stockQuantity" IS NOT NULL
     ORDER BY o.id
       FOR UPDATE OF o
  LOOP
    v_take := LEAST(GREATEST(v_item.quantity, 0), GREATEST(v_opt."stockQuantity", 0));
    IF v_take > 0 THEN
      -- hasStock NO se apaga: stockQuantity = 0 con hasStock = true significa "agotado"
      -- (hasStock = false significaría "ilimitado").
      UPDATE public.product_variant_options
         SET "stockQuantity" = v_opt."stockQuantity" - v_take
       WHERE id::text = v_opt.id::text;
      v_opt_ded := v_opt_ded || jsonb_build_object(v_opt.id::text, v_take);
    END IF;
  END LOOP;

  UPDATE public.order_items
     SET "stockDeducted" = v_prod_ded,
         "optionStockDeducted" = v_opt_ded
   WHERE id::text = p_item_id;

  -- Avisar a los clientes en vivo: las opciones cambiaron
  IF v_opt_ded <> '{}'::jsonb OR v_prod_ded > 0 THEN
    UPDATE public.products SET "updatedAt" = NOW() WHERE id::text = v_item."productId"::text;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 3. Devolver exactamente lo descontado (producto y opciones)
CREATE OR REPLACE FUNCTION public.restore_item_stock(p_item_id TEXT)
RETURNS VOID AS $$
DECLARE
  v_item RECORD;
  v_opt  RECORD;
BEGIN
  SELECT id, "productId", "stockDeducted", "optionStockDeducted" INTO v_item
    FROM public.order_items WHERE id::text = p_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_item."productId" IS NOT NULL AND v_item."stockDeducted" > 0 THEN
    -- Solo si el producto sigue con control de stock (si el comercio lo apagó, no se reactiva)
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
     AND (v_item."stockDeducted" > 0 OR v_item."optionStockDeducted" <> '{}'::jsonb) THEN
    UPDATE public.products SET "updatedAt" = NOW() WHERE id::text = v_item."productId"::text;
  END IF;

  UPDATE public.order_items
     SET "stockDeducted" = 0, "optionStockDeducted" = '{}'::jsonb
   WHERE id::text = p_item_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 4. El cliente no puede fijar lo "ya descontado"
CREATE OR REPLACE FUNCTION public.order_items_before_insert_stock()
RETURNS TRIGGER AS $$
BEGIN
  NEW."stockDeducted" := 0;
  NEW."optionStockDeducted" := '{}'::jsonb;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5. Productos que ya usaban "Incluir stock disponible" con una cantidad > 0
--    (el cajón de edición no marcaba manageStock): pasan a tener control de stock.
UPDATE public.products
   SET "manageStock" = true
 WHERE "hasStock" = true
   AND "stockQuantity" IS NOT NULL
   AND "stockQuantity" > 0
   AND COALESCE("manageStock", false) = false;

REVOKE ALL ON FUNCTION public.deduct_item_stock(TEXT)  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.restore_item_stock(TEXT) FROM PUBLIC, anon, authenticated;
