-- Deduplicate existing chatbot_messages sharing (conversationId, externalMessageId) if any
DELETE FROM public.chatbot_messages a
USING public.chatbot_messages b
WHERE a."externalMessageId" IS NOT NULL
  AND a."conversationId" = b."conversationId"
  AND a."externalMessageId" = b."externalMessageId"
  AND (
    a."createdAt" > b."createdAt"
    OR (a."createdAt" = b."createdAt" AND a.id > b.id)
  );

-- Enforce uniqueness per conversation + externalMessageId for incoming webhook deduplication
CREATE UNIQUE INDEX IF NOT EXISTS "chatbot_messages_conversationId_externalMessageId_key"
  ON public.chatbot_messages ("conversationId", "externalMessageId");
