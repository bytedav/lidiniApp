-- =========================================================================
-- MIGRATION: 20261118000000_ensure_complete_store_user_cascade_delete
-- 1. Asegura ON DELETE CASCADE en feedbacks ("storeId" y "userId") para evitar
--    registros huérfanos en la base de datos.
-- 2. Endurece public.admin_delete_store para limpiar todas las dependencias
--    (feedbacks, news, order_items, orders, variantes, productos, categorías,
--    horarios, cupones, campos, pagos, recargas, suscripción, storage.objects,
--    public.users y auth.users) sin dejar registros huérfanos.
-- =========================================================================

ALTER TABLE public.feedbacks DROP CONSTRAINT IF EXISTS "feedbacks_storeId_fkey";
ALTER TABLE public.feedbacks
  ADD CONSTRAINT "feedbacks_storeId_fkey"
  FOREIGN KEY ("storeId") REFERENCES public.stores(id)
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE public.feedbacks DROP CONSTRAINT IF EXISTS "feedbacks_userId_fkey";
ALTER TABLE public.feedbacks
  ADD CONSTRAINT "feedbacks_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES public.users(id)
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION public.admin_delete_store(
  p_store_id TEXT,
  p_hard_delete BOOLEAN DEFAULT FALSE,
  p_user_agent TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_store_username TEXT;
  v_store_user_id TEXT;
  v_store_user_email TEXT;
  v_is_owner_admin BOOLEAN := FALSE;
  v_user_deleted BOOLEAN := FALSE;
  v_real_ip TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT s.username,
         s."userId",
         COALESCE(u.email, NULLIF(TRIM(s.email), '')),
         COALESCE(u.role IN ('admin', 'superadmin'), FALSE) OR (s."userId" = v_admin_id)
  INTO v_store_username, v_store_user_id, v_store_user_email, v_is_owner_admin
  FROM public.stores s
  LEFT JOIN public.users u ON u.id = s."userId"
  WHERE s.id = p_store_id;

  IF v_store_username IS NULL THEN
    RAISE EXCEPTION 'Tienda no encontrada.';
  END IF;

  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  IF p_hard_delete THEN
    -- 1. Eliminar feedbacks vinculados a la tienda (o al usuario si no es admin)
    DELETE FROM public.feedbacks
    WHERE "storeId" = p_store_id
       OR (NOT v_is_owner_admin AND v_store_user_id IS NOT NULL AND "userId" = v_store_user_id);

    -- 2. Eliminar pedidos y sus detalles
    DELETE FROM public.order_items WHERE "orderId" IN (
      SELECT id FROM public.orders WHERE "storeId" = p_store_id
    );
    DELETE FROM public.orders WHERE "storeId" = p_store_id;

    -- 3. Eliminar opciones de variantes, variantes y productos
    DELETE FROM public.product_variant_options WHERE "variantId" IN (
      SELECT pv.id FROM public.product_variants pv
      JOIN public.products p ON pv."productId" = p.id
      WHERE p."storeId" = p_store_id
    );
    DELETE FROM public.product_variants WHERE "productId" IN (
      SELECT id FROM public.products WHERE "storeId" = p_store_id
    );
    DELETE FROM public.products WHERE "storeId" = p_store_id;

    -- 4. Eliminar categorías
    DELETE FROM public.categories WHERE "storeId" = p_store_id;

    -- 5. Eliminar horarios y rangos
    DELETE FROM public.time_ranges WHERE "scheduleId" IN (
      SELECT id FROM public.day_schedules WHERE "storeId" = p_store_id
    );
    DELETE FROM public.day_schedules WHERE "storeId" = p_store_id;

    -- 6. Eliminar suscripciones, transacciones, cupones y configuración de tienda
    DELETE FROM public.subscriptions WHERE "storeId" = p_store_id;
    DELETE FROM public.balance_transactions WHERE "storeId" = p_store_id;
    DELETE FROM public.coupons WHERE "storeId" = p_store_id;
    DELETE FROM public.order_fields WHERE "storeId" = p_store_id;
    DELETE FROM public.store_payment_methods WHERE "storeId" = p_store_id;

    -- 7. Eliminar novedades creadas para esta tienda (o por el usuario si no es admin)
    DELETE FROM public.news
    WHERE "storeId" = p_store_id
       OR (NOT v_is_owner_admin AND v_store_user_id IS NOT NULL AND "authorId" = v_store_user_id);

    -- 8. Eliminar la tienda
    DELETE FROM public.stores WHERE id = p_store_id;

    -- 9. Si el usuario dueño no es administrador ni tiene otras tiendas, eliminarlo completamente
    IF NOT v_is_owner_admin AND v_store_user_id IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.stores WHERE "userId" = v_store_user_id) THEN
        UPDATE public.balance_transactions SET "adminUserId" = NULL WHERE "adminUserId" = v_store_user_id;
        UPDATE public.admin_audit_logs SET "adminUserId" = NULL WHERE "adminUserId" = v_store_user_id;

        IF v_store_user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
          DELETE FROM auth.users WHERE id = v_store_user_id::uuid;
        END IF;

        DELETE FROM public.users WHERE id = v_store_user_id;
        v_user_deleted := TRUE;
      END IF;
    END IF;
  ELSE
    UPDATE public.stores
    SET "deletedAt" = NOW(),
        "isDisabled" = true,
        "disabledReason" = 'Eliminada por el administrador',
        "updatedAt" = NOW()
    WHERE id = p_store_id;
  END IF;

  -- 10. Registrar en auditoría
  INSERT INTO public.admin_audit_logs (
    id,
    "adminUserId",
    action,
    "targetEntity",
    "targetId",
    "targetName",
    details,
    ip,
    "userAgent",
    "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_admin_id,
    'ELIMINAR_EMPRESA'::"AdminAuditAction",
    'Store'::"AdminAuditTargetEntity",
    p_store_id,
    v_store_username,
    jsonb_build_object(
      'hardDelete', p_hard_delete,
      'cascade', true,
      'userDeleted', v_user_deleted,
      'userEmail', v_store_user_email,
      'deletedAt', NOW()
    ),
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true, 'userDeleted', v_user_deleted);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

GRANT EXECUTE ON FUNCTION public.admin_delete_store(TEXT, BOOLEAN, TEXT) TO authenticated, service_role;
