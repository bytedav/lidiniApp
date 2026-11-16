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

async function waitFor(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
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

  const { clearOutgoingEchoTracker, sendEvolutionTextMessage } = await import(
    '../server/chatbot/evolutionClient'
  );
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
    // 2. Setup Express server + mocked Evolution Go
    // -----------------------------------------------------------------------
    const sentTexts: Array<{ number: string; text: string; id: string }> = [];
    let holdNextSend = false;
    let releaseHeldSend: () => void = () => {};
    let sendSeq = 1;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const body = init?.body ? JSON.parse(String(init.body)) : {};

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
      paymentMethods: [],
      orderFields: [],
      coupons: [],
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
      // Test C: Repeated unsupported media (stickers/audios) only notifies once
      // ---------------------------------------------------------------------
      const beforeMedia = sentTexts.length;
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
      await waitFor(() => sentTexts.length === beforeMedia + 1);

      await postWh({
        event: 'MESSAGE',
        instance: 'lidini_fixes',
        data: {
          key: { remoteJid: '51944444444@s.whatsapp.net', fromMe: false, id: 'aud-2' },
          pushName: 'Media User',
          message: { stickerMessage: {} },
          messageTimestamp: tsNow + 1,
        },
      });
      await sleep(220);
      assert.equal(
        sentTexts.length,
        beforeMedia + 1,
        'Second unsupported media in a row must NOT send duplicate notice'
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
          return makeJsonResponse(200, {
            message: 'success',
            data: { base64: `data:image/png;base64,${samplePngBase64}` },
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
          return { url: `https://cdn.lidini.com/chatbot-media/${name}` };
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
      } finally {
        await new Promise<void>((resolve) => mediaServer.close(() => resolve()));
        globalThis.fetch = prevFetch;
      }

      console.log('ALL CHATBOT ANTI-SPAM & WHATSAPP SYNC TESTS PASSED');
    } finally {
      unsubscribeSse();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
}

runTests().catch((err) => {
  console.error('FIXES TEST FAILED:', err);
  process.exit(1);
});
