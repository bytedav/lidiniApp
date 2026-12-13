import type express from 'express';
import { distributedPubSub } from '../core/distributedStore';
import { getCurrentOriginClientId } from '../core/requestContext';

const SSE_REALTIME_CHANNEL = 'lidini:sse:events';

export type ChatbotRealtimeEvent =
  | {
      type: 'message:created';
      storeId: string;
      conversationId: string;
      message: {
        id: string;
        conversationId: string;
        sender: 'client' | 'bot' | 'store';
        text: string;
        externalMessageId: string | null;
        deliveryStatus: 'sent' | 'delivered' | 'read' | 'failed';
        createdAt: string;
      };
      conversationPatch?: {
        channel?: 'whatsapp';
        customerPhone?: string;
        realPhone?: string | null;
        customerName?: string | null;
        mode?: 'IA' | 'PERSONAL';
        completed?: boolean;
        unreadCount?: number;
        leadTemperature?: 'frio' | 'tibio' | 'caliente' | null;
        autoResumeAt?: string | null;
        tagIds?: string[];
        isSale?: boolean;
        pauseReason?: 'manual' | 'handoff' | 'sale' | 'cell_reply' | 'history' | null;
        unsubscribed?: boolean;
        contactEmail?: string | null;
        contactCountry?: string | null;
        contactLanguage?: string | null;
        contactPermission?: boolean;
        lastMessageAt?: string;
        lastMessagePreview?: string;
      };
    }
  | {
      type: 'message:status';
      storeId: string;
      conversationId?: string;
      messageId?: string;
      externalMessageId?: string | null;
      deliveryStatus: 'sent' | 'delivered' | 'read' | 'failed';
    }
  | {
      type: 'conversation:updated';
      storeId: string;
      conversationId: string;
      patch: {
        channel?: 'whatsapp';
        customerPhone?: string;
        realPhone?: string | null;
        mode?: 'IA' | 'PERSONAL';
        completed?: boolean;
        unreadCount?: number;
        customerName?: string | null;
        leadTemperature?: 'frio' | 'tibio' | 'caliente' | null;
        autoResumeAt?: string | null;
        tagIds?: string[];
        isSale?: boolean;
        pauseReason?: 'manual' | 'handoff' | 'sale' | 'cell_reply' | 'history' | null;
        unsubscribed?: boolean;
        contactEmail?: string | null;
        contactCountry?: string | null;
        contactLanguage?: string | null;
        contactPermission?: boolean;
      };
    }
  | {
      type: 'config:updated';
      storeId: string;
      config: Record<string, any>;
    }
  | {
      type: 'tags:updated';
      storeId: string;
      tags: Array<{ id: string; storeId: string; name: string; color: string }>;
    }
  | {
      type: 'conversation:typing';
      storeId: string;
      conversationId: string;
      sender: 'bot';
      isTyping: boolean;
    }
  | {
      type: 'receipt:received';
      storeId: string;
      conversationId?: string | null;
      orderId?: string | null;
      orderNumber?: string | null;
      customerName?: string | null;
      customerPhone?: string | null;
      receivedAt: string;
    }
  | {
      type: 'store:invalidate';
      storeId: string;
      scopes: Array<
        | 'core'
        | 'catalog'
        | 'orders'
        | 'visits'
        | 'workspace'
        | 'balance'
        | 'settings'
        | 'shipping'
        | 'payment'
        | 'promotions'
        | 'contacts'
        | 'all'
      >;
      entityId?: string | null;
      originClientId?: string | null;
      emittedAt: string;
    }
  | {
      type: 'platform:invalidate';
      storeId?: string;
      scope: 'plans' | 'news' | 'announcements' | 'blog' | 'tutorials' | 'saas_config' | 'rubros';
      emittedAt: string;
    };

export type StoreInvalidateScope =
  | 'core'
  | 'catalog'
  | 'orders'
  | 'visits'
  | 'workspace'
  | 'balance'
  | 'settings'
  | 'shipping'
  | 'payment'
  | 'promotions'
  | 'contacts'
  | 'all';

type Subscriber = {
  res: express.Response;
  heartbeatTimer: ReturnType<typeof setInterval>;
};

const subscribersByStore = new Map<string, Set<Subscriber>>();
const ACTIVE_TYPING_TTL_MS = 45_000;
const activeTypingByStore = new Map<string, Map<string, number>>();

function pruneExpiredTypingForStore(storeId: string): Map<string, number> | null {
  const map = activeTypingByStore.get(storeId);
  if (!map || map.size === 0) return null;
  const now = Date.now();
  for (const [convId, exp] of map.entries()) {
    if (exp <= now) {
      map.delete(convId);
    }
  }
  if (map.size === 0) {
    activeTypingByStore.delete(storeId);
    return null;
  }
  return map;
}

export function getActiveTypingConversationIds(storeId: string): string[] {
  const map = pruneExpiredTypingForStore(storeId);
  return map ? Array.from(map.keys()) : [];
}

function updateActiveTypingFromEvent(event: ChatbotRealtimeEvent): void {
  if (event.type === 'conversation:typing') {
    if (event.isTyping) {
      let map = activeTypingByStore.get(event.storeId);
      if (!map) {
        map = new Map<string, number>();
        activeTypingByStore.set(event.storeId, map);
      }
      map.set(event.conversationId, Date.now() + ACTIVE_TYPING_TTL_MS);
    } else {
      const map = activeTypingByStore.get(event.storeId);
      if (map) {
        map.delete(event.conversationId);
        if (map.size === 0) activeTypingByStore.delete(event.storeId);
      }
    }
    return;
  }

  if (event.type === 'conversation:updated') {
    if (event.patch.completed === true || event.patch.mode === 'PERSONAL') {
      const map = activeTypingByStore.get(event.storeId);
      if (map) {
        map.delete(event.conversationId);
        if (map.size === 0) activeTypingByStore.delete(event.storeId);
      }
    }
    return;
  }

  if (event.type === 'config:updated') {
    if (event.config?.sellerActive === false || event.config?.channels?.whatsapp === false) {
      activeTypingByStore.delete(event.storeId);
    }
  }
}

export function subscribeStoreEvents(storeId: string, res: express.Response): () => void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, storeId })}\n\n`);

  const activeTypingIds = getActiveTypingConversationIds(storeId);
  for (const conversationId of activeTypingIds) {
    const typingEvent: ChatbotRealtimeEvent = {
      type: 'conversation:typing',
      storeId,
      conversationId,
      sender: 'bot',
      isTyping: true,
    };
    try {
      res.write(`event: conversation:typing\ndata: ${JSON.stringify(typingEvent)}\n\n`);
    } catch {
      /* socket closed */
    }
  }

  const heartbeatTimer = setInterval(() => {
    try {
      if (res.writableEnded || res.destroyed) return;
      res.write(': ping\n\n');
    } catch {
      /* handled by close */
    }
  }, 25000);
  heartbeatTimer.unref?.();

  const sub: Subscriber = { res, heartbeatTimer };
  let set = subscribersByStore.get(storeId);
  if (!set) {
    set = new Set<Subscriber>();
    subscribersByStore.set(storeId, set);
  }
  set.add(sub);

  return () => {
    clearInterval(heartbeatTimer);
    const current = subscribersByStore.get(storeId);
    if (current) {
      current.delete(sub);
      if (current.size === 0) {
        subscribersByStore.delete(storeId);
      }
    }
  };
}

function writeFrameToSubscribers(storeId: string, subs: Set<Subscriber>, payload: string): void {
  for (const sub of subs) {
    if (sub.res.writableEnded || sub.res.destroyed) {
      clearInterval(sub.heartbeatTimer);
      subs.delete(sub);
      continue;
    }
    try {
      sub.res.write(payload);
    } catch {
      clearInterval(sub.heartbeatTimer);
      subs.delete(sub);
    }
  }
  if (subs.size === 0) {
    subscribersByStore.delete(storeId);
  }
}

function deliverEventToLocalSubscribers(event: ChatbotRealtimeEvent): void {
  updateActiveTypingFromEvent(event);
  if (event.type === 'platform:invalidate') {
    const payload = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
    if (event.storeId) {
      const subs = subscribersByStore.get(event.storeId);
      if (subs && subs.size > 0) writeFrameToSubscribers(event.storeId, subs, payload);
      return;
    }
    for (const [sid, subs] of subscribersByStore.entries()) {
      if (subs.size > 0) writeFrameToSubscribers(sid, subs, payload);
    }
    return;
  }

  const storeId = event.storeId;
  if (!storeId) return;
  const subs = subscribersByStore.get(storeId);
  if (!subs || subs.size === 0) return;
  const payload = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
  writeFrameToSubscribers(storeId, subs, payload);
}

distributedPubSub.subscribe(SSE_REALTIME_CHANNEL, (event: ChatbotRealtimeEvent) => {
  if (!event || typeof event !== 'object') return;
  deliverEventToLocalSubscribers(event);
});

export function publishStoreEvent(event: ChatbotRealtimeEvent): void {
  void distributedPubSub.publish(SSE_REALTIME_CHANNEL, event);
}

export function publishStoreInvalidate(
  storeId: string | null | undefined,
  scopes: StoreInvalidateScope[],
  entityId?: string | null,
  originClientId?: string | null
): void {
  if (!storeId || scopes.length === 0) return;
  const resolvedOriginClientId = originClientId || getCurrentOriginClientId() || null;
  publishStoreEvent({
    type: 'store:invalidate',
    storeId,
    scopes,
    entityId: entityId ?? null,
    originClientId: resolvedOriginClientId,
    emittedAt: new Date().toISOString(),
  });
}

export function broadcastGlobalRealtimeEvent(
  scope: 'plans' | 'news' | 'announcements' | 'blog' | 'tutorials' | 'saas_config' | 'rubros',
  storeId?: string
): void {
  publishStoreEvent({
    type: 'platform:invalidate',
    ...(storeId ? { storeId } : {}),
    scope,
    emittedAt: new Date().toISOString(),
  });
}

export function hasActiveStoreSubscribers(storeId: string): boolean {
  const subs = subscribersByStore.get(storeId);
  return Boolean(subs && subs.size > 0);
}

export function disconnectStoreSubscribers(storeId: string): void {
  activeTypingByStore.delete(storeId);
  const subs = subscribersByStore.get(storeId);
  if (!subs) return;
  for (const sub of subs) {
    clearInterval(sub.heartbeatTimer);
    try {
      sub.res.end();
    } catch {
      /* socket already closed */
    }
  }
  subscribersByStore.delete(storeId);
}
