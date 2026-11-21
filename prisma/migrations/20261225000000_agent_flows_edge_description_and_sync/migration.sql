-- Idempotent migration: add missing relational fields for AgentFlowEdge & ChatbotAgentConfig
ALTER TABLE "chatbot_agent_configs"
  ADD COLUMN IF NOT EXISTS "textRulesOverride" TEXT;

ALTER TABLE "agent_flow_edges"
  ADD COLUMN IF NOT EXISTS "description" TEXT NOT NULL DEFAULT '';

ALTER TABLE "agent_flow_edges"
  ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;
