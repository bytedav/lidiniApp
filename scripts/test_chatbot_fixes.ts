import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';

process.env.DATABASE_URL = '';
process.env.EVOLUTION_GO_URL = 'https://mock-evo.local';
process.env.EVOLUTION_GO_API_KEY = 'mock-global-key';
process.env.EVOLUTION_GO_WEBHOOK_SECRET = 'test-webhook-secret';
process.env.CHATBOT_INCOMING_DEBOUNCE_MS = '120';
process.env.CHATBOT_HUMAN_READ_DELAY_MIN_MS = '0';
process.env.CHATBOT_HUMAN_READ_DELAY_MAX_MS = '0';
process.env.CHATBOT_HUMAN_TYPING_MIN_MS = '0';
process.env.CHATBOT_HUMAN_TYPING_MAX_MS = '0';
process.env.CHATBOT_HUMAN_CHUNK_GAP_MIN_MS = '0';
process.env.CHATBOT_HUMAN_CHUNK_GAP_MAX_MS = '0';
process.env.CHATBOT_INSTANCE_SEND_MIN_INTERVAL_MS = '0';
process.env.CHATBOT_STATUS_ALERT_TYPING_MS = '0';

function makeJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function waitFor(predicate: () => boolean | Promise<boolean>, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (!(await predicate())) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for async chatbot condition');
    }
    await new Promise((r) => setTimeout(r, 15));
  }
}

async function sleep(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

async function runTests() {
  const originalFetch = globalThis.fetch;

  const prevAiEnv = {
    AI_PROVIDER: process.env.AI_PROVIDER,
    AI_API_KEY: process.env.AI_API_KEY,
    AI_MODEL: process.env.AI_MODEL,
  };
  process.env.AI_PROVIDER = 'gemini';
  process.env.AI_API_KEY = 'mock-fixes-key';
  process.env.AI_MODEL = 'gemini-4-hydrogen';

  const { clearOutgoingEchoTracker, sendEvolutionTextMessage } = await import(
    '../server/chatbot/evolutionClient'
  );
  const { resetAiProviderCache } = await import('../server/chatbot/aiProvider');
  resetAiProviderCache();
  const { updateChatbotConfig, listConversationsForStore } = await import(
    '../server/chatbot/chatbotStoreRepo'
  );
  const { createChatbotModule, extractWebhookCustomerIdentity } = await import(
    '../server/chatbot/chatbotRouter'
  );
  const { subscribeStoreEvents } = await import('../server/chatbot/chatbotRealtime');

  try {
    // -----------------------------------------------------------------------
    // 1. Unit: isFromMe identity extraction never picks owner's Sender/SenderAlt
    // -----------------------------------------------------------------------
    const fromMeId = extractWebhookCustomerIdentity(
      {
        Info: {
          Chat: '55667788990011@lid',
          Sender: '51900000000@s.whatsapp.net',
          SenderAlt: '51900000000@s.whatsapp.net',
          RecipientAlt: '51987654321@s.whatsapp.net',
          IsFromMe: true,
        },
      },
      true
    );
    assert.deepEqual(fromMeId, {
      isGroupOrChannel: false,
      customerPhone: '55667788990011@lid',
      realPhone: '51987654321',
    });

    // -----------------------------------------------------------------------
    // 2. Setup Express server + mocked Evolution Go + mocked Gemini AI
    // -----------------------------------------------------------------------
    const sentTexts: Array<{ number: string; text: string; id: string }> = [];
    let holdNextSend = false;
    let releaseHeldSend: () => void = () => {};
    let sendSeq = 1;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const body = init?.body ? JSON.parse(String(init.body)) : {};

      if (url.hostname === 'generativelanguage.googleapis.com') {
        const rawUserText = String(body?.contents?.[0]?.parts?.[0]?.text || '');
        const jsonStart = rawUserText.indexOf('{');
        let ctxPayload: any = {};
        if (jsonStart >= 0) {
          try {
            ctxPayload = JSON.parse(rawUserText.slice(jsonStart));
          } catch {
            ctxPayload = {};
          }
        }
        const userMessage = String(ctxPayload?.customerMessage || rawUserText).trim();
        const lower = userMessage.toLowerCase();

        const storeInfo = ctxPayload?.storeInfo || {};
        const storeUrl = String(storeInfo?.storeUrl || 'https://lidini.com/tiendafixes');
        const catalog: any[] = Array.isArray(ctxPayload?.catalog) ? ctxPayload.catalog : [];
        const zones: any[] = Array.isArray(storeInfo?.shippingZones) ? storeInfo.shippingZones : [];
        const categories: string[] = Array.isArray(storeInfo?.categories) ? storeInfo.categories : [];
        const schedules: string[] = Array.isArray(storeInfo?.openStatus?.summaryLines)
          ? storeInfo.openStatus.summaryLines
          : [];
        const ordMatch = userMessage.match(/\b(ORD-[A-Z0-9]{4,12})\b/i);

        let result: Record<string, any> = { intent: 'unknown' };

        if (lower.includes('comprobante') || lower.includes('transferencia')) {
          result = { intent: 'send_payment_receipt' };
        } else if (
          lower.includes('cancelar mi pedido') ||
          lower.includes('anular mi pedido') ||
          lower.includes('modificar mi pedido')
        ) {
          result = {
            intent: 'modify_order_existing',
            requestedOrderCode: ordMatch ? ordMatch[1].toUpperCase() : undefined,
          };
        } else if (
          ordMatch ||
          lower.includes('estado está mi pedido') ||
          lower.includes('estado esta mi pedido') ||
          lower.includes('como va mi orden') ||
          lower.includes('cómo va mi orden') ||
          lower.includes('mi pedido')
        ) {
          result = {
            intent: 'query_order_status',
            requestedOrderCode: ordMatch ? ordMatch[1].toUpperCase() : undefined,
          };
        } else if (/^(hola|buenas|buenos dias|buenos días)$/i.test(userMessage.trim())) {
          result = {
            intent: 'greeting',
            answerToCustomerQuestion: `¡Hola! Soy el asistente de ${storeInfo?.businessName || 'Multinovedades TJ'}. ¿En qué te ayudo hoy?`,
            activeNodeId: 'saludo',
          };
        } else if (
          lower.includes('quiero comprar un pantalón') ||
          (lower.includes('qué tienes') && !lower.includes('hacer hoy')) ||
          userMessage.trim() === '3'
        ) {
          const isLargeCatalog = catalog.length > 20 || Number(storeInfo?.storeSummary?.totalProducts || 0) > 20;
          if (isLargeCatalog) {
            result = {
              intent: 'view_catalog',
              answerToCustomerQuestion: `Contamos con categorías como ${categories.join(', ') || 'Bebidas'}. Revisa el catálogo completo aquí: ${storeUrl}`,
              activeNodeId: 'recomendacion',
            };
          } else {
            const firstProd = catalog[0]?.name || 'Café Latte';
            result = {
              intent: 'view_catalog',
              answerToCustomerQuestion: `Por ahora tenemos *${firstProd}* disponible. Mira todo nuestro catálogo aquí: ${storeUrl}`,
              activeNodeId: 'recomendacion',
            };
          }
        } else if (lower.includes('realizar un pedido') || lower.includes('realizar pedido')) {
          result = {
            intent: 'start_order',
            answerToCustomerQuestion: `Con gusto, ¿Qué producto te gustaría pedir? Puedes revisar el catálogo completo aquí: ${storeUrl}`,
            activeNodeId: 'recomendacion',
          };
        } else if (lower.includes('qué hora abren') || lower.includes('horario')) {
          result =
            schedules.length > 0
              ? {
                  intent: 'store_info',
                  answerToCustomerQuestion: `Nuestros horarios de atención son: ${schedules.join(', ')}`,
                }
              : { intent: 'ask_product_detail' };
        } else if (lower.includes('dónde quedan') || lower.includes('donde quedan')) {
          const addr = String(storeInfo?.address || '').trim();
          result = addr
            ? {
                intent: 'store_info',
                answerToCustomerQuestion: `Estamos ubicados en ${addr}.`,
              }
            : { intent: 'ask_product_detail' };
        } else if (lower.includes('hacen envíos') || lower.includes('hacen envios')) {
          if (zones.length > 0) {
            const dts = zones.flatMap((z: any) => z.deliveryTypes || []);
            const delivery = dts.find((d: any) => String(d.label || '').toLowerCase().includes('envío')) || dts[0];
            const minDeliv = storeInfo?.minOrderDelivery ? ` (pedido mínimo S/${storeInfo.minOrderDelivery})` : '';
            result = {
              intent: 'store_info',
              answerToCustomerQuestion: `Sí, ofrecemos *${delivery?.label || 'Envío a domicilio'}* por S/${delivery?.fixedCost ?? 10}${minDeliv}.`,
            };
          } else {
            result = { intent: 'ask_product_detail' };
          }
        } else if (lower.includes('factura electrónica')) {
          result = { intent: 'ask_product_detail' };
        }

        return makeJsonResponse(200, {
          candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }],
        });
      }

      if (url.pathname === '/send/text') {
        if (holdNextSend) {
          await new Promise<void>((resolve) => {
            releaseHeldSend = resolve;
          });
        }
        const id = `evo-out-${sendSeq++}`;
        sentTexts.push({ number: String(body.number || ''), text: String(body.text || ''), id });
        return makeJsonResponse(200, { data: { Info: { ID: id } } });
      }
      return makeJsonResponse(200, { ok: true });
    }) as typeof fetch;

    const fakeStore = {
      id: 'store-fixes',
      userId: 'user-owner',
      username: 'tiendafixes',
      businessName: 'Multinovedades TJ',
      whatsappNumber: '51900000000',
      personalPhone: '51900000000',
      products: [
        {
          id: 'prod-1',
          name: 'Café Latte',
          price: 15,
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
    await updateChatbotConfig(dummyPrisma, 'store-fixes', {
      evolutionInstanceName: 'lidini_fixes',
      connectionStatus: 'connected',
      hasConnectedBefore: true,
      connectedPhone: '51900000000',
    });

    const mod = createChatbotModule({
      prisma: dummyPrisma,
      getVerifiedAuth: async () => ({
        authenticated: true,
        user: { id: 'user-owner', email: 'owner@fixes.local' },
      }),
      getVerifiedAdminUser: async () => ({ authorized: false, status: 403 }),
      isStoreOwnerOrAdmin: () => true,
      fetchFullStoreBySlug: async () => fakeStore,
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
    const whUrl = `${baseUrl}/api/chatbot/webhook/store-fixes?secret=test-webhook-secret`;

    const postWh = async (payload: any) => {
      const resp = await originalFetch(whUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      assert.equal(resp.status, 200);
      return resp.json();
    };

    // Capture SSE events
    const sseEvents: any[] = [];
    const mockSseRes: any = {
      setHeader: () => {},
      flushHeaders: () => {},
      write: (chunk: string) => {
        for (const line of String(chunk).split('\n')) {
          if (line.startsWith('data: ')) {
            try {
              sseEvents.push(JSON.parse(line.slice(6)));
            } catch {
              /* ignore keepalive */
            }
          }
        }
      },
    };
    const unsubscribeSse = subscribeStoreEvents('store-fixes', mockSseRes);

    try {
      // ---------------------------------------------------------------------
      // Test A: Personal / casual messages at menu step MUST stay silent (0 spam)
      // ---------------------------------------------------------------------
      const tsNow = Math.floor(Date.now() / 1000);
      await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          key: { remoteJid: '11122233344455@lid', remoteJidAlt: '51911111111@s.whatsapp.net', fromMe: false, id: 'p-1' },
          pushName: 'Ex',
          message: { conversation: 'Y eso ??' },
          messageTimestamp: tsNow,
        },
      });
      await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          key: { remoteJid: '11122233344455@lid', remoteJidAlt: '51911111111@s.whatsapp.net', fromMe: false, id: 'p-2' },
          pushName: 'Ex',
          message: { conversation: 'Es enserio' },
          messageTimestamp: tsNow + 1,
        },
      });
      await sleep(220);
      assert.equal(sentTexts.length, 0, 'Bot MUST NOT reply with menu to casual messages like "Y eso ??" / "Es enserio"');

      // ---------------------------------------------------------------------
      // Test B: Duplicate webhooks (same id & missing id) send ONLY 1 bot reply
      // ---------------------------------------------------------------------
      await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          key: { remoteJid: '22233344455566@lid', remoteJidAlt: '51922222222@s.whatsapp.net', fromMe: false, id: 'dup-id-1' },
          pushName: 'Cliente Dup',
          message: { conversation: 'Hola' },
          messageTimestamp: tsNow,
        },
      });
      // Exact duplicate ID right away
      const dupRes1 = await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          key: { remoteJid: '22233344455566@lid', remoteJidAlt: '51922222222@s.whatsapp.net', fromMe: false, id: 'dup-id-1' },
          pushName: 'Cliente Dup',
          message: { conversation: 'Hola' },
          messageTimestamp: tsNow,
        },
      });
      assert.equal(dupRes1.ignored, 'duplicate_webhook');

      await waitFor(() => sentTexts.length === 1);
      await sleep(180);
      assert.equal(sentTexts.length, 1, 'Duplicate webhook must not trigger a second reply');

      // Sending "Hola" again right away -> anti-repeat suppresses identical menu
      await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          key: { remoteJid: '22233344455566@lid', remoteJidAlt: '51922222222@s.whatsapp.net', fromMe: false, id: 'dup-id-2' },
          pushName: 'Cliente Dup',
          message: { conversation: 'Hola' },
          messageTimestamp: tsNow + 2,
        },
      });
      await sleep(220);
      assert.equal(sentTexts.length, 1, 'Anti-repeat should suppress back-to-back identical greeting menu');

      // Missing extMsgId retry dedup check
      const countBeforeNoId = sentTexts.length;
      const fixedTs = tsNow + 5;
      await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          key: { remoteJid: '33344455566677@lid', remoteJidAlt: '51933333333@s.whatsapp.net', fromMe: false },
          pushName: 'Sin ID',
          message: { conversation: 'Hola' },
          messageTimestamp: fixedTs,
        },
      });
      const dupNoIdRes = await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          key: { remoteJid: '33344455566677@lid', remoteJidAlt: '51933333333@s.whatsapp.net', fromMe: false },
          pushName: 'Sin ID',
          message: { conversation: 'Hola' },
          messageTimestamp: fixedTs,
        },
      });
      assert.equal(dupNoIdRes.ignored, 'duplicate_webhook');
      await waitFor(() => sentTexts.length === countBeforeNoId + 1);
      await sleep(180);
      assert.equal(sentTexts.length, countBeforeNoId + 1, 'Retry without externalMessageId must reply only once');

      // ---------------------------------------------------------------------
      // Test C: Unreadable audio/video -> polite notice + PERSONAL handoff; casual sticker -> silent
      // ---------------------------------------------------------------------
      const beforeMedia = sentTexts.length;
      sseEvents.length = 0;
      await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          key: { remoteJid: '51944444444@s.whatsapp.net', fromMe: false, id: 'aud-1' },
          pushName: 'Media User',
          message: { audioMessage: { seconds: 5 } },
          messageTimestamp: tsNow,
        },
      });
      await waitFor(() =>
        sentTexts.length === beforeMedia + 1 &&
        sseEvents.some((e) => e.type === 'message:created' && e.message?.externalMessageId === 'aud-1')
      );
      assert.ok(
        sentTexts[sentTexts.length - 1].text.includes('No pude escuchar bien ese audio'),
        'Unreadable incoming audio must reply with polite unreadable-audio notice'
      );
      const audioConv = (await listConversationsForStore(dummyPrisma, 'store-fixes')).find((c) =>
        c.customerPhone.includes('51944444444')
      );
      assert.equal(audioConv?.mode, 'PERSONAL', 'Unreadable incoming audio must switch conversation to PERSONAL');
      assert.equal(audioConv?.pauseReason, 'handoff', 'Unreadable audio pauseReason must be handoff');

      const beforeVidMedia = sentTexts.length;
      await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          key: { remoteJid: '51944444445@s.whatsapp.net', fromMe: false, id: 'vid-personal-1' },
          pushName: 'Video User',
          message: { videoMessage: { mimetype: 'video/mp4' } },
          messageTimestamp: tsNow,
        },
      });
      await waitFor(() =>
        sentTexts.length === beforeVidMedia + 1 &&
        sseEvents.some((e) => e.type === 'message:created' && e.message?.externalMessageId === 'vid-personal-1')
      );
      assert.ok(
        sentTexts[sentTexts.length - 1].text.includes('No pude abrir bien ese archivo multimedia'),
        'Unreadable incoming video must reply with polite unreadable-media notice'
      );
      const vidConv = (await listConversationsForStore(dummyPrisma, 'store-fixes')).find((c) =>
        c.customerPhone.includes('51944444445')
      );
      assert.equal(vidConv?.mode, 'PERSONAL', 'Unreadable incoming video must switch conversation to PERSONAL');
      assert.equal(vidConv?.pauseReason, 'handoff', 'Unreadable video pauseReason must be handoff');

      const beforeSticker = sentTexts.length;
      await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          key: { remoteJid: '51944444446@s.whatsapp.net', fromMe: false, id: 'stk-1' },
          pushName: 'Sticker User',
          message: { stickerMessage: {} },
          messageTimestamp: tsNow + 1,
        },
      });
      await sleep(220);
      assert.equal(
        sentTexts.length,
        beforeSticker,
        'Casual sticker must NOT trigger bot reply'
      );

      // ---------------------------------------------------------------------
      // Test D: In-flight IsFromMe echo vs Genuine WhatsApp store owner message
      // ---------------------------------------------------------------------
      clearOutgoingEchoTracker();
      holdNextSend = true;
      const inFlightSendPromise = sendEvolutionTextMessage(
        'lidini_fixes',
        '51955555555@s.whatsapp.net',
        'Mensaje enviado desde el bot'
      );
      await sleep(20);
      const raceEchoRes = await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          Info: {
            Chat: '51955555555@s.whatsapp.net',
            Sender: '51900000000@s.whatsapp.net',
            IsFromMe: true,
            ID: 'race-echo-ext-id',
            Timestamp: new Date().toISOString(),
          },
          Message: { conversation: 'Mensaje enviado desde el bot' },
        },
      });
      assert.equal(raceEchoRes.ignored, 'from_me_echo', 'In-flight bot echo must be ignored even before /send/text resolves');
      holdNextSend = false;
      releaseHeldSend?.();
      await inFlightSendPromise;

      // Now simulate normal conversation flow with @lid + realPhone:
      const beforeConvCount = sentTexts.length;
      await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          Info: {
            Chat: '44556677889900@lid',
            Sender: '44556677889900@lid',
            SenderAlt: '51966666666@s.whatsapp.net',
            IsFromMe: false,
            ID: 'cust-lid-msg-1',
            PushName: 'Cliente WhatsApp',
            Timestamp: new Date().toISOString(),
          },
          Message: { conversation: 'Hola' },
        },
      });
      await waitFor(() => sentTexts.length === beforeConvCount + 1);
      const botSent = sentTexts[sentTexts.length - 1];

      // Echo of that bot reply arriving as IsFromMe=true must be ignored and NOT flip to PERSONAL
      const botEchoRes = await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          Info: {
            Chat: '44556677889900@lid',
            Sender: '51900000000@s.whatsapp.net',
            RecipientAlt: '51966666666@s.whatsapp.net',
            IsFromMe: true,
            ID: botSent.id,
            Timestamp: new Date().toISOString(),
          },
          Message: { conversation: botSent.text },
        },
      });
      assert.equal(botEchoRes.ignored, 'from_me_echo', 'Bot reply echo must be ignored');

      // Store owner now writes directly from WhatsApp app (using @s.whatsapp.net for same customer!)
      sseEvents.length = 0;
      const ownerWaRes = await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          Info: {
            Chat: '51966666666@s.whatsapp.net',
            Sender: '51900000000@s.whatsapp.net',
            PushName: 'Multinovedades TJ Owner',
            IsFromMe: true,
            ID: 'owner-manual-wa-1',
            Timestamp: new Date().toISOString(),
          },
          Message: { conversation: 'Hola! Te atiendo directo por aquí' },
        },
      });
      assert.equal(ownerWaRes.synced, 'store_whatsapp');

      await waitFor(() =>
        sseEvents.some(
          (e) =>
            e.type === 'message:created' &&
            e.message?.sender === 'store' &&
            e.message?.externalMessageId === 'owner-manual-wa-1'
        )
      );

      const syncEvent = sseEvents.find(
        (e) => e.type === 'message:created' && e.message?.externalMessageId === 'owner-manual-wa-1'
      );
      assert.equal(syncEvent.conversationPatch?.mode, 'PERSONAL', 'SSE event must update mode to PERSONAL');

      const allConvs = await listConversationsForStore(dummyPrisma, 'store-fixes');
      const matchingClientConvs = allConvs.filter(
        (c) => c.realPhone === '51966666666' || c.customerPhone.includes('44556677889900')
      );
      assert.equal(
        matchingClientConvs.length,
        1,
        'Owner message on @s.whatsapp.net must unify into existing @lid conversation (not duplicate)'
      );
      const unifiedConv = matchingClientConvs[0];
      assert.equal(unifiedConv.mode, 'PERSONAL', 'Conversation must automatically switch to PERSONAL');
      assert.equal(
        unifiedConv.customerName,
        'Cliente WhatsApp',
        'Owner PushName must NEVER overwrite customerName'
      );
      assert.ok(
        unifiedConv.messages.some(
          (m) => m.sender === 'store' && m.text === 'Hola! Te atiendo directo por aquí'
        ),
        'Owner WhatsApp message must be saved in conversation history'
      );

      // Customer sends next message -> bot MUST NOT auto-reply because mode is now PERSONAL
      const sentBeforeNextClient = sentTexts.length;
      await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          Info: {
            Chat: '44556677889900@lid',
            SenderAlt: '51966666666@s.whatsapp.net',
            IsFromMe: false,
            ID: 'cust-lid-msg-2',
            Timestamp: new Date().toISOString(),
          },
          Message: { conversation: 'Quiero 2 Café Latte' },
        },
      });
      await sleep(220);
      assert.equal(
        sentTexts.length,
        sentBeforeNextClient,
        'Bot MUST stay disabled (PERSONAL) after owner replied from WhatsApp'
      );

      // ---------------------------------------------------------------------
      // Test E: Owner intervenes on WhatsApp while customer debounce is pending
      // ---------------------------------------------------------------------
      const beforeDebounceCount = sentTexts.length;
      await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          key: { remoteJid: '51977777777@s.whatsapp.net', fromMe: false, id: 'deb-cust-1' },
          pushName: 'Cliente Debounce',
          message: { conversation: 'Hola' },
          messageTimestamp: Math.floor(Date.now() / 1000),
        },
      });
      await sleep(30); // Inside 120ms debounce window
      await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          key: { remoteJid: '51977777777@s.whatsapp.net', fromMe: true, id: 'deb-owner-1' },
          message: { conversation: 'Ya te respondo' },
          messageTimestamp: Math.floor(Date.now() / 1000),
        },
      });
      await sleep(250);
      assert.equal(
        sentTexts.length,
        beforeDebounceCount,
        'Canceling pending debounce on owner WhatsApp message must stop scheduled bot reply'
      );

      // ---------------------------------------------------------------------
      // Test F: Wrong instanceName is ignored cleanly
      // ---------------------------------------------------------------------
      const wrongInst = await postWh({
        event: 'MESSAGE',
        instance: 'otra_instancia_vieja',
        data: {
          key: { remoteJid: '51988888888@s.whatsapp.net', fromMe: false, id: 'wrong-inst-1' },
          message: { conversation: 'Hola' },
          messageTimestamp: Math.floor(Date.now() / 1000),
        },
      });
      assert.equal(wrongInst.ignored, 'instance_mismatch');

      // ---------------------------------------------------------------------
      // Test G: Excluded phone numbers never trigger bot replies (while still syncing to inbox)
      // ---------------------------------------------------------------------
      const exclResp = await originalFetch(`${baseUrl}/api/chatbot/excluded-phones`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          excludedPhones: ['+51 991-112-233', '992233445', '123', '+51 991-112-233'],
        }),
      });
      assert.equal(exclResp.status, 200);
      const exclJson: any = await exclResp.json();
      assert.equal(exclJson.success, true);
      assert.deepEqual(exclJson.config.excludedPhones, ['51991112233', '992233445']);

      const sentBeforeExcl = sentTexts.length;
      sseEvents.length = 0;

      // Exact E.164 match sending "Hola" -> saved in inbox, 0 bot reply
      await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          key: { remoteJid: '51991112233@s.whatsapp.net', fromMe: false, id: 'excl-1' },
          pushName: 'Hermano',
          message: { conversation: 'Hola' },
          messageTimestamp: Math.floor(Date.now() / 1000),
        },
      });

      // Local 9-digit exclusion matching full 51992233445 on @lid via SenderAlt -> saved in inbox, 0 bot reply
      await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          Info: {
            Chat: '77889900112233@lid',
            Sender: '77889900112233@lid',
            SenderAlt: '51992233445@s.whatsapp.net',
            IsFromMe: false,
            ID: 'excl-2',
            PushName: 'Proveedor',
            Timestamp: new Date().toISOString(),
          },
          Message: { conversation: '3' },
        },
      });

      await waitFor(() =>
        sseEvents.some((e) => e.type === 'message:created' && e.message?.externalMessageId === 'excl-2')
      );
      await sleep(250);
      assert.equal(
        sentTexts.length,
        sentBeforeExcl,
        'Excluded numbers MUST NOT receive any bot reply even for "Hola" or menu option "3"'
      );

      // Verify excluded conversations default to PERSONAL mode
      const convsDuringExcl = await listConversationsForStore(dummyPrisma, 'store-fixes');
      const exclConv1 = convsDuringExcl.find((c) => c.customerPhone.includes('51991112233'));
      const exclConv2 = convsDuringExcl.find((c) => c.realPhone === '51992233445');
      assert.equal(exclConv1?.mode, 'PERSONAL', 'Excluded number conversation must default to PERSONAL');
      assert.equal(exclConv2?.mode, 'PERSONAL', 'Excluded local-match conversation must default to PERSONAL');

      // Clicking "Devolver a la IA" on exclConv1 removes 51991112233 from excludedPhones & switches to IA
      assert.ok(exclConv1);
      const returnIaResp = await originalFetch(
        `${baseUrl}/api/chatbot/conversations/${encodeURIComponent(exclConv1.id)}/mode`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'IA' }),
        }
      );
      assert.equal(returnIaResp.status, 200);
      const returnIaJson: any = await returnIaResp.json();
      assert.equal(returnIaJson.success, true);
      assert.equal(returnIaJson.conversationPatch?.mode, 'IA');
      assert.deepEqual(
        returnIaJson.config?.excludedPhones,
        ['992233445'],
        'Devolver a la IA must automatically remove matching number from excludedPhones'
      );

      await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          key: { remoteJid: '51991112233@s.whatsapp.net', fromMe: false, id: 'excl-3' },
          pushName: 'Hermano',
          message: { conversation: 'Hola' },
          messageTimestamp: Math.floor(Date.now() / 1000),
        },
      });
      await waitFor(() => sentTexts.length === sentBeforeExcl + 1);

      // Also verify excluding an already-open IA conversation flips it to PERSONAL immediately
      const flipResp = await originalFetch(`${baseUrl}/api/chatbot/excluded-phones`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ excludedPhones: ['51991112233', '992233445'] }),
      });
      assert.equal(flipResp.status, 200);
      const flipJson: any = await flipResp.json();
      assert.ok(flipJson.personalConversationIds.includes(exclConv1.id));

      // ---------------------------------------------------------------------
      // Test H: Incoming Evolution Go images & media (nested wrappers, inline base64, ptvMessage)
      // ---------------------------------------------------------------------
      const downloadMediaRequests: any[] = [];
      const uploadedMediaRecords: Array<{ name: string; mimeType: string; size: number }> = [];
      const prevFetch = globalThis.fetch;
      const samplePngBase64 =
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

      const samplePtvBytes = Buffer.from('00000018667479706d703432000000007074763169736f6d', 'hex');
      const sampleVideoBytes = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex');
      const sampleAudioBytes = Buffer.from('4f676753000200000000000000001234567800000000', 'hex');
      const samplePngBase64B =
        'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mNk+M9QzwAEjDAGACCKAoFF7n/NAAAAAElFTkSuQmCC';

      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        if (url.pathname === '/message/downloadmedia') {
          const reqBody = init?.body ? JSON.parse(String(init.body)) : {};
          downloadMediaRequests.push(reqBody);
          // Mirror real Evolution Go validation: must have top-level imageMessage/videoMessage/etc.
          const m = reqBody?.message || {};
          if (!m.imageMessage && !m.videoMessage && !m.audioMessage && !m.documentMessage && !m.stickerMessage) {
            return makeJsonResponse(500, { error: 'invalid media type' });
          }
          if (m.videoMessage) {
            if (m.videoMessage.directPath === '/fail-dl') {
              return makeJsonResponse(500, { error: 'download failed' });
            }
            const vidBuf =
              m.videoMessage.directPath === '/v/t62.7161-24/ptv' ? samplePtvBytes : sampleVideoBytes;
            return makeJsonResponse(200, {
              message: 'success',
              data: { base64: `data:video/mp4;base64,${vidBuf.toString('base64')}` },
            });
          }
          if (m.audioMessage) {
            return makeJsonResponse(200, {
              message: 'success',
              data: { base64: `data:audio/ogg;base64,${sampleAudioBytes.toString('base64')}` },
            });
          }
          const imgB64 =
            m.imageMessage?.directPath === '/v/t62.7118-24/distinct-b' ? samplePngBase64B : samplePngBase64;
          return makeJsonResponse(200, {
            message: 'success',
            data: { base64: `data:image/png;base64,${imgB64}` },
          });
        }
        return prevFetch(input, init);
      }) as typeof fetch;

      const mediaMod = createChatbotModule({
        prisma: dummyPrisma,
        getVerifiedAuth: async () => ({
          authenticated: true,
          user: { id: 'user-owner', email: 'owner@fixes.local' },
        }),
        getVerifiedAdminUser: async () => ({ authorized: false, status: 403 }),
        isStoreOwnerOrAdmin: () => true,
        fetchFullStoreBySlug: async () => fakeStore,
        fetchFullStoreByOwner: async () => fakeStore,
        uploadMediaBuffer: async (buf, name, mime) => {
          uploadedMediaRecords.push({ name, mimeType: mime, size: buf.length });
          return { url: `https://cdn.lidini.com/chatbot-media/${name}-${uploadedMediaRecords.length}` };
        },
      });

      const mediaApp = express();
      mediaApp.use(express.json({ limit: '30mb' }));
      mediaApp.post('/api/chatbot/webhook/:storeId', mediaMod.handleWebhook);
      const mediaServer = http.createServer(mediaApp);
      await new Promise<void>((resolve) => mediaServer.listen(0, '127.0.0.1', resolve));
      const mediaAddr = mediaServer.address() as any;
      const mediaWhUrl = `http://127.0.0.1:${mediaAddr.port}/api/chatbot/webhook/store-fixes?secret=test-webhook-secret`;

      try {
        // H1: Multi-level nested wrapper (ephemeralMessage -> associatedChildMessage -> imageMessage)
        const h1Resp = await originalFetch(mediaWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'Message',
            instanceName: 'lidini_fixes',
            data: {
              Info: {
                Chat: '51945524929@s.whatsapp.net',
                Sender: '51945524929@s.whatsapp.net',
                IsFromMe: false,
                ID: 'media-nested-img-1',
                PushName: 'Kaelos',
                Timestamp: new Date().toISOString(),
              },
              Message: {
                ephemeralMessage: {
                  message: {
                    associatedChildMessage: {
                      message: {
                        imageMessage: {
                          mimetype: 'image/png',
                          directPath: '/v/t62.7118-24/sample',
                          caption: 'Foto del comprobante',
                        },
                      },
                    },
                  },
                },
              },
            },
          }),
        });
        assert.equal(h1Resp.status, 200);
        await waitFor(() => uploadedMediaRecords.length >= 1);
        assert.equal(downloadMediaRequests.length, 1);
        assert.ok(
          downloadMediaRequests[0]?.message?.imageMessage &&
            !downloadMediaRequests[0]?.message?.ephemeralMessage,
          '/message/downloadmedia must receive unwrapped canonical { imageMessage }'
        );

        // H2: Evolution Go WebhookFiles inline base64 (>1.2MB JSON payload) skips /message/downloadmedia
        const bigPayloadPadding = Buffer.alloc(1_100_000, 1).toString('base64');
        const dlCountBeforeInline = downloadMediaRequests.length;
        const h2Resp = await originalFetch(mediaWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'Message',
            instanceName: 'lidini_fixes',
            data: {
              Info: {
                Chat: '51945524929@s.whatsapp.net',
                Sender: '51945524929@s.whatsapp.net',
                IsFromMe: false,
                ID: 'media-inline-b64-1',
                PushName: 'Kaelos',
                Timestamp: new Date().toISOString(),
              },
              Message: {
                base64: bigPayloadPadding,
                imageMessage: {
                  mimetype: 'image/jpeg',
                },
              },
            },
          }),
        });
        assert.equal(h2Resp.status, 200);
        await waitFor(() => uploadedMediaRecords.length >= 2);
        assert.equal(
          downloadMediaRequests.length,
          dlCountBeforeInline,
          'Inline Evolution Go base64 must be decoded directly without calling /message/downloadmedia'
        );

        // H3: ptvMessage maps to canonical { videoMessage } for Evolution Go DownloadMedia
        const h3Resp = await originalFetch(mediaWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'Message',
            instanceName: 'lidini_fixes',
            data: {
              Info: {
                Chat: '51945524929@s.whatsapp.net',
                Sender: '51945524929@s.whatsapp.net',
                IsFromMe: false,
                ID: 'media-ptv-1',
                PushName: 'Kaelos',
                Timestamp: new Date().toISOString(),
              },
              Message: {
                ptvMessage: {
                  mimetype: 'video/mp4',
                  directPath: '/v/t62.7161-24/ptv',
                },
              },
            },
          }),
        });
        assert.equal(h3Resp.status, 200);
        await waitFor(() => uploadedMediaRecords.length >= 3);
        assert.ok(
          downloadMediaRequests[downloadMediaRequests.length - 1]?.message?.videoMessage,
          'ptvMessage must be normalized to { videoMessage } when calling /message/downloadmedia'
        );

        const mediaConvs = await listConversationsForStore(dummyPrisma, 'store-fixes');
        const kaelosConv = mediaConvs.find((c) => c.customerPhone.includes('51945524929'));
        assert.ok(kaelosConv, 'Kaelos conversation must exist');
        const imgMsg = kaelosConv.messages.find((m) => m.externalMessageId === 'media-nested-img-1');
        const b64Msg = kaelosConv.messages.find((m) => m.externalMessageId === 'media-inline-b64-1');
        assert.ok(imgMsg?.mediaUrl?.includes('https://cdn.lidini.com/chatbot-media/'), 'Nested image must have stored mediaUrl');
        assert.equal(imgMsg?.mediaType, 'image');
        assert.ok(b64Msg?.mediaUrl?.includes('https://cdn.lidini.com/chatbot-media/'), 'Inline >1MB base64 image must have stored mediaUrl');

        // Test H1 payment voucher caption is analyzed via AI, sends configured transferMessage, and escalates to PERSONAL
        await waitFor(
          () =>
            listConversationsForStore(dummyPrisma, 'store-fixes').then(
              (convs) => convs.find((c) => c.customerPhone.includes('51945524929'))?.mode === 'PERSONAL'
            )
        );
        const sentToKaelosAfterH = sentTexts.filter((s) => s.number.includes('51945524929'));
        assert.ok(
          sentToKaelosAfterH.length >= 1,
          'Payment voucher image with default transferMessage must inform customer and escalate to PERSONAL'
        );

        // -------------------------------------------------------------------
        // Test I: Duplicate media webhooks with DIFFERENT externalMessageId
        // -------------------------------------------------------------------
        // I1: Identical video arriving twice with different Info.ID & different timestamps (no fileSha256)
        const kaelosAfterH = (await listConversationsForStore(dummyPrisma, 'store-fixes')).find((c) =>
          c.customerPhone.includes('51945524929')
        )!;
        assert.equal(kaelosAfterH.mode, 'PERSONAL', 'Payment voucher image must automatically switch conversation to PERSONAL');
        const uploadsBeforeI1 = uploadedMediaRecords.length;
        const msgsBeforeI1 = kaelosAfterH.messages.length;
        sseEvents.length = 0;

        await originalFetch(mediaWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'Message',
            instanceName: 'lidini_fixes',
            data: {
              Info: {
                Chat: '51945524929@s.whatsapp.net',
                Sender: '51945524929@s.whatsapp.net',
                IsFromMe: false,
                ID: 'A5423277C4BD4CA6ED2DDD208A4E64FC',
                PushName: 'Kaelos',
                Timestamp: new Date().toISOString(),
              },
              Message: {
                videoMessage: {
                  mimetype: 'video/mp4',
                  directPath: '/v/t62.7161-24/vid-1',
                },
              },
            },
          }),
        });
        await originalFetch(mediaWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'Message',
            instanceName: 'lidini_fixes',
            data: {
              Info: {
                Chat: '51945524929@s.whatsapp.net',
                Sender: '51945524929@s.whatsapp.net',
                IsFromMe: false,
                ID: 'A524B16C815E4BC89E07808283A4A0E1',
                PushName: 'Kaelos',
                Timestamp: new Date(Date.now() + 4900).toISOString(),
              },
              Message: {
                videoMessage: {
                  mimetype: 'video/mp4',
                  directPath: '/v/t62.7161-24/vid-2',
                },
              },
            },
          }),
        });

        await waitFor(() => uploadedMediaRecords.length === uploadsBeforeI1 + 1);
        await sleep(220);
        assert.equal(
          uploadedMediaRecords.length,
          uploadsBeforeI1 + 1,
          'Duplicate video with different externalMessageId must upload to R2 ONLY ONCE'
        );
        const videoSseCreated = sseEvents.filter(
          (e) => e.type === 'message:created' && e.message?.mediaType === 'video' && e.message?.sender === 'client'
        );
        assert.equal(videoSseCreated.length, 1, 'Duplicate video must emit ONLY 1 SSE message:created event');

        const afterI1Conv = (await listConversationsForStore(dummyPrisma, 'store-fixes')).find((c) =>
          c.customerPhone.includes('51945524929')
        );
        assert.equal(
          afterI1Conv?.messages.length,
          msgsBeforeI1 + 1,
          'Duplicate video must persist ONLY 1 row in conversation history'
        );

        // I2: Identical audio arriving twice with different externalMessageId -> 1 upload, 1 row
        const uploadsBeforeI2 = uploadedMediaRecords.length;
        await originalFetch(mediaWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'Message',
            instanceName: 'lidini_fixes',
            data: {
              Info: {
                Chat: '51945524929@s.whatsapp.net',
                Sender: '51945524929@s.whatsapp.net',
                IsFromMe: false,
                ID: 'A5AUD1111',
                PushName: 'Kaelos',
                Timestamp: new Date().toISOString(),
              },
              Message: {
                audioMessage: {
                  mimetype: 'audio/ogg; codecs=opus',
                  seconds: 4,
                  directPath: '/v/t62.7114-24/aud-1',
                },
              },
            },
          }),
        });
        await originalFetch(mediaWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'Message',
            instanceName: 'lidini_fixes',
            data: {
              Info: {
                Chat: '51945524929@s.whatsapp.net',
                Sender: '51945524929@s.whatsapp.net',
                IsFromMe: false,
                ID: 'A5AUD2222',
                PushName: 'Kaelos',
                Timestamp: new Date(Date.now() + 4500).toISOString(),
              },
              Message: {
                audioMessage: {
                  mimetype: 'audio/ogg; codecs=opus',
                  seconds: 4,
                  directPath: '/v/t62.7114-24/aud-2',
                },
              },
            },
          }),
        });
        await waitFor(() => uploadedMediaRecords.length === uploadsBeforeI2 + 1);
        await sleep(220);
        assert.equal(
          uploadedMediaRecords.length,
          uploadsBeforeI2 + 1,
          'Duplicate audio with different externalMessageId must upload & persist ONLY ONCE'
        );

        // I3: Pre-download token dedup when fileSha256 matches (even across Buffer-JSON vs base64)
        const dlBeforeI3 = downloadMediaRequests.length;
        const uploadsBeforeI3 = uploadedMediaRecords.length;
        const fakeShaBytes = Buffer.from('0123456789abcdef0123456789abcdef', 'hex');
        const i3FirstResp = await originalFetch(mediaWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'Message',
            instanceName: 'lidini_fixes',
            data: {
              Info: {
                Chat: '51945524929@s.whatsapp.net',
                Sender: '51945524929@s.whatsapp.net',
                IsFromMe: false,
                ID: 'A5IMG_TOKEN_1',
                PushName: 'Kaelos',
                Timestamp: new Date().toISOString(),
              },
              Message: {
                imageMessage: {
                  mimetype: 'image/png',
                  fileSha256: fakeShaBytes.toString('base64'),
                  directPath: '/v/t62.7118-24/token-img-1',
                  caption: 'Misma foto',
                },
              },
            },
          }),
        });
        assert.equal(i3FirstResp.status, 200);
        const i3DupResp = await originalFetch(mediaWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'Message',
            instanceName: 'lidini_fixes',
            data: {
              Info: {
                Chat: '51945524929@s.whatsapp.net',
                Sender: '51945524929@s.whatsapp.net',
                IsFromMe: false,
                ID: 'A5IMG_TOKEN_2',
                PushName: 'Kaelos',
                Timestamp: new Date(Date.now() + 4200).toISOString(),
              },
              Message: {
                imageMessage: {
                  mimetype: 'image/png',
                  fileSha256: { type: 'Buffer', data: Array.from(fakeShaBytes) },
                  directPath: '/v/t62.7118-24/token-img-2',
                  caption: 'Misma foto',
                },
              },
            },
          }),
        });
        assert.equal(i3DupResp.status, 200);
        const i3DupJson: any = await i3DupResp.json();
        assert.equal(
          i3DupJson.ignored,
          'duplicate_media_token',
          'Matching fileSha256 must block duplicate webhook pre-download'
        );
        await waitFor(() => uploadedMediaRecords.length === uploadsBeforeI3 + 1);
        await sleep(180);
        assert.equal(
          downloadMediaRequests.length,
          dlBeforeI3 + 1,
          '/message/downloadmedia must be called ONLY ONCE when fileSha256 matches'
        );

        // I4: Two genuinely DIFFERENT images sent back-to-back MUST both be saved (0 false positives)
        const uploadsBeforeI4 = uploadedMediaRecords.length;
        const msgsBeforeI4 = (
          await listConversationsForStore(dummyPrisma, 'store-fixes')
        ).find((c) => c.customerPhone.includes('51945524929'))!.messages.length;

        await originalFetch(mediaWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'Message',
            instanceName: 'lidini_fixes',
            data: {
              Info: {
                Chat: '51945524929@s.whatsapp.net',
                Sender: '51945524929@s.whatsapp.net',
                IsFromMe: false,
                ID: 'A5IMG_DISTINCT_A',
                PushName: 'Kaelos',
                Timestamp: new Date().toISOString(),
              },
              Message: {
                imageMessage: {
                  mimetype: 'image/png',
                  directPath: '/v/t62.7118-24/distinct-a',
                },
              },
            },
          }),
        });
        await originalFetch(mediaWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'Message',
            instanceName: 'lidini_fixes',
            data: {
              Info: {
                Chat: '51945524929@s.whatsapp.net',
                Sender: '51945524929@s.whatsapp.net',
                IsFromMe: false,
                ID: 'A5IMG_DISTINCT_B',
                PushName: 'Kaelos',
                Timestamp: new Date(Date.now() + 1000).toISOString(),
              },
              Message: {
                imageMessage: {
                  mimetype: 'image/png',
                  directPath: '/v/t62.7118-24/distinct-b',
                },
              },
            },
          }),
        });
        await waitFor(() => uploadedMediaRecords.length === uploadsBeforeI4 + 2);
        const afterI4Conv = (await listConversationsForStore(dummyPrisma, 'store-fixes')).find((c) =>
          c.customerPhone.includes('51945524929')
        );
        assert.equal(
          afterI4Conv?.messages.length,
          msgsBeforeI4 + 2,
          'Two genuinely different images sent 1s apart MUST BOTH be persisted'
        );

        // I5: Failed download fallback media deduplication across different extMsgId
        const dlBeforeI5 = downloadMediaRequests.length;
        const msgsBeforeI5 = afterI4Conv!.messages.length;
        await originalFetch(mediaWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'Message',
            instanceName: 'lidini_fixes',
            data: {
              Info: {
                Chat: '51945524929@s.whatsapp.net',
                Sender: '51945524929@s.whatsapp.net',
                IsFromMe: false,
                ID: 'A5FAIL_1',
                PushName: 'Kaelos',
                Timestamp: new Date().toISOString(),
              },
              Message: {
                videoMessage: {
                  mimetype: 'video/mp4',
                  directPath: '/fail-dl',
                  fileLength: 99999,
                },
              },
            },
          }),
        });
        await originalFetch(mediaWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'Message',
            instanceName: 'lidini_fixes',
            data: {
              Info: {
                Chat: '51945524929@s.whatsapp.net',
                Sender: '51945524929@s.whatsapp.net',
                IsFromMe: false,
                ID: 'A5FAIL_2',
                PushName: 'Kaelos',
                Timestamp: new Date(Date.now() + 3800).toISOString(),
              },
              Message: {
                videoMessage: {
                  mimetype: 'video/mp4',
                  directPath: '/fail-dl',
                  fileLength: 99999,
                },
              },
            },
          }),
        });
        await waitFor(
          () =>
            sseEvents.some(
              (e) => e.type === 'message:created' && e.message?.externalMessageId === 'A5FAIL_1'
            ) && downloadMediaRequests.length >= dlBeforeI5 + 4
        );
        await sleep(150);
        const afterI5Conv = (await listConversationsForStore(dummyPrisma, 'store-fixes')).find((c) =>
          c.customerPhone.includes('51945524929')
        );
        assert.equal(
          afterI5Conv?.messages.length,
          msgsBeforeI5 + 1,
          'Duplicate fallback media (download failure) must persist ONLY ONCE'
        );
      } finally {
        await sleep(160);
        await new Promise<void>((resolve) => mediaServer.close(() => resolve()));
        globalThis.fetch = prevFetch;
      }

      // ---------------------------------------------------------------------
      // Test J: Online storefront order with tracking link MUST NOT create duplicate bot cart
      // ---------------------------------------------------------------------
      const { detectStorefrontOnlineOrder } = await import('../server/chatbot/aiEngine');
      assert.deepEqual(
        detectStorefrontOnlineOrder(
          '*NUEVO PEDIDO #ORD-XJ8TC0*\n*Rastreo en vivo:* https://orders.lidini.com/?id=ORD-XJ8TC0',
          'https://lidini.com/tiendafixes'
        ),
        { orderId: 'ORD-XJ8TC0', trackingUrl: 'https://orders.lidini.com/?id=ORD-XJ8TC0' }
      );
      assert.equal(
        detectStorefrontOnlineOrder(
          'Hola quiero este producto https://lidini.com/tiendafixes/producto/cafe?id=prod-1',
          'https://lidini.com/tiendafixes'
        ),
        null,
        'Storefront product link must NOT be misclassified as an already-placed order'
      );

      const sentForOnlineBefore = sentTexts.filter((s) => s.number.includes('51987001122')).length;
      const onlineOrderPayloadText = [
        '*NUEVO PEDIDO #ORD-XJ8TC0*',
        '*Cliente:* Jhon doe',
        '*Método de entrega:* Retiro en el comercio',
        '',
        '*DETALLE DEL PEDIDO:*',
        '• 1x Café Latte - S/ 15.00',
        '',
        '*TOTAL:* S/ 15.00 PEN',
        '',
        '*Rastreo en vivo:* https://orders.lidini.com/?id=ORD-XJ8TC0',
      ].join('\n');

      await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          Info: {
            Chat: '51987001122@s.whatsapp.net',
            Sender: '51987001122@s.whatsapp.net',
            IsFromMe: false,
            ID: 'online-order-wa-1',
            PushName: 'Jhon doe',
            Timestamp: new Date().toISOString(),
          },
          Message: { conversation: onlineOrderPayloadText },
        },
      });

      await waitFor(
        () => sentTexts.filter((s) => s.number.includes('51987001122')).length >= sentForOnlineBefore + 1,
        10000
      );
      await sleep(80);
      const onlineReplies = sentTexts
        .filter((s) => s.number.includes('51987001122'))
        .slice(sentForOnlineBefore);
      const onlineReply = onlineReplies.map((r) => r.text).join('\n');
      assert.ok(
        onlineReply.includes('#ORD-XJ8TC0') &&
          onlineReply.includes('https://orders.lidini.com/?id=ORD-XJ8TC0'),
        'Reply must acknowledge registered online order ID and tracking URL'
      );
      assert.ok(
        !onlineReply.includes('¡Anotado!') &&
          !onlineReply.includes('finalizar') &&
          !onlineReply.includes('no es necesario generarlo de nuevo'),
        'Bot MUST NOT add storefront order items to a new bot cart, prompt to finalize, or include removed phrase'
      );

      const onlineConv = (await listConversationsForStore(dummyPrisma, 'store-fixes')).find((c) =>
        c.customerPhone.includes('51987001122')
      );
      assert.ok(
        onlineConv?.messages.some(
          (m) => m.sender === 'bot' && m.text.includes('#ORD-XJ8TC0') && !m.text.includes('¡Anotado!')
        ),
        'Persisted bot reply in conversation must confirm registered online order without creating duplicate cart'
      );
      assert.equal(onlineConv?.cartData?.items?.length || 0, 0, 'Bot cart MUST remain empty');
      assert.equal(onlineConv?.cartData?.step, 'menu', 'Bot step MUST reset to menu');

      // ---------------------------------------------------------------------
      // Test K: Order status queries (explicit code, phone lookup, missing, modify/cancel)
      // ---------------------------------------------------------------------
      const { extractOrderCodeFromText } = await import('../server/chatbot/aiEngine');
      assert.equal(extractOrderCodeFromText('Hola, consulto por mi pedido ORD-89XU37'), 'ORD-89XU37');
      assert.equal(extractOrderCodeFromText('mi pedido #ord-ab1234'), 'ORD-AB1234');
      assert.equal(extractOrderCodeFromText('como va mi orden?'), null);

      const orderStatusStore = { ...fakeStore, id: 'store-order-status' };
      await updateChatbotConfig(dummyPrisma, 'store-order-status', {
        evolutionInstanceName: 'lidini_fixes',
        connectionStatus: 'connected',
        hasConnectedBefore: true,
        connectedPhone: '51900000000',
      });

      const mockOrdersDb = [
        {
          id: 'ORD-89XU37',
          storeId: 'store-order-status',
          status: 'Enviado',
          amount: 45,
          currency: 'PEN',
          customerPhone: '51945524929',
          deliveryMethod: 'Envío a domicilio',
          paymentMethod: 'Yape',
          chatbotConversationId: null,
          createdAt: new Date('2026-11-16T02:00:00Z'),
          items: [{ name: 'Café Latte', quantity: 3 }],
        },
        {
          id: 'ORD-55AB12',
          storeId: 'store-order-status',
          status: 'Confirmado',
          amount: 15,
          currency: 'PEN',
          customerPhone: '+51987009988',
          deliveryMethod: 'Retiro en tienda',
          paymentMethod: 'Efectivo',
          chatbotConversationId: null,
          createdAt: new Date('2026-11-16T03:00:00Z'),
          items: [{ name: 'Café Latte', quantity: 1 }],
        },
      ];

      const orderStatusPrisma: any = {
        order: {
          findFirst: async (args: any) => {
            const w = args?.where || {};
            return (
              mockOrdersDb.find((o) => {
                if (w.storeId && o.storeId !== w.storeId) return false;
                if (w.id) {
                  const targetId = typeof w.id === 'string' ? w.id : w.id.equals;
                  return o.id.toLowerCase() === String(targetId || '').toLowerCase();
                }
                if (Array.isArray(w.OR)) {
                  return w.OR.some((clause: any) => {
                    if (clause.chatbotConversationId && o.chatbotConversationId === clause.chatbotConversationId) {
                      return true;
                    }
                    if (typeof clause.customerPhone === 'string') {
                      return o.customerPhone === clause.customerPhone;
                    }
                    if (clause.customerPhone?.endsWith) {
                      return o.customerPhone.endsWith(clause.customerPhone.endsWith);
                    }
                    return false;
                  });
                }
                return false;
              }) || null
            );
          },
        },
      };

      const orderStatusMod = createChatbotModule({
        prisma: orderStatusPrisma,
        getVerifiedAuth: async () => ({
          authenticated: true,
          user: { id: 'user-owner', email: 'owner@fixes.local' },
        }),
        getVerifiedAdminUser: async () => ({ authorized: false, status: 403 }),
        isStoreOwnerOrAdmin: () => true,
        fetchFullStoreBySlug: async () => orderStatusStore,
        fetchFullStoreByOwner: async () => orderStatusStore,
      });

      const orderStatusApp = express();
      orderStatusApp.use(express.json());
      orderStatusApp.post('/api/chatbot/webhook/:storeId', orderStatusMod.handleWebhook);
      const orderStatusServer = http.createServer(orderStatusApp);
      await new Promise<void>((resolve) => orderStatusServer.listen(0, '127.0.0.1', resolve));
      const orderStatusAddr = orderStatusServer.address() as any;
      const orderStatusWhUrl = `http://127.0.0.1:${orderStatusAddr.port}/api/chatbot/webhook/store-order-status?secret=test-webhook-secret`;

      try {
        // K1: Customer sends "Hola, consulto por mi pedido ORD-89XU37"
        const k1Before = sentTexts.filter((s) => s.number.includes('51945524929')).length;
        const k1Resp = await originalFetch(orderStatusWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'MESSAGE',
            instance: 'lidini_fixes',
            data: {
              Info: {
                Chat: '51945524929@s.whatsapp.net',
                Sender: '51945524929@s.whatsapp.net',
                IsFromMe: false,
                ID: 'status-query-k1',
                PushName: 'Kaelos',
                Timestamp: new Date().toISOString(),
              },
              Message: { conversation: 'Hola, consulto por mi pedido ORD-89XU37' },
            },
          }),
        });
        assert.equal(k1Resp.status, 200);
        await waitFor(
          () => sentTexts.filter((s) => s.number.includes('51945524929')).length >= k1Before + 1
        );
        await sleep(80);
        const k1Reply = sentTexts
          .filter((s) => s.number.includes('51945524929'))
          .slice(k1Before)
          .map((s) => s.text)
          .join('\n');
        assert.ok(k1Reply.includes('#ORD-89XU37'), 'Status reply must mention #ORD-89XU37');
        assert.ok(k1Reply.includes('Enviado'), 'Status reply must include real DB status "Enviado"');
        assert.ok(!k1Reply.includes('No puedo consultar'), 'Must NOT refuse order status lookup');

        // K2: Customer asks without code "¿En qué estado está mi pedido?" -> matches via phone
        const k2Before = sentTexts.filter((s) => s.number.includes('51987009988')).length;
        const k2Resp = await originalFetch(orderStatusWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'MESSAGE',
            instance: 'lidini_fixes',
            data: {
              Info: {
                Chat: '99110022334455@lid',
                Sender: '99110022334455@lid',
                SenderAlt: '51987009988@s.whatsapp.net',
                IsFromMe: false,
                ID: 'status-query-k2',
                PushName: 'Cliente K2',
                Timestamp: new Date().toISOString(),
              },
              Message: { conversation: '¿En qué estado está mi pedido?' },
            },
          }),
        });
        assert.equal(k2Resp.status, 200);
        await waitFor(
          () => sentTexts.filter((s) => s.number.includes('51987009988') || s.number.includes('99110022334455')).length >= k2Before + 1
        );
        await sleep(80);
        const k2Reply = sentTexts
          .filter((s) => s.number.includes('51987009988') || s.number.includes('99110022334455'))
          .slice(k2Before)
          .map((s) => s.text)
          .join('\n');
        assert.ok(k2Reply.includes('#ORD-55AB12'), 'Phone-matched lookup must return latest order #ORD-55AB12');
        assert.ok(k2Reply.includes('Confirmado'), 'Phone-matched lookup must show real status "Confirmado"');

        // K3: Unknown code "consulto por mi pedido ORD-NOEXISTE" -> silently switches to PERSONAL without replying
        const k3Before = sentTexts.filter((s) => s.number.includes('51966001122')).length;
        await originalFetch(orderStatusWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'MESSAGE',
            instance: 'lidini_fixes',
            data: {
              Info: {
                Chat: '51966001122@s.whatsapp.net',
                Sender: '51966001122@s.whatsapp.net',
                IsFromMe: false,
                ID: 'status-query-k3',
                PushName: 'Cliente K3',
                Timestamp: new Date().toISOString(),
              },
              Message: { conversation: 'consulto por mi pedido ORD-NOEXISTE' },
            },
          }),
        });
        await waitFor(async () => {
          const c = (await listConversationsForStore(orderStatusPrisma, 'store-order-status')).find((x) =>
            x.customerPhone.includes('51966001122')
          );
          return c?.mode === 'PERSONAL';
        });
        await sleep(80);
        const k3After = sentTexts.filter((s) => s.number.includes('51966001122')).length;
        assert.equal(k3After, k3Before, 'Unknown order lookup must switch silently to PERSONAL with 0 bot replies');
        const k3Conv = (await listConversationsForStore(orderStatusPrisma, 'store-order-status')).find((c) =>
          c.customerPhone.includes('51966001122')
        );
        assert.equal(k3Conv?.mode, 'PERSONAL', 'Unknown order lookup must auto-switch conversation to PERSONAL');
        assert.equal(
          k3Conv?.messages.some((m) => m.sender === 'bot'),
          false,
          'Unknown order lookup must not store any bot handoff message'
        );

        // K3b: "Como va mi orden" with no matching phone order -> silently switches to PERSONAL with 0 bot replies
        const k3bBefore = sentTexts.filter((s) => s.number.includes('51966009999')).length;
        await originalFetch(orderStatusWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'MESSAGE',
            instance: 'lidini_fixes',
            data: {
              Info: {
                Chat: '51966009999@s.whatsapp.net',
                Sender: '51966009999@s.whatsapp.net',
                IsFromMe: false,
                ID: 'status-query-k3b',
                PushName: 'Cliente K3b',
                Timestamp: new Date().toISOString(),
              },
              Message: { conversation: 'Como va mi orden' },
            },
          }),
        });
        await waitFor(async () => {
          const c = (await listConversationsForStore(orderStatusPrisma, 'store-order-status')).find((x) =>
            x.customerPhone.includes('51966009999')
          );
          return c?.mode === 'PERSONAL';
        });
        await sleep(80);
        assert.equal(
          sentTexts.filter((s) => s.number.includes('51966009999')).length,
          k3bBefore,
          '"Como va mi orden" without found orders must switch silently to PERSONAL with 0 bot replies'
        );

        // K4: Explicit cancel/modify silently auto-switches to PERSONAL with 0 bot replies
        const k4Before = sentTexts.filter((s) => s.number.includes('51945524929')).length;
        await originalFetch(orderStatusWhUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'MESSAGE',
            instance: 'lidini_fixes',
            data: {
              Info: {
                Chat: '51945524929@s.whatsapp.net',
                Sender: '51945524929@s.whatsapp.net',
                IsFromMe: false,
                ID: 'status-query-k4',
                PushName: 'Kaelos',
                Timestamp: new Date().toISOString(),
              },
              Message: { conversation: 'quiero cancelar mi pedido ORD-89XU37' },
            },
          }),
        });
        await waitFor(async () => {
          const c = (await listConversationsForStore(orderStatusPrisma, 'store-order-status')).find((x) =>
            x.customerPhone.includes('51945524929')
          );
          return c?.mode === 'PERSONAL';
        });
        await sleep(80);
        assert.equal(
          sentTexts.filter((s) => s.number.includes('51945524929')).length,
          k4Before,
          'Cancel/modify request must switch silently to PERSONAL with 0 bot replies'
        );
        const k4Conv = (await listConversationsForStore(orderStatusPrisma, 'store-order-status')).find((c) =>
          c.customerPhone.includes('51945524929')
        );
        assert.equal(k4Conv?.mode, 'PERSONAL', 'Cancel/modify request must auto-switch conversation to PERSONAL');

        // -------------------------------------------------------------------
        // Test L: Payment receipt & unresolvable questions auto-switch to PERSONAL
        // -------------------------------------------------------------------
        const { runChatbotAiTurn, createEmptyCartState } = await import('../server/chatbot/aiEngine');
        const testCtx = {
          storeId: 'store-fixes',
          username: 'tiendafixes',
          businessName: 'Multinovedades TJ',
          description: '',
          country: 'PE',
          language: 'es' as const,
          currencyCode: 'PEN',
          currencySymbol: 'S/',
          hideDecimals: false,
          whatsappNumber: '51900000000',
          personalPhone: '51900000000',
          address: '',
          instagramUser: '',
          facebookPage: '',
          tiktokUser: '',
          twitterUser: '',
          hasBusinessHours: false,
          businessHoursTimezone: 'America/Lima',
          schedules: [],
          minOrderGeneral: 0,
          minOrderPickup: null,
          minOrderDelivery: null,
          products: [
            {
              id: 'prod-1',
              name: 'Café Latte',
              price: 15,
              category: 'Bebidas',
              description: '',
              productType: 'simple',
              isAvailable: true,
              hasStock: true,
              manageStock: false,
              stockQuantity: null,
              variants: [],
            },
          ],
          categories: ['Bebidas'],
          paymentConfig: null,
          shippingZones: [],
          promoCodes: [],
          storeUrl: 'https://lidini.com/tiendafixes',
          openStatus: { isOpen: true, nextOpeningText: null, summaryLines: [] },
        };

        // L1: Payment voucher image description or "ya pague" -> silently escalates to PERSONAL
        const voucherTurn = await runChatbotAiTurn({
          message: '[Imagen enviada por el cliente]: Comprobante de transferencia Yape de S/ 15.00',
          customerPhone: '51912340001',
          rawState: createEmptyCartState(),
          ctx: testCtx,
          recentHistory: [{ sender: 'bot', text: '¡Hola!' }],
        });
        assert.equal(voucherTurn.escalateToPersonal, true, 'Payment voucher must auto-escalate to PERSONAL');
        assert.equal(voucherTurn.replyText, '', 'Payment voucher escalation must be silent');

        // L2: Unresolvable question in active store conversation -> silently escalates to PERSONAL
        const unresolvedTurn = await runChatbotAiTurn({
          message: '¿Emiten factura electrónica con RUC?',
          customerPhone: '51912340002',
          rawState: { ...createEmptyCartState(), step: 'browsing' },
          ctx: testCtx,
          recentHistory: [{ sender: 'bot', text: '¿Qué te gustaría pedir?' }],
        });
        assert.equal(unresolvedTurn.escalateToPersonal, true, 'Unresolvable active question must auto-escalate');
        assert.equal(unresolvedTurn.replyText, '', 'Unresolvable question escalation must be silent');

        // -------------------------------------------------------------------
        // Test M: Store/purchase intent recognition vs Personal WhatsApp chat silence
        // -------------------------------------------------------------------
        // M1: "Quiero comprar un pantalón qué tienes" -> must respond with catalog / available products
        const pantalonQueryTurn = await runChatbotAiTurn({
          message: 'Quiero comprar un pantalón qué tienes',
          customerPhone: '51912340010',
          rawState: createEmptyCartState(),
          ctx: testCtx,
          recentHistory: [],
          isFirstMessageEver: true,
        });
        assert.ok(
          pantalonQueryTurn.replyText.includes('Café Latte') &&
            pantalonQueryTurn.replyText.includes(testCtx.storeUrl),
          '"Quiero comprar un pantalón qué tienes" must respond with available catalog/products'
        );
        assert.equal(pantalonQueryTurn.nextState.step, 'browsing');

        // M2: "Quiero realizar un pedido" -> must ask what they want and share catalog link (NOT list products or 1/2/3/4 menu)
        const realizarPedidoTurn = await runChatbotAiTurn({
          message: 'Quiero realizar un pedido',
          customerPhone: '51912340011',
          rawState: createEmptyCartState(),
          ctx: testCtx,
          recentHistory: [],
          isFirstMessageEver: true,
        });
        assert.ok(
          realizarPedidoTurn.replyText.includes('Qué producto') &&
            realizarPedidoTurn.replyText.includes(testCtx.storeUrl) &&
            !realizarPedidoTurn.replyText.includes('Café Latte') &&
            !realizarPedidoTurn.replyText.includes('Información de la tienda'),
          '"Quiero realizar un pedido" must ask what product the user wants and link catalog without dumping products'
        );
        assert.equal(realizarPedidoTurn.nextState.step, 'browsing');

        // M2b: Large catalog (e.g. 1000 products) must NEVER dump 1000 products on start_order or view_catalog
        const largeCtx = {
          ...testCtx,
          products: Array.from({ length: 1000 }, (_, i) => ({
            id: `prod-${i + 1}`,
            name: `Producto ${i + 1}`,
            price: 10 + (i % 20),
            category: i % 2 === 0 ? 'Bebidas' : 'Postres',
            description: '',
            productType: 'simple',
            isAvailable: true,
            hasStock: true,
            manageStock: false,
            stockQuantity: null,
            variants: [],
          })),
        };
        const largeStartTurn = await runChatbotAiTurn({
          message: 'Realizar pedido',
          customerPhone: '51912340099',
          rawState: createEmptyCartState(),
          ctx: largeCtx,
          recentHistory: [],
          isFirstMessageEver: true,
        });
        assert.ok(!largeStartTurn.replyText.includes('Producto 1'), 'start_order must not list products');
        assert.ok(largeStartTurn.replyText.includes(largeCtx.storeUrl), 'start_order must include catalog URL');

        const largeCatalogTurn = await runChatbotAiTurn({
          message: '3',
          customerPhone: '51912340099',
          rawState: createEmptyCartState(),
          ctx: largeCtx,
          recentHistory: [],
        });
        assert.ok(!largeCatalogTurn.replyText.includes('Producto 1'), 'view_catalog with 1000 products must not list all products');
        assert.ok(
          largeCatalogTurn.replyText.includes(largeCtx.storeUrl) &&
            largeCatalogTurn.replyText.includes('Bebidas'),
          'view_catalog with 1000 products must share catalog link and categories'
        );

        // M3: Store info questions ("¿A qué hora abren?", "¿Dónde quedan?") -> store_info
        const storeHoursCtx = {
          ...testCtx,
          address: 'Av. Principal 123',
          hasBusinessHours: true,
          openStatus: { isOpen: true, nextOpeningText: null, summaryLines: ['Lun-Vie: 09:00 - 18:00'] },
        };
        const hoursTurn = await runChatbotAiTurn({
          message: '¿A qué hora abren?',
          customerPhone: '51912340012',
          rawState: createEmptyCartState(),
          ctx: storeHoursCtx,
          recentHistory: [],
          isFirstMessageEver: true,
        });
        assert.ok(hoursTurn.replyText.includes('Lun-Vie: 09:00 - 18:00'), 'Store hours question must reply with schedules');

        const locationTurn = await runChatbotAiTurn({
          message: '¿Dónde quedan?',
          customerPhone: '51912340013',
          rawState: createEmptyCartState(),
          ctx: storeHoursCtx,
          recentHistory: [],
          isFirstMessageEver: true,
        });
        assert.ok(locationTurn.replyText.includes('Av. Principal 123'), 'Store location question must reply with address');

        // M4: Commerce inquiry on very first message ("¿Hacen envíos?") -> auto-escalates when shippingZones are missing,
        // and answers truthfully from real shippingZones when delivery is configured
        const shippingTurn = await runChatbotAiTurn({
          message: '¿Hacen envíos?',
          customerPhone: '51912340014',
          rawState: createEmptyCartState(),
          ctx: testCtx,
          recentHistory: [],
          isFirstMessageEver: true,
        });
        assert.equal(shippingTurn.escalateToPersonal, true, 'First-message shipping inquiry must escalate when no delivery field exists');
        assert.equal(shippingTurn.replyText, '', 'First-message shipping escalation must be silent');

        const configuredDeliveryCtx = {
          ...testCtx,
          minOrderDelivery: 30,
          shippingZones: [
            {
              id: 'zone-lima',
              name: 'Lima Metropolitana',
              regions: ['Lima'],
              deliveryTypes: [
                {
                  id: 'dt-pickup',
                  template: 'recojo_tienda',
                  label: 'Retiro en tienda',
                  costMode: 'gratis',
                  fixedCost: null,
                  minCost: null,
                  maxCost: null,
                  freeShippingFrom: null,
                  carrierReference: '',
                  pickupPointName: 'Tienda Principal',
                  pickupAddress: '',
                  requiredFields: ['nombre'],
                  deliverySchedules: [],
                },
                {
                  id: 'dt-delivery',
                  template: 'motorizado',
                  label: 'Envío a domicilio',
                  costMode: 'fijo',
                  fixedCost: 10,
                  minCost: null,
                  maxCost: null,
                  freeShippingFrom: null,
                  carrierReference: '',
                  pickupPointName: '',
                  pickupAddress: '',
                  requiredFields: ['nombre', 'direccion'],
                  deliverySchedules: [],
                },
              ],
            },
          ],
        };
        const configuredShippingTurn = await runChatbotAiTurn({
          message: '¿Hacen envíos?',
          customerPhone: '51912340015',
          rawState: createEmptyCartState(),
          ctx: configuredDeliveryCtx,
          recentHistory: [],
          isFirstMessageEver: true,
        });
        assert.notEqual(configuredShippingTurn.escalateToPersonal, true);
        assert.ok(
          configuredShippingTurn.replyText.includes('Envío a domicilio') &&
            configuredShippingTurn.replyText.includes('S/10') &&
            configuredShippingTurn.replyText.includes('S/30'),
          'When shippingZones exist, bot must reply with exact configured options, shipping cost, and minOrderDelivery'
        );

        const missingLocationTurn = await runChatbotAiTurn({
          message: '¿Dónde quedan?',
          customerPhone: '51912340016',
          rawState: createEmptyCartState(),
          ctx: testCtx,
          recentHistory: [],
          isFirstMessageEver: true,
        });
        assert.equal(
          missingLocationTurn.escalateToPersonal,
          true,
          'Location question when store address is empty must escalate silently without inventing'
        );
        assert.equal(missingLocationTurn.replyText, '', 'Missing location escalation must be silent');

        // M5: Personal chats ("Hola jose como estas", "Vamos a jugar mañana?", "Dónde estás?") MUST stay 100% silent
        // BOTH on cold start AND when bot history exists at menu step
        const personalMessages = [
          'Hola jose como estas',
          'Vamos a jugar mañana?',
          'Nos vemos a las 8 bro',
          '¿Dónde estás?',
          '¿Te envío la foto luego?',
          '¿Qué tienes para hacer hoy?',
        ];
        for (const msg of personalMessages) {
          const cold = await runChatbotAiTurn({
            message: msg,
            customerPhone: '51912340020',
            rawState: createEmptyCartState(),
            ctx: testCtx,
            recentHistory: [],
            isFirstMessageEver: true,
          });
          assert.equal(cold.replyText, '', `Personal message "${msg}" (cold) MUST stay silent`);
          assert.notEqual(cold.escalateToPersonal, true, `Personal message "${msg}" must NOT escalate`);

          const withPriorHistory = await runChatbotAiTurn({
            message: msg,
            customerPhone: '51912340020',
            rawState: createEmptyCartState(),
            ctx: testCtx,
            recentHistory: [{ sender: 'bot', text: '¡Hola! Soy el asistente de *Multinovedades TJ*' }],
            isFirstMessageEver: false,
          });
          assert.equal(
            withPriorHistory.replyText,
            '',
            `Personal message "${msg}" (with prior bot history at menu) MUST still stay silent`
          );
          assert.notEqual(withPriorHistory.escalateToPersonal, true);
        }

        // M6: Pure-AI integrity — unconfigured provider aborts explicitly without fake fallback,
        // off_topic at menu stays silent, and custom agentConfig messages/personality drive AI replies
        const fetchBeforeAiGuard = globalThis.fetch;
        try {
          process.env.AI_PROVIDER = '';
          process.env.AI_API_KEY = '';
          resetAiProviderCache();

          const noKeyTurn = await runChatbotAiTurn({
            message: 'Hola',
            customerPhone: '51912340030',
            rawState: createEmptyCartState(),
            ctx: testCtx,
            recentHistory: [],
            isFirstMessageEver: true,
          });
          assert.equal(noKeyTurn.aiError, 'AI_NOT_CONFIGURED', 'Missing API key must abort explicitly with AI_NOT_CONFIGURED');
          assert.equal(noKeyTurn.replyText, '', 'Missing API key must NEVER emit a hardcoded greeting menu');

          process.env.AI_PROVIDER = 'gemini';
          process.env.AI_API_KEY = 'mock-gemini-key';
          process.env.AI_MODEL = 'gemini-4-hydrogen';
          resetAiProviderCache();

          let capturedSystemPrompt = '';
          globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
            const payload = init?.body ? JSON.parse(String(init.body)) : {};
            capturedSystemPrompt = String(payload?.systemInstruction?.parts?.[0]?.text || '');
            const userText = String(payload?.contents?.[0]?.parts?.[0]?.text || '');
            if (userText.includes('Vamos a jugar mañana?')) {
              return makeJsonResponse(200, {
                candidates: [{ content: { parts: [{ text: JSON.stringify({ intent: 'off_topic' }) }] } }],
              });
            }
            return makeJsonResponse(200, {
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: JSON.stringify({
                          intent: 'greeting',
                          activeNodeId: 'saludo',
                          answerToCustomerQuestion:
                            '¡Qué tal! Soy Valeria de Multinovedades TJ, bienvenida a nuestra boutique.',
                        }),
                      },
                    ],
                  },
                },
              ],
            });
          }) as typeof fetch;

          const aiVamosJugar = await runChatbotAiTurn({
            message: 'Vamos a jugar mañana?',
            customerPhone: '51912340031',
            rawState: createEmptyCartState(),
            ctx: testCtx,
            recentHistory: [{ sender: 'bot', text: '¡Hola!' }],
          });
          assert.equal(aiVamosJugar.replyText, '', 'AI classification off_topic at menu MUST stay silent');

          const customCtx = {
            ...testCtx,
            agentConfig: {
              personality: {
                sellerName: 'Valeria',
                tone: 'amigable' as const,
                gender: 'femenino' as const,
                responseLength: 'conciso' as const,
                emojiUsage: 'moderado' as const,
                persuasionLevel: 75,
                useCustomerName: true,
                avoidRobotPhrases: true,
                customInstructions: 'Habla siempre como boutique premium.',
              },
              flows: {
                nodes: [
                  {
                    id: 'saludo',
                    title: 'Saludo VIP',
                    kind: 'message' as const,
                    prompt: 'Da la bienvenida con el texto boutique configurado.',
                    stepsInstructions: '',
                    additionalInstructions: '',
                    messages: ['¡Qué tal! Soy {{vendedor}} de {{tienda}}, bienvenida a nuestra boutique.'],
                    accessibleFromAnywhere: true,
                    isActive: true,
                  },
                ],
                edges: [],
              },
            },
          };

          const customGreetingTurn = await runChatbotAiTurn({
            message: 'Hola',
            customerPhone: '51912340032',
            rawState: createEmptyCartState(),
            ctx: customCtx as any,
            recentHistory: [],
          });
          assert.ok(
            capturedSystemPrompt.includes('Valeria') &&
              capturedSystemPrompt.includes('Habla siempre como boutique premium.') &&
              capturedSystemPrompt.includes('bienvenida a nuestra boutique'),
            'AI systemInstruction must receive store Personality, customInstructions, and Saludo node messages'
          );
          assert.ok(
            customGreetingTurn.replyText.includes('Valeria'),
            'Custom Saludo reply must come from personalized AI output, not hardcoded menu'
          );
        } finally {
          globalThis.fetch = fetchBeforeAiGuard;
          process.env.AI_PROVIDER = 'gemini';
          process.env.AI_API_KEY = 'mock-fixes-key';
          process.env.AI_MODEL = 'gemini-4-hydrogen';
          resetAiProviderCache();
        }
        // ---------------------------------------------------------------------
        // Test N: Concurrent incoming message while AI is generating OR while WhatsApp is sending
        // ---------------------------------------------------------------------
        const fetchBeforeN = globalThis.fetch;
        try {
          const custPhoneN1 = '51999888701@s.whatsapp.net';
          let aiCallCountN1 = 0;
          let failNextSend504 = false;

          globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
            const url = new URL(String(input));
            const body = init?.body ? JSON.parse(String(init.body)) : {};

            if (url.hostname === 'generativelanguage.googleapis.com') {
              const rawUserText = String(body?.contents?.[0]?.parts?.[0]?.text || '');
              const jsonStart = rawUserText.indexOf('{');
              const ctxPayload = jsonStart >= 0 ? JSON.parse(rawUserText.slice(jsonStart)) : {};
              const customerMsg = String(ctxPayload?.customerMessage || '');

              if (customerMsg.includes('__slow_turn_1__')) {
                aiCallCountN1++;
                if (aiCallCountN1 === 1) {
                  await sleep(220); // Simulate slow Gemini response while Msg 2 arrives
                  return makeJsonResponse(200, {
                    candidates: [
                      {
                        content: {
                          parts: [
                            {
                              text: JSON.stringify({
                                intent: 'greeting',
                                answerToCustomerQuestion: 'BORRADOR_OBSOLETO_SIN_PRECIO',
                              }),
                            },
                          ],
                        },
                      },
                    ],
                  });
                }
                if (customerMsg.includes('__price_msg_2__')) {
                  return makeJsonResponse(200, {
                    candidates: [
                      {
                        content: {
                          parts: [
                            {
                              text: JSON.stringify({
                                intent: 'ask_product_detail',
                                replyMessages: [
                                  '¡Hola! Aquí tienes los detalles 😊',
                                  'El Café Latte cuesta S/15 y tenemos disponibilidad.',
                                ],
                              }),
                            },
                          ],
                        },
                      },
                    ],
                  });
                }
              }

              if (customerMsg.includes('__followup_during_send__')) {
                return makeJsonResponse(200, {
                  candidates: [
                    {
                      content: {
                        parts: [
                          {
                            text: JSON.stringify({
                              intent: 'store_info',
                              answerToCustomerQuestion: 'RESPUESTA_SECUENCIAL_TURNO_2',
                            }),
                          },
                        ],
                      },
                    },
                  ],
                });
              }

              if (customerMsg.includes('__timeout_echo_case__')) {
                return makeJsonResponse(200, {
                  candidates: [
                    {
                      content: {
                        parts: [
                          {
                            text: JSON.stringify({
                              intent: 'store_info',
                              answerToCustomerQuestion: 'Respuesta demorada que sí llegó',
                            }),
                          },
                        ],
                      },
                    },
                  ],
                });
              }
            }

            if (url.pathname === '/send/text' && failNextSend504) {
              failNextSend504 = false;
              return makeJsonResponse(504, { error: 'Gateway Timeout' });
            }

            return fetchBeforeN(input, init);
          }) as typeof fetch;

          // N1: Msg 2 arrives while Turn 1 is awaiting slow Gemini -> coalesced cleanly, no stale draft sent
          const sentBeforeN1 = sentTexts.length;
          sseEvents.length = 0;
          await postWh({
            event: 'MESSAGE',
            instance: 'lidini_fixes',
            data: {
              key: { remoteJid: custPhoneN1, fromMe: false, id: 'n1-msg-1' },
              pushName: 'Cliente Concurrente',
              message: { conversation: '__slow_turn_1__' },
              messageTimestamp: Math.floor(Date.now() / 1000),
            },
          });

          // Wait past 120ms debounce so Turn 1 enters slow Gemini, then send Msg 2 mid-thinking
          await sleep(170);
          await postWh({
            event: 'MESSAGE',
            instance: 'lidini_fixes',
            data: {
              key: { remoteJid: custPhoneN1, fromMe: false, id: 'n1-msg-2' },
              pushName: 'Cliente Concurrente',
              message: { conversation: '__price_msg_2__' },
              messageTimestamp: Math.floor(Date.now() / 1000),
            },
          });

          // Msg 2 must be persisted & SSE-emitted IMMEDIATELY (<120ms) while Turn 1 is still thinking!
          await waitFor(
            () =>
              sseEvents.some(
                (e) => e.type === 'message:created' && e.message?.externalMessageId === 'n1-msg-2'
              ),
            600
          );

          // Wait for the coalesced multi-bubble response (2 bubbles)
          await waitFor(() => sentTexts.length >= sentBeforeN1 + 2, 4000);
          await sleep(180);

          const sentN1 = sentTexts.slice(sentBeforeN1);
          assert.equal(sentN1.length, 2, 'Coalesced turn must send exactly the 2 unified bubbles (never the stale draft)');
          assert.ok(
            !sentN1.some((s) => s.text.includes('BORRADOR_OBSOLETO_SIN_PRECIO')),
            'Stale draft from before Msg 2 MUST be discarded completely'
          );
          assert.ok(
            sentN1[1].text.includes('S/15'),
            'Unified coalesced reply must answer Msg 2 accurately'
          );

          // N2: Customer sends Msg 3 while Turn 1 is MID-SEND on Bubble 1 (held on /send/text)
          const custPhoneN2 = '51999888702@s.whatsapp.net';
          const sentBeforeN2 = sentTexts.length;
          sseEvents.length = 0;
          holdNextSend = true;

          await postWh({
            event: 'MESSAGE',
            instance: 'lidini_fixes',
            data: {
              key: { remoteJid: custPhoneN2, fromMe: false, id: 'n2-msg-1' },
              pushName: 'Cliente Ráfaga',
              message: { conversation: '__slow_turn_1__ __price_msg_2__' },
              messageTimestamp: Math.floor(Date.now() / 1000),
            },
          });

          // Wait until Turn 1 actually enters held /send/text for Bubble 1 (aiCallCountN1 incremented or bot message:created emitted)
          await waitFor(
            () =>
              sseEvents.some(
                (e) => e.type === 'message:created' && e.message?.sender === 'bot' && e.message?.text?.includes('detalles')
              ),
            3000
          );

          // Now send Msg 3 while Bubble 1 HTTP send is blocked in flight!
          await postWh({
            event: 'MESSAGE',
            instance: 'lidini_fixes',
            data: {
              key: { remoteJid: custPhoneN2, fromMe: false, id: 'n2-msg-3' },
              pushName: 'Cliente Ráfaga',
              message: { conversation: '__followup_during_send__' },
              messageTimestamp: Math.floor(Date.now() / 1000),
            },
          });

          // Msg 3 MUST be saved & SSE-emitted immediately even though Turn 1's /send/text is blocked!
          await waitFor(
            () =>
              sseEvents.some(
                (e) => e.type === 'message:created' && e.message?.externalMessageId === 'n2-msg-3'
              ),
            600
          );
          assert.equal(
            sentTexts.length,
            sentBeforeN2,
            'Turn 2 MUST NOT overtake Bubble 1 while Turn 1 is still sending on WhatsApp'
          );

          // Unblock /send/text so Turn 1 finishes Bubble 1 & Bubble 2, then Turn 2 runs right after
          holdNextSend = false;
          releaseHeldSend();

          await waitFor(() => sentTexts.length >= sentBeforeN2 + 3, 4000);
          await sleep(150);
          const sentN2 = sentTexts.slice(sentBeforeN2);
          assert.equal(sentN2.length, 3, 'All 3 bubbles (2 from Turn 1 + 1 from Turn 2) must be delivered in order');
          assert.ok(sentN2[0].text.includes('detalles'));
          assert.ok(sentN2[1].text.includes('S/15'));
          assert.ok(sentN2[2].text.includes('RESPUESTA_SECUENCIAL_TURNO_2'));

          // ---------------------------------------------------------------------
          // Test O1: Delayed /send/text timeout echo MUST NOT flip mode to PERSONAL
          // ---------------------------------------------------------------------
          const custPhoneO1 = '51999888703@s.whatsapp.net';
          failNextSend504 = true;
          await postWh({
            event: 'MESSAGE',
            instance: 'lidini_fixes',
            data: {
              key: { remoteJid: custPhoneO1, fromMe: false, id: 'o1-msg-1' },
              pushName: 'Cliente Timeout',
              message: { conversation: '__timeout_echo_case__' },
              messageTimestamp: Math.floor(Date.now() / 1000),
            },
          });

          await waitFor(
            () =>
              sseEvents.some(
                (e) =>
                  e.type === 'message:status' &&
                  e.deliveryStatus === 'failed'
              ),
            2000
          );

          // Evolution Go delivers asynchronously and emits late IsFromMe echo with same text
          const lateEchoRes = await postWh({
            event: 'MESSAGE',
            instance: 'lidini_fixes',
            data: {
              key: { remoteJid: custPhoneO1, fromMe: true, id: 'o1-late-echo' },
              message: { conversation: 'Respuesta demorada que sí llegó' },
              messageTimestamp: Math.floor(Date.now() / 1000),
            },
          });
          assert.equal(
            lateEchoRes.ignored,
            'from_me_echo',
            'Echo token preserved across 504 timeout must identify late IsFromMe echo as bot own message'
          );
          await sleep(150);
          const convsO1 = await listConversationsForStore(dummyPrisma, 'store-fixes');
          const convO1 = convsO1.find((c) => c.customerPhone.includes('51999888703'));
          assert.equal(convO1?.mode, 'IA', 'Late IsFromMe bot echo after 504 timeout must NEVER switch conversation to PERSONAL');

          // ---------------------------------------------------------------------
          // Test O2: AI returns malformed JSON once -> compact retry recovers seamlessly
          // ---------------------------------------------------------------------
          let jsonRetryCalls = 0;
          globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
            const payload = init?.body ? JSON.parse(String(init.body)) : {};
            const userText = String(payload?.contents?.[0]?.parts?.[0]?.text || '');
            if (userText.includes('__json_retry_probe__')) {
              jsonRetryCalls++;
              if (jsonRetryCalls === 1) {
                return makeJsonResponse(200, {
                  candidates: [{ content: { parts: [{ text: 'NOT_VALID_JSON {{ broken' }] } }],
                });
              }
              return makeJsonResponse(200, {
                candidates: [
                  {
                    content: {
                      parts: [
                        {
                          text: JSON.stringify({
                            intent: 'store_info',
                            answerToCustomerQuestion: 'Recuperado tras reintento compacto.',
                          }),
                        },
                      ],
                    },
                  },
                ],
              });
            }
            return fetchBeforeN(_input, init);
          }) as typeof fetch;

          const retryRecoveredTurn = await runChatbotAiTurn({
            message: '__json_retry_probe__',
            customerPhone: '51999888704',
            rawState: createEmptyCartState(),
            ctx: testCtx,
            recentHistory: [{ sender: 'bot', text: '¿En qué te ayudo?' }],
          });
          assert.equal(jsonRetryCalls, 2, 'Malformed JSON on attempt 1 must trigger compact retry attempt 2');
          assert.equal(retryRecoveredTurn.aiError, undefined);
          assert.ok(retryRecoveredTurn.replyText.includes('Recuperado tras reintento compacto'));

          // ---------------------------------------------------------------------
          // Test P: Multi-line checkout reply "David Bermudez\nShalom" (image_f60784a0.png)
          // ---------------------------------------------------------------------
          const multiLineCtx = {
            ...testCtx,
            shippingZones: [
              {
                id: 'zone-trujillo',
                name: 'Trujillo',
                regions: ['El Porvenir', 'Trujillo'],
                deliveryTypes: [
                  {
                    id: 'dt-shalom',
                    template: 'agencia',
                    label: 'Shalom Agencia',
                    costMode: 'fijo',
                    fixedCost: 12,
                    minCost: null,
                    maxCost: null,
                    freeShippingFrom: null,
                    carrierReference: 'Shalom',
                    pickupPointName: '',
                    pickupAddress: '',
                    requiredFields: ['nombre'],
                    deliverySchedules: [],
                  },
                  {
                    id: 'dt-olva',
                    template: 'domicilio',
                    label: 'Olva Courier a domicilio',
                    costMode: 'fijo',
                    fixedCost: 18,
                    minCost: null,
                    maxCost: null,
                    freeShippingFrom: null,
                    carrierReference: 'Olva',
                    pickupPointName: '',
                    pickupAddress: '',
                    requiredFields: ['nombre', 'direccion'],
                    deliverySchedules: [],
                  },
                ],
              },
            ],
            paymentConfig: {
              manualMethods: [
                { id: 'pay-yape', name: 'Yape', category: 'billetera', instructions: '999888777' },
                { id: 'pay-efectivo', name: 'Efectivo', category: 'efectivo', instructions: '' },
              ],
              onlinePaymentEnabled: false,
              mercadoPagoConnected: false,
              qrAttachmentEnabled: false,
              qrImages: [],
            },
          };

          globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
            const payload = init?.body ? JSON.parse(String(init.body)) : {};
            const userText = String(payload?.contents?.[0]?.parts?.[0]?.text || '');
            // Intentionally classify with weak intent ('flow_step', empty reply) and unsplit fieldAnswer
            // to prove deterministic checkout_field guard + multi-line extraction recovers reliably!
            if (userText.includes('David Bermudez')) {
              return makeJsonResponse(200, {
                candidates: [
                  {
                    content: {
                      parts: [
                        {
                          text: JSON.stringify({
                            intent: 'flow_step',
                            fieldAnswer: 'David Bermudez\nShalom',
                            answerToCustomerQuestion: '',
                          }),
                        },
                      ],
                    },
                  },
                ],
              });
            }
            return makeJsonResponse(200, {
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: JSON.stringify({
                          intent: 'flow_step',
                          replyMessages: ['Perfecto, ¿cómo deseas pagar: Yape o Efectivo?'],
                        }),
                      },
                    ],
                  },
                },
              ],
            });
          }) as typeof fetch;

          const kaelosState = {
            ...createEmptyCartState(),
            step: 'checkout_field' as const,
            items: [
              {
                productId: 'prod-1',
                productName: 'Café Latte',
                basePrice: 15,
                quantity: 1,
                selectedOptions: [],
              },
            ],
            checkout: {
              currentFieldId: 'cf_nombre',
              additionalFields: {
                'Ciudad / Departamento': 'Trujillo',
                Distrito: 'El Porvenir',
              },
              skippedFieldIds: [],
            },
            collectedData: { ciudad: 'Trujillo', distrito: 'El Porvenir' },
          };

          const kaelosTurn = await runChatbotAiTurn({
            message: 'David Bermudez\nShalom',
            customerPhone: '51999888705',
            customerName: 'Kaelos',
            rawState: kaelosState,
            ctx: multiLineCtx as any,
            recentHistory: [
              {
                sender: 'bot',
                text: 'Para avanzar con tu pedido, ¿me podrías indicar tu nombre completo y qué método de entrega prefieres: Shalom Agencia o Olva Courier a domicilio?',
              },
            ],
            isFirstMessageEver: false,
          });

          assert.ok(kaelosTurn.replyText.trim().length > 0, 'Multi-line checkout reply MUST never be silent');
          assert.equal(
            kaelosTurn.nextState.checkout.customerName,
            'David Bermudez',
            'Name line must be extracted cleanly without trailing delivery text'
          );
          assert.equal(
            kaelosTurn.nextState.checkout.deliveryMethod,
            'Shalom Agencia',
            'Second line "Shalom" must be matched to "Shalom Agencia" in checkout.deliveryMethod'
          );
          assert.equal(
            kaelosTurn.nextState.step,
            'checkout_field',
            'Checkout must advance to remaining checkout field (payment) rather than resetting to menu/browsing'
          );
        } finally {
          holdNextSend = false;
          releaseHeldSend();
          globalThis.fetch = fetchBeforeN;
        }
      } finally {
        await sleep(120);
        await new Promise<void>((resolve) => orderStatusServer.close(() => resolve()));
      }

      console.log('ALL CHATBOT ANTI-SPAM & WHATSAPP SYNC TESTS PASSED');
    } finally {
      unsubscribeSse();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } finally {
    globalThis.fetch = originalFetch;
    process.env.AI_PROVIDER = prevAiEnv.AI_PROVIDER;
    process.env.AI_API_KEY = prevAiEnv.AI_API_KEY;
    process.env.AI_MODEL = prevAiEnv.AI_MODEL;
    resetAiProviderCache();
  }
}

runTests().catch((err) => {
  console.error('FIXES TEST FAILED:', err);
  process.exit(1);
});
