-- Drop unused showCommentsModule column from chatbot_configs
ALTER TABLE public.chatbot_configs
  DROP COLUMN IF EXISTS "showCommentsModule";
