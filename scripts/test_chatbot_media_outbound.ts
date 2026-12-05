import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import sharp from 'sharp';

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

function makeJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function sleep(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

async function waitFor(predicate: () => boolean | Promise<boolean>, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (!(await predicate())) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for async condition');
    }
    await sleep(15);
  }
}

async function runTests() {
  const originalFetch = globalThis.fetch;
  const prevAiEnv = {
    AI_PROVIDER: process.env.AI_PROVIDER,
    AI_API_KEY: process.env.AI_API_KEY,
    AI_MODEL: process.env.AI_MODEL,
  };
  process.env.AI_PROVIDER = 'gemini';
  process.env.AI_API_KEY = 'mock-media-test-key';
  process.env.AI_MODEL = 'gemini-4-hydrogen';

  const { normalizeWhatsappOutboundImage, sendEvolutionMediaMessage } = await import(
    '../server/chatbot/evolutionClient'
  );
  const { resetAiProviderCache } = await import('../server/chatbot/aiProvider');
  resetAiProviderCache();
  const { detectFileSignature } = await import('../server/privateMediaCrypto');
  const { updateChatbotConfig, listConversationsForStore } = await import(
    '../server/chatbot/chatbotStoreRepo'
  );
  const { createChatbotModule } = await import('../server/chatbot/chatbotRouter');
  const { resolveProductMediaDetail } = await import('../server/chatbot/aiEngine');

  try {
    // -----------------------------------------------------------------------
    // 1. Unit tests: normalizeWhatsappOutboundImage handles AVIF / WebP / PNG / fallback
    // -----------------------------------------------------------------------
    const opaqueAvif = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 30, g: 40, b: 50 } },
    })
      .avif()
      .toBuffer();
    assert.equal(detectFileSignature(opaqueAvif)?.mimeType, 'image/avif');

    const normAvif = await normalizeWhatsappOutboundImage(
      opaqueAvif,
      'ff910-advant-ii-s-1-200.avif'
    );
    assert.equal(normAvif.converted, true);
    assert.equal(normAvif.filename, 'ff910-advant-ii-s-1-200.jpg');
    assert.equal(detectFileSignature(normAvif.buffer)?.mimeType, 'image/jpeg');

    const transparentAvif = await sharp({
      create: {
        width: 48,
        height: 48,
        channels: 4,
        background: { r: 20, g: 160, b: 220, alpha: 0.4 },
      },
    })
      .avif()
      .toBuffer();
    const normTransparentAvif = await normalizeWhatsappOutboundImage(
      transparentAvif,
      'casco-transparente.avif'
    );
    assert.equal(normTransparentAvif.converted, true);
    assert.equal(normTransparentAvif.filename, 'casco-transparente.png');
    assert.equal(detectFileSignature(normTransparentAvif.buffer)?.mimeType, 'image/png');

    const alphaWebp = await sharp({
      create: {
        width: 32,
        height: 32,
        channels: 4,
        background: { r: 10, g: 200, b: 120, alpha: 0.5 },
      },
    })
      .webp()
      .toBuffer();
    const normAlphaWebp = await normalizeWhatsappOutboundImage(alphaWebp, 'logo.webp');
    assert.equal(normAlphaWebp.converted, true);
    assert.equal(normAlphaWebp.filename, 'logo.png');
    assert.equal(detectFileSignature(normAlphaWebp.buffer)?.mimeType, 'image/png');

    const standardPng = await sharp({
      create: { width: 24, height: 24, channels: 3, background: { r: 255, g: 0, b: 0 } },
    })
      .png()
      .toBuffer();
    const normPng = await normalizeWhatsappOutboundImage(standardPng, 'casco.png');
    assert.equal(normPng.converted, false);
    assert.equal(normPng.filename, 'casco.png');
    assert.equal(normPng.buffer.equals(standardPng), true);

    const brokenBuf = Buffer.from('not-a-real-image');
    const normBroken = await normalizeWhatsappOutboundImage(brokenBuf, 'fallback.avif');
    assert.equal(normBroken.converted, false);
    assert.equal(normBroken.buffer.equals(brokenBuf), true);

    // -----------------------------------------------------------------------
    // 2. Direct sendEvolutionMediaMessage with AVIF & @lid target
    // -----------------------------------------------------------------------
    const sentMediaPayloads: any[] = [];
    const sentTexts: any[] = [];

    const blueVariantPng = await sharp({
      create: { width: 40, height: 40, channels: 3, background: { r: 0, g: 120, b: 255 } },
    })
      .png()
      .toBuffer();

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.hostname === 'cdn.mock.local' && url.pathname.endsWith('blue.png')) {
        return new Response(new Uint8Array(blueVariantPng), {
          status: 200,
          headers: { 'Content-Type': 'image/png' },
        });
      }
      if (url.hostname === 'cdn.mock.local' && url.pathname.endsWith('.avif')) {
        return new Response(new Uint8Array(opaqueAvif), {
          status: 200,
          headers: { 'Content-Type': 'image/avif' },
        });
      }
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
        const customerMsg = String(ctxPayload?.customerMessage || '').toLowerCase();
        const result = customerMsg.includes('blue')
          ? {
              intent: 'ask_product_detail',
              attachProductIds: ['prod-ff910'],
              productPresentations: [
                {
                  productId: 'prod-ff910',
                  text: 'FF910 Advant II - S/ 1,200. Disponible en versión Triple White / Blue / Red.',
                  includePhoto: true,
                },
              ],
              replyMessages: [
                'El modelo FF910 Advant II cuenta con la versión Triple White / Blue / Red. Aquí te comparto la imagen para que puedas apreciarlo mejor.',
              ],
            }
          : {
              intent: 'ask_product_detail',
              matchedProducts: ['FF910 Advant II'],
              attachProductIds: ['prod-ff910'],
              productPresentations: [
                {
                  productId: 'prod-ff910',
                  text: 'FF910 Advant II - S/ 1,200. Disponible en versiones Black Matt y Triple White / Blue / Red, en tallas XL y XXL.',
                  includePhoto: true,
                },
              ],
              replyMessages: ['¡Claro! Contamos con el modelo FF910 Advant II.'],
            };
        return makeJsonResponse(200, {
          candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }],
        });
      }
      if (url.pathname === '/send/text') {
        sentTexts.push(body);
        return makeJsonResponse(200, { data: { Info: { ID: `evo-txt-${sentTexts.length}` } } });
      }
      if (url.pathname === '/send/media') {
        sentMediaPayloads.push(body);
        return makeJsonResponse(200, { data: { Info: { ID: `evo-med-${sentMediaPayloads.length}` } } });
      }
      return makeJsonResponse(200, { ok: true });
    }) as typeof fetch;

    const directRes = await sendEvolutionMediaMessage('lidini_kaelos', '62183257944270@lid', {
      buffer: opaqueAvif,
      mediaType: 'image',
      caption: 'FF910 Advant II - S/ 1,200',
      filename: 'ff910-advant-ii-s-1-200.avif',
    });
    assert.equal(directRes.ok, true);
    assert.equal(sentMediaPayloads.length, 1);
    assert.equal(sentMediaPayloads[0].number, '62183257944270@lid');
    assert.equal(sentMediaPayloads[0].formatJid, false);
    assert.equal(sentMediaPayloads[0].type, 'image');
    assert.equal(sentMediaPayloads[0].filename, 'ff910-advant-ii-s-1-200.jpg');
    assert.equal(
      detectFileSignature(Buffer.from(sentMediaPayloads[0].url, 'base64'))?.mimeType,
      'image/jpeg'
    );

    // -----------------------------------------------------------------------
    // 3. End-to-end Bot Webhook -> Variant AVIF Product Image -> Evolution /send/media
    //    AND manual /reply-media endpoint with AVIF upload
    // -----------------------------------------------------------------------
    const fakeStore = {
      id: 'store-media-test',
      userId: 'user-owner',
      username: 'kaelosmotos',
      businessName: 'Kaelos Motos',
      whatsappNumber: '51900000000',
      personalPhone: '51900000000',
      products: [
        {
          id: 'prod-ff910',
          name: 'FF910 Advant II',
          price: 1200,
          category: 'Cascos',
          images: [],
          isAvailable: true,
          hasStock: true,
          manageStock: false,
          variants: [
            {
              id: 'var-1',
              title: 'Version',
              isCombinable: true,
              selectionType: 'una',
              options: [
                {
                  id: 'opt-1',
                  name: 'Black Matt',
                  price: 0,
                  hasStock: true,
                  visible: true,
                  imageUrl: 'https://cdn.mock.local/products/9d6804c3-ff910.avif',
                  images: ['https://cdn.mock.local/products/9d6804c3-ff910.avif'],
                },
                {
                  id: 'opt-2',
                  name: 'Triple White / Blue / Red',
                  price: 0,
                  hasStock: true,
                  visible: true,
                  imageUrl: 'https://cdn.mock.local/products/ff910-blue.png',
                  images: ['https://cdn.mock.local/products/ff910-blue.png'],
                },
              ],
            },
            {
              id: 'var-2',
              title: 'Talla',
              isCombinable: true,
              selectionType: 'una',
              options: [
                { id: 'opt-xl', name: 'XL', price: 0, hasStock: true, visible: true },
                { id: 'opt-xxl', name: 'XXL', price: 0, hasStock: true, visible: true },
              ],
            },
          ],
          skus: [
            {
              id: 'sku-black-xl',
              combinationKey: 'opt-1|opt-xl',
              optionIds: ['opt-1', 'opt-xl'],
              label: 'Black Matt / XL',
              price: 1200,
              hasStock: true,
              visible: true,
              images: [],
            },
            {
              id: 'sku-blue-xl',
              combinationKey: 'opt-2|opt-xl',
              optionIds: ['opt-2', 'opt-xl'],
              label: 'Triple White / Blue / Red / XL',
              price: 1200,
              hasStock: true,
              visible: true,
              images: [],
            },
          ],
        },
      ],
      categories: ['Cascos'],
      paymentConfig: null,
      shippingZones: [],
      promotions: [],
      schedules: [],
      currencyCode: 'PEN',
      currencySymbol: 'S/',
    };

    const dummyPrisma: any = {};
    const app = express();
    app.use(express.json());
    const module = createChatbotModule({
      prisma: dummyPrisma,
      getVerifiedAuth: async () => ({
        authenticated: true,
        user: { id: 'user-owner', email: 'owner@test.local', role: 'admin' },
      }),
      getVerifiedAdminUser: async () => ({ authorized: false, status: 403 }),
      isStoreOwnerOrAdmin: () => true,
      fetchFullStoreBySlug: async () => fakeStore,
      fetchFullStoreByOwner: async () => fakeStore,
      uploadMediaBuffer: async (_buf, name) => ({
        url: `/api/media/private?key=${encodeURIComponent(`private/chatbot-media/${name}`)}`,
      }),
    });
    app.post('/api/chatbot/webhook/:storeId', module.handleWebhook);
    app.use('/api/chatbot', module.router);

    await updateChatbotConfig(dummyPrisma, fakeStore.id, {
      isEnabled: true,
      sellerActive: true,
      hasConnectedBefore: true,
      evolutionInstanceName: 'lidini_kaelos',
      connectionStatus: 'connected',
    });

    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const addr = server.address() as { port: number };
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      const whResp = await originalFetch(
        `${baseUrl}/api/chatbot/webhook/${fakeStore.id}?secret=test-webhook-secret`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            event: 'MESSAGE',
            instance: 'lidini_kaelos',
            data: {
              Info: {
                Chat: '62183257944270@lid',
                Sender: '62183257944270@lid',
                IsFromMe: false,
                ID: 'cust-msg-casco-1',
                PushName: 'Jm',
                Timestamp: new Date().toISOString(),
              },
              Message: { conversation: 'Casco FF910' },
            },
          }),
        }
      );
      assert.equal(whResp.status, 200);

      await waitFor(() => sentMediaPayloads.length >= 2, 5000);
      const botAvifPayload = sentMediaPayloads[1];
      assert.equal(botAvifPayload.number, '62183257944270@lid');
      assert.equal(botAvifPayload.type, 'image');
      assert.ok(String(botAvifPayload.filename || '').endsWith('.jpg'));
      assert.equal(
        detectFileSignature(Buffer.from(botAvifPayload.url, 'base64'))?.mimeType,
        'image/jpeg'
      );

      const convs = await listConversationsForStore(dummyPrisma, fakeStore.id);
      const conv = convs.find((c) => c.customerPhone === '62183257944270@lid');
      assert.ok(conv, 'Conversation must exist');
      const botImgMsg = conv.messages.find((m) => m.sender === 'bot' && m.mediaType === 'image');
      assert.ok(botImgMsg, 'Bot image message must be saved');
      assert.notEqual(botImgMsg.deliveryStatus, 'failed', 'Bot AVIF image must NOT be marked failed');
      assert.equal(botImgMsg.externalMessageId, 'evo-med-2');

      // Manual /reply-media upload with .avif file (even with octet-stream declared MIME)
      const form = new FormData();
      form.append(
        'file',
        new Blob([new Uint8Array(opaqueAvif)], { type: 'application/octet-stream' }),
        'casco-manual.avif'
      );
      form.append('caption', 'Foto manual en AVIF');

      const manualRes = await originalFetch(
        `${baseUrl}/api/chatbot/conversations/${conv.id}/reply-media?storeId=${fakeStore.id}`,
        {
          method: 'POST',
          body: form,
        }
      );
      assert.equal(manualRes.status, 200);
      await waitFor(() => sentMediaPayloads.length >= 3, 5000);
      const manualPayload = sentMediaPayloads[2];
      assert.equal(manualPayload.type, 'image', 'Manual AVIF must send as WhatsApp image, not document');
      assert.equal(manualPayload.filename, 'casco-manual.jpg');
      assert.equal(
        detectFileSignature(Buffer.from(manualPayload.url, 'base64'))?.mimeType,
        'image/jpeg'
      );

      // -----------------------------------------------------------------------
      // 4. Variant-specific product image resolution ("Cual es el de color blue foto")
      // -----------------------------------------------------------------------
      const overviewWhResp = await originalFetch(
        `${baseUrl}/api/chatbot/webhook/${fakeStore.id}?secret=test-webhook-secret`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            event: 'MESSAGE',
            instance: 'lidini_kaelos',
            data: {
              Info: {
                Chat: '62183257944271@lid',
                Sender: '62183257944271@lid',
                IsFromMe: false,
                ID: 'cust-msg-casco-overview-1',
                PushName: 'David',
                Timestamp: new Date().toISOString(),
              },
              Message: { conversation: 'Casco FF910' },
            },
          }),
        }
      );
      assert.equal(overviewWhResp.status, 200);
      await waitFor(() => sentMediaPayloads.length >= 4, 5000);
      assert.equal(
        detectFileSignature(Buffer.from(sentMediaPayloads[3].url, 'base64'))?.mimeType,
        'image/jpeg',
        'Overview turn listing both variants should keep default Black Matt cover photo'
      );

      const blueWhResp = await originalFetch(
        `${baseUrl}/api/chatbot/webhook/${fakeStore.id}?secret=test-webhook-secret`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            event: 'MESSAGE',
            instance: 'lidini_kaelos',
            data: {
              Info: {
                Chat: '62183257944271@lid',
                Sender: '62183257944271@lid',
                IsFromMe: false,
                ID: 'cust-msg-casco-blue-2',
                PushName: 'David',
                Timestamp: new Date().toISOString(),
              },
              Message: { conversation: 'Cual es el de color blue foto' },
            },
          }),
        }
      );
      assert.equal(blueWhResp.status, 200);

      await waitFor(() => sentMediaPayloads.length >= 5, 5000);
      assert.equal(
        sentMediaPayloads.length,
        5,
        'Should emit exactly 1 variant photo bubble without leaking Black Matt'
      );
      const bluePayload = sentMediaPayloads[4];
      assert.equal(bluePayload.type, 'image');
      assert.equal(
        Buffer.from(bluePayload.url, 'base64').equals(blueVariantPng),
        true,
        'Must send the Triple White / Blue / Red variant image instead of default Black Matt'
      );
      const updatedConvs = await listConversationsForStore(dummyPrisma, fakeStore.id);
      const updatedConv = updatedConvs.find((c) => c.customerPhone === '62183257944271@lid');
      const botImgMsgs = (updatedConv?.messages || []).filter(
        (m) => m.sender === 'bot' && m.mediaType === 'image'
      );
      assert.equal(
        botImgMsgs[botImgMsgs.length - 1]?.mediaUrl,
        'https://cdn.mock.local/products/ff910-blue.png'
      );

      // Unit checks for resolveProductMediaDetail edge cases (SKU override & overview tie)
      const unitProduct: any = {
        id: 'prod-ff910',
        name: 'FF910 Advant II',
        price: 1200,
        images: ['https://cdn.mock.local/products/9d6804c3-ff910.avif'],
        variants: [
          {
            id: 'var-1',
            title: 'Version',
            isCombinable: true,
            isRequired: true,
            selectionType: 'una',
            minSelections: 1,
            maxSelections: 1,
            options: [
              {
                id: 'opt-1',
                name: 'Black Matt',
                price: 0,
                hasStock: true,
                images: ['https://cdn.mock.local/products/9d6804c3-ff910.avif'],
              },
              {
                id: 'opt-2',
                name: 'Triple White / Blue / Red',
                price: 0,
                hasStock: true,
                images: ['https://cdn.mock.local/products/ff910-blue.png'],
              },
            ],
          },
          {
            id: 'var-2',
            title: 'Talla',
            isCombinable: true,
            isRequired: true,
            selectionType: 'una',
            minSelections: 1,
            maxSelections: 1,
            options: [
              { id: 'opt-xl', name: 'XL', price: 0, hasStock: true, images: [] },
              { id: 'opt-xxl', name: 'XXL', price: 0, hasStock: true, images: [] },
            ],
          },
        ],
        skus: [
          {
            id: 'sku-blue-xxl',
            combinationKey: 'opt-2|opt-xxl',
            optionIds: ['opt-2', 'opt-xxl'],
            label: 'Triple White / Blue / Red / XXL',
            price: 1250,
            hasStock: true,
            visible: true,
            images: ['https://cdn.mock.local/products/ff910-blue-xxl.png'],
          },
        ],
      };

      const overviewRes = resolveProductMediaDetail(unitProduct, {
        customerMessage: 'tienes cascos?',
        presentationText:
          'FF910 Advant II - S/ 1,200. Disponible en versiones Black Matt y Triple White / Blue / Red.',
      });
      assert.equal(
        overviewRes.url,
        'https://cdn.mock.local/products/9d6804c3-ff910.avif',
        'Multi-option overview should keep default cover image'
      );

      const blueOnlyRes = resolveProductMediaDetail(unitProduct, {
        customerMessage: 'Cual es el de color blue foto',
        presentationText: 'FF910 Advant II - Disponible en versión Triple White / Blue / Red.',
      });
      assert.equal(blueOnlyRes.url, 'https://cdn.mock.local/products/ff910-blue.png');

      const skuSpecificRes = resolveProductMediaDetail(unitProduct, {
        customerMessage: 'foto del blue en talla xxl',
        explicitOptionNames: ['Triple White / Blue / Red', 'XXL'],
      });
      assert.equal(skuSpecificRes.url, 'https://cdn.mock.local/products/ff910-blue-xxl.png');
      assert.equal(skuSpecificRes.effectivePrice, 1250);

      console.log('ALL CHATBOT OUTBOUND PHOTO & AVIF/WEBP MEDIA TESTS PASSED');
    } finally {
      await sleep(100);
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

runTests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('OUTBOUND MEDIA TEST FAILED:', err);
    process.exit(1);
  });
