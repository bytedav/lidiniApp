-- Add excludedPhones to chatbot_configs so store owners can block bot auto-replies for specific phone numbers
ALTER TABLE "chatbot_configs"
  ADD COLUMN IF NOT EXISTS "excludedPhones" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
