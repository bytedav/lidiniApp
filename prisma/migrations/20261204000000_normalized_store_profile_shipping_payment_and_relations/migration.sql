-- =========================================================================
-- MIGRATION: 20261204000000_normalized_store_profile_shipping_payment_and_relations
-- Normaliza los últimos bloques JSON temporales (tu_negocio_profile, envios_plazos,
-- metodos_pago) en columnas/tablas relacionales de 1ra clase y formaliza las FKs
-- reales de orders ("promotionId" -> promotions, "chatbotConversationId" -> chatbot_conversations).
-- Idempotente y segura ante datos existentes.
-- =========================================================================

-- 1. Enums para envíos y pagos
DO $$ BEGIN
  CREATE TYPE "ShippingDeliveryTemplate" AS ENUM ('motorizado', 'shalom', 'olva', 'recojo_tienda', 'personalizado');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ShippingCostMode" AS ENUM ('gratis', 'fijo', 'rango', 'transportista');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "OnlinePaymentTiming" AS ENUM ('al_confirmar', 'antes_enviar', 'contraentrega');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Columnas normalizadas de perfil comercial en public.stores
ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS "targetAudience" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "websiteUrl" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "lastPublishedAt" TEXT NOT NULL DEFAULT '';

-- Backfill desde store_shipping_integrations (provider = 'tu_negocio_profile')
UPDATE public.stores s
SET
  "targetAudience" = COALESCE(NULLIF(TRIM(ssi.config->>'targetAudience'), ''), s."targetAudience"),
  "websiteUrl" = COALESCE(NULLIF(TRIM(ssi.config->>'websiteUrl'), ''), s."websiteUrl"),
  "lastPublishedAt" = COALESCE(NULLIF(TRIM(ssi.config->>'lastPublishedAt'), ''), s."lastPublishedAt"),
  "updatedAt" = CURRENT_TIMESTAMP
FROM public.store_shipping_integrations ssi
WHERE ssi."storeId" = s.id
  AND ssi.provider = 'tu_negocio_profile';

-- 3. Recrear vista public.public_stores exponiendo targetAudience y websiteUrl
DROP VIEW IF EXISTS public.public_stores;

CREATE VIEW public.public_stores AS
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
  "websiteUrl"
FROM public.stores
WHERE ("deletedAt" IS NULL);

REVOKE ALL ON public.public_stores FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_stores TO anon, authenticated, service_role;

-- 4. Tablas normalizadas de envíos y plazos
CREATE TABLE IF NOT EXISTS public.shipping_zones (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  name TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  regions TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shipping_zones_pkey" PRIMARY KEY (id),
  CONSTRAINT "shipping_zones_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "shipping_zones_storeId_sortOrder_idx"
  ON public.shipping_zones ("storeId", "sortOrder");

CREATE TABLE IF NOT EXISTS public.shipping_delivery_types (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "zoneId" TEXT NOT NULL,
  template "ShippingDeliveryTemplate" NOT NULL DEFAULT 'motorizado',
  "customName" TEXT,
  "isReady" BOOLEAN NOT NULL DEFAULT false,
  "costMode" "ShippingCostMode" NOT NULL DEFAULT 'fijo',
  "fixedCost" TEXT,
  "minCost" TEXT,
  "maxCost" TEXT,
  "freeShippingFrom" TEXT,
  "carrierReference" TEXT,
  "deliveryDaysMode" TEXT NOT NULL DEFAULT 'Todos los días',
  "otherSchedulesNote" TEXT,
  "pickupPointName" TEXT,
  "pickupAddress" TEXT,
  "pickupMapsUrl" TEXT,
  "pickupReadyValue" TEXT,
  "pickupReadyUnit" TEXT,
  "pickupCutoffTime" TEXT,
  "pickupPromiseText" TEXT,
  "pickupPromiseAuto" BOOLEAN,
  "paymentAhead" BOOLEAN NOT NULL DEFAULT false,
  "paymentOnDelivery" BOOLEAN NOT NULL DEFAULT true,
  "allowPartialPayments" BOOLEAN NOT NULL DEFAULT false,
  "partialPaymentUnit" TEXT NOT NULL DEFAULT '%',
  "partialPaymentMin" TEXT,
  "requiredFields" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "customGuideField" TEXT,
  "additionalRules" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shipping_delivery_types_pkey" PRIMARY KEY (id),
  CONSTRAINT "shipping_delivery_types_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES public.shipping_zones(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "shipping_delivery_types_zoneId_sortOrder_idx"
  ON public.shipping_delivery_types ("zoneId", "sortOrder");

CREATE TABLE IF NOT EXISTS public.shipping_schedule_promises (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "deliveryTypeId" TEXT NOT NULL,
  "from" TEXT NOT NULL,
  "to" TEXT NOT NULL,
  promise TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "shipping_schedule_promises_pkey" PRIMARY KEY (id),
  CONSTRAINT "shipping_schedule_promises_deliveryTypeId_fkey" FOREIGN KEY ("deliveryTypeId") REFERENCES public.shipping_delivery_types(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "shipping_schedule_promises_deliveryTypeId_sortOrder_idx"
  ON public.shipping_schedule_promises ("deliveryTypeId", "sortOrder");

CREATE TABLE IF NOT EXISTS public.shipping_pickup_day_schedules (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "deliveryTypeId" TEXT NOT NULL,
  day TEXT NOT NULL,
  "isOpen" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "shipping_pickup_day_schedules_pkey" PRIMARY KEY (id),
  CONSTRAINT "shipping_pickup_day_schedules_deliveryTypeId_fkey" FOREIGN KEY ("deliveryTypeId") REFERENCES public.shipping_delivery_types(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "shipping_pickup_day_schedules_deliveryTypeId_day_key"
  ON public.shipping_pickup_day_schedules ("deliveryTypeId", day);

CREATE TABLE IF NOT EXISTS public.shipping_pickup_time_slots (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "pickupDayId" TEXT NOT NULL,
  open TEXT NOT NULL,
  close TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "shipping_pickup_time_slots_pkey" PRIMARY KEY (id),
  CONSTRAINT "shipping_pickup_time_slots_pickupDayId_fkey" FOREIGN KEY ("pickupDayId") REFERENCES public.shipping_pickup_day_schedules(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "shipping_pickup_time_slots_pickupDayId_sortOrder_idx"
  ON public.shipping_pickup_time_slots ("pickupDayId", "sortOrder");

-- Backfill de envios_plazos -> shipping_zones & sub-tablas
DO $$
DECLARE
  v_row RECORD;
  v_zone JSONB;
  v_zone_idx INT;
  v_zone_id TEXT;
  v_dt JSONB;
  v_dt_idx INT;
  v_dt_id TEXT;
  v_tpl TEXT;
  v_cost_mode TEXT;
  v_sp JSONB;
  v_sp_idx INT;
  v_sp_id TEXT;
  v_ph JSONB;
  v_ph_idx INT;
  v_ph_id TEXT;
  v_slot JSONB;
  v_slot_idx INT;
BEGIN
  FOR v_row IN
    SELECT ssi."storeId", ssi.config
    FROM public.store_shipping_integrations ssi
    JOIN public.stores st ON st.id = ssi."storeId"
    WHERE ssi.provider = 'envios_plazos'
      AND ssi.config IS NOT NULL
      AND jsonb_typeof(ssi.config->'zones') = 'array'
  LOOP
    v_zone_idx := 0;
    FOR v_zone IN SELECT value FROM jsonb_array_elements(v_row.config->'zones')
    LOOP
      v_zone_id := COALESCE(NULLIF(TRIM(v_zone->>'id'), ''), gen_random_uuid()::text);
      -- Evitar colisión de ID global si otra tienda ya posee ese id
      IF EXISTS (SELECT 1 FROM public.shipping_zones sz WHERE sz.id = v_zone_id AND sz."storeId" <> v_row."storeId") THEN
        v_zone_id := v_row."storeId" || '_' || v_zone_id;
      END IF;

      INSERT INTO public.shipping_zones (id, "storeId", name, "isActive", regions, "sortOrder", "createdAt", "updatedAt")
      VALUES (
        v_zone_id,
        v_row."storeId",
        COALESCE(NULLIF(TRIM(v_zone->>'name'), ''), 'Zona'),
        COALESCE((v_zone->>'isActive')::boolean, true),
        COALESCE(
          (SELECT ARRAY_AGG(el::text) FROM jsonb_array_elements_text(
            CASE WHEN jsonb_typeof(v_zone->'regions') = 'array' THEN v_zone->'regions' ELSE '[]'::jsonb END
          ) AS el),
          ARRAY[]::TEXT[]
        ),
        v_zone_idx,
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
      )
      ON CONFLICT (id) DO NOTHING;

      IF jsonb_typeof(v_zone->'deliveryTypes') = 'array' THEN
        v_dt_idx := 0;
        FOR v_dt IN SELECT value FROM jsonb_array_elements(v_zone->'deliveryTypes')
        LOOP
          v_dt_id := COALESCE(NULLIF(TRIM(v_dt->>'id'), ''), gen_random_uuid()::text);
          IF EXISTS (
            SELECT 1 FROM public.shipping_delivery_types sdt
            JOIN public.shipping_zones sz ON sz.id = sdt."zoneId"
            WHERE sdt.id = v_dt_id AND sz."storeId" <> v_row."storeId"
          ) THEN
            v_dt_id := v_row."storeId" || '_' || v_dt_id;
          END IF;

          v_tpl := CASE
            WHEN (v_dt->>'template') IN ('motorizado', 'shalom', 'olva', 'recojo_tienda', 'personalizado')
              THEN v_dt->>'template'
            ELSE 'personalizado'
          END;
          v_cost_mode := CASE
            WHEN (v_dt->>'costMode') IN ('gratis', 'fijo', 'rango', 'transportista')
              THEN v_dt->>'costMode'
            ELSE 'fijo'
          END;

          INSERT INTO public.shipping_delivery_types (
            id, "zoneId", template, "customName", "isReady", "costMode",
            "fixedCost", "minCost", "maxCost", "freeShippingFrom", "carrierReference",
            "deliveryDaysMode", "otherSchedulesNote",
            "pickupPointName", "pickupAddress", "pickupMapsUrl",
            "pickupReadyValue", "pickupReadyUnit", "pickupCutoffTime",
            "pickupPromiseText", "pickupPromiseAuto",
            "paymentAhead", "paymentOnDelivery", "allowPartialPayments",
            "partialPaymentUnit", "partialPaymentMin",
            "requiredFields", "customGuideField", "additionalRules",
            "sortOrder", "createdAt", "updatedAt"
          ) VALUES (
            v_dt_id,
            v_zone_id,
            v_tpl::"ShippingDeliveryTemplate",
            NULLIF(v_dt->>'customName', ''),
            COALESCE((v_dt->>'isReady')::boolean, false),
            v_cost_mode::"ShippingCostMode",
            NULLIF(v_dt->>'fixedCost', ''),
            NULLIF(v_dt->>'minCost', ''),
            NULLIF(v_dt->>'maxCost', ''),
            NULLIF(v_dt->>'freeShippingFrom', ''),
            NULLIF(v_dt->>'carrierReference', ''),
            COALESCE(NULLIF(v_dt->>'deliveryDaysMode', ''), 'Todos los días'),
            NULLIF(v_dt->>'otherSchedulesNote', ''),
            NULLIF(v_dt->>'pickupPointName', ''),
            NULLIF(v_dt->>'pickupAddress', ''),
            NULLIF(v_dt->>'pickupMapsUrl', ''),
            NULLIF(v_dt->>'pickupReadyValue', ''),
            NULLIF(v_dt->>'pickupReadyUnit', ''),
            NULLIF(v_dt->>'pickupCutoffTime', ''),
            NULLIF(v_dt->>'pickupPromiseText', ''),
            CASE WHEN v_dt ? 'pickupPromiseAuto' AND v_dt->>'pickupPromiseAuto' IS NOT NULL
              THEN (v_dt->>'pickupPromiseAuto')::boolean
              ELSE NULL
            END,
            COALESCE((v_dt->>'paymentAhead')::boolean, false),
            COALESCE((v_dt->>'paymentOnDelivery')::boolean, true),
            COALESCE((v_dt->>'allowPartialPayments')::boolean, false),
            COALESCE(NULLIF(v_dt->>'partialPaymentUnit', ''), '%'),
            NULLIF(v_dt->>'partialPaymentMin', ''),
            COALESCE(
              (SELECT ARRAY_AGG(rf::text) FROM jsonb_array_elements_text(
                CASE WHEN jsonb_typeof(v_dt->'requiredFields') = 'array' THEN v_dt->'requiredFields' ELSE '[]'::jsonb END
              ) AS rf),
              ARRAY[]::TEXT[]
            ),
            NULLIF(v_dt->>'customGuideField', ''),
            NULLIF(v_dt->>'additionalRules', ''),
            v_dt_idx,
            CURRENT_TIMESTAMP,
            CURRENT_TIMESTAMP
          )
          ON CONFLICT (id) DO NOTHING;

          IF jsonb_typeof(v_dt->'deliverySchedules') = 'array' THEN
            v_sp_idx := 0;
            FOR v_sp IN SELECT value FROM jsonb_array_elements(v_dt->'deliverySchedules')
            LOOP
              v_sp_id := COALESCE(NULLIF(TRIM(v_sp->>'id'), ''), gen_random_uuid()::text);
              IF EXISTS (SELECT 1 FROM public.shipping_schedule_promises sp WHERE sp.id = v_sp_id AND sp."deliveryTypeId" <> v_dt_id) THEN
                v_sp_id := v_dt_id || '_' || v_sp_id;
              END IF;
              INSERT INTO public.shipping_schedule_promises (id, "deliveryTypeId", "from", "to", promise, "sortOrder")
              VALUES (
                v_sp_id,
                v_dt_id,
                COALESCE(v_sp->>'from', '00:00'),
                COALESCE(v_sp->>'to', '00:00'),
                COALESCE(v_sp->>'promise', ''),
                v_sp_idx
              )
              ON CONFLICT (id) DO NOTHING;
              v_sp_idx := v_sp_idx + 1;
            END LOOP;
          END IF;

          IF jsonb_typeof(v_dt->'pickupHours') = 'array' THEN
            v_ph_idx := 0;
            FOR v_ph IN SELECT value FROM jsonb_array_elements(v_dt->'pickupHours')
            LOOP
              v_ph_id := gen_random_uuid()::text;
              INSERT INTO public.shipping_pickup_day_schedules (id, "deliveryTypeId", day, "isOpen", "sortOrder")
              VALUES (
                v_ph_id,
                v_dt_id,
                COALESCE(NULLIF(TRIM(v_ph->>'day'), ''), 'Lunes'),
                COALESCE((v_ph->>'isOpen')::boolean, true),
                v_ph_idx
              )
              ON CONFLICT ("deliveryTypeId", day) DO NOTHING;

              SELECT id INTO v_ph_id
              FROM public.shipping_pickup_day_schedules
              WHERE "deliveryTypeId" = v_dt_id
                AND day = COALESCE(NULLIF(TRIM(v_ph->>'day'), ''), 'Lunes')
              LIMIT 1;

              IF v_ph_id IS NOT NULL AND jsonb_typeof(v_ph->'slots') = 'array' THEN
                v_slot_idx := 0;
                FOR v_slot IN SELECT value FROM jsonb_array_elements(v_ph->'slots')
                LOOP
                  INSERT INTO public.shipping_pickup_time_slots (id, "pickupDayId", open, close, "sortOrder")
                  VALUES (
                    gen_random_uuid()::text,
                    v_ph_id,
                    COALESCE(v_slot->>'open', '09:00'),
                    COALESCE(v_slot->>'close', '18:00'),
                    v_slot_idx
                  );
                  v_slot_idx := v_slot_idx + 1;
                END LOOP;
              END IF;
              v_ph_idx := v_ph_idx + 1;
            END LOOP;
          END IF;

          v_dt_idx := v_dt_idx + 1;
        END LOOP;
      END IF;

      v_zone_idx := v_zone_idx + 1;
    END LOOP;
  END LOOP;
END $$;

-- 5. Tablas normalizadas de configuración y métodos de pago manuales
CREATE TABLE IF NOT EXISTS public.store_payment_configs (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "onlinePaymentEnabled" BOOLEAN NOT NULL DEFAULT false,
  "mercadoPagoConnected" BOOLEAN NOT NULL DEFAULT false,
  "mercadoPagoAccountLabel" TEXT NOT NULL DEFAULT '',
  "mercadoPagoConnectedAt" TEXT,
  "paymentTiming" "OnlinePaymentTiming" NOT NULL DEFAULT 'al_confirmar',
  "qrAttachmentEnabled" BOOLEAN NOT NULL DEFAULT false,
  "qrImages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "notifyNewReceipts" BOOLEAN NOT NULL DEFAULT false,
  "notifyBuyerRejection" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "store_payment_configs_pkey" PRIMARY KEY (id),
  CONSTRAINT "store_payment_configs_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "store_payment_configs_storeId_key"
  ON public.store_payment_configs ("storeId");

CREATE TABLE IF NOT EXISTS public.store_manual_payment_methods (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "paymentConfigId" TEXT,
  name TEXT NOT NULL,
  instructions TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Otro',
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "store_manual_payment_methods_pkey" PRIMARY KEY (id),
  CONSTRAINT "store_manual_payment_methods_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "store_manual_payment_methods_paymentConfigId_fkey" FOREIGN KEY ("paymentConfigId") REFERENCES public.store_payment_configs(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "store_manual_payment_methods_storeId_sortOrder_idx"
  ON public.store_manual_payment_methods ("storeId", "sortOrder");

CREATE INDEX IF NOT EXISTS "store_manual_payment_methods_paymentConfigId_sortOrder_idx"
  ON public.store_manual_payment_methods ("paymentConfigId", "sortOrder");

-- Backfill de metodos_pago -> store_payment_configs & store_manual_payment_methods
DO $$
DECLARE
  v_row RECORD;
  v_cfg_id TEXT;
  v_timing TEXT;
  v_mm JSONB;
  v_mm_idx INT;
  v_mm_id TEXT;
BEGIN
  FOR v_row IN
    SELECT ssi."storeId", ssi.config
    FROM public.store_shipping_integrations ssi
    JOIN public.stores st ON st.id = ssi."storeId"
    WHERE ssi.provider = 'metodos_pago'
      AND ssi.config IS NOT NULL
  LOOP
    v_timing := CASE
      WHEN (v_row.config->>'paymentTiming') IN ('al_confirmar', 'antes_enviar', 'contraentrega')
        THEN v_row.config->>'paymentTiming'
      ELSE 'al_confirmar'
    END;

    v_cfg_id := 'paycfg_' || v_row."storeId";

    INSERT INTO public.store_payment_configs (
      id, "storeId", "onlinePaymentEnabled", "mercadoPagoConnected",
      "mercadoPagoAccountLabel", "mercadoPagoConnectedAt", "paymentTiming",
      "qrAttachmentEnabled", "qrImages", "notifyNewReceipts", "notifyBuyerRejection",
      "createdAt", "updatedAt"
    ) VALUES (
      v_cfg_id,
      v_row."storeId",
      COALESCE((v_row.config->>'onlinePaymentEnabled')::boolean, false),
      COALESCE((v_row.config->>'mercadoPagoConnected')::boolean, false),
      COALESCE(v_row.config->>'mercadoPagoAccountLabel', ''),
      NULLIF(v_row.config->>'mercadoPagoConnectedAt', ''),
      v_timing::"OnlinePaymentTiming",
      COALESCE((v_row.config->>'qrAttachmentEnabled')::boolean, false),
      COALESCE(
        (SELECT ARRAY_AGG(q::text) FROM jsonb_array_elements_text(
          CASE WHEN jsonb_typeof(v_row.config->'qrImages') = 'array' THEN v_row.config->'qrImages' ELSE '[]'::jsonb END
        ) AS q),
        ARRAY[]::TEXT[]
      ),
      COALESCE((v_row.config->>'notifyNewReceipts')::boolean, false),
      COALESCE((v_row.config->>'notifyBuyerRejection')::boolean, true),
      CURRENT_TIMESTAMP,
      CURRENT_TIMESTAMP
    )
    ON CONFLICT ("storeId") DO UPDATE
    SET
      "onlinePaymentEnabled" = EXCLUDED."onlinePaymentEnabled",
      "mercadoPagoConnected" = EXCLUDED."mercadoPagoConnected",
      "mercadoPagoAccountLabel" = EXCLUDED."mercadoPagoAccountLabel",
      "mercadoPagoConnectedAt" = EXCLUDED."mercadoPagoConnectedAt",
      "paymentTiming" = EXCLUDED."paymentTiming",
      "qrAttachmentEnabled" = EXCLUDED."qrAttachmentEnabled",
      "qrImages" = EXCLUDED."qrImages",
      "notifyNewReceipts" = EXCLUDED."notifyNewReceipts",
      "notifyBuyerRejection" = EXCLUDED."notifyBuyerRejection",
      "updatedAt" = CURRENT_TIMESTAMP
    RETURNING id INTO v_cfg_id;

    IF jsonb_typeof(v_row.config->'manualMethods') = 'array' THEN
      v_mm_idx := 0;
      FOR v_mm IN SELECT value FROM jsonb_array_elements(v_row.config->'manualMethods')
      LOOP
        v_mm_id := COALESCE(NULLIF(TRIM(v_mm->>'id'), ''), gen_random_uuid()::text);
        IF EXISTS (SELECT 1 FROM public.store_manual_payment_methods m WHERE m.id = v_mm_id AND m."storeId" <> v_row."storeId") THEN
          v_mm_id := v_row."storeId" || '_' || v_mm_id;
        END IF;

        INSERT INTO public.store_manual_payment_methods (
          id, "storeId", "paymentConfigId", name, instructions, category, "isActive", "sortOrder", "createdAt", "updatedAt"
        ) VALUES (
          v_mm_id,
          v_row."storeId",
          v_cfg_id,
          COALESCE(NULLIF(TRIM(v_mm->>'name'), ''), 'Método de pago'),
          COALESCE(v_mm->>'instructions', ''),
          COALESCE(NULLIF(TRIM(v_mm->>'category'), ''), 'Otro'),
          COALESCE((v_mm->>'isActive')::boolean, true),
          v_mm_idx,
          CURRENT_TIMESTAMP,
          CURRENT_TIMESTAMP
        )
        ON CONFLICT (id) DO NOTHING;

        v_mm_idx := v_mm_idx + 1;
      END LOOP;
    END IF;
  END LOOP;
END $$;

-- 6. Eliminar filas temporales ya migradas de store_shipping_integrations (conservando integraciones reales como shalom)
DELETE FROM public.store_shipping_integrations
WHERE provider IN ('tu_negocio_profile', 'envios_plazos', 'metodos_pago');

-- 7. Limpiar referencias huérfanas antes de agregar FKs reales en public.orders
UPDATE public.orders o
SET "promotionId" = NULL
WHERE o."promotionId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.promotions p WHERE p.id = o."promotionId");

UPDATE public.orders o
SET "chatbotConversationId" = NULL
WHERE o."chatbotConversationId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.chatbot_conversations c WHERE c.id = o."chatbotConversationId");

CREATE INDEX IF NOT EXISTS "orders_promotionId_idx"
  ON public.orders ("promotionId");

CREATE INDEX IF NOT EXISTS "orders_chatbotConversationId_idx"
  ON public.orders ("chatbotConversationId");

DO $$ BEGIN
  ALTER TABLE public.orders
    ADD CONSTRAINT "orders_promotionId_fkey"
    FOREIGN KEY ("promotionId") REFERENCES public.promotions(id)
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.orders
    ADD CONSTRAINT "orders_chatbotConversationId_fkey"
    FOREIGN KEY ("chatbotConversationId") REFERENCES public.chatbot_conversations(id)
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 8. RLS, Políticas y Permisos para las nuevas tablas
ALTER TABLE public.shipping_zones ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "shipping_zones_owner_all" ON public.shipping_zones;
CREATE POLICY "shipping_zones_owner_all"
  ON public.shipping_zones FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());

ALTER TABLE public.shipping_delivery_types ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "shipping_delivery_types_owner_all" ON public.shipping_delivery_types;
CREATE POLICY "shipping_delivery_types_owner_all"
  ON public.shipping_delivery_types FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.shipping_zones sz
      WHERE sz.id = "zoneId" AND (public.owns_store(sz."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.shipping_zones sz
      WHERE sz.id = "zoneId" AND (public.owns_store(sz."storeId"::text) OR public.is_admin())
    )
  );

ALTER TABLE public.shipping_schedule_promises ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "shipping_schedule_promises_owner_all" ON public.shipping_schedule_promises;
CREATE POLICY "shipping_schedule_promises_owner_all"
  ON public.shipping_schedule_promises FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.shipping_delivery_types sdt
      JOIN public.shipping_zones sz ON sz.id = sdt."zoneId"
      WHERE sdt.id = "deliveryTypeId" AND (public.owns_store(sz."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.shipping_delivery_types sdt
      JOIN public.shipping_zones sz ON sz.id = sdt."zoneId"
      WHERE sdt.id = "deliveryTypeId" AND (public.owns_store(sz."storeId"::text) OR public.is_admin())
    )
  );

ALTER TABLE public.shipping_pickup_day_schedules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "shipping_pickup_day_schedules_owner_all" ON public.shipping_pickup_day_schedules;
CREATE POLICY "shipping_pickup_day_schedules_owner_all"
  ON public.shipping_pickup_day_schedules FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.shipping_delivery_types sdt
      JOIN public.shipping_zones sz ON sz.id = sdt."zoneId"
      WHERE sdt.id = "deliveryTypeId" AND (public.owns_store(sz."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.shipping_delivery_types sdt
      JOIN public.shipping_zones sz ON sz.id = sdt."zoneId"
      WHERE sdt.id = "deliveryTypeId" AND (public.owns_store(sz."storeId"::text) OR public.is_admin())
    )
  );

ALTER TABLE public.shipping_pickup_time_slots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "shipping_pickup_time_slots_owner_all" ON public.shipping_pickup_time_slots;
CREATE POLICY "shipping_pickup_time_slots_owner_all"
  ON public.shipping_pickup_time_slots FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.shipping_pickup_day_schedules spds
      JOIN public.shipping_delivery_types sdt ON sdt.id = spds."deliveryTypeId"
      JOIN public.shipping_zones sz ON sz.id = sdt."zoneId"
      WHERE spds.id = "pickupDayId" AND (public.owns_store(sz."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.shipping_pickup_day_schedules spds
      JOIN public.shipping_delivery_types sdt ON sdt.id = spds."deliveryTypeId"
      JOIN public.shipping_zones sz ON sz.id = sdt."zoneId"
      WHERE spds.id = "pickupDayId" AND (public.owns_store(sz."storeId"::text) OR public.is_admin())
    )
  );

ALTER TABLE public.store_payment_configs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "store_payment_configs_owner_all" ON public.store_payment_configs;
CREATE POLICY "store_payment_configs_owner_all"
  ON public.store_payment_configs FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());

ALTER TABLE public.store_manual_payment_methods ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "store_manual_payment_methods_owner_all" ON public.store_manual_payment_methods;
CREATE POLICY "store_manual_payment_methods_owner_all"
  ON public.store_manual_payment_methods FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.shipping_zones TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shipping_delivery_types TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shipping_schedule_promises TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shipping_pickup_day_schedules TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shipping_pickup_time_slots TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_payment_configs TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_manual_payment_methods TO authenticated, service_role;

-- 9. Supabase Realtime coverage
DO $$
DECLARE
  v_tbl TEXT;
BEGIN
  FOR v_tbl IN SELECT unnest(ARRAY[
    'shipping_zones',
    'shipping_delivery_types',
    'shipping_schedule_promises',
    'shipping_pickup_day_schedules',
    'shipping_pickup_time_slots',
    'store_payment_configs',
    'store_manual_payment_methods'
  ])
  LOOP
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = v_tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_tbl);
      END IF;
    END IF;
    EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', v_tbl);
  END LOOP;
END $$;
