-- =========================================================================
-- MIGRATION: 20270101000000_expose_public_checkout_rls_and_fields
-- Exponer de forma segura (solo lectura SELECT para anon/authenticated)
-- los métodos de pago, zonas/modalidades/promesas de envío, promociones
-- activas y campos adicionales de checkout configurados en webBuilderPublished.
-- =========================================================================

-- 1. Políticas SELECT públicas para Pagos (tiendas activas y no eliminadas)
GRANT SELECT ON public.store_payment_configs TO anon, authenticated;
DROP POLICY IF EXISTS "store_payment_configs_public_read" ON public.store_payment_configs;
CREATE POLICY "store_payment_configs_public_read"
  ON public.store_payment_configs
  FOR SELECT
  TO anon, authenticated
  USING (public.is_public_store("storeId"));

GRANT SELECT ON public.store_manual_payment_methods TO anon, authenticated;
DROP POLICY IF EXISTS "store_manual_payment_methods_public_read" ON public.store_manual_payment_methods;
CREATE POLICY "store_manual_payment_methods_public_read"
  ON public.store_manual_payment_methods
  FOR SELECT
  TO anon, authenticated
  USING ("isActive" = true AND public.is_public_store("storeId"));

-- 2. Políticas SELECT públicas para Envíos (solo zonas activas y modalidades listas)
GRANT SELECT ON public.shipping_zones TO anon, authenticated;
DROP POLICY IF EXISTS "shipping_zones_public_read" ON public.shipping_zones;
CREATE POLICY "shipping_zones_public_read"
  ON public.shipping_zones
  FOR SELECT
  TO anon, authenticated
  USING ("isActive" = true AND public.is_public_store("storeId"));

GRANT SELECT ON public.shipping_delivery_types TO anon, authenticated;
DROP POLICY IF EXISTS "shipping_delivery_types_public_read" ON public.shipping_delivery_types;
CREATE POLICY "shipping_delivery_types_public_read"
  ON public.shipping_delivery_types
  FOR SELECT
  TO anon, authenticated
  USING (
    "isReady" = true
    AND EXISTS (
      SELECT 1
      FROM public.shipping_zones sz
      WHERE sz.id = shipping_delivery_types."zoneId"
        AND sz."isActive" = true
        AND public.is_public_store(sz."storeId")
    )
  );

GRANT SELECT ON public.shipping_schedule_promises TO anon, authenticated;
DROP POLICY IF EXISTS "shipping_schedule_promises_public_read" ON public.shipping_schedule_promises;
CREATE POLICY "shipping_schedule_promises_public_read"
  ON public.shipping_schedule_promises
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.shipping_delivery_types sdt
      JOIN public.shipping_zones sz ON sz.id = sdt."zoneId"
      WHERE sdt.id = shipping_schedule_promises."deliveryTypeId"
        AND sdt."isReady" = true
        AND sz."isActive" = true
        AND public.is_public_store(sz."storeId")
    )
  );

GRANT SELECT ON public.shipping_pickup_day_schedules TO anon, authenticated;
DROP POLICY IF EXISTS "shipping_pickup_day_schedules_public_read" ON public.shipping_pickup_day_schedules;
CREATE POLICY "shipping_pickup_day_schedules_public_read"
  ON public.shipping_pickup_day_schedules
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.shipping_delivery_types sdt
      JOIN public.shipping_zones sz ON sz.id = sdt."zoneId"
      WHERE sdt.id = shipping_pickup_day_schedules."deliveryTypeId"
        AND sdt."isReady" = true
        AND sz."isActive" = true
        AND public.is_public_store(sz."storeId")
    )
  );

GRANT SELECT ON public.shipping_pickup_time_slots TO anon, authenticated;
DROP POLICY IF EXISTS "shipping_pickup_time_slots_public_read" ON public.shipping_pickup_time_slots;
CREATE POLICY "shipping_pickup_time_slots_public_read"
  ON public.shipping_pickup_time_slots
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.shipping_pickup_day_schedules spds
      JOIN public.shipping_delivery_types sdt ON sdt.id = spds."deliveryTypeId"
      JOIN public.shipping_zones sz ON sz.id = sdt."zoneId"
      WHERE spds.id = shipping_pickup_time_slots."pickupDayId"
        AND sdt."isReady" = true
        AND sz."isActive" = true
        AND public.is_public_store(sz."storeId")
    )
  );

-- 3. Políticas SELECT públicas para Promociones activas y sus relaciones
-- (Evita JOIN directo a public.stores dentro de RLS porque stores es privado; usa is_public_store)
GRANT SELECT ON public.promotions, public.promotion_products, public.promotion_categories TO anon, authenticated;

DROP POLICY IF EXISTS "promotions_public_read" ON public.promotions;
CREATE POLICY "promotions_public_read"
  ON public.promotions
  FOR SELECT
  TO anon, authenticated
  USING ("isActive" = true AND public.is_public_store("storeId"));

DROP POLICY IF EXISTS "promotion_products_public_read" ON public.promotion_products;
CREATE POLICY "promotion_products_public_read"
  ON public.promotion_products
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.promotions pr
      WHERE pr.id = promotion_products."promotionId"
        AND pr."isActive" = true
        AND public.is_public_store(pr."storeId")
    )
  );

DROP POLICY IF EXISTS "promotion_categories_public_read" ON public.promotion_categories;
CREATE POLICY "promotion_categories_public_read"
  ON public.promotion_categories
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.promotions pr
      WHERE pr.id = promotion_categories."promotionId"
        AND pr."isActive" = true
        AND public.is_public_store(pr."storeId")
    )
  );

-- 4. Asegurar permisos SELECT en horarios (day_schedules y time_ranges)
GRANT SELECT ON public.day_schedules, public.time_ranges TO anon, authenticated;

-- 5. Ampliar vista public_stores con currency, webBuilderPublished y additionalCheckoutFields
CREATE OR REPLACE VIEW public.public_stores WITH (security_invoker = false) AS
SELECT
  id,
  username,
  "businessName",
  description,
  category,
  keywords,
  country,
  "whatsappNumber",
  "isWhatsappVerified",
  address,
  "highlightMessage",
  "hasBusinessHours",
  "businessHoursTimezone",
  "facebookPage",
  "instagramUser",
  "twitterUser",
  "tiktokUser",
  "primaryColor",
  "isDarkMode",
  "hideDecimals",
  "groupingMode",
  "layoutBlock",
  "logoUrl",
  "bannerUrl",
  "mobileBannerUrl",
  "minOrderGeneral",
  "minOrderPickup",
  "minOrderDelivery",
  "isDisabled",
  "disabledReason",
  "createdAt",
  "targetAudience",
  "websiteUrl",
  currency,
  "webBuilderPublished",
  COALESCE("webBuilderPublished"->'checkout'->'additionalFields', '[]'::jsonb) AS "additionalCheckoutFields",
  "cajaAskName",
  "cajaAskEmail",
  "cajaAskNote"
FROM public.stores
WHERE ("deletedAt" IS NULL);

REVOKE ALL ON public.public_stores FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_stores TO anon, authenticated, service_role;
