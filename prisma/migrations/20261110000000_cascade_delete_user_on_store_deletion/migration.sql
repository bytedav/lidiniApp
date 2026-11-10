-- =========================================================================
-- MIGRATION: 20261110000000_cascade_delete_user_on_store_deletion
-- Actualizar procedimiento admin_delete_store para eliminar en cascada
-- completa la tienda y la cuenta del usuario en public.users y auth.users
-- =========================================================================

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
  v_real_ip TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT s.username, s."userId", u.email 
  INTO v_store_username, v_store_user_id, v_store_user_email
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
    -- 1. Eliminar feedbacks vinculados a la tienda o al usuario
    DELETE FROM public.feedbacks 
    WHERE "storeId" = p_store_id 
       OR (v_store_user_id IS NOT NULL AND "userId" = v_store_user_id);

    -- 2. Eliminar pedidos y sus detalles
    DELETE FROM public.order_items WHERE "orderId" IN (
      SELECT id FROM public.orders WHERE "storeId" = p_store_id
    );
    DELETE FROM public.orders WHERE "storeId" = p_store_id;

    -- 3. Eliminar opciones de variantes, variantes y productos
    DELETE FROM public.product_variant_options WHERE "variantId" IN (
      SELECT pvo.id FROM public.product_variants pvo 
      JOIN public.products p ON pvo."productId" = p.id 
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

    -- 7. Eliminar novedades creadas para esta tienda o por el usuario
    DELETE FROM public.news 
    WHERE "storeId" = p_store_id 
       OR (v_store_user_id IS NOT NULL AND "authorId" = v_store_user_id);

    -- 8. Eliminar la tienda
    DELETE FROM public.stores WHERE id = p_store_id;

    -- 9. Si el usuario dueño no tiene otras tiendas y no es administrador, eliminarlo completamente
    IF v_store_user_id IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.stores WHERE "userId" = v_store_user_id) THEN
        IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = v_store_user_id AND role IN ('admin', 'superadmin')) THEN
          -- Eliminar de auth.users (cascada todas las sesiones e identidades de Supabase Auth)
          BEGIN
            DELETE FROM auth.users WHERE id = v_store_user_id::uuid;
          EXCEPTION WHEN OTHERS THEN
            NULL;
          END;

          -- Eliminar de public.users si todavía existe
          DELETE FROM public.users WHERE id = v_store_user_id;
        END IF;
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
      'userDeleted', (v_store_user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.stores WHERE "userId" = v_store_user_id)),
      'userEmail', v_store_user_email,
      'deletedAt', NOW()
    ),
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

GRANT EXECUTE ON FUNCTION public.admin_delete_store(TEXT, BOOLEAN, TEXT) TO authenticated, service_role;
