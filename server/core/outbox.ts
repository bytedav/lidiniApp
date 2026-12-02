import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { acquireDistributedLock } from './distributedStore';
import { domainEventBus } from './eventBus';
import type { DomainEventMap, DomainEventName } from './types';

export interface EnqueueOutboxInput<K extends DomainEventName = DomainEventName> {
  aggregateType: string;
  aggregateId: string;
  eventType: K;
  payload: DomainEventMap[K];
  emitterModule?: string;
}

function hasOutboxDelegate(client: any): boolean {
  return Boolean(
    process.env.DATABASE_URL &&
      client?.outboxEvent &&
      typeof client.outboxEvent.create === 'function'
  );
}

function hasProcessedEventDelegate(client: any): boolean {
  return Boolean(
    process.env.DATABASE_URL &&
      client?.processedEvent &&
      typeof client.processedEvent.create === 'function'
  );
}

/**
 * Registra un evento en la tabla `outbox_events` dentro de la misma transacción
 * Prisma (`tx`) o contra `prisma` directamente. Si no hay BD configurada, emite en
 * memoria mediante `domainEventBus`.
 */
export async function enqueueOutboxEvent<K extends DomainEventName>(
  txOrPrisma: any,
  input: EnqueueOutboxInput<K>
): Promise<{ id: string; persisted: boolean }> {
  const id = crypto.randomUUID();
  if (!hasOutboxDelegate(txOrPrisma)) {
    void domainEventBus.emit(input.eventType, input.payload, input.emitterModule || 'outbox-fallback');
    return { id, persisted: false };
  }

  try {
    const created = await txOrPrisma.outboxEvent.create({
      data: {
        id,
        aggregateType: input.aggregateType,
        aggregateId: input.aggregateId,
        eventType: input.eventType,
        emitterModule: input.emitterModule || 'platform',
        payload: input.payload as any,
      },
      select: { id: true },
    });
    return { id: String(created.id), persisted: true };
  } catch (err: any) {
    console.warn(
      `[Outbox] No se pudo persistir evento ${input.eventType}, degradando a emit directo:`,
      err?.message || err
    );
    void domainEventBus.emit(input.eventType, input.payload, input.emitterModule || 'outbox-fallback');
    return { id, persisted: false };
  }
}

/**
 * Garantiza procesamiento idempotente (at-most-once lógico) para consumidores
 * distribuidos. Retorna `true` si es la primera vez que se procesa `(eventId, consumerGroup)`.
 */
export async function markEventProcessedOnce(
  prisma: PrismaClient,
  params: { eventId: string; consumerGroup: string }
): Promise<boolean> {
  if (!hasProcessedEventDelegate(prisma)) {
    return true;
  }
  try {
    await (prisma as any).processedEvent.create({
      data: {
        eventId: params.eventId,
        consumerGroup: params.consumerGroup,
      },
    });
    return true;
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return false;
    }
    return true;
  }
}

/**
 * Publica lotes pendientes de `outbox_events` hacia `domainEventBus` (que a su vez
 * replica por Redis Pub/Sub entre instancias).
 */
export async function flushPendingOutboxEvents(
  prisma: PrismaClient,
  batchSize = 50
): Promise<{ scanned: number; published: number; failed: number }> {
  if (!hasOutboxDelegate(prisma)) {
    return { scanned: 0, published: 0, failed: 0 };
  }

  let rows: any[] = [];
  try {
    rows = await (prisma as any).outboxEvent.findMany({
      where: {
        publishedAt: null,
        attempts: { lt: 10 },
      },
      orderBy: { createdAt: 'asc' },
      take: batchSize,
    });
  } catch {
    return { scanned: 0, published: 0, failed: 0 };
  }

  let published = 0;
  let failed = 0;

  for (const row of rows) {
    try {
      await domainEventBus.emit(
        row.eventType as DomainEventName,
        row.payload as any,
        row.emitterModule || 'outbox-relay'
      );
      await (prisma as any).outboxEvent.update({
        where: { id: row.id },
        data: {
          publishedAt: new Date(),
          attempts: Number(row.attempts || 0) + 1,
          lastError: null,
        },
      });
      published += 1;
    } catch (err: any) {
      failed += 1;
      await (prisma as any).outboxEvent
        .update({
          where: { id: row.id },
          data: {
            attempts: Number(row.attempts || 0) + 1,
            lastError: String(err?.message || err).slice(0, 500),
          },
        })
        .catch(() => {});
    }
  }

  return { scanned: rows.length, published, failed };
}

export function startOutboxRelay(
  prisma: PrismaClient,
  intervalMs = 5_000
): () => void {
  let stopped = false;
  const tick = async () => {
    if (stopped || !process.env.DATABASE_URL) return;
    const lock = await acquireDistributedLock('lock:outbox-relay', Math.max(4000, intervalMs - 500));
    if (!lock.acquired) return;
    try {
      await flushPendingOutboxEvents(prisma, 50);
    } finally {
      await lock.release();
    }
  };

  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref?.();

  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
