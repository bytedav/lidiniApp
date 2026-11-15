-- Add optional realPhone column to store real phone digits alongside full WhatsApp JID (@lid / @s.whatsapp.net)
ALTER TABLE public.chatbot_conversations
  ADD COLUMN IF NOT EXISTS "realPhone" TEXT;

CREATE INDEX IF NOT EXISTS "chatbot_conversations_storeId_realPhone_idx"
  ON public.chatbot_conversations ("storeId", "realPhone");

-- Backfill realPhone safely for existing conversations already storing @s.whatsapp.net or @c.us JIDs
UPDATE public.chatbot_conversations
SET "realPhone" = regexp_replace(split_part(split_part(split_part("customerPhone", '@', 1), ':', 1), '.', 1), '\D', '', 'g')
WHERE "realPhone" IS NULL
  AND ("customerPhone" LIKE '%@s.whatsapp.net' OR "customerPhone" LIKE '%@c.us');
