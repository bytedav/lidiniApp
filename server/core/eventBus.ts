import crypto from 'node:crypto';
import { distributedPubSub, INSTANCE_ID } from './distributedStore';
import { getCurrentOriginClientId, runWithRequestContext } from './requestContext';
import type {
  DomainEventEmitResult,
  DomainEventEnvelope,
  DomainEventHandler,
  DomainEventMap,
  DomainEventName,
  IDomainEventBus,
} from './types';

const DOMAIN_EVENTS_CHANNEL = 'lidini:domain:events';

interface RegisteredSubscriber<K extends DomainEventName = DomainEventName> {
  id: string;
  eventName: K;
  handler: DomainEventHandler<K>;
}

export interface EventBusMetricsSnapshot {
  totalEmitted: number;
  totalDelivered: number;
  totalFailed: number;
  subscribersByEvent: Record<string, number>;
  recentErrors: Array<{
    eventId: string;
    eventName: DomainEventName;
    subscriberId: string;
    message: string;
    occurredAt: string;
  }>;
}

const MAX_RECENT_ERRORS = 50;

/**
 * Bus de eventos de dominio tipado y desacoplado.
 * Regla de resiliencia: el fallo síncrono o asíncrono de un suscriptor
 * NUNCA interrumpe al emisor ni al resto de suscriptores.
 */
export class TypedDomainEventBus implements IDomainEventBus {
  private subscribers = new Map<DomainEventName, RegisteredSubscriber<any>[]>();
  private totalEmitted = 0;
  private totalDelivered = 0;
  private totalFailed = 0;
  private recentErrors: EventBusMetricsSnapshot['recentErrors'] = [];

  subscribe<K extends DomainEventName>(
    eventName: K,
    handler: DomainEventHandler<K>,
    subscriberId?: string
  ): () => void {
    const list = this.subscribers.get(eventName) || [];
    const resolvedId = subscriberId?.trim() || `sub_${eventName}_${list.length + 1}_${crypto.randomUUID().slice(0, 6)}`;

    // Evita registrar dos veces el mismo subscriberId explícito sobre el mismo evento
    const existingIdx = subscriberId
      ? list.findIndex((item) => item.id === resolvedId)
      : -1;

    const entry: RegisteredSubscriber<K> = {
      id: resolvedId,
      eventName,
      handler,
    };

    if (existingIdx >= 0) {
      list[existingIdx] = entry;
    } else {
      list.push(entry);
    }

    this.subscribers.set(eventName, list);

    return () => {
      const current = this.subscribers.get(eventName);
      if (!current) return;
      const next = current.filter((item) => item.id !== resolvedId);
      if (next.length === 0) {
        this.subscribers.delete(eventName);
      } else {
        this.subscribers.set(eventName, next);
      }
    };
  }

  async emit<K extends DomainEventName>(
    eventName: K,
    payload: DomainEventMap[K],
    emitterModule?: string
  ): Promise<DomainEventEmitResult> {
    const eventId = crypto.randomUUID();
    const emittedAt = new Date().toISOString();
    const list = [...(this.subscribers.get(eventName) || [])];

    this.totalEmitted += 1;

    if (list.length === 0) {
      return {
        eventId,
        eventName,
        delivered: 0,
        failed: 0,
        errors: [],
      };
    }

    const envelope: DomainEventEnvelope<K> = {
      eventId,
      eventName,
      emittedAt,
      emitterModule,
      originInstanceId: INSTANCE_ID,
      originClientId: getCurrentOriginClientId(),
      isRemote: false,
      payload,
    };

    const errors: Array<{ subscriberId: string; message: string }> = [];
    let delivered = 0;
    let failed = 0;

    await Promise.all(
      list.map(async (sub) => {
        try {
          await Promise.resolve(sub.handler(payload, envelope));
          delivered += 1;
          this.totalDelivered += 1;
        } catch (err: any) {
          failed += 1;
          this.totalFailed += 1;
          const message = String(err?.message || err || 'Error desconocido en suscriptor');
          errors.push({ subscriberId: sub.id, message });
          this.recentErrors.unshift({
            eventId,
            eventName,
            subscriberId: sub.id,
            message,
            occurredAt: new Date().toISOString(),
          });
          if (this.recentErrors.length > MAX_RECENT_ERRORS) {
            this.recentErrors.length = MAX_RECENT_ERRORS;
          }
          console.error(
            `[DomainEventBus] Fallo aislado en suscriptor "${sub.id}" al procesar "${eventName}" (emitter=${emitterModule || 'unknown'}):`,
            message
          );
        }
      })
    );

    if (distributedPubSub.isRedisEnabled()) {
      void distributedPubSub.publish(DOMAIN_EVENTS_CHANNEL, envelope);
    }

    return {
      eventId,
      eventName,
      delivered,
      failed,
      errors,
    };
  }

  async emitRemote<K extends DomainEventName>(
    envelope: DomainEventEnvelope<K>
  ): Promise<void> {
    if (envelope.originInstanceId && envelope.originInstanceId === INSTANCE_ID) {
      return;
    }
    const remoteEnvelope: DomainEventEnvelope<K> = {
      ...envelope,
      isRemote: true,
    };
    const list = [...(this.subscribers.get(remoteEnvelope.eventName) || [])];
    if (list.length === 0) return;
    await runWithRequestContext(
      { originClientId: remoteEnvelope.originClientId ?? null },
      async () => {
        await Promise.all(
          list.map(async (sub) => {
            try {
              await Promise.resolve(sub.handler(remoteEnvelope.payload, remoteEnvelope));
              this.totalDelivered += 1;
            } catch (err: any) {
              this.totalFailed += 1;
              console.error(
                `[DomainEventBus] Fallo aislado remoto en suscriptor "${sub.id}" al procesar "${remoteEnvelope.eventName}":`,
                err?.message || err
              );
            }
          })
        );
      }
    );
  }

  listSubscriberIds(eventName?: DomainEventName): string[] {
    if (eventName) {
      return (this.subscribers.get(eventName) || []).map((s) => s.id);
    }
    const all: string[] = [];
    for (const list of this.subscribers.values()) {
      for (const s of list) all.push(`${s.eventName}:${s.id}`);
    }
    return all;
  }

  getMetrics(): EventBusMetricsSnapshot {
    const subscribersByEvent: Record<string, number> = {};
    for (const [eventName, list] of this.subscribers.entries()) {
      subscribersByEvent[eventName] = list.length;
    }
    return {
      totalEmitted: this.totalEmitted,
      totalDelivered: this.totalDelivered,
      totalFailed: this.totalFailed,
      subscribersByEvent,
      recentErrors: [...this.recentErrors],
    };
  }

  clearAllSubscribers(): void {
    this.subscribers.clear();
  }
}

export const domainEventBus = new TypedDomainEventBus();

if (distributedPubSub.isRedisEnabled()) {
  distributedPubSub.subscribe(DOMAIN_EVENTS_CHANNEL, (envelope: DomainEventEnvelope<any>) => {
    if (!envelope?.eventName) return;
    void domainEventBus.emitRemote(envelope);
  });
}
