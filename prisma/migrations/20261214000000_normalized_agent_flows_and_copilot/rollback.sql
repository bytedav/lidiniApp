-- Rollback para 20261214000000_normalized_agent_flows_and_copilot
DROP TABLE IF EXISTS public.agent_copilot_messages;
DROP TABLE IF EXISTS public.agent_copilot_sessions;
DROP TABLE IF EXISTS public.agent_checkout_variation_deliveries;
DROP TABLE IF EXISTS public.agent_checkout_variations;
DROP TABLE IF EXISTS public.agent_flow_media_items;
DROP TABLE IF EXISTS public.agent_flow_auto_rules;
DROP TABLE IF EXISTS public.agent_flow_data_slots;
DROP TABLE IF EXISTS public.agent_flow_edges;
DROP TABLE IF EXISTS public.agent_flow_nodes;

ALTER TABLE public.chatbot_agent_configs
  DROP COLUMN IF EXISTS "copilotAutoApplyExpiresAt",
  DROP COLUMN IF EXISTS "copilotAutoApply",
  DROP COLUMN IF EXISTS "canvasMode";
