-- Fase 1 (Ítem 1B): Archivar filas no-WhatsApp / Shalom y consolidar ChatbotChannel='whatsapp' y ShippingDeliveryTemplate sin 'shalom'.

CREATE SCHEMA IF NOT EXISTS archivo_20261120;

-- 1. Archivar datos históricos antes de eliminar o normalizar
DO $$
BEGIN
  IF to_regclass('archivo_20261120.campaigns_shalom_tracking') IS NULL THEN
    CREATE TABLE archivo_20261120.campaigns_shalom_tracking AS
    SELECT * FROM public.campaigns WHERE "triggerKey" = 'shalom_tracking';
  END IF;

  IF to_regclass('archivo_20261120.chatbot_channel_configs_non_wa') IS NULL THEN
    CREATE TABLE archivo_20261120.chatbot_channel_configs_non_wa AS
    SELECT id, "storeId", channel::text AS channel, "isEnabled", "createdAt", "updatedAt"
    FROM public.chatbot_channel_configs
    WHERE channel::text <> 'whatsapp';
  END IF;

  IF to_regclass('archivo_20261120.chatbot_conversations_channel_backup') IS NULL THEN
    CREATE TABLE archivo_20261120.chatbot_conversations_channel_backup AS
    SELECT id, channel::text AS channel
    FROM public.chatbot_conversations
    WHERE channel::text <> 'whatsapp';
  END IF;

  IF to_regclass('archivo_20261120.store_customers_channel_backup') IS NULL THEN
    CREATE TABLE archivo_20261120.store_customers_channel_backup AS
    SELECT id, channel::text AS channel
    FROM public.store_customers
    WHERE channel::text <> 'whatsapp';
  END IF;
END $$;

-- 2. Eliminar campañas shalom_tracking y configs de canal no-whatsapp
DELETE FROM public.campaigns WHERE "triggerKey" = 'shalom_tracking';
DELETE FROM public.chatbot_channel_configs WHERE channel::text <> 'whatsapp';

UPDATE public.chatbot_conversations
SET channel = 'whatsapp'
WHERE channel::text <> 'whatsapp';

UPDATE public.store_customers
SET channel = 'whatsapp'
WHERE channel::text <> 'whatsapp';

-- 3. Convertir cualquier tipo de entrega 'shalom' a 'personalizado'
UPDATE public.shipping_delivery_types
SET
  template = 'personalizado',
  "customName" = COALESCE(NULLIF("customName", ''), 'Courier')
WHERE template::text = 'shalom';

-- 4. Recrear enum ChatbotChannel solo con 'whatsapp'
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'ChatbotChannel' AND e.enumlabel <> 'whatsapp'
  ) THEN
    CREATE TYPE "ChatbotChannel_new" AS ENUM ('whatsapp');

    ALTER TABLE public.chatbot_conversations ALTER COLUMN channel DROP DEFAULT;
    ALTER TABLE public.chatbot_conversations
      ALTER COLUMN channel TYPE "ChatbotChannel_new"
      USING ('whatsapp'::"ChatbotChannel_new");
    ALTER TABLE public.chatbot_conversations ALTER COLUMN channel SET DEFAULT 'whatsapp'::"ChatbotChannel_new";

    ALTER TABLE public.store_customers ALTER COLUMN channel DROP DEFAULT;
    ALTER TABLE public.store_customers
      ALTER COLUMN channel TYPE "ChatbotChannel_new"
      USING ('whatsapp'::"ChatbotChannel_new");
    ALTER TABLE public.store_customers ALTER COLUMN channel SET DEFAULT 'whatsapp'::"ChatbotChannel_new";

    ALTER TABLE public.chatbot_channel_configs
      ALTER COLUMN channel TYPE "ChatbotChannel_new"
      USING ('whatsapp'::"ChatbotChannel_new");

    DROP TYPE "ChatbotChannel";
    ALTER TYPE "ChatbotChannel_new" RENAME TO "ChatbotChannel";
  END IF;
END $$;

-- 5. Recrear enum ShippingDeliveryTemplate sin 'shalom' (default 'motorizado' acorde a schema.prisma)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'ShippingDeliveryTemplate' AND e.enumlabel = 'shalom'
  ) THEN
    CREATE TYPE "ShippingDeliveryTemplate_new" AS ENUM ('motorizado', 'olva', 'recojo_tienda', 'personalizado');

    ALTER TABLE public.shipping_delivery_types ALTER COLUMN template DROP DEFAULT;
    ALTER TABLE public.shipping_delivery_types
      ALTER COLUMN template TYPE "ShippingDeliveryTemplate_new"
      USING (
        CASE
          WHEN template::text = 'motorizado' THEN 'motorizado'::"ShippingDeliveryTemplate_new"
          WHEN template::text = 'olva' THEN 'olva'::"ShippingDeliveryTemplate_new"
          WHEN template::text = 'recojo_tienda' THEN 'recojo_tienda'::"ShippingDeliveryTemplate_new"
          ELSE 'personalizado'::"ShippingDeliveryTemplate_new"
        END
      );
    ALTER TABLE public.shipping_delivery_types ALTER COLUMN template SET DEFAULT 'motorizado'::"ShippingDeliveryTemplate_new";

    DROP TYPE "ShippingDeliveryTemplate";
    ALTER TYPE "ShippingDeliveryTemplate_new" RENAME TO "ShippingDeliveryTemplate";
  END IF;
END $$;
