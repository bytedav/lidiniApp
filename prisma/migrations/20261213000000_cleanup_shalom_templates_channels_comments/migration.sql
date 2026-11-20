-- Migration: Remove Shalom integration/enums, ChatbotTemplate table, and non-WhatsApp channels

-- 1. Drop Shalom & ChatbotTemplate tables
DROP TABLE IF EXISTS "store_shipping_integrations";
DROP TABLE IF EXISTS "chatbot_templates";

-- 2. Remove legacy Shalom tracking campaigns
DELETE FROM "campaigns" WHERE "triggerKey" = 'shalom_tracking';

-- 3. Remove non-WhatsApp channel configs and normalize any historical channel rows to whatsapp
DELETE FROM "chatbot_channel_configs" WHERE "channel"::text <> 'whatsapp';

UPDATE "chatbot_conversations"
SET "channel" = 'whatsapp'
WHERE "channel"::text <> 'whatsapp';

UPDATE "store_customers"
SET "channel" = 'whatsapp'
WHERE "channel"::text <> 'whatsapp';

-- 4. Convert any legacy shalom delivery types to personalizado
UPDATE "shipping_delivery_types"
SET
  "template" = 'personalizado',
  "customName" = COALESCE(NULLIF("customName", ''), 'Courier')
WHERE "template"::text = 'shalom';

-- 5. Recreate ChatbotChannel enum with only 'whatsapp'
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ChatbotChannel') THEN
    CREATE TYPE "ChatbotChannel_new" AS ENUM ('whatsapp');

    ALTER TABLE "chatbot_conversations" ALTER COLUMN "channel" DROP DEFAULT;
    ALTER TABLE "chatbot_conversations"
      ALTER COLUMN "channel" TYPE "ChatbotChannel_new"
      USING ("channel"::text::"ChatbotChannel_new");
    ALTER TABLE "chatbot_conversations" ALTER COLUMN "channel" SET DEFAULT 'whatsapp'::"ChatbotChannel_new";

    ALTER TABLE "store_customers" ALTER COLUMN "channel" DROP DEFAULT;
    ALTER TABLE "store_customers"
      ALTER COLUMN "channel" TYPE "ChatbotChannel_new"
      USING ("channel"::text::"ChatbotChannel_new");
    ALTER TABLE "store_customers" ALTER COLUMN "channel" SET DEFAULT 'whatsapp'::"ChatbotChannel_new";

    ALTER TABLE "chatbot_channel_configs"
      ALTER COLUMN "channel" TYPE "ChatbotChannel_new"
      USING ("channel"::text::"ChatbotChannel_new");

    DROP TYPE "ChatbotChannel";
    ALTER TYPE "ChatbotChannel_new" RENAME TO "ChatbotChannel";
  END IF;
END $$;

-- 6. Recreate ShippingDeliveryTemplate enum without 'shalom'
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ShippingDeliveryTemplate') THEN
    CREATE TYPE "ShippingDeliveryTemplate_new" AS ENUM ('motorizado', 'olva', 'recojo_tienda', 'personalizado');

    ALTER TABLE "shipping_delivery_types" ALTER COLUMN "template" DROP DEFAULT;
    ALTER TABLE "shipping_delivery_types"
      ALTER COLUMN "template" TYPE "ShippingDeliveryTemplate_new"
      USING ("template"::text::"ShippingDeliveryTemplate_new");
    ALTER TABLE "shipping_delivery_types" ALTER COLUMN "template" SET DEFAULT 'personalizado'::"ShippingDeliveryTemplate_new";

    DROP TYPE "ShippingDeliveryTemplate";
    ALTER TYPE "ShippingDeliveryTemplate_new" RENAME TO "ShippingDeliveryTemplate";
  END IF;
END $$;
