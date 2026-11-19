import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';

process.env.DATABASE_URL = '';
process.env.EVOLUTION_GO_URL = 'https://mock-evo.local';
process.env.EVOLUTION_GO_API_KEY = 'mock-global-key';
process.env.EVOLUTION_GO_WEBHOOK_SECRET = 'test-webhook-secret';
process.env.CHATBOT_INCOMING_DEBOUNCE_MS = '0';

function makeJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function runTests() {
  const originalFetch = globalThis.fetch;

  const { getEvolutionConnectionState, createOrFetchEvolutionInstance } = await import(
    '../server/chatbot/evolutionClient'
  );
  const { updateChatbotConfig, getOrCreateChatbotConfig } = await import(
    '../server/chatbot/chatbotStoreRepo'
  );
  const { createChatbotModule } = await import('../server/chatbot/chatbotRouter');

  try {
    const evoCalls: Array<{ method: string; path: string; body: any }> = [];
    let evoConnected = false;
    let evoLoggedIn = false;
    let evoJid: string | null = null;
    let evoStatusFail = false;
    let evoListFail = false;
    let evoQrPayload: string | null = 'data:image/png;base64,QR1';
    let reconnectSucceeds = true;
    let instanceExists = true;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = String(init?.method || 'GET').toUpperCase();
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      evoCalls.push({ method, path: url.pathname, body });

      if (url.pathname === '/instance/all') {
        if (evoListFail) return makeJsonResponse(502, { message: 'Bad Gateway' });
        return makeJsonResponse(200, {
          data: instanceExists
            ? [
                {
                  id: 'inst-uuid-1',
                  name: 'lidini_resilience',
                  token: 'tok-1',
                  connected: evoConnected,
                  loggedIn: evoLoggedIn,
                  jid: evoJid,
                  webhook: 'https://lidini.com/api/chatbot/webhook/store-res?secret=test-webhook-secret',
                  events: ['MESSAGE', 'READ_RECEIPT', 'CONNECTION', 'QRCODE'],
                  ignoreGroups: true,
                  ignoreStatus: true,
                },
              ]
            : [],
          message: 'success',
        });
      }

      if (url.pathname === '/instance/status') {
        if (evoStatusFail) return makeJsonResponse(502, { message: 'Transient error' });
        if (!instanceExists) return makeJsonResponse(404, { message: 'Not found' });
        return makeJsonResponse(200, {
          data: {
            Connected: evoConnected,
            LoggedIn: evoLoggedIn,
            Jid: evoJid,
            Name: 'lidini_resilience',
          },
          message: 'success',
        });
      }

      if (url.pathname === '/instance/qr') {
        if (!instanceExists) return makeJsonResponse(404, { message: 'Not found' });
        return makeJsonResponse(200, {
          data: evoQrPayload ? { Qrcode: evoQrPayload, Code: '2@mock' } : {},
          message: 'success',
        });
      }

      if (url.pathname === '/instance/connect') {
        if (reconnectSucceeds) {
          evoConnected = true;
          evoLoggedIn = true;
          evoJid = '51987654321@s.whatsapp.net';
        }
        return makeJsonResponse(200, { message: 'connecting' });
      }

      if (url.pathname === '/instance/logout' || url.pathname.startsWith('/instance/delete/')) {
        if (url.pathname.startsWith('/instance/delete/')) {
          instanceExists = false;
          evoConnected = false;
          evoLoggedIn = false;
        }
        return makeJsonResponse(200, { message: 'deleted' });
      }

      return makeJsonResponse(200, { message: 'ok' });
    }) as typeof fetch;

    const fakeStore = {
      id: 'store-res',
      userId: 'user-owner',
      username: 'resilience',
      businessName: 'Tienda Resiliencia',
      whatsappNumber: '51900000000',
      personalPhone: '51900000000',
      products: [],
      categories: [],
      paymentConfig: null,
      shippingZones: [],
      promotions: [],
      schedules: [],
      currencyCode: 'PEN',
      currencySymbol: 'S/',
    };

    const dummyPrisma = {} as any;
    const mod = createChatbotModule({
      prisma: dummyPrisma,
      getVerifiedAuth: async () => ({
        authenticated: true,
        user: { id: 'user-owner', email: 'owner@test.local' },
      }),
      getVerifiedAdminUser: async () => ({ authorized: false, status: 403 }),
      isStoreOwnerOrAdmin: () => true,
      fetchFullStoreBySlug: async (s: string) =>
        s === 'store-res' || s === 'resilience' ? fakeStore : null,
      fetchFullStoreByOwner: async () => fakeStore,
    });

    const app = express();
    app.use(express.json());
    app.post('/api/chatbot/webhook/:storeId', mod.handleWebhook);
    app.use('/api/chatbot', mod.router);

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as any;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      // 1. Evolution Go 502 on BOTH /instance/status and /instance/all must NOT report notFound: true
      evoStatusFail = true;
      evoListFail = true;
      const errState = await getEvolutionConnectionState('lidini_resilience');
      assert.equal(errState.ok, false);
      assert.equal(errState.notFound, false);
      evoStatusFail = false;
      evoListFail = false;

      // 2. createOrFetchEvolutionInstance with preserveIfPaired=true does NOT delete a loggedIn instance
      evoCalls.length = 0;
      instanceExists = true;
      evoConnected = false;
      evoLoggedIn = true;
      evoJid = '51987654321@s.whatsapp.net';
      reconnectSucceeds = true;
      const preserved = await createOrFetchEvolutionInstance(
        'lidini_resilience',
        `${baseUrl}/api/chatbot/webhook/store-res`,
        { preserveIfPaired: true }
      );
      assert.equal(preserved.ok, true);
      assert.equal(preserved.state, 'open');
      assert.ok(
        !evoCalls.some((c) => c.path.startsWith('/instance/delete/')),
        'No debe eliminar instancia ya autenticada (loggedIn=true)'
      );

      // 3. Transient DISCONNECTED / close webhook during QR handshake (e.g. 515 restart) does NOT delete instance
      evoCalls.length = 0;
      instanceExists = true;
      evoConnected = true;
      evoLoggedIn = false;
      evoQrPayload = null;
      await updateChatbotConfig(dummyPrisma, 'store-res', {
        evolutionInstanceName: 'lidini_resilience',
        connectionStatus: 'qr',
        lastQrCode: 'data:image/png;base64,QR1',
        lastQrAt: new Date(Date.now() - 60_000),
      });

      const wh515 = await originalFetch(
        `${baseUrl}/api/chatbot/webhook/store-res?secret=test-webhook-secret`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'CONNECTION',
            instance: 'lidini_resilience',
            data: { state: 'close', Connected: false, LoggedIn: true },
          }),
        }
      );
      assert.equal(wh515.status, 200);
      assert.ok(
        !evoCalls.some((c) => c.path.startsWith('/instance/delete/')),
        'Reinicio transitorio (515) tras escanear QR no debe eliminar instancia'
      );
      let cfg = await getOrCreateChatbotConfig(dummyPrisma, 'store-res');
      assert.equal(cfg.evolutionInstanceName, 'lidini_resilience');

      // 4. Polling GET /api/chatbot/qr during pairing (connecting) must NOT delete/recreate instance even when QR already consumed
      evoCalls.length = 0;
      evoConnected = true;
      evoLoggedIn = false;
      evoQrPayload = null;
      const qrPollResp = await originalFetch(`${baseUrl}/api/chatbot/qr?storeId=store-res`);
      assert.equal(qrPollResp.status, 200);
      assert.ok(
        !evoCalls.some((c) => c.path.startsWith('/instance/delete/')),
        'GET /qr no debe eliminar instancia en medio del handshake connecting'
      );

      // 5. Pair completes via CONNECTION/CONNECTED -> store marks connected; transient CONNECTION close webhook with loggedIn=true keeps store connected
      evoConnected = true;
      evoLoggedIn = true;
      evoJid = '51987654321@s.whatsapp.net';
      await originalFetch(`${baseUrl}/api/chatbot/webhook/store-res?secret=test-webhook-secret`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'CONNECTED',
          instance: 'lidini_resilience',
          data: { Connected: true, LoggedIn: true, jid: '51987654321@s.whatsapp.net' },
        }),
      });
      cfg = await getOrCreateChatbotConfig(dummyPrisma, 'store-res');
      assert.equal(cfg.connectionStatus, 'connected');
      assert.equal(cfg.connectedPhone, '51987654321');

      // Stale QR poll right after connected returns connected=true and does not touch DB/delete
      evoCalls.length = 0;
      evoStatusFail = true;
      const qrAfterConn = await originalFetch(`${baseUrl}/api/chatbot/qr?storeId=store-res`);
      const qrAfterConnJson = await qrAfterConn.json();
      assert.equal(qrAfterConnJson.connected, true);
      assert.equal(qrAfterConnJson.config.connectionStatus, 'connected');
      evoStatusFail = false;

      // Transient close webhook while still LoggedIn=true
      evoCalls.length = 0;
      evoConnected = false;
      evoLoggedIn = true;
      reconnectSucceeds = true;
      await originalFetch(`${baseUrl}/api/chatbot/webhook/store-res?secret=test-webhook-secret`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'CONNECTION',
          instance: 'lidini_resilience',
          data: { state: 'close', Connected: false, LoggedIn: true },
        }),
      });
      cfg = await getOrCreateChatbotConfig(dummyPrisma, 'store-res');
      assert.equal(cfg.connectionStatus, 'connected');
      assert.equal(cfg.evolutionInstanceName, 'lidini_resilience');
      assert.ok(
        !evoCalls.some((c) => c.path.startsWith('/instance/delete/')),
        'Desconexión temporal del socket no debe cerrar sesión vinculada'
      );

      // 6. Mismatched or disconnected-store QRCODE webhook must never leave { evolutionInstanceName: null, connectionStatus: "qr" }
      await originalFetch(`${baseUrl}/api/chatbot/webhook/store-res?secret=test-webhook-secret`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'QRCODE',
          instance: 'otro_bot_invalido',
          data: { Qrcode: 'data:image/png;base64,BAD_QR' },
        }),
      });
      cfg = await getOrCreateChatbotConfig(dummyPrisma, 'store-res');
      assert.equal(cfg.connectionStatus, 'connected');

      // 7. Genuine LOGGEDOUT webhook with LoggedIn: false cleanly unlinks
      evoConnected = false;
      evoLoggedIn = false;
      evoJid = null;
      await originalFetch(`${baseUrl}/api/chatbot/webhook/store-res?secret=test-webhook-secret`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'LOGGEDOUT',
          instance: 'lidini_resilience',
          data: { state: 'close', Connected: false, LoggedIn: false, reason: 'logged_out' },
        }),
      });
      cfg = await getOrCreateChatbotConfig(dummyPrisma, 'store-res');
      assert.equal(cfg.connectionStatus, 'disconnected');
      assert.equal(cfg.evolutionInstanceName, null);

      // After disconnected, stale QRCODE webhook with no active instance must be ignored
      await originalFetch(`${baseUrl}/api/chatbot/webhook/store-res?secret=test-webhook-secret`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'QRCODE',
          instance: 'lidini_resilience',
          data: { Qrcode: 'data:image/png;base64,ZOMBIE_QR' },
        }),
      });
      cfg = await getOrCreateChatbotConfig(dummyPrisma, 'store-res');
      assert.equal(cfg.connectionStatus, 'disconnected');
      assert.equal(cfg.evolutionInstanceName, null);

      console.log('ALL WHATSAPP CONNECTION RESILIENCE TESTS PASSED');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
