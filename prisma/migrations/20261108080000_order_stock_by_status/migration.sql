-- =========================================================================
-- MIGRATION: 20261108080000_order_stock_by_status
-- Descuento de stock según el ESTADO del pedido (en la base de datos, atómico).
--
--   Estado                                   Efecto sobre el stock
--   ---------------------------------------  --------------------------------
--   Pendiente                                No descuenta (si ya había
--                                            descontado, DEVUELVE)
--   Confirmado / Cobrado / Enviado /         DESCUENTO DEFINITIVO (una sola
--   Entregado                                vez, aunque cambie entre ellos)
--   Cancelado / Rechazado                    DEVUELVE lo descontado
--   Histórico                                Neutro: conserva el efecto previo
--
-- Idempotente: orders."stockCommitted" indica si el pedido ya descontó, y
-- order_items."stockDeducted" guarda la cantidad EXACTA descontada por línea
-- (para devolver lo mismo aunque el stock se haya topado en 0).
-- Solo aplica a productos con manageStock = true y stockQuantity definido.
-- =========================================================================

-- 1. Columnas de control
ALTER TABLE public.orders      ADD COLUMN IF NOT EXISTS "stockCommitted" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.order_items ADD COLUMN IF NOT EXISTS "stockDeducted"  INTEGER NOT NULL DEFAULT 0;

-- 2. Estados que descuentan de forma definitiva
CREATE OR REPLACE FUNCTION public.order_status_commits_stock(p_status TEXT)
RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS $$
  SELECT p_status IN ('Confirmado', 'Cobrado', 'Enviado', 'Entregado');
$$;

-- 3. Descontar una línea (atómico; nunca deja stock negativo)
CREATE OR REPLACE FUNCTION public.deduct_item_stock(p_item_id TEXT)
RETURNS VOID AS $$
DECLARE
  v_item  RECORD;
  v_stock INTEGER;
  v_take  INTEGER;
BEGIN
  SELECT id, "productId", quantity, "stockDeducted" INTO v_item
    FROM public.order_items WHERE id::text = p_item_id FOR UPDATE;
  IF NOT FOUND OR v_item."productId" IS NULL OR v_item."stockDeducted" > 0 THEN
    RETURN;
  END IF;

  -- Bloquea la fila del producto: dos pedidos simultáneos no se pisan
  SELECT "stockQuantity" INTO v_stock
    FROM public.products
   WHERE id::text = v_item."productId"::text
     AND COALESCE("manageStock", false) = true
     AND "stockQuantity" IS NOT NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_take := LEAST(GREATEST(v_item.quantity, 0), GREATEST(v_stock, 0));
  IF v_take <= 0 THEN
    RETURN;
  END IF;

  UPDATE public.products
     SET "stockQuantity" = v_stock - v_take,
         "hasStock"      = (v_stock - v_take) > 0,
         "updatedAt"     = NOW()
   WHERE id::text = v_item."productId"::text;

  UPDATE public.order_items SET "stockDeducted" = v_take WHERE id::text = p_item_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 4. Devolver lo descontado de una línea
CREATE OR REPLACE FUNCTION public.restore_item_stock(p_item_id TEXT)
RETURNS VOID AS $$
DECLARE
  v_item RECORD;
BEGIN
  SELECT id, "productId", "stockDeducted" INTO v_item
    FROM public.order_items WHERE id::text = p_item_id FOR UPDATE;
  IF NOT FOUND OR v_item."stockDeducted" <= 0 THEN
    RETURN;
  END IF;

  IF v_item."productId" IS NOT NULL THEN
    UPDATE public.products
       SET "stockQuantity" = COALESCE("stockQuantity", 0) + v_item."stockDeducted",
           "hasStock"      = true,
           "updatedAt"     = NOW()
     WHERE id::text = v_item."productId"::text;
  END IF;

  UPDATE public.order_items SET "stockDeducted" = 0 WHERE id::text = p_item_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5. INSERT de pedido: el público (anon) solo puede crear pedidos Pendiente
--    (si no, alguien podría crear uno "Entregado" y vaciar el stock).
CREATE OR REPLACE FUNCTION public.orders_before_insert_stock()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.owns_store(NEW."storeId"::text) OR public.is_admin()) THEN
    NEW.status := 'Pendiente';
  END IF;
  NEW."stockCommitted" := public.order_status_commits_stock(NEW.status::text);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_orders_before_insert_stock ON public.orders;
CREATE TRIGGER trg_orders_before_insert_stock
  BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_before_insert_stock();

-- 6. Línea nueva: el cliente no puede fijar stockDeducted; si el pedido ya
--    está en un estado que descuenta, la línea descuenta al insertarse.
CREATE OR REPLACE FUNCTION public.order_items_before_insert_stock()
RETURNS TRIGGER AS $$
BEGIN
  NEW."stockDeducted" := 0;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_order_items_before_insert_stock ON public.order_items;
CREATE TRIGGER trg_order_items_before_insert_stock
  BEFORE INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.order_items_before_insert_stock();

CREATE OR REPLACE FUNCTION public.order_items_after_insert_stock()
RETURNS TRIGGER AS $$
DECLARE
  v_committed BOOLEAN;
BEGIN
  SELECT "stockCommitted" INTO v_committed FROM public.orders WHERE id::text = NEW."orderId"::text;
  IF COALESCE(v_committed, false) THEN
    PERFORM public.deduct_item_stock(NEW.id::text);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_order_items_after_insert_stock ON public.order_items;
CREATE TRIGGER trg_order_items_after_insert_stock
  AFTER INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.order_items_after_insert_stock();

-- 7. Cambio de estado: descuenta o devuelve según la tabla de arriba
CREATE OR REPLACE FUNCTION public.orders_after_status_stock()
RETURNS TRIGGER AS $$
DECLARE
  v_item RECORD;
  v_new  TEXT := NEW.status::text;
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF public.order_status_commits_stock(v_new) AND NOT NEW."stockCommitted" THEN
    -- Pasa a un estado que descuenta y aún no había descontado
    FOR v_item IN SELECT id FROM public.order_items WHERE "orderId"::text = NEW.id::text LOOP
      PERFORM public.deduct_item_stock(v_item.id::text);
    END LOOP;
    UPDATE public.orders SET "stockCommitted" = true WHERE id::text = NEW.id::text;

  ELSIF v_new IN ('Pendiente', 'Cancelado', 'Rechazado') AND NEW."stockCommitted" THEN
    -- Vuelve a un estado que NO descuenta: devuelve lo descontado
    FOR v_item IN SELECT id FROM public.order_items WHERE "orderId"::text = NEW.id::text LOOP
      PERFORM public.restore_item_stock(v_item.id::text);
    END LOOP;
    UPDATE public.orders SET "stockCommitted" = false WHERE id::text = NEW.id::text;
  END IF;
  -- Histórico: no hace nada (conserva el efecto que ya tenía)
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_orders_after_status_stock ON public.orders;
CREATE TRIGGER trg_orders_after_status_stock
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_after_status_stock();

-- 8. Eliminar un pedido o una línea: si el pedido seguía en curso
--    (Confirmado/Cobrado/Enviado) devuelve el stock; si ya fue Entregado, no
--    (la mercadería salió). Funciona aunque el cliente borre primero las líneas.
CREATE OR REPLACE FUNCTION public.order_items_before_delete_stock()
RETURNS TRIGGER AS $$
DECLARE
  v_status TEXT;
BEGIN
  SELECT status::text INTO v_status FROM public.orders WHERE id::text = OLD."orderId"::text;
  IF v_status IN ('Confirmado', 'Cobrado', 'Enviado') THEN
    PERFORM public.restore_item_stock(OLD.id::text);
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_order_items_before_delete_stock ON public.order_items;
CREATE TRIGGER trg_order_items_before_delete_stock
  BEFORE DELETE ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.order_items_before_delete_stock();

CREATE OR REPLACE FUNCTION public.orders_before_delete_stock()
RETURNS TRIGGER AS $$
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
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_orders_before_delete_stock ON public.orders;
CREATE TRIGGER trg_orders_before_delete_stock
  BEFORE DELETE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_before_delete_stock();

-- 9. Pedidos existentes: ya estaban en estados que descuentan pero el sistema
--    nunca descontó. Se marcan como "committed" SIN tocar el stock, para que
--    futuros cambios (p. ej. Enviado -> Entregado) no descuenten por primera vez
--    ni devuelvan algo que nunca salió.
UPDATE public.orders
   SET "stockCommitted" = true
 WHERE status::text IN ('Confirmado', 'Cobrado', 'Enviado', 'Entregado')
   AND "stockCommitted" = false;

-- 10. Las funciones internas no se exponen por la API REST
REVOKE ALL ON FUNCTION public.deduct_item_stock(TEXT)  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.restore_item_stock(TEXT) FROM PUBLIC, anon, authenticated;
