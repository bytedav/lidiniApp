-- CreateTable
CREATE TABLE IF NOT EXISTS "chatbot_agent_configs" (
  "storeId" TEXT NOT NULL,
  "draftJson" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "publishedJson" JSONB,
  "publishedAt" TEXT,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT "chatbot_agent_configs_pkey" PRIMARY KEY ("storeId"),
  CONSTRAINT "chatbot_agent_configs_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
