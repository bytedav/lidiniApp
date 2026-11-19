/* eslint-disable no-restricted-globals */
// Lidini Service Worker Push Handler
// Cargado tanto por Workbox (/sw.js vía importScripts) en producción
// como registrado directamente en /sw-push.js desde main.tsx en desarrollo.

self.addEventListener('install', function () {
  if (typeof self.skipWaiting === 'function') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', function (event) {
  if (self.clients && typeof self.clients.claim === 'function') {
    event.waitUntil(self.clients.claim());
  }
});

self.addEventListener('push', function (event) {
  let payload = {};
  if (event && event.data) {
    try {
      payload = event.data.json();
    } catch (_err) {
      try {
        payload = { body: event.data.text() };
      } catch (_err2) {
        payload = {};
      }
    }
  }

  const title = payload.title || 'Nuevo pedido pendiente en Lidini';
  const body =
    payload.body ||
    'Tienes un nuevo pedido esperando confirmación en tu panel de Lidini.';
  const targetUrl = payload.url || '/?tab=inicio&subtab=pedidos';
  const tag =
    payload.tag ||
    (payload.orderId ? 'lidini-order-' + payload.orderId : 'lidini-order-alert');

  const notificationOptions = {
    body: body,
    icon: payload.icon || '/pwa-192x192.png',
    badge: payload.badge || '/pwa-192x192.png',
    tag: tag,
    renotify: true,
    requireInteraction: payload.requireInteraction !== false,
    vibrate: [200, 100, 200],
    timestamp: payload.createdAt ? Date.parse(payload.createdAt) || Date.now() : Date.now(),
    data: {
      url: targetUrl,
      type: payload.type || 'order.created',
      orderId: payload.orderId || null,
      orderNumber: payload.orderNumber || null,
      storeId: payload.storeId || null,
      amount: payload.amount ?? null,
      currency: payload.currency || 'PEN',
      salesChannel: payload.salesChannel || null,
      customerName: payload.customerName || null,
    },
  };

  const notifyClientsAndShow = Promise.all([
    self.registration.showNotification(title, notificationOptions),
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(function (clientList) {
        clientList.forEach(function (client) {
          try {
            client.postMessage({
              type: 'LIDINI_PUSH_RECEIVED',
              payload: notificationOptions.data,
            });
          } catch (_e) {}
        });
      })
      .catch(function () {}),
  ]);

  if (event && typeof event.waitUntil === 'function') {
    event.waitUntil(notifyClientsAndShow);
  }
});

self.addEventListener('notificationclick', function (event) {
  if (event && event.notification) {
    event.notification.close();
  }

  const data = (event && event.notification && event.notification.data) || {};
  const rawUrl = data.url || '/?tab=inicio&subtab=pedidos';
  const targetUrl = new URL(rawUrl, self.location.origin).href;

  const focusOrOpen = self.clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then(function (clientList) {
      for (let i = 0; i < clientList.length; i += 1) {
        const client = clientList[i];
        if (
          client &&
          client.url &&
          client.url.indexOf(self.location.origin) === 0 &&
          'focus' in client
        ) {
          try {
            client.postMessage({
              type: 'LIDINI_PUSH_NOTIFICATION_CLICK',
              payload: data,
            });
          } catch (_e) {}
          return client.focus();
        }
      }
      if (self.clients && typeof self.clients.openWindow === 'function') {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    });

  if (event && typeof event.waitUntil === 'function') {
    event.waitUntil(focusOrOpen);
  }
});

self.addEventListener('pushsubscriptionchange', function (event) {
  const broadcast = self.clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then(function (clientList) {
      clientList.forEach(function (client) {
        try {
          client.postMessage({
            type: 'LIDINI_PUSH_SUBSCRIPTION_CHANGED',
          });
        } catch (_e) {}
      });
    })
    .catch(function () {});

  if (event && typeof event.waitUntil === 'function') {
    event.waitUntil(broadcast);
  }
});
