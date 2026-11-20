-- Fase 1 (Ítem 1A): Archivar tablas obsoletas (chatbot_templates, store_shipping_integrations) y columnas adSource/adTitle,
-- actualizar admin_delete_store() para no referenciar tablas eliminadas y retirarlas de Realtime/public.

CREATE SCHEMA IF NOT EXISTS archivo_20261120;

-- 1. Respaldar filas vivas antes de contraer (cero pérdida de datos)
DO $$
BEGIN
  IF to_regclass('public.chatbot_templates') IS NOT NULL AND to_regclass('archivo_20261120.chatbot_templates') IS NULL THEN
    CREATE TABLE archivo_20261120.chatbot_templates AS TABLE public.chatbot_templates;
  END IF;
  IF to_regclass('public.store_shipping_integrations') IS NOT NULL AND to_regclass('archivo_20261120.store_shipping_integrations') IS NULL THEN
    CREATE TABLE archivo_20261120.store_shipping_integrations AS TABLE public.store_shipping_integrations;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'chatbot_conversations' AND column_name = 'adSource'
  ) AND to_regclass('archivo_20261120.chatbot_conversations_ads') IS NULL THEN
    CREATE TABLE archivo_20261120.chatbot_conversations_ads AS
    SELECT id, "storeId", "adSource", "adTitle"
    FROM public.chatbot_conversations
    WHERE "adSource" IS NOT NULL OR "adTitle" IS NOT NULL;
  END IF;
END $$;

-- 2. Retirar de publicaciones Realtime si existen
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT pubname, schemaname, tablename
    FROM pg_publication_tables
    WHERE schemaname = 'public'
      AND tablename IN ('chatbot_templates', 'store_shipping_integrations')
  LOOP
    EXECUTE format('ALTER PUBLICATION %I DROP TABLE %I.%I', r.pubname, r.schemaname, r.tablename);
  END LOOP;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 3. Actualizar admin_delete_store() quitando referencias a chatbot_templates y store_shipping_integrations
CREATE OR REPLACE FUNCTION public.admin_delete_store(p_store_id text, p_hard_delete boolean DEFAULT false, p_user_agent text DEFAULT NULL::text)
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
    -- 0. Agente IA y auditoría Fase 4
    DELETE FROM public.ai_action_logs WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_agent_config_versions WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_agent_configs WHERE "storeId" = p_store_id;
    DELETE FROM public.stock_movements WHERE "storeId" = p_store_id;
    DELETE FROM public.product_price_history WHERE "storeId" = p_store_id;

    -- 1. Chatbot WhatsApp
    DELETE FROM public.chatbot_messages WHERE "conversationId" IN (
      SELECT id FROM public.chatbot_conversations WHERE "storeId" = p_store_id
    );
    DELETE FROM public.chatbot_conversation_tags WHERE "conversationId" IN (
      SELECT id FROM public.chatbot_conversations WHERE "storeId" = p_store_id
    );
    DELETE FROM public.chatbot_conversations WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_payment_requests WHERE "storeId" = p_store_id;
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

    DELETE FROM public.shipping_pickup_time_slots WHERE "pickupDayId" IN (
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
    id, "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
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

-- 4. Contraer tablas y columnas obsoletas ya archivadas
DROP TABLE IF EXISTS public.chatbot_templates CASCADE;
DROP TABLE IF EXISTS public.store_shipping_integrations CASCADE;

ALTER TABLE public.chatbot_conversations
  DROP COLUMN IF EXISTS "adSource",
  DROP COLUMN IF EXISTS "adTitle";
