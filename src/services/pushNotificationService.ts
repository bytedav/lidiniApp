import { fetchWithAuthRetry } from './storeService';
import { pathFromState } from '../routing/dashboardRoutes';

export type BrowserPushPermission = 'default' | 'granted' | 'denied' | 'unsupported';

export interface PushStatusSnapshot {
  supported: boolean;
  permission: BrowserPushPermission;
  subscribed: boolean;
  endpoint: string | null;
  activeSubscriptionsCount: number;
}

const PUSH_DISABLED_OPT_OUT_KEY = 'lidini_push_disabled';
export const PUSH_STATE_CHANGED_EVENT = 'lidini:push-state-changed';

export function isPushNotificationSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

export function getBrowserNotificationPermission(): BrowserPushPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function isPushManuallyDisabled(): boolean {
  try {
    return localStorage.getItem(PUSH_DISABLED_OPT_OUT_KEY) === 'true';
  } catch {
    return false;
  }
}

function setPushManuallyDisabled(disabled: boolean): void {
  try {
    if (disabled) {
      localStorage.setItem(PUSH_DISABLED_OPT_OUT_KEY, 'true');
    } else {
      localStorage.removeItem(PUSH_DISABLED_OPT_OUT_KEY);
    }
  } catch {
    // ignore storage failures
  }
}

function emitPushStateChanged(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(PUSH_STATE_CHANGED_EVENT));
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Navegador web';
  const ua = navigator.userAgent || '';
  const platform = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
      ? 'iOS'
      : /Mac OS X/i.test(ua)
        ? 'macOS'
        : /Windows/i.test(ua)
          ? 'Windows'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Web';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : 'Navegador';
  return `${browser} · ${platform}`;
}

export async function getActiveServiceWorkerRegistration(
  timeoutMs: number = 4000
): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) return existing;
  } catch {
    // fallback below
  }

  if (!import.meta.env.PROD) {
    try {
      return await navigator.serviceWorker.register('/sw-push.js', { scope: '/' });
    } catch {
      // continue to ready race
    }
  }

  try {
    const reg = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), timeoutMs)),
    ]);
    return reg;
  } catch {
    return null;
  }
}

async function fetchVapidPublicKey(): Promise<string> {
  const res = await fetchWithAuthRetry('/api/push/vapid-public-key', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.publicKey) {
    throw new Error(data?.error || 'No se pudo obtener la clave pública de notificaciones.');
  }
  return String(data.publicKey);
}

async function persistSubscriptionOnServer(
  storeId: string,
  sub: PushSubscription
): Promise<{ activeSubscriptionsCount: number }> {
  const json = sub.toJSON();
  if (!json?.endpoint || !json?.keys?.p256dh || !json?.keys?.auth) {
    throw new Error('La suscripción del navegador no devolvió claves válidas.');
  }
  const res = await fetchWithAuthRetry('/api/push/subscribe', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      storeId,
      deviceLabel: detectDeviceLabel(),
      subscription: {
        endpoint: json.endpoint,
        expirationTime: json.expirationTime ?? null,
        keys: {
          p256dh: json.keys.p256dh,
          auth: json.keys.auth,
        },
      },
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    throw new Error(data?.error || 'No se pudo registrar este dispositivo para notificaciones.');
  }
  return {
    activeSubscriptionsCount: Number(data.activeSubscriptionsCount || 0),
  };
}

export async function getPushStatusSnapshot(storeId?: string): Promise<PushStatusSnapshot> {
  const permission = getBrowserNotificationPermission();
  const supported = isPushNotificationSupported();
  if (!supported) {
    return {
      supported: false,
      permission,
      subscribed: false,
      endpoint: null,
      activeSubscriptionsCount: 0,
    };
  }

  try {
    const reg = await getActiveServiceWorkerRegistration(2500);
    const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
    const endpoint = sub?.endpoint || null;

    let activeSubscriptionsCount = 0;
    let endpointSubscribed = Boolean(sub) && !isPushManuallyDisabled();

    if (storeId) {
      const qs = new URLSearchParams({ storeId });
      if (endpoint) qs.set('endpoint', endpoint);
      const res = await fetchWithAuthRetry(`/api/push/status?${qs.toString()}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      }).catch(() => null);
      if (res && res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.success) {
          activeSubscriptionsCount = Number(data.activeSubscriptionsCount || 0);
          if (endpoint) {
            endpointSubscribed = Boolean(data.endpointSubscribed);
          }
        }
      }
    }

    return {
      supported: true,
      permission,
      subscribed: permission === 'granted' && endpointSubscribed,
      endpoint,
      activeSubscriptionsCount,
    };
  } catch {
    return {
      supported: true,
      permission,
      subscribed: false,
      endpoint: null,
      activeSubscriptionsCount: 0,
    };
  }
}

export async function enableStorePushNotifications(
  storeId: string
): Promise<PushStatusSnapshot> {
  if (!isPushNotificationSupported()) {
    throw new Error('Este navegador no soporta notificaciones push con Service Worker.');
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    emitPushStateChanged();
    return {
      supported: true,
      permission,
      subscribed: false,
      endpoint: null,
      activeSubscriptionsCount: 0,
    };
  }

  setPushManuallyDisabled(false);

  const reg = await getActiveServiceWorkerRegistration(5000);
  if (!reg) {
    throw new Error('No se encontró un Service Worker activo en este navegador.');
  }

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const publicKey = await fetchVapidPublicKey();
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
    });
  }

  const saved = await persistSubscriptionOnServer(storeId, sub);
  emitPushStateChanged();

  return {
    supported: true,
    permission: 'granted',
    subscribed: true,
    endpoint: sub.endpoint,
    activeSubscriptionsCount: saved.activeSubscriptionsCount,
  };
}

export async function disableStorePushNotifications(storeId?: string): Promise<void> {
  setPushManuallyDisabled(true);

  if (isPushNotificationSupported()) {
    try {
      const reg = await getActiveServiceWorkerRegistration(2500);
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      const endpoint = sub?.endpoint;

      if (storeId && endpoint) {
        await fetchWithAuthRetry('/api/push/subscribe', {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ storeId, endpoint }),
        }).catch(() => {});
      }

      if (sub) {
        await sub.unsubscribe().catch(() => {});
      }
    } catch {
      // ignore unsubscribe cleanup failures
    }
  }

  emitPushStateChanged();
}

export async function syncExistingPushSubscription(storeId: string): Promise<void> {
  if (!storeId || !isPushNotificationSupported()) return;
  if (Notification.permission !== 'granted' || isPushManuallyDisabled()) return;

  try {
    const reg = await getActiveServiceWorkerRegistration(4000);
    if (!reg) return;

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const publicKey = await fetchVapidPublicKey();
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });
    }
    await persistSubscriptionOnServer(storeId, sub);
    emitPushStateChanged();
  } catch {
    // Silent background sync: do not disturb dashboard loading
  }
}

export async function sendTestPushNotification(
  storeId: string,
  onlyCurrentDevice: boolean = false
): Promise<{ sent: number; failed: number; cleaned: number; totalSubscriptions: number }> {
  let endpoint: string | undefined;
  if (onlyCurrentDevice && isPushNotificationSupported()) {
    const reg = await getActiveServiceWorkerRegistration(2000);
    const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
    endpoint = sub?.endpoint || undefined;
  }

  const res = await fetchWithAuthRetry('/api/push/test', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      storeId,
      ...(endpoint ? { endpoint } : {}),
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    throw new Error(data?.error || 'No se pudo enviar la notificación de prueba.');
  }
  return {
    sent: Number(data.sent || 0),
    failed: Number(data.failed || 0),
    cleaned: Number(data.cleaned || 0),
    totalSubscriptions: Number(data.totalSubscriptions || 0),
  };
}

export async function showOrderNotificationViaSW(params: {
  title: string;
  body: string;
  tag?: string;
  orderId?: string | null;
  url?: string;
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const targetUrl = params.url || pathFromState({ tab: 'inicio', subtab: 'pedidos' });
  const tag = params.tag || (params.orderId ? `lidini-order-${params.orderId}` : 'lidini-pending-orders');

  try {
    const reg = await getActiveServiceWorkerRegistration(1500);
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(params.title, {
        body: params.body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag,
        data: {
          url: targetUrl,
          orderId: params.orderId || null,
          type: 'order.created',
        },
      });
      return true;
    }
  } catch {
    // fallback below
  }

  try {
    new Notification(params.title, {
      body: params.body,
      icon: '/pwa-192x192.png',
      tag,
    });
    return true;
  } catch {
    return false;
  }
}
