-- Migration: 20261214000000_drop_meta_ads_attribution
-- Description: Remove Meta Ads / ad attribution columns (adSource, adTitle) from chatbot_conversations.

ALTER TABLE public.chatbot_conversations
  DROP COLUMN IF EXISTS "adSource",
  DROP COLUMN IF EXISTS "adTitle";
