-- ROLLBACK REVERSIBLE para 20261214000000_normalize_whatsapp_only_and_drop_shalom

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'ChatbotChannel' AND e.enumlabel = 'instagram'
  ) THEN
    CREATE TYPE "ChatbotChannel_old" AS ENUM ('whatsapp', 'instagram', 'messenger', 'tiktok', 'telegram', 'webchat');

    ALTER TABLE public.chatbot_conversations ALTER COLUMN channel DROP DEFAULT;
    ALTER TABLE public.chatbot_conversations
      ALTER COLUMN channel TYPE "ChatbotChannel_old" USING (channel::text::"ChatbotChannel_old");
    ALTER TABLE public.chatbot_conversations ALTER COLUMN channel SET DEFAULT 'whatsapp'::"ChatbotChannel_old";

    ALTER TABLE public.store_customers ALTER COLUMN channel DROP DEFAULT;
    ALTER TABLE public.store_customers
      ALTER COLUMN channel TYPE "ChatbotChannel_old" USING (channel::text::"ChatbotChannel_old");
    ALTER TABLE public.store_customers ALTER COLUMN channel SET DEFAULT 'whatsapp'::"ChatbotChannel_old";

    ALTER TABLE public.chatbot_channel_configs
      ALTER COLUMN channel TYPE "ChatbotChannel_old" USING (channel::text::"ChatbotChannel_old");

    DROP TYPE "ChatbotChannel";
    ALTER TYPE "ChatbotChannel_old" RENAME TO "ChatbotChannel";
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'ShippingDeliveryTemplate' AND e.enumlabel = 'shalom'
  ) THEN
    CREATE TYPE "ShippingDeliveryTemplate_old" AS ENUM ('motorizado', 'shalom', 'olva', 'recojo_tienda', 'personalizado');
    ALTER TABLE public.shipping_delivery_types ALTER COLUMN template DROP DEFAULT;
    ALTER TABLE public.shipping_delivery_types
      ALTER COLUMN template TYPE "ShippingDeliveryTemplate_old" USING (template::text::"ShippingDeliveryTemplate_old");
    ALTER TABLE public.shipping_delivery_types ALTER COLUMN template SET DEFAULT 'motorizado'::"ShippingDeliveryTemplate_old";
    DROP TYPE "ShippingDeliveryTemplate";
    ALTER TYPE "ShippingDeliveryTemplate_old" RENAME TO "ShippingDeliveryTemplate";
  END IF;
END $$;

DO $$
BEGIN
  IF to_regclass('archivo_20261120.chatbot_channel_configs_non_wa') IS NOT NULL THEN
    INSERT INTO public.chatbot_channel_configs (id, "storeId", channel, "isEnabled", "createdAt", "updatedAt")
    SELECT id, "storeId", channel::"ChatbotChannel", "isEnabled", "createdAt", "updatedAt"
    FROM archivo_20261120.chatbot_channel_configs_non_wa
    ON CONFLICT (id) DO NOTHING;
  END IF;

  IF to_regclass('archivo_20261120.chatbot_conversations_channel_backup') IS NOT NULL THEN
    UPDATE public.chatbot_conversations cv
    SET channel = b.channel::"ChatbotChannel"
    FROM archivo_20261120.chatbot_conversations_channel_backup b
    WHERE b.id = cv.id;
  END IF;

  IF to_regclass('archivo_20261120.store_customers_channel_backup') IS NOT NULL THEN
    UPDATE public.store_customers c
    SET channel = b.channel::"ChatbotChannel"
    FROM archivo_20261120.store_customers_channel_backup b
    WHERE b.id = c.id;
  END IF;

  IF to_regclass('archivo_20261120.campaigns_shalom_tracking') IS NOT NULL THEN
    INSERT INTO public.campaigns
    SELECT * FROM archivo_20261120.campaigns_shalom_tracking
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;
