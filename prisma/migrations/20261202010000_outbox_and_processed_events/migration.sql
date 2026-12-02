-- Fase 0 Microservicios: Transactional Outbox & Idempotent Event Consumers
CREATE TABLE IF NOT EXISTS "outbox_events" (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "aggregateType" TEXT NOT NULL,
  "aggregateId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "emitterModule" TEXT NOT NULL DEFAULT 'platform',
  "payload" JSONB NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "publishedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "outbox_events_publishedAt_createdAt_idx"
  ON "outbox_events"("publishedAt", "createdAt");
CREATE INDEX IF NOT EXISTS "outbox_events_aggregateType_aggregateId_idx"
  ON "outbox_events"("aggregateType", "aggregateId");
CREATE INDEX IF NOT EXISTS "outbox_events_eventType_createdAt_idx"
  ON "outbox_events"("eventType", "createdAt" DESC);

CREATE TABLE IF NOT EXISTS "processed_events" (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "eventId" TEXT NOT NULL,
  "consumerGroup" TEXT NOT NULL,
  "processedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "processed_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "processed_events_eventId_consumerGroup_key"
  ON "processed_events"("eventId", "consumerGroup");
CREATE INDEX IF NOT EXISTS "processed_events_processedAt_idx"
  ON "processed_events"("processedAt");
