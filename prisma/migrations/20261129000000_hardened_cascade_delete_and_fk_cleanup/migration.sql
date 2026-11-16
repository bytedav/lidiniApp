-- =========================================================================
-- MIGRATION: 20261129000000_hardened_cascade_delete_and_fk_cleanup
-- 1. Asegura ON DELETE SET NULL en claves foráneas opcionales (order_items.productId,
--    products.categoryId, balance_transactions.adminUserId, news.authorId,
--    admin_audit_logs.adminUserId) para que ninguna eliminación en cascada
--    falle por restricciones RESTRICT/NO ACTION.
-- 2. Refuerza public.admin_delete_store para desvincular order_items antes de
--    borrar productos y envolver la limpieza de auth.users en bloques seguros
--    con EXCEPTION WHEN OTHERS.
-- =========================================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'products_categoryId_fkey' AND confdeltype <> 'n'
  ) THEN
    ALTER TABLE public.products DROP CONSTRAINT "products_categoryId_fkey";
    ALTER TABLE public.products
      ADD CONSTRAINT "products_categoryId_fkey"
      FOREIGN KEY ("categoryId") REFERENCES public.categories(id)
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'order_items_productId_fkey' AND confdeltype <> 'n'
  ) THEN
    ALTER TABLE public.order_items DROP CONSTRAINT "order_items_productId_fkey";
    ALTER TABLE public.order_items
      ADD CONSTRAINT "order_items_productId_fkey"
      FOREIGN KEY ("productId") REFERENCES public.products(id)
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'balance_transactions_adminUserId_fkey' AND confdeltype <> 'n'
  ) THEN
    ALTER TABLE public.balance_transactions DROP CONSTRAINT "balance_transactions_adminUserId_fkey";
    ALTER TABLE public.balance_transactions
      ADD CONSTRAINT "balance_transactions_adminUserId_fkey"
      FOREIGN KEY ("adminUserId") REFERENCES public.users(id)
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'news_authorId_fkey' AND confdeltype <> 'n'
  ) THEN
    ALTER TABLE public.news DROP CONSTRAINT "news_authorId_fkey";
    ALTER TABLE public.news
      ADD CONSTRAINT "news_authorId_fkey"
      FOREIGN KEY ("authorId") REFERENCES public.users(id)
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'admin_audit_logs_adminUserId_fkey' AND confdeltype <> 'n'
  ) THEN
    ALTER TABLE public.admin_audit_logs DROP CONSTRAINT "admin_audit_logs_adminUserId_fkey";
    ALTER TABLE public.admin_audit_logs
      ADD CONSTRAINT "admin_audit_logs_adminUserId_fkey"
      FOREIGN KEY ("adminUserId") REFERENCES public.users(id)
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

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
    -- 1. Eliminar tablas del Chatbot WhatsApp
    DELETE FROM public.chatbot_messages WHERE "conversationId" IN (
      SELECT id FROM public.chatbot_conversations WHERE "storeId" = p_store_id
    );
    DELETE FROM public.chatbot_conversations WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_payment_requests WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_configs WHERE "storeId" = p_store_id;

    -- 2. Eliminar visitas de la tienda
    DELETE FROM public.store_visits WHERE "storeId" = p_store_id;

    -- 3. Eliminar feedbacks vinculados a la tienda (o al usuario si no es admin)
    DELETE FROM public.feedbacks
    WHERE "storeId" = p_store_id
       OR (NOT v_is_owner_admin AND v_store_user_id IS NOT NULL AND "userId" = v_store_user_id);

    -- 4. Desvincular productId en cualquier order_item externo y eliminar pedidos de la tienda
    UPDATE public.order_items
    SET "productId" = NULL
    WHERE "productId" IN (SELECT id FROM public.products WHERE "storeId" = p_store_id);

    DELETE FROM public.order_items WHERE "orderId" IN (
      SELECT id FROM public.orders WHERE "storeId" = p_store_id
    );
    DELETE FROM public.orders WHERE "storeId" = p_store_id;

    -- 5. Eliminar opciones de variantes, variantes, productos y categorías
    DELETE FROM public.product_variant_options WHERE "variantId" IN (
      SELECT pv.id FROM public.product_variants pv
      JOIN public.products p ON pv."productId" = p.id
      WHERE p."storeId" = p_store_id
    );
    DELETE FROM public.product_variants WHERE "productId" IN (
      SELECT id FROM public.products WHERE "storeId" = p_store_id
    );
    DELETE FROM public.products WHERE "storeId" = p_store_id;
    DELETE FROM public.categories WHERE "storeId" = p_store_id;

    -- 6. Eliminar horarios y rangos
    DELETE FROM public.time_ranges WHERE "scheduleId" IN (
      SELECT id FROM public.day_schedules WHERE "storeId" = p_store_id
    );
    DELETE FROM public.day_schedules WHERE "storeId" = p_store_id;

    -- 7. Eliminar suscripciones, transacciones, cupones, campos y pagos
    DELETE FROM public.subscriptions WHERE "storeId" = p_store_id;
    DELETE FROM public.balance_transactions WHERE "storeId" = p_store_id;
    DELETE FROM public.coupons WHERE "storeId" = p_store_id;
    DELETE FROM public.order_fields WHERE "storeId" = p_store_id;
    DELETE FROM public.store_payment_methods WHERE "storeId" = p_store_id;

    -- 8. Eliminar novedades creadas para esta tienda (o por el usuario si no es admin)
    DELETE FROM public.news
    WHERE "storeId" = p_store_id
       OR (NOT v_is_owner_admin AND v_store_user_id IS NOT NULL AND "authorId" = v_store_user_id);

    -- 9. Eliminar la tienda raíz
    DELETE FROM public.stores WHERE id = p_store_id;

    -- 10. Si el usuario dueño no es administrador ni tiene otras tiendas, eliminarlo completamente
    IF NOT v_is_owner_admin AND v_store_user_id IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.stores WHERE "userId" = v_store_user_id) THEN
        UPDATE public.balance_transactions SET "adminUserId" = NULL WHERE "adminUserId" = v_store_user_id;
        UPDATE public.chatbot_payment_requests SET "reviewedByUserId" = NULL WHERE "reviewedByUserId" = v_store_user_id;
        UPDATE public.admin_audit_logs SET "adminUserId" = NULL WHERE "adminUserId" = v_store_user_id;

        IF v_store_user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
          BEGIN
            DELETE FROM auth.users WHERE id = v_store_user_id::uuid;
          EXCEPTION WHEN OTHERS THEN
            NULL;
          END;
        END IF;

        DELETE FROM public.users WHERE id = v_store_user_id;

        IF v_store_user_email IS NOT NULL AND TRIM(v_store_user_email) <> '' THEN
          UPDATE public.balance_transactions
          SET "adminUserId" = NULL
          WHERE "adminUserId" IN (
            SELECT id FROM public.users WHERE LOWER(email) = LOWER(v_store_user_email) AND role = 'user'
          );
          UPDATE public.chatbot_payment_requests
          SET "reviewedByUserId" = NULL
          WHERE "reviewedByUserId" IN (
            SELECT id FROM public.users WHERE LOWER(email) = LOWER(v_store_user_email) AND role = 'user'
          );
          UPDATE public.admin_audit_logs
          SET "adminUserId" = NULL
          WHERE "adminUserId" IN (
            SELECT id FROM public.users WHERE LOWER(email) = LOWER(v_store_user_email) AND role = 'user'
          );

          DELETE FROM public.feedbacks
          WHERE "userId" IN (
            SELECT u.id FROM public.users u
            WHERE LOWER(u.email) = LOWER(v_store_user_email)
              AND u.role = 'user'
              AND NOT EXISTS (SELECT 1 FROM public.stores s2 WHERE s2."userId" = u.id)
          );
          DELETE FROM public.news
          WHERE "authorId" IN (
            SELECT u.id FROM public.users u
            WHERE LOWER(u.email) = LOWER(v_store_user_email)
              AND u.role = 'user'
              AND NOT EXISTS (SELECT 1 FROM public.stores s2 WHERE s2."userId" = u.id)
          );

          BEGIN
            DELETE FROM auth.users
            WHERE id::text IN (
              SELECT u.id FROM public.users u
              WHERE LOWER(u.email) = LOWER(v_store_user_email)
                AND u.role = 'user'
                AND NOT EXISTS (SELECT 1 FROM public.stores s2 WHERE s2."userId" = u.id)
            );
          EXCEPTION WHEN OTHERS THEN
            NULL;
          END;

          DELETE FROM public.users u
          WHERE LOWER(u.email) = LOWER(v_store_user_email)
            AND u.role = 'user'
            AND NOT EXISTS (SELECT 1 FROM public.stores s2 WHERE s2."userId" = u.id);

          IF NOT EXISTS (SELECT 1 FROM public.users WHERE LOWER(email) = LOWER(v_store_user_email))
             AND NOT EXISTS (SELECT 1 FROM public.stores WHERE LOWER(email) = LOWER(v_store_user_email)) THEN
            BEGIN
              DELETE FROM auth.users WHERE LOWER(email) = LOWER(v_store_user_email);
            EXCEPTION WHEN OTHERS THEN
              NULL;
            END;
          END IF;
        END IF;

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
