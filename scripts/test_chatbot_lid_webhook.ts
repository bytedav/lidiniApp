import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';

// Configure zero-delay human simulation & in-memory repo BEFORE importing chatbot modules
process.env.DATABASE_URL = '';
process.env.EVOLUTION_GO_URL = 'https://mock-evo.local';
process.env.EVOLUTION_GO_API_KEY = 'mock-global-key';
process.env.EVOLUTION_GO_WEBHOOK_SECRET = 'test-webhook-secret';
process.env.CHATBOT_INCOMING_DEBOUNCE_MS = '0';
process.env.CHATBOT_HUMAN_READ_DELAY_MIN_MS = '0';
process.env.CHATBOT_HUMAN_READ_DELAY_MAX_MS = '0';
process.env.CHATBOT_HUMAN_TYPING_MIN_MS = '0';
process.env.CHATBOT_HUMAN_TYPING_MAX_MS = '0';
process.env.CHATBOT_HUMAN_CHUNK_GAP_MIN_MS = '0';
process.env.CHATBOT_HUMAN_CHUNK_GAP_MAX_MS = '0';
process.env.CHATBOT_INSTANCE_SEND_MIN_INTERVAL_MS = '0';
process.env.CHATBOT_STATUS_ALERT_TYPING_MS = '0';

interface CapturedEvoCall {
  path: string;
  body: any;
}

function makeJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function waitFor(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for async chatbot condition');
    }
    await new Promise((r) => setTimeout(r, 15));
  }
}

async function runTests() {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  const prevAiEnv = {
    AI_PROVIDER: process.env.AI_PROVIDER,
    AI_API_KEY: process.env.AI_API_KEY,
    AI_MODEL: process.env.AI_MODEL,
  };
  process.env.AI_PROVIDER = 'gemini';
  process.env.AI_API_KEY = 'mock-lid-key';
  process.env.AI_MODEL = 'gemini-4-hydrogen';

  const { resetAiProviderCache } = await import('../server/chatbot/aiProvider');
  resetAiProviderCache();

  const {
    normalizeWhatsappTarget,
    sendEvolutionTextMessage,
    sendEvolutionPresence,
    markEvolutionMessageRead,
    extractQrFromPayload,
    getEvolutionConnectionState,
    createOrFetchEvolutionInstance,
  } = await import('../server/chatbot/evolutionClient');
  const { updateChatbotConfig, getOrCreateChatbotConfig, listConversationsForStore } = await import(
    '../server/chatbot/chatbotStoreRepo'
  );
  const { createChatbotModule, extractWebhookCustomerIdentity } = await import(
    '../server/chatbot/chatbotRouter'
  );

  try {
    // -----------------------------------------------------------------------
    // 1. Unit assertions on JID normalization & webhook identity extraction
    // -----------------------------------------------------------------------
    assert.equal(normalizeWhatsappTarget('42812854800433@lid'), '42812854800433@lid');
    assert.equal(normalizeWhatsappTarget('42812854800433:0@lid'), '42812854800433@lid');
    assert.equal(normalizeWhatsappTarget('42812854800433.1:2@hosted.lid'), '42812854800433@hosted.lid');
    assert.equal(normalizeWhatsappTarget('51987654321@s.whatsapp.net'), '51987654321@s.whatsapp.net');
    assert.equal(normalizeWhatsappTarget('51987654321:0@s.whatsapp.net'), '51987654321@s.whatsapp.net');
    assert.equal(normalizeWhatsappTarget('51987654321'), '51987654321');
    assert.equal(normalizeWhatsappTarget('s.whatsapp.net'), '');

    const idNoAlt = extractWebhookCustomerIdentity({
      key: { remoteJid: '42812854800433@lid', id: 'm1' },
    });
    assert.deepEqual(idNoAlt, {
      isGroupOrChannel: false,
      customerPhone: '42812854800433@lid',
      realPhone: null,
    });

    const idWithAlt = extractWebhookCustomerIdentity({
      key: {
        remoteJid: '42812854800433:0@lid',
        remoteJidAlt: '51987654321@s.whatsapp.net',
        id: 'm2',
      },
    });
    assert.deepEqual(idWithAlt, {
      isGroupOrChannel: false,
      customerPhone: '42812854800433@lid',
      realPhone: '51987654321',
    });

    const idGoWithSenderAlt = extractWebhookCustomerIdentity({
      Info: {
        Chat: '99887766554433.1:2@lid',
        SenderAlt: '51911222333@s.whatsapp.net',
        ID: 'm3',
      },
    });
    assert.deepEqual(idGoWithSenderAlt, {
      isGroupOrChannel: false,
      customerPhone: '99887766554433@lid',
      realPhone: '51911222333',
    });

    const idNormalPhone = extractWebhookCustomerIdentity({
      key: { remoteJid: '51987654321@s.whatsapp.net', id: 'm4' },
    });
    assert.deepEqual(idNormalPhone, {
      isGroupOrChannel: false,
      customerPhone: '51987654321@s.whatsapp.net',
      realPhone: '51987654321',
    });

    const idBrokenPrimary = extractWebhookCustomerIdentity({
      Info: { Chat: 's.whatsapp.net', Sender: '42812854800433@lid' },
    });
    assert.deepEqual(idBrokenPrimary, {
      isGroupOrChannel: false,
      customerPhone: '42812854800433@lid',
      realPhone: null,
    });

    // -----------------------------------------------------------------------
    // 2. HTTP Webhook + /reply end-to-end simulation with mocked Evolution Go
    // -----------------------------------------------------------------------
    const capturedCalls: CapturedEvoCall[] = [];
    let failLidTargets = false;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const path = url.pathname;
      const body = init?.body ? JSON.parse(String(init.body)) : {};

      if (url.hostname === 'generativelanguage.googleapis.com') {
        const rawUserText = String(body?.contents?.[0]?.parts?.[0]?.text || '');
        const isCatalog = /cat[aá]logo/i.test(rawUserText);
        return makeJsonResponse(200, {
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      intent: isCatalog ? 'view_catalog' : 'greeting',
                      answerToCustomerQuestion: isCatalog
                        ? 'Tenemos Café Latte disponible a S/12.'
                        : '¡Hola! Bienvenido a Tienda LID. ¿Qué producto buscas hoy?',
                    }),
                  },
                ],
              },
            },
          ],
        });
      }

      capturedCalls.push({ path, body });

      if (failLidTargets && String(body.number || '').endsWith('@lid')) {
        return makeJsonResponse(400, {
          message: `recipient is not on WhatsApp: no LID found for ${body.number}`,
        });
      }

      if (path === '/send/text') {
        return makeJsonResponse(200, {
          data: { Info: { ID: `out-${capturedCalls.length}` } },
        });
      }
      return makeJsonResponse(200, { ok: true });
    }) as typeof fetch;

    const fakeStore = {
      id: 'store-lid',
      userId: 'user-1',
      username: 'tiendalid',
      businessName: 'Tienda LID',
      whatsappNumber: '51900000000',
      personalPhone: '51900000000',
      products: [
        {
          id: 'p1',
          name: 'Café Latte',
          price: 12,
          category: 'Bebidas',
          isAvailable: true,
          hasStock: true,
          manageStock: false,
          variants: [],
        },
      ],
      categories: ['Bebidas'],
      paymentConfig: null,
      shippingZones: [],
      promotions: [],
      schedules: [],
      currencyCode: 'PEN',
      currencySymbol: 'S/',
    };

    const dummyPrisma = {} as any;
    await updateChatbotConfig(dummyPrisma, 'store-lid', {
      evolutionInstanceName: 'lidini_tiendalid',
      connectionStatus: 'connected',
      hasConnectedBefore: true,
    });

    const mod = createChatbotModule({
      prisma: dummyPrisma,
      getVerifiedAuth: async () => ({
        authenticated: true,
        user: { id: 'user-1', email: 'owner@test.local' },
      }),
      getVerifiedAdminUser: async () => ({ authorized: false, status: 403 }),
      isStoreOwnerOrAdmin: () => true,
      fetchFullStoreBySlug: async (slugOrId: string) =>
        slugOrId === 'store-lid' || slugOrId === 'tiendalid' ? fakeStore : null,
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
      // Case A: Webhook con remoteJid "...@lid" SIN Alt
      capturedCalls.length = 0;
      const whNoAltResp = await originalFetch(
        `${baseUrl}/api/chatbot/webhook/store-lid?secret=test-webhook-secret`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'MESSAGE',
            instance: 'lidini_tiendalid',
            data: {
              key: { remoteJid: '42812854800433@lid', fromMe: false, id: 'in-lid-1' },
              pushName: 'Cliente LID',
              message: { conversation: 'Hola' },
              messageTimestamp: Math.floor(Date.now() / 1000),
            },
          }),
        }
      );
      assert.equal(whNoAltResp.status, 200);

      await waitFor(() => capturedCalls.some((c) => c.path === '/send/text'));

      const markNoAlt = capturedCalls.find((c) => c.path === '/message/markread');
      const presNoAlt = capturedCalls.find((c) => c.path === '/message/presence');
      const sendNoAlt = capturedCalls.find((c) => c.path === '/send/text');
      assert.equal(markNoAlt?.body.number, '42812854800433@lid');
      assert.equal(presNoAlt?.body.number, '42812854800433@lid');
      assert.equal(sendNoAlt?.body.number, '42812854800433@lid');
      assert.equal(sendNoAlt?.body.formatJid, false);

      let convs = await listConversationsForStore(dummyPrisma, 'store-lid');
      const convNoAlt = convs.find((c) => c.customerPhone === '42812854800433@lid');
      assert.ok(convNoAlt, 'Conversation should store full @lid JID');
      assert.equal(convNoAlt.realPhone, null);

      // Manual /reply to @lid conversation without Alt
      capturedCalls.length = 0;
      const replyNoAltResp = await originalFetch(
        `${baseUrl}/api/chatbot/conversations/${convNoAlt.id}/reply?storeId=store-lid`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: 'Respuesta manual', storeId: 'store-lid' }),
        }
      );
      assert.equal(replyNoAltResp.status, 200);
      await waitFor(() => capturedCalls.some((c) => c.path === '/send/text'));
      assert.equal(
        capturedCalls.find((c) => c.path === '/send/text')?.body.number,
        '42812854800433@lid'
      );

      // Case B: Webhook con remoteJid "...@lid" CON Alt de teléfono
      capturedCalls.length = 0;
      const whWithAltResp = await originalFetch(
        `${baseUrl}/api/chatbot/webhook/store-lid?secret=test-webhook-secret`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'MESSAGE',
            instance: 'lidini_tiendalid',
            data: {
              key: {
                remoteJid: '55667788990011@lid',
                remoteJidAlt: '51987654321@s.whatsapp.net',
                fromMe: false,
                id: 'in-lid-2',
              },
              pushName: 'Cliente Con Alt',
              message: { conversation: 'Hola' },
              messageTimestamp: Math.floor(Date.now() / 1000),
            },
          }),
        }
      );
      assert.equal(whWithAltResp.status, 200);
      await waitFor(() => capturedCalls.some((c) => c.path === '/send/text'));

      const sendWithAlt = capturedCalls.find((c) => c.path === '/send/text');
      const markWithAlt = capturedCalls.find((c) => c.path === '/message/markread');
      const presWithAlt = capturedCalls.find((c) => c.path === '/message/presence');
      assert.equal(markWithAlt?.body.number, '55667788990011@lid');
      assert.equal(presWithAlt?.body.number, '55667788990011@lid');
      assert.equal(sendWithAlt?.body.number, '55667788990011@lid');
      assert.equal(sendWithAlt?.body.formatJid, false);

      convs = await listConversationsForStore(dummyPrisma, 'store-lid');
      const convWithAlt = convs.find((c) => c.customerPhone === '55667788990011@lid');
      assert.ok(convWithAlt, 'Conversation should store incoming @lid JID');
      assert.equal(convWithAlt.realPhone, '51987654321', 'Conversation should save extracted realPhone');

      // Simulate Evolution Go rejecting @lid -> verify automatic fallback to realPhone@s.whatsapp.net
      capturedCalls.length = 0;
      failLidTargets = true;
      const replyFallbackResp = await originalFetch(
        `${baseUrl}/api/chatbot/conversations/${convWithAlt.id}/reply?storeId=store-lid`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: 'Probando fallback', storeId: 'store-lid' }),
        }
      );
      assert.equal(replyFallbackResp.status, 200);
      await waitFor(() =>
        capturedCalls.some(
          (c) => c.path === '/send/text' && c.body.number === '51987654321@s.whatsapp.net'
        )
      );
      const textAttempts = capturedCalls.filter((c) => c.path === '/send/text');
      assert.equal(textAttempts[0].body.number, '55667788990011@lid');
      assert.equal(textAttempts[1].body.number, '51987654321@s.whatsapp.net');
      assert.equal(textAttempts[1].body.formatJid, false);

      // Case C: Normal phone regression check (51XXXXXXXXX and 51XXXXXXXXX@s.whatsapp.net)
      failLidTargets = false;
      capturedCalls.length = 0;
      const normalBareRes = await sendEvolutionTextMessage(
        'lidini_tiendalid',
        '51999111222',
        'Hola número normal'
      );
      assert.equal(normalBareRes.ok, true);
      assert.equal(capturedCalls[0].path, '/send/text');
      assert.equal(capturedCalls[0].body.number, '51999111222');
      assert.equal(capturedCalls[0].body.formatJid, undefined);

      capturedCalls.length = 0;
      const whNormalResp = await originalFetch(
        `${baseUrl}/api/chatbot/webhook/store-lid?secret=test-webhook-secret`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'MESSAGE',
            instance: 'lidini_tiendalid',
            data: {
              key: { remoteJid: '51999111222@s.whatsapp.net', fromMe: false, id: 'in-pn-1' },
              pushName: 'Cliente Normal',
              message: { conversation: 'Hola' },
              messageTimestamp: Math.floor(Date.now() / 1000),
            },
          }),
        }
      );
      assert.equal(whNormalResp.status, 200);
      await waitFor(() => capturedCalls.some((c) => c.path === '/send/text'));
      assert.equal(
        capturedCalls.find((c) => c.path === '/send/text')?.body.number,
        '51999111222@s.whatsapp.net'
      );
      convs = await listConversationsForStore(dummyPrisma, 'store-lid');
      const convNormal = convs.find((c) => c.customerPhone === '51999111222@s.whatsapp.net');
      assert.ok(convNormal);
      assert.equal(convNormal.realPhone, '51999111222');

      // Case D: Verify presence payload omits obsolete `delay` field
      assert.ok(!('delay' in (presNoAlt?.body || {})), 'POST /message/presence no debe incluir delay');

      // Case E: Official Evolution Go `Receipt` webhook (Delivered with empty Type="", then ReadSelf)
      const manualMsgId = convNormal.messages.find((m) => m.sender === 'bot' && m.externalMessageId)?.externalMessageId;
      assert.ok(manualMsgId, 'Bot reply should have externalMessageId');

      const deliveredReceiptResp = await originalFetch(
        `${baseUrl}/api/chatbot/webhook/store-lid?secret=test-webhook-secret`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'Receipt',
            state: 'Delivered',
            instanceId: 'inst-uuid-1',
            instanceToken: 'tok-1',
            data: {
              Chat: '51999111222@s.whatsapp.net',
              Sender: '51999111222@s.whatsapp.net',
              IsFromMe: false,
              IsGroup: false,
              MessageIDs: [manualMsgId],
              Timestamp: new Date().toISOString(),
              Type: '',
            },
          }),
        }
      );
      assert.equal(deliveredReceiptResp.status, 200);
      convs = await listConversationsForStore(dummyPrisma, 'store-lid');
      const updatedMsgDelivered = convs
        .find((c) => c.id === convNormal.id)
        ?.messages.find((m) => m.externalMessageId === manualMsgId);
      assert.equal(updatedMsgDelivered?.deliveryStatus, 'delivered');

      const readSelfReceiptResp = await originalFetch(
        `${baseUrl}/api/chatbot/webhook/store-lid?secret=test-webhook-secret`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'Receipt',
            state: 'ReadSelf',
            instanceId: 'inst-uuid-1',
            instanceToken: 'tok-1',
            data: {
              Chat: '51999111222@s.whatsapp.net',
              Sender: '51999111222@s.whatsapp.net',
              IsFromMe: false,
              IsGroup: false,
              MessageIDs: [manualMsgId],
              Timestamp: new Date().toISOString(),
              Type: 'read-self',
            },
          }),
        }
      );
      assert.equal(readSelfReceiptResp.status, 200);
      convs = await listConversationsForStore(dummyPrisma, 'store-lid');
      const updatedMsgRead = convs
        .find((c) => c.id === convNormal.id)
        ?.messages.find((m) => m.externalMessageId === manualMsgId);
      assert.equal(updatedMsgRead?.deliveryStatus, 'read');

      // Case F: Official Evolution Go `QRCode` and `PairSuccess` webhooks
      const qrWebhookResp = await originalFetch(
        `${baseUrl}/api/chatbot/webhook/store-lid?secret=test-webhook-secret`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'QRCode',
            data: { code: '2@officialqrstring', qrcode: 'data:image/png;base64,AAAA' },
          }),
        }
      );
      assert.equal(qrWebhookResp.status, 200);
      let storeCfg = await getOrCreateChatbotConfig(dummyPrisma, 'store-lid');
      assert.equal(storeCfg.connectionStatus, 'qr');
      assert.equal(storeCfg.lastQrCode, 'data:image/png;base64,AAAA');

      const pairSuccessResp = await originalFetch(
        `${baseUrl}/api/chatbot/webhook/store-lid?secret=test-webhook-secret`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'PairSuccess',
            data: { ID: '51900123456:1@s.whatsapp.net', status: 'open' },
          }),
        }
      );
      assert.equal(pairSuccessResp.status, 200);
      storeCfg = await getOrCreateChatbotConfig(dummyPrisma, 'store-lid');
      assert.equal(storeCfg.connectionStatus, 'connected');
      assert.equal(storeCfg.connectedPhone, '51900123456');

      // Official Evolution Go `Message` webhook with `Info` + `Message`
      capturedCalls.length = 0;
      const officialMsgResp = await originalFetch(
        `${baseUrl}/api/chatbot/webhook/store-lid?secret=test-webhook-secret`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'Message',
            instanceId: 'inst-uuid-1',
            instanceToken: 'tok-1',
            data: {
              Info: {
                Chat: '77889900112233@lid',
                Sender: '77889900112233@lid',
                SenderAlt: '51944555666@s.whatsapp.net',
                IsFromMe: false,
                IsGroup: false,
                ID: 'evo-go-msg-1',
                PushName: 'Oficial Go',
                Timestamp: new Date().toISOString(),
              },
              Message: { conversation: 'Hola catálogo' },
            },
          }),
        }
      );
      assert.equal(officialMsgResp.status, 200);
      await waitFor(() => capturedCalls.some((c) => c.path === '/send/text'));
      assert.equal(
        capturedCalls.find((c) => c.path === '/send/text')?.body.number,
        '77889900112233@lid'
      );
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    // -----------------------------------------------------------------------
    // 3. Verify console.error logs BOTH original and @lid retry status + error
    // -----------------------------------------------------------------------
    const loggedErrors: string[] = [];
    console.error = (...args: any[]) => {
      loggedErrors.push(args.map((a) => String(a)).join(' '));
    };

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (String(body.number || '').endsWith('@lid')) {
        return makeJsonResponse(422, {
          message: `lid retry failed on ${url.pathname}`,
        });
      }
      return makeJsonResponse(400, {
        message: 'recipient is not on WhatsApp: no LID found for 42812854800433@s.whatsapp.net from server',
      });
    }) as typeof fetch;

    const secretMessage = 'SECRETO_CLIENTE_NO_LOGEAR';
    const failTextRes = await sendEvolutionTextMessage('inst_err', '42812854800433', secretMessage);
    assert.equal(failTextRes.ok, false);
    assert.ok(failTextRes.error?.includes('status=400'));
    assert.ok(failTextRes.error?.includes('status=422'));
    assert.ok(
      loggedErrors.some((l) => l.includes('42812854800433') && l.includes('status=400') && l.includes('no LID found')),
      'Debe registrar con console.error el error y status del intento original'
    );
    assert.ok(
      loggedErrors.some((l) => l.includes('42812854800433@lid') && l.includes('status=422') && l.includes('lid retry failed')),
      'Debe registrar con console.error el error y status del reintento @lid'
    );

    const presFail = await sendEvolutionPresence('inst_err', '42812854800433', 'composing', false);
    assert.equal(presFail, false);
    assert.ok(loggedErrors.some((l) => l.includes('presencia') && l.includes('42812854800433@lid') && l.includes('status=422')));

    const readFail = await markEvolutionMessageRead('inst_err', '42812854800433', 'msg-1');
    assert.equal(readFail, false);
    assert.ok(loggedErrors.some((l) => l.includes('leído') && l.includes('42812854800433@lid') && l.includes('status=422')));

    assert.ok(
      loggedErrors.every((l) => !l.includes(secretMessage)),
      'Los logs no deben exponer contenido del mensaje del cliente'
    );

    // -----------------------------------------------------------------------
    // 4. Verify official Evolution Go endpoints, QR/status schemas & ErrorResponse
    // -----------------------------------------------------------------------
    const qrOfficial = extractQrFromPayload({
      data: { Qrcode: 'data:image/png;base64,BBBB', Code: '2@officialCode' },
      message: 'success',
    });
    assert.deepEqual(qrOfficial, {
      base64: 'data:image/png;base64,BBBB',
      code: '2@officialCode',
    });

    const evoSpecCalls: CapturedEvoCall[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      evoSpecCalls.push({ path: url.pathname, body });

      if (url.pathname === '/send/text') {
        return makeJsonResponse(404, {
          success: false,
          error: { code: 'NOT_FOUND', message: 'Recipient not found' },
        });
      }
      if (url.pathname === '/instance/status') {
        return makeJsonResponse(200, {
          data: { Connected: true, LoggedIn: false, Name: '' },
          message: 'success',
        });
      }
      if (url.pathname === '/instance/all') {
        return makeJsonResponse(200, { data: [], message: 'success' });
      }
      if (url.pathname === '/instance/create') {
        return makeJsonResponse(201, {
          data: { id: 'uuid-1', name: 'lidini_spec', token: 'tok-1', qrcode: 'data:image/png;base64,CCCC' },
          message: 'success',
        });
      }
      return makeJsonResponse(200, { message: 'success' });
    }) as typeof fetch;

    // 4a. ErrorResponse object parsing & no obsolete /message/sendText fallback on 404
    const notFoundSend = await sendEvolutionTextMessage('lidini_spec', '51911111111', 'Hola');
    assert.equal(notFoundSend.ok, false);
    assert.ok(notFoundSend.error?.includes('Recipient not found'));
    assert.ok(!notFoundSend.error?.includes('[object Object]'));
    assert.ok(
      evoSpecCalls.every((c) => c.path !== '/message/sendText'),
      'No debe llamar al endpoint obsoleto /message/sendText en 404'
    );

    // 4b. Connected=true + LoggedIn=false must report 'connecting'
    const connState = await getEvolutionConnectionState('lidini_spec');
    assert.equal(connState.ok, true);
    assert.equal(connState.state, 'connecting');

    // 4c. POST /instance/create & PUT /instance/{id}/advanced-settings enable ignoreGroups/ignoreStatus
    //     and subscribe to CHAT_PRESENCE, HISTORY_SYNC, CONTACT webhook events
    evoSpecCalls.length = 0;
    const createdInst = await createOrFetchEvolutionInstance('lidini_spec', 'https://app.test/wh');
    assert.equal(createdInst.ok, true);
    assert.equal(createdInst.qrBase64, 'data:image/png;base64,CCCC');
    const createCall = evoSpecCalls.find((c) => c.path === '/instance/create');
    assert.ok(createCall, 'Debe llamar a /instance/create');
    assert.equal(createCall.body?.advancedSettings?.ignoreGroups, true);
    assert.equal(createCall.body?.advancedSettings?.ignoreStatus, true);

    const advPutCall = evoSpecCalls.find((c) => c.path === '/instance/uuid-1/advanced-settings');
    assert.ok(advPutCall, 'Debe asegurar /instance/{id}/advanced-settings si /create no devuelve flags');
    assert.equal(advPutCall.body?.ignoreGroups, true);
    assert.equal(advPutCall.body?.ignoreStatus, true);

    const connectCall = evoSpecCalls.find((c) => c.path === '/instance/connect');
    assert.ok(connectCall, 'Debe llamar a /instance/connect para registrar el webhook');
    for (const ev of [
      'MESSAGE',
      'READ_RECEIPT',
      'CONNECTION',
      'QRCODE',
      'CHAT_PRESENCE',
      'HISTORY_SYNC',
      'CONTACT',
    ]) {
      assert.ok(
        Array.isArray(connectCall.body?.subscribe) && connectCall.body.subscribe.includes(ev),
        `Webhook subscribe debe incluir ${ev}`
      );
    }

    console.log('ALL CHATBOT LID & EVOLUTION GO SPEC TESTS PASSED');
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
    process.env.AI_PROVIDER = prevAiEnv.AI_PROVIDER;
    process.env.AI_API_KEY = prevAiEnv.AI_API_KEY;
    process.env.AI_MODEL = prevAiEnv.AI_MODEL;
    resetAiProviderCache();
  }
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
