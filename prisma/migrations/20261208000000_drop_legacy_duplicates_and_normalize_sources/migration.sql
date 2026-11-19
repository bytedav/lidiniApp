-- Consolidate duplicate tables & obsolete columns into canonical normalized models:
-- - Drop legacy tables: coupons (merged into promotions), order_fields (replaced by shipping_zones + store_payment_configs + webBuilder checkout), store_payment_methods (replaced by store_payment_configs + store_manual_payment_methods)
-- - Drop redundant JSON columns on promotions: productIds, categoryNames, excludedProductIds (normalized in promotion_products & promotion_categories)
-- - Update admin_delete_store() RPC function and drop unused enum types.

-- 1. Idempotent safety backfill: any coupon not yet mirrored in promotions is migrated
INSERT INTO public.promotions (
  id,
  "storeId",
  name,
  type,
  "discountMode",
  "discountValue",
  "minPurchase",
  code,
  "endDate",
  "isActive",
  scope,
  "tagFilterMode",
  "firstPurchaseOnly"
)
SELECT
  'promo_cp_' || c.id,
  c."storeId",
  COALESCE(NULLIF(TRIM(c.title), ''), NULLIF(TRIM(c.description), ''), 'Cupón ' || UPPER(TRIM(c.code))),
  'descuento',
  CASE WHEN c.type::text = 'fixed' THEN 'monto_fijo' ELSE 'porcentaje' END,
  c.value,
  c."minPurchase",
  UPPER(TRIM(c.code)),
  c."expirationDate",
  c."isActive",
  'todo_catalogo',
  'todos',
  false
FROM public.coupons c
WHERE NOT EXISTS (
  SELECT 1
  FROM public.promotions p
  WHERE p."storeId" = c."storeId"
    AND UPPER(TRIM(COALESCE(p.code, ''))) = UPPER(TRIM(c.code))
)
ON CONFLICT (id) DO NOTHING;

-- 2. Idempotent safety backfill: sync any remaining JSON array items on promotions into normalized join tables
INSERT INTO public.promotion_products (id, "promotionId", "productId", "isExcluded")
SELECT
  gen_random_uuid()::text,
  p.id,
  elem.val,
  false
FROM public.promotions p
CROSS JOIN LATERAL jsonb_array_elements_text(
  CASE WHEN jsonb_typeof(p."productIds"::jsonb) = 'array' THEN p."productIds"::jsonb ELSE '[]'::jsonb END
) AS elem(val)
INNER JOIN public.products pr ON pr.id = elem.val AND pr."storeId" = p."storeId"
ON CONFLICT ("promotionId", "productId") DO NOTHING;

INSERT INTO public.promotion_products (id, "promotionId", "productId", "isExcluded")
SELECT
  gen_random_uuid()::text,
  p.id,
  elem.val,
  true
FROM public.promotions p
CROSS JOIN LATERAL jsonb_array_elements_text(
  CASE WHEN jsonb_typeof(p."excludedProductIds"::jsonb) = 'array' THEN p."excludedProductIds"::jsonb ELSE '[]'::jsonb END
) AS elem(val)
INNER JOIN public.products pr ON pr.id = elem.val AND pr."storeId" = p."storeId"
ON CONFLICT ("promotionId", "productId") DO NOTHING;

INSERT INTO public.promotion_categories (id, "promotionId", "categoryId")
SELECT
  gen_random_uuid()::text,
  p.id,
  cat.id
FROM public.promotions p
CROSS JOIN LATERAL jsonb_array_elements_text(
  CASE WHEN jsonb_typeof(p."categoryNames"::jsonb) = 'array' THEN p."categoryNames"::jsonb ELSE '[]'::jsonb END
) AS elem(val)
INNER JOIN public.categories cat
  ON cat."storeId" = p."storeId"
 AND LOWER(TRIM(cat.name)) = LOWER(TRIM(elem.val))
ON CONFLICT ("promotionId", "categoryId") DO NOTHING;

-- 3. Remove dropped tables from Realtime publications if present
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT pubname, schemaname, tablename
    FROM pg_publication_tables
    WHERE schemaname = 'public'
      AND tablename IN ('coupons', 'order_fields', 'store_payment_methods')
  LOOP
    EXECUTE format('ALTER PUBLICATION %I DROP TABLE %I.%I', r.pubname, r.schemaname, r.tablename);
  END LOOP;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 4. Update admin_delete_store() RPC so it references only canonical tables (no coupons / order_fields / store_payment_methods)
CREATE OR REPLACE FUNCTION public.admin_delete_store(
  p_store_id text,
  p_hard_delete boolean DEFAULT false,
  p_user_agent text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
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
    -- 1. Chatbot WhatsApp & Multicanal
    DELETE FROM public.chatbot_messages WHERE "conversationId" IN (
      SELECT id FROM public.chatbot_conversations WHERE "storeId" = p_store_id
    );
    DELETE FROM public.chatbot_conversation_tags WHERE "conversationId" IN (
      SELECT id FROM public.chatbot_conversations WHERE "storeId" = p_store_id
    );
    DELETE FROM public.chatbot_conversations WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_payment_requests WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_templates WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_pause_rules WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_channel_configs WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_configs WHERE "storeId" = p_store_id;

    -- 2. Campañas & CRM Contactos
    DELETE FROM public.campaign_recipients WHERE "campaignId" IN (
      SELECT id FROM public.campaigns WHERE "storeId" = p_store_id
    );
    DELETE FROM public.campaigns WHERE "storeId" = p_store_id;
    DELETE FROM public.campaign_template_buttons WHERE "templateId" IN (
      SELECT id FROM public.campaign_templates WHERE "storeId" = p_store_id
    );
    DELETE FROM public.campaign_template_variables WHERE "templateId" IN (
      SELECT id FROM public.campaign_templates WHERE "storeId" = p_store_id
    );
    DELETE FROM public.campaign_templates WHERE "storeId" = p_store_id;
    DELETE FROM public.campaign_custom_columns WHERE "storeId" = p_store_id;

    DELETE FROM public.store_customer_field_values WHERE "customerId" IN (
      SELECT id FROM public.store_customers WHERE "storeId" = p_store_id
    );
    DELETE FROM public.contact_custom_fields WHERE "storeId" = p_store_id;
    DELETE FROM public.store_customer_events WHERE "storeId" = p_store_id;
    DELETE FROM public.store_customer_tags WHERE "customerId" IN (
      SELECT id FROM public.store_customers WHERE "storeId" = p_store_id
    );
    DELETE FROM public.chatbot_tags WHERE "storeId" = p_store_id;
    DELETE FROM public.contact_segment_conditions WHERE "groupId" IN (
      SELECT g.id FROM public.contact_segment_groups g
      JOIN public.contact_segments s ON g."segmentId" = s.id
      WHERE s."storeId" = p_store_id
    );
    DELETE FROM public.contact_segment_groups WHERE "segmentId" IN (
      SELECT id FROM public.contact_segments WHERE "storeId" = p_store_id
    );
    DELETE FROM public.contact_segments WHERE "storeId" = p_store_id;

    -- 3. Visitas y feedbacks
    DELETE FROM public.store_visits WHERE "storeId" = p_store_id;
    DELETE FROM public.feedbacks
    WHERE "storeId" = p_store_id
       OR (NOT v_is_owner_admin AND v_store_user_id IS NOT NULL AND "userId" = v_store_user_id);

    -- 4. Pedidos e historial
    UPDATE public.order_items
    SET "productId" = NULL
    WHERE "productId" IN (SELECT id FROM public.products WHERE "storeId" = p_store_id);
    DELETE FROM public.order_history WHERE "orderId" IN (
      SELECT id FROM public.orders WHERE "storeId" = p_store_id
    );
    DELETE FROM public.order_items WHERE "orderId" IN (
      SELECT id FROM public.orders WHERE "storeId" = p_store_id
    );
    DELETE FROM public.orders WHERE "storeId" = p_store_id;
    DELETE FROM public.store_customers WHERE "storeId" = p_store_id;

    -- 5. Promociones normalizadas
    DELETE FROM public.promotion_history WHERE "storeId" = p_store_id;
    DELETE FROM public.promotion_products WHERE "promotionId" IN (
      SELECT id FROM public.promotions WHERE "storeId" = p_store_id
    );
    DELETE FROM public.promotion_categories WHERE "promotionId" IN (
      SELECT id FROM public.promotions WHERE "storeId" = p_store_id
    );
    DELETE FROM public.promotions WHERE "storeId" = p_store_id;

    -- 6. Productos, variantes y categorías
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

    -- 7. Horarios, envíos y métodos de pago normalizados
    DELETE FROM public.time_ranges WHERE "scheduleId" IN (
      SELECT id FROM public.day_schedules WHERE "storeId" = p_store_id
    );
    DELETE FROM public.day_schedules WHERE "storeId" = p_store_id;

    DELETE FROM public.shipping_pickup_time_slots WHERE "dayScheduleId" IN (
      SELECT spds.id FROM public.shipping_pickup_day_schedules spds
      JOIN public.shipping_delivery_types sdt ON spds."deliveryTypeId" = sdt.id
      JOIN public.shipping_zones sz ON sdt."zoneId" = sz.id
      WHERE sz."storeId" = p_store_id
    );
    DELETE FROM public.shipping_pickup_day_schedules WHERE "deliveryTypeId" IN (
      SELECT sdt.id FROM public.shipping_delivery_types sdt
      JOIN public.shipping_zones sz ON sdt."zoneId" = sz.id
      WHERE sz."storeId" = p_store_id
    );
    DELETE FROM public.shipping_schedule_promises WHERE "deliveryTypeId" IN (
      SELECT sdt.id FROM public.shipping_delivery_types sdt
      JOIN public.shipping_zones sz ON sdt."zoneId" = sz.id
      WHERE sz."storeId" = p_store_id
    );
    DELETE FROM public.shipping_delivery_types WHERE "zoneId" IN (
      SELECT id FROM public.shipping_zones WHERE "storeId" = p_store_id
    );
    DELETE FROM public.shipping_zones WHERE "storeId" = p_store_id;
    DELETE FROM public.store_shipping_integrations WHERE "storeId" = p_store_id;

    DELETE FROM public.store_manual_payment_methods WHERE "storeId" = p_store_id;
    DELETE FROM public.store_payment_configs WHERE "storeId" = p_store_id;

    -- 8. Suscripciones, saldo y novedades
    DELETE FROM public.subscriptions WHERE "storeId" = p_store_id;
    DELETE FROM public.balance_transactions WHERE "storeId" = p_store_id;
    DELETE FROM public.news
    WHERE "storeId" = p_store_id
       OR (NOT v_is_owner_admin AND v_store_user_id IS NOT NULL AND "authorId" = v_store_user_id);

    -- 9. Eliminar la tienda raíz
    DELETE FROM public.stores WHERE id = p_store_id;

    -- 10. Eliminar usuario dueño si no es administrador ni tiene otras tiendas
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
$function$;

-- 5. Drop redundant JSON array columns from promotions (replaced by promotion_products & promotion_categories)
ALTER TABLE public.promotions
  DROP COLUMN IF EXISTS "productIds",
  DROP COLUMN IF EXISTS "categoryNames",
  DROP COLUMN IF EXISTS "excludedProductIds";

-- 6. Drop duplicate / obsolete tables
DROP TABLE IF EXISTS public.coupons CASCADE;
DROP TABLE IF EXISTS public.order_fields CASCADE;
DROP TABLE IF EXISTS public.store_payment_methods CASCADE;

-- 7. Drop unused enum types (only if no external/archive schema objects still reference them)
DO $$
BEGIN
  DROP TYPE IF EXISTS public."CouponType";
EXCEPTION WHEN dependent_objects_still_exist THEN NULL;
END $$;

DO $$
BEGIN
  DROP TYPE IF EXISTS public."OrderFieldType";
EXCEPTION WHEN dependent_objects_still_exist THEN NULL;
END $$;

DO $$
BEGIN
  DROP TYPE IF EXISTS public."PaymentAdjustmentOption";
EXCEPTION WHEN dependent_objects_still_exist THEN NULL;
END $$;

DO $$
BEGIN
  DROP TYPE IF EXISTS public."PaymentAdjustmentUnit";
EXCEPTION WHEN dependent_objects_still_exist THEN NULL;
END $$;
