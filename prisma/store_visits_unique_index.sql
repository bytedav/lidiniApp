-- Índice único parcial requerido para deduplicación atómica de visitas por sesión
CREATE UNIQUE INDEX IF NOT EXISTS "store_visits_storeId_sessionKey_key"
  ON "public"."store_visits" ("storeId", "sessionKey")
  WHERE "sessionKey" IS NOT NULL;
