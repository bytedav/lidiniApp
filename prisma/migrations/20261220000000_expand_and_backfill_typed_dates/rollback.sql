-- Rollback Ítem 7 (Fase Expandir): eliminar columnas temporales *_ts y *_d
ALTER TABLE public.balance_transactions DROP COLUMN IF EXISTS "approvedAt_ts";
ALTER TABLE public.subscriptions DROP COLUMN IF EXISTS "planExpiryDate_ts";
ALTER TABLE public.stores DROP COLUMN IF EXISTS "lastPublishedAt_ts";
ALTER TABLE public.store_payment_configs DROP COLUMN IF EXISTS "mercadoPagoConnectedAt_ts";
ALTER TABLE public.chatbot_agent_configs DROP COLUMN IF EXISTS "publishedAt_ts";
ALTER TABLE public.promotions
  DROP COLUMN IF EXISTS "startDate_d",
  DROP COLUMN IF EXISTS "endDate_d";
