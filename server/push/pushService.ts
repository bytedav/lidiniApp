import type { PrismaClient } from '@prisma/client';
import * as webpushModule from 'web-push';
import { domainEventBus } from '../core';
import type { DomainEventMap } from '../core/types';

const webpush: typeof import('web-push') =
  ((webpushModule as unknown as { default?: typeof import('web-push') }).default) ??
  (webpushModule as unknown as typeof import('web-push'));

export interface VapidKeyBundle {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface PushNotificationPayload {
  type: 'order.created' | 'order.test' | 'receipt.received';
  title: string;
  body: string;
  icon: string;
  badge: string;
  tag: string;
  url: string;
  requireInteraction?: boolean;
  orderId?: string;
  orderNumber?: string | null;
  storeId: string;
  amount?: number;
  currency?: string;
  salesChannel?: string;
  customerName?: string | null;
  isTestOrder?: boolean;
  createdAt: string;
}

export interface WebPushSubscriptionInput {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface PushSendSummary {
  sent: number;
  failed: number;
  cleaned: number;
  totalSubscriptions: number;
}

let cachedVapidBundle: VapidKeyBundle | null = null;
let pendingVapidInit: Promise<VapidKeyBundle> | null = null;
let orderListenerRegistered = false;

function normalizeVapidSubject(raw?: string | null): string {
  const clean = String(raw || '').trim();
  if (clean) {
    if (clean.startsWith('mailto:') || clean.startsWith('https://') || clean.startsWith('http://')) {
      return clean;
    }
    if (clean.includes('@')) {
      return `mailto:${clean}`;
    }
  }
  const envPublic = String(process.env.PUBLIC_APP_URL || process.env.APP_URL || '').trim();
  if (envPublic.startsWith('https://') || envPublic.startsWith('http://')) {
    return envPublic;
  }
  return 'mailto:soporte@lidini.com';
}

export function resetPushVapidCacheForTests(): void {
  cachedVapidBundle = null;
  pendingVapidInit = null;
}

export async function getOrInitVapidKeys(prisma: PrismaClient): Promise<VapidKeyBundle> {
  const envPublic = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPrivate = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = normalizeVapidSubject(process.env.VAPID_SUBJECT);

  if (envPublic && envPrivate) {
    const bundle: VapidKeyBundle = {
      publicKey: envPublic,
      privateKey: envPrivate,
      subject,
    };
    webpush.setVapidDetails(bundle.subject, bundle.publicKey, bundle.privateKey);
    cachedVapidBundle = bundle;
    return bundle;
  }

  if (cachedVapidBundle) {
    webpush.setVapidDetails(cachedVapidBundle.subject, cachedVapidBundle.publicKey, cachedVapidBundle.privateKey);
    return cachedVapidBundle;
  }

  if (pendingVapidInit) {
    return pendingVapidInit;
  }

  pendingVapidInit = (async () => {
    try {
      const existing = await prisma.pushVapidConfig.findUnique({
        where: { id: 'default' },
      });
      if (existing?.publicKey && existing?.privateKey) {
        const bundle: VapidKeyBundle = {
          publicKey: existing.publicKey,
          privateKey: existing.privateKey,
          subject: normalizeVapidSubject(existing.subject || subject),
        };
        webpush.setVapidDetails(bundle.subject, bundle.publicKey, bundle.privateKey);
        cachedVapidBundle = bundle;
        return bundle;
      }

      const generated = webpush.generateVAPIDKeys();
      const created = await prisma.pushVapidConfig.upsert({
        where: { id: 'default' },
        create: {
          id: 'default',
          publicKey: generated.publicKey,
          privateKey: generated.privateKey,
          subject,
        },
        update: {},
      });

      const bundle: VapidKeyBundle = {
        publicKey: created?.publicKey || generated.publicKey,
        privateKey: created?.privateKey || generated.privateKey,
        subject: normalizeVapidSubject(created?.subject || subject),
      };
      webpush.setVapidDetails(bundle.subject, bundle.publicKey, bundle.privateKey);
      cachedVapidBundle = bundle;
      return bundle;
    } catch (err) {
      // Fallback en memoria si la BD no está disponible temporalmente
      const generated = webpush.generateVAPIDKeys();
      const bundle: VapidKeyBundle = {
        publicKey: generated.publicKey,
        privateKey: generated.privateKey,
        subject,
      };
      webpush.setVapidDetails(bundle.subject, bundle.publicKey, bundle.privateKey);
      cachedVapidBundle = bundle;
      console.warn('[PushService] No se pudo leer/persistir push_vapid_configs; usando claves VAPID en memoria:', (err as any)?.message || err);
      return bundle;
    } finally {
      pendingVapidInit = null;
    }
  })();

  return pendingVapidInit;
}

export function formatOrderAmountForPush(amount: number, currency: string = 'PEN'): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const code = String(currency || 'PEN').toUpperCase();
  const symbols: Record<string, string> = {
    PEN: 'S/',
    USD: '$',
    MXN: 'MX$',
    COP: 'COP ',
    CLP: 'CLP ',
    EUR: '€',
    ARS: 'ARS ',
  };
  const prefix = symbols[code] ?? `${code} `;
  return `${prefix} ${safeAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildOrderPushPayload(
  storeName: string | null | undefined,
  eventPayload: DomainEventMap['order.created']
): PushNotificationPayload {
  const orderRef = eventPayload.orderNumber
    ? `#${String(eventPayload.orderNumber).replace(/^#/, '')}`
    : `#${eventPayload.orderId.slice(0, 6)}`;
  const customer = String(eventPayload.customerName || '').trim() || 'Cliente nuevo';
  const channel = String(eventPayload.salesChannel || eventPayload.orderOrigin || 'Página web').trim();
  const formattedTotal = formatOrderAmountForPush(eventPayload.amount, eventPayload.currency);
  const itemsLabel =
    eventPayload.itemsCount > 0
      ? ` · ${eventPayload.itemsCount} ${eventPayload.itemsCount === 1 ? 'producto' : 'productos'}`
      : '';
  const storePrefix = storeName ? `${storeName} · ` : '';

  return {
    type: 'order.created',
    title: eventPayload.isTestOrder
      ? `[Prueba] Nuevo pedido ${orderRef}`
      : `Nuevo pedido ${orderRef}`,
    body: `${storePrefix}${customer} · ${formattedTotal} (${channel}${itemsLabel})`,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: `lidini-order-${eventPayload.orderId}`,
    url: `/dashboard/pedidos?orderId=${encodeURIComponent(eventPayload.orderId)}`,
    requireInteraction: true,
    orderId: eventPayload.orderId,
    orderNumber: eventPayload.orderNumber ?? null,
    storeId: eventPayload.storeId,
    amount: eventPayload.amount,
    currency: eventPayload.currency,
    salesChannel: eventPayload.salesChannel,
    customerName: eventPayload.customerName ?? null,
    isTestOrder: Boolean(eventPayload.isTestOrder),
    createdAt: eventPayload.createdAt || new Date().toISOString(),
  };
}

export async function upsertPushSubscription(
  prisma: PrismaClient,
  params: {
    storeId: string;
    userId: string | null;
    subscription: WebPushSubscriptionInput;
    userAgent?: string | null;
    deviceLabel?: string | null;
  }
) {
  const expirationBigInt =
    typeof params.subscription.expirationTime === 'number' &&
    Number.isFinite(params.subscription.expirationTime)
      ? BigInt(Math.trunc(params.subscription.expirationTime))
      : null;

  return prisma.pushSubscription.upsert({
    where: { endpoint: params.subscription.endpoint },
    create: {
      storeId: params.storeId,
      userId: params.userId,
      endpoint: params.subscription.endpoint,
      p256dh: params.subscription.keys.p256dh,
      auth: params.subscription.keys.auth,
      expirationTime: expirationBigInt,
      userAgent: params.userAgent ? params.userAgent.slice(0, 500) : null,
      deviceLabel: params.deviceLabel ? params.deviceLabel.slice(0, 120) : null,
      isActive: true,
      lastError: null,
    },
    update: {
      storeId: params.storeId,
      userId: params.userId,
      p256dh: params.subscription.keys.p256dh,
      auth: params.subscription.keys.auth,
      expirationTime: expirationBigInt,
      userAgent: params.userAgent ? params.userAgent.slice(0, 500) : undefined,
      deviceLabel: params.deviceLabel ? params.deviceLabel.slice(0, 120) : undefined,
      isActive: true,
      lastError: null,
    },
  });
}

export async function removePushSubscription(
  prisma: PrismaClient,
  params: {
    storeId: string;
    endpoint?: string;
    userId?: string | null;
  }
): Promise<number> {
  if (params.endpoint) {
    const res = await prisma.pushSubscription.deleteMany({
      where: {
        storeId: params.storeId,
        endpoint: params.endpoint,
      },
    });
    return res.count;
  }

  if (params.userId) {
    const res = await prisma.pushSubscription.deleteMany({
      where: {
        storeId: params.storeId,
        userId: params.userId,
      },
    });
    return res.count;
  }

  return 0;
}

export async function sendPushNotificationToStore(
  prisma: PrismaClient,
  storeId: string,
  payload: PushNotificationPayload,
  options?: { endpointFilter?: string }
): Promise<PushSendSummary> {
  const subscriptions = await prisma.pushSubscription.findMany({
    where: {
      storeId,
      isActive: true,
      ...(options?.endpointFilter ? { endpoint: options.endpointFilter } : {}),
    },
    select: {
      id: true,
      endpoint: true,
      p256dh: true,
      auth: true,
    },
  });

  if (!subscriptions.length) {
    return { sent: 0, failed: 0, cleaned: 0, totalSubscriptions: 0 };
  }

  await getOrInitVapidKeys(prisma);
  const serializedPayload = JSON.stringify(payload);

  let sent = 0;
  let failed = 0;
  let cleaned = 0;

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          serializedPayload,
          {
            TTL: 60 * 60 * 12,
            urgency: 'high',
          }
        );
        sent += 1;
        await prisma.pushSubscription
          .update({
            where: { id: sub.id },
            data: { lastSuccessAt: new Date(), lastError: null },
          })
          .catch(() => {});
      } catch (err: any) {
        const statusCode = Number(err?.statusCode || 0);
        if (statusCode === 404 || statusCode === 410) {
          cleaned += 1;
          await prisma.pushSubscription
            .deleteMany({ where: { id: sub.id } })
            .catch(() => {});
        } else {
          failed += 1;
          const message = String(err?.body || err?.message || 'Error enviando push').slice(0, 300);
          await prisma.pushSubscription
            .update({
              where: { id: sub.id },
              data: { lastError: message },
            })
            .catch(() => {});
          console.warn(`[PushService] Fallo enviando notificación a ${sub.id}:`, message);
        }
      }
    })
  );

  return {
    sent,
    failed,
    cleaned,
    totalSubscriptions: subscriptions.length,
  };
}

export async function dispatchOrderCreatedPush(
  prisma: PrismaClient,
  eventPayload: DomainEventMap['order.created']
): Promise<PushSendSummary> {
  if (!eventPayload?.storeId || !eventPayload?.orderId) {
    return { sent: 0, failed: 0, cleaned: 0, totalSubscriptions: 0 };
  }

  const store = await prisma.store
    .findUnique({
      where: { id: eventPayload.storeId },
      select: { businessName: true },
    })
    .catch(() => null);

  const pushPayload = buildOrderPushPayload(store?.businessName, eventPayload);
  return sendPushNotificationToStore(prisma, eventPayload.storeId, pushPayload);
}

export async function dispatchPaymentReceiptPush(
  prisma: PrismaClient,
  params: {
    storeId: string;
    orderId?: string | null;
    orderNumber?: string | null;
    customerName?: string | null;
    customerPhone?: string | null;
  }
): Promise<PushSendSummary> {
  if (!params?.storeId) {
    return { sent: 0, failed: 0, cleaned: 0, totalSubscriptions: 0 };
  }

  const payCfg = await prisma.storePaymentConfig
    .findUnique({
      where: { storeId: params.storeId },
      select: { notifyNewReceipts: true },
    })
    .catch(() => null);

  if (!payCfg?.notifyNewReceipts) {
    return { sent: 0, failed: 0, cleaned: 0, totalSubscriptions: 0 };
  }

  const store = await prisma.store
    .findUnique({
      where: { id: params.storeId },
      select: { businessName: true },
    })
    .catch(() => null);

  const orderRef = params.orderNumber
    ? `#${String(params.orderNumber).replace(/^#/, '')}`
    : params.orderId
      ? `#${params.orderId.slice(0, 6)}`
      : '';
  const customer =
    String(params.customerName || '').trim() ||
    String(params.customerPhone || '').trim() ||
    'Cliente';
  const storePrefix = store?.businessName ? `${store.businessName} · ` : '';

  const pushPayload: PushNotificationPayload = {
    type: 'receipt.received',
    title: orderRef ? `Comprobante recibido (${orderRef})` : 'Comprobante por validar',
    body: `${storePrefix}${customer} envió un comprobante para revisar en Pagos por validar.`,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: `lidini-receipt-${params.orderId || Date.now()}`,
    url: params.orderId
      ? `/dashboard/pedidos/pagos-por-validar?orderId=${encodeURIComponent(params.orderId)}`
      : '/dashboard/pedidos/pagos-por-validar',
    requireInteraction: true,
    orderId: params.orderId || undefined,
    orderNumber: params.orderNumber ?? null,
    storeId: params.storeId,
    customerName: params.customerName ?? null,
    createdAt: new Date().toISOString(),
  };

  return sendPushNotificationToStore(prisma, params.storeId, pushPayload);
}

export function registerOrderPushEventListener(prisma: PrismaClient): () => void {
  const unsubscribe = domainEventBus.subscribe(
    'order.created',
    async (payload) => {
      await dispatchOrderCreatedPush(prisma, payload);
    },
    'push_notifications_order_created'
  );
  orderListenerRegistered = true;
  return unsubscribe;
}

export function isOrderPushListenerRegistered(): boolean {
  return orderListenerRegistered;
}
