-- Migration: 20261213000000_drop_shalom_templates_non_whatsapp_channels
-- Description: Drop chatbot_templates & store_shipping_integrations, remove Shalom tracking/template, and restrict ChatbotChannel to whatsapp.

-- 1. Drop unused tables
DROP TABLE IF EXISTS public.chatbot_templates CASCADE;
DROP TABLE IF EXISTS public.store_shipping_integrations CASCADE;

-- 2. Remove Shalom tracking automation campaigns
DELETE FROM public.campaigns WHERE "triggerKey" = 'shalom_tracking';

-- 3. Remove non-WhatsApp channel configs & normalize remaining rows to WhatsApp
DELETE FROM public.chatbot_channel_configs
WHERE channel::text <> 'whatsapp';

UPDATE public.chatbot_conversations
SET channel = 'whatsapp'::"ChatbotChannel"
WHERE channel::text <> 'whatsapp';

UPDATE public.store_customers
SET channel = 'whatsapp'::"ChatbotChannel"
WHERE channel::text <> 'whatsapp';

-- Recreate ChatbotChannel enum with only 'whatsapp'
ALTER TABLE public.chatbot_conversations ALTER COLUMN channel DROP DEFAULT;
ALTER TABLE public.store_customers ALTER COLUMN channel DROP DEFAULT;

ALTER TYPE "ChatbotChannel" RENAME TO "ChatbotChannel_old";
CREATE TYPE "ChatbotChannel" AS ENUM ('whatsapp');

ALTER TABLE public.chatbot_channel_configs
  ALTER COLUMN channel TYPE "ChatbotChannel"
  USING ('whatsapp'::"ChatbotChannel");

ALTER TABLE public.chatbot_conversations
  ALTER COLUMN channel TYPE "ChatbotChannel"
  USING ('whatsapp'::"ChatbotChannel");

ALTER TABLE public.store_customers
  ALTER COLUMN channel TYPE "ChatbotChannel"
  USING ('whatsapp'::"ChatbotChannel");

ALTER TABLE public.chatbot_conversations
  ALTER COLUMN channel SET DEFAULT 'whatsapp'::"ChatbotChannel";
ALTER TABLE public.store_customers
  ALTER COLUMN channel SET DEFAULT 'whatsapp'::"ChatbotChannel";

DROP TYPE IF EXISTS "ChatbotChannel_old";

-- 4. Migrate any 'shalom' delivery type to 'personalizado' and remove 'shalom' from ShippingDeliveryTemplate enum
UPDATE public.shipping_delivery_types
SET template = 'personalizado'::"ShippingDeliveryTemplate"
WHERE template::text = 'shalom';

ALTER TABLE public.shipping_delivery_types ALTER COLUMN template DROP DEFAULT;

ALTER TYPE "ShippingDeliveryTemplate" RENAME TO "ShippingDeliveryTemplate_old";
CREATE TYPE "ShippingDeliveryTemplate" AS ENUM ('motorizado', 'olva', 'recojo_tienda', 'personalizado');

ALTER TABLE public.shipping_delivery_types
  ALTER COLUMN template TYPE "ShippingDeliveryTemplate"
  USING (
    CASE
      WHEN template::text = 'motorizado' THEN 'motorizado'::"ShippingDeliveryTemplate"
      WHEN template::text = 'olva' THEN 'olva'::"ShippingDeliveryTemplate"
      WHEN template::text = 'recojo_tienda' THEN 'recojo_tienda'::"ShippingDeliveryTemplate"
      ELSE 'personalizado'::"ShippingDeliveryTemplate"
    END
  );

ALTER TABLE public.shipping_delivery_types
  ALTER COLUMN template SET DEFAULT 'motorizado'::"ShippingDeliveryTemplate";

DROP TYPE IF EXISTS "ShippingDeliveryTemplate_old";
