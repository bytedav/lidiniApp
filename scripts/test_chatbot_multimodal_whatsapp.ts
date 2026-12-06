import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';

process.env.DATABASE_URL = '';
process.env.EVOLUTION_GO_URL = 'https://mock-evo.local';
process.env.EVOLUTION_GO_API_KEY = 'mock-global-key';
process.env.EVOLUTION_GO_WEBHOOK_SECRET = 'test-multimodal-secret';
process.env.CHATBOT_INCOMING_DEBOUNCE_MS = '80';
process.env.CHATBOT_HUMAN_READ_DELAY_MIN_MS = '0';
process.env.CHATBOT_HUMAN_READ_DELAY_MAX_MS = '0';
process.env.CHATBOT_HUMAN_TYPING_MIN_MS = '0';
process.env.CHATBOT_HUMAN_TYPING_MAX_MS = '0';
process.env.CHATBOT_HUMAN_CHUNK_GAP_MIN_MS = '0';
process.env.CHATBOT_HUMAN_CHUNK_GAP_MAX_MS = '0';
process.env.CHATBOT_INSTANCE_SEND_MIN_INTERVAL_MS = '0';

function makeJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function waitFor(predicate: () => boolean | Promise<boolean>, timeoutMs = 4500): Promise<void> {
  const start = Date.now();
  while (!(await predicate())) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for multimodal chatbot condition');
    }
    await new Promise((r) => setTimeout(r, 15));
  }
}

async function sleep(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

async function runTests() {
  const originalFetch = globalThis.fetch;
  process.env.AI_PROVIDER = 'gemini';
  process.env.AI_API_KEY = 'mock-multimodal-key';
  process.env.AI_MODEL = 'gemini-3.1-flash-lite';

  const { resetAiProviderCache } = await import('../server/chatbot/aiProvider');
  resetAiProviderCache();
  const { updateChatbotConfig, listConversationsForStore } = await import(
    '../server/chatbot/chatbotStoreRepo'
  );
  const { createChatbotModule } = await import('../server/chatbot/chatbotRouter');

  const sentTexts: Array<{ number: string; text: string; id: string }> = [];
  let seq = 1;
  let describeCalls = 0;
  let audioTranscribeCalls = 0;

  const samplePngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const sampleVideoBytes = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex');
  const sampleAudioBytes = Buffer.from('4f676753000200000000000000001234567800000000', 'hex');

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = init?.body ? JSON.parse(String(init.body)) : {};

    if (url.hostname === 'generativelanguage.googleapis.com') {
      const parts = Array.isArray(body?.contents?.[0]?.parts) ? body.contents[0].parts : [];
      const inlinePart = parts.find((p: any) => p?.inlineData);
      const textPart = String(parts.find((p: any) => typeof p?.text === 'string')?.text || '');

      if (inlinePart) {
        const mime = String(inlinePart.inlineData.mimeType || '');
        if (mime.startsWith('audio/')) {
          audioTranscribeCalls++;
          if (textPart.includes('__SILENCE__') || inlinePart.inlineData.data === Buffer.from('silence-bytes').toString('base64')) {
            return makeJsonResponse(200, {
              candidates: [{ content: { parts: [{ text: '[SILENCIO]' }] } }],
            });
          }
          return makeJsonResponse(200, {
            candidates: [
              {
                content: {
                  parts: [{ text: 'Hola hermano, cuánto cuesta el casco FF910 Advant II?' }],
                },
              },
            ],
          });
        }

        if (mime.startsWith('video/')) {
          describeCalls++;
          return makeJsonResponse(200, {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: 'Video corto mostrando el casco modular FF910 Advant II girando en mostrador.',
                    },
                  ],
                },
              },
            ],
          });
        }

        describeCalls++;
        if (textPart.includes('reclamo por daño')) {
          return makeJsonResponse(200, {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: 'Foto del visor de un casco con una rayadura visible en la mica.',
                    },
                  ],
                },
              },
            ],
          });
        }
        if (textPart.includes('ya hice el yape')) {
          return makeJsonResponse(200, {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: 'Comprobante de pago Yape por S/ 1,200.00 a nombre de Kaelos Motos, operación 991827.',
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
                    text: 'Captura de producto que muestra el casco LS2 FF910 ADVANT II TRIPLE WHITE / BLUE / RED con precio S/ 1,200.00.',
                  },
                ],
              },
            },
          ],
        });
      }

      const jsonStart = textPart.indexOf('{');
      let ctxPayload: any = {};
      if (jsonStart >= 0) {
        try {
          ctxPayload = JSON.parse(textPart.slice(jsonStart));
        } catch {
          ctxPayload = {};
        }
      }
      const userMessage = String(ctxPayload?.customerMessage || textPart).trim();
      const lower = userMessage.toLowerCase();
      let result: Record<string, any> = { intent: 'unknown' };

      if (lower.includes('comprobante de pago yape')) {
        result = { intent: 'send_payment_receipt' };
      } else if (lower.includes('rayadura') || lower.includes('reclamo por daño')) {
        result = {
          intent: 'talk_to_human',
          answerToCustomerQuestion:
            'Lamento el inconveniente con el visor. Te comunico con un asesor de nuestro equipo para revisarlo contigo.',
          activeNodeId: 'derivacion',
        };
      } else if (lower.includes('ff910')) {
        result = {
          intent: 'ask_product_detail',
          matchedProducts: [{ productName: 'FF910 Advant II', quantity: 1 }],
          answerToCustomerQuestion:
            '¡Hola! El casco *FF910 Advant II* cuesta *S/ 1,200.00* y sí lo tenemos disponible. ¿Te gustaría coordinar tu pedido?',
        };
      }

      return makeJsonResponse(200, {
        candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }],
      });
    }

    if (url.hostname === 'mock-evo.local') {
      if (url.pathname === '/message/downloadmedia') {
        const m = body?.message || {};
        if (m.imageMessage?.directPath === '/fail-img') {
          return makeJsonResponse(500, { error: 'download failed' });
        }
        if (m.audioMessage?.directPath === '/fail-aud') {
          return makeJsonResponse(500, { error: 'download failed' });
        }
        if (m.audioMessage?.directPath === '/silent-aud') {
          return makeJsonResponse(200, {
            message: 'success',
            data: { base64: `data:audio/ogg;base64,${Buffer.from('silence-bytes').toString('base64')}` },
          });
        }
        if (m.audioMessage) {
          return makeJsonResponse(200, {
            message: 'success',
            data: { base64: `data:audio/ogg;base64,${sampleAudioBytes.toString('base64')}` },
          });
        }
        if (m.videoMessage) {
          return makeJsonResponse(200, {
            message: 'success',
            data: { base64: `data:video/mp4;base64,${sampleVideoBytes.toString('base64')}` },
          });
        }
        return makeJsonResponse(200, {
          message: 'success',
          data: { base64: `data:image/png;base64,${samplePngBase64}` },
        });
      }
      if (url.pathname === '/send/text') {
        const id = `evo-mm-${seq++}`;
        sentTexts.push({ number: String(body.number || ''), text: String(body.text || ''), id });
        return makeJsonResponse(200, { key: { id }, data: { Info: { ID: id } } });
      }
      if (url.pathname === '/chat/markread') {
        return makeJsonResponse(200, { ok: true });
      }
    }

    return originalFetch(input, init);
  }) as typeof fetch;

  const dummyPrisma: any = {};
  const fakeStore: any = {
    id: 'store-mm',
    userId: 'user-mm',
    username: 'kaelosmm',
    businessName: 'Kaelos Motos',
    country: 'PE',
    currency: 'PEN',
    whatsappNumber: '51900000001',
    personalPhone: '51900000001',
    domains: [],
    categories: [{ id: 'cat-1', name: 'Cascos' }],
    products: [
      {
        id: 'prod-ff910',
        name: 'FF910 Advant II',
        price: 1200,
        category: 'Cascos',
        description: 'Casco modular LS2 FF910 Advant II',
        productType: 'simple',
        isAvailable: true,
        hasStock: true,
        manageStock: false,
        stockQuantity: null,
        variants: [],
      },
    ],
    paymentMethods: [],
    shippingZones: [],
    promoCodes: [],
    schedules: [],
  };

  await updateChatbotConfig(dummyPrisma, 'store-mm', {
    isEnabled: true,
    sellerActive: true,
    connectionStatus: 'connected',
    evolutionInstanceName: 'lidini_mm',
  });

  const mod = createChatbotModule({
    prisma: dummyPrisma,
    getVerifiedAuth: async () => ({
      authenticated: true,
      user: { id: 'user-mm', email: 'owner@kaelos.local' },
    }),
    getVerifiedAdminUser: async () => ({ authorized: false, status: 403 }),
    isStoreOwnerOrAdmin: () => true,
    fetchFullStoreBySlug: async () => fakeStore,
    fetchFullStoreByOwner: async () => fakeStore,
    uploadMediaBuffer: async (_buf, name) => ({ url: `https://cdn.lidini.com/mm/${name}` }),
  });

  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.post('/api/chatbot/webhook/:storeId', mod.handleWebhook);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as any;
  const whUrl = `http://127.0.0.1:${addr.port}/api/chatbot/webhook/store-mm?secret=test-multimodal-secret`;

  const postWh = async (payload: any) => {
    const r = await originalFetch(whUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert.equal(r.status, 200);
  };

  try {
    // 1. Product image + caption ("Facu" scenario) -> AI vision reads helmet & replies, stays in IA
    await postWh({
      event: 'Message',
      instanceName: 'lidini_mm',
      data: {
        Info: {
          Chat: '51988111001@s.whatsapp.net',
          Sender: '51988111001@s.whatsapp.net',
          IsFromMe: false,
          ID: 'mm-img-product-1',
          PushName: 'Facu',
          Timestamp: new Date().toISOString(),
        },
        Message: {
          imageMessage: {
            mimetype: 'image/png',
            directPath: '/v/img-helmet',
            caption: 'Hola hermano vengo por el este casco',
          },
        },
      },
    });
    await waitFor(() => sentTexts.some((s) => s.number.includes('51988111001')));
    const facuReply = sentTexts.find((s) => s.number.includes('51988111001'))!;
    assert.ok(facuReply.text.includes('FF910 Advant II'), 'Vision must identify FF910 Advant II from image');
    assert.equal(describeCalls, 1);
    const conv1 = (await listConversationsForStore(dummyPrisma, 'store-mm')).find((c) =>
      c.customerPhone.includes('51988111001')
    );
    assert.equal(conv1?.mode, 'IA', 'Product photo inquiry must NOT pause seller to PERSONAL');

    // 2. Voice note (audio) -> AI transcribes & replies, stays in IA
    await postWh({
      event: 'Message',
      instanceName: 'lidini_mm',
      data: {
        Info: {
          Chat: '51988111002@s.whatsapp.net',
          Sender: '51988111002@s.whatsapp.net',
          IsFromMe: false,
          ID: 'mm-aud-product-1',
          PushName: 'Luis Audio',
          Timestamp: new Date().toISOString(),
        },
        Message: {
          audioMessage: {
            mimetype: 'audio/ogg; codecs=opus',
            seconds: 4,
            directPath: '/v/aud-helmet',
          },
        },
      },
    });
    await waitFor(() => sentTexts.some((s) => s.number.includes('51988111002')));
    const audReply = sentTexts.find((s) => s.number.includes('51988111002'))!;
    assert.ok(audReply.text.includes('FF910 Advant II'), 'Audio transcript must answer product question');
    assert.equal(audioTranscribeCalls, 1);
    const conv2 = (await listConversationsForStore(dummyPrisma, 'store-mm')).find((c) =>
      c.customerPhone.includes('51988111002')
    );
    assert.equal(conv2?.mode, 'IA', 'Transcribed audio inquiry must NOT pause seller to PERSONAL');

    // 3. Video of product -> AI vision describes & replies, stays in IA
    await postWh({
      event: 'Message',
      instanceName: 'lidini_mm',
      data: {
        Info: {
          Chat: '51988111003@s.whatsapp.net',
          Sender: '51988111003@s.whatsapp.net',
          IsFromMe: false,
          ID: 'mm-vid-product-1',
          PushName: 'Carlos Video',
          Timestamp: new Date().toISOString(),
        },
        Message: {
          videoMessage: {
            mimetype: 'video/mp4',
            directPath: '/v/vid-helmet',
          },
        },
      },
    });
    await waitFor(() => sentTexts.some((s) => s.number.includes('51988111003')));
    const vidReply = sentTexts.find((s) => s.number.includes('51988111003'))!;
    assert.ok(vidReply.text.includes('FF910 Advant II'), 'Video description must answer product question');
    const conv3 = (await listConversationsForStore(dummyPrisma, 'store-mm')).find((c) =>
      c.customerPhone.includes('51988111003')
    );
    assert.equal(conv3?.mode, 'IA', 'Product video inquiry must NOT pause seller to PERSONAL');

    // 4. Image that genuinely requires a human (damage claim) -> AI escalates & pauses to PERSONAL
    await postWh({
      event: 'Message',
      instanceName: 'lidini_mm',
      data: {
        Info: {
          Chat: '51988111004@s.whatsapp.net',
          Sender: '51988111004@s.whatsapp.net',
          IsFromMe: false,
          ID: 'mm-img-claim-1',
          PushName: 'Ana Reclamo',
          Timestamp: new Date().toISOString(),
        },
        Message: {
          imageMessage: {
            mimetype: 'image/png',
            directPath: '/v/img-claim',
            caption: 'Hola tengo un reclamo por daño en el visor',
          },
        },
      },
    });
    await waitFor(() => sentTexts.some((s) => s.number.includes('51988111004')));
    const conv4 = (await listConversationsForStore(dummyPrisma, 'store-mm')).find((c) =>
      c.customerPhone.includes('51988111004')
    );
    assert.equal(conv4?.mode, 'PERSONAL', 'Human escalation after vision analysis must pause to PERSONAL');
    assert.equal(conv4?.pauseReason, 'handoff');

    // 5. Payment receipt image -> AI classifies send_payment_receipt (awaited cleanly!) & escalates to PERSONAL
    await postWh({
      event: 'Message',
      instanceName: 'lidini_mm',
      data: {
        Info: {
          Chat: '51988111005@s.whatsapp.net',
          Sender: '51988111005@s.whatsapp.net',
          IsFromMe: false,
          ID: 'mm-img-yape-1',
          PushName: 'Pedro Pago',
          Timestamp: new Date().toISOString(),
        },
        Message: {
          imageMessage: {
            mimetype: 'image/png',
            directPath: '/v/img-yape',
            caption: 'Hola ya hice el yape',
          },
        },
      },
    });
    await waitFor(async () => {
      const c = (await listConversationsForStore(dummyPrisma, 'store-mm')).find((x) =>
        x.customerPhone.includes('51988111005')
      );
      return c?.mode === 'PERSONAL';
    });
    const conv5 = (await listConversationsForStore(dummyPrisma, 'store-mm')).find((c) =>
      c.customerPhone.includes('51988111005')
    );
    assert.equal(conv5?.pauseReason, 'handoff', 'Payment receipt photo must escalate cleanly to handoff');

    // 6. Unreadable audio (failed download) -> polite notice + handoff pause
    await postWh({
      event: 'Message',
      instanceName: 'lidini_mm',
      data: {
        Info: {
          Chat: '51988111006@s.whatsapp.net',
          Sender: '51988111006@s.whatsapp.net',
          IsFromMe: false,
          ID: 'mm-aud-fail-1',
          PushName: 'Audio Fail',
          Timestamp: new Date().toISOString(),
        },
        Message: {
          audioMessage: {
            mimetype: 'audio/ogg',
            seconds: 3,
            directPath: '/fail-aud',
          },
        },
      },
    });
    await waitFor(() => sentTexts.some((s) => s.number.includes('51988111006')));
    assert.ok(
      sentTexts.find((s) => s.number.includes('51988111006'))!.text.includes('No pude escuchar bien ese audio')
    );
    const conv6 = (await listConversationsForStore(dummyPrisma, 'store-mm')).find((c) =>
      c.customerPhone.includes('51988111006')
    );
    assert.equal(conv6?.mode, 'PERSONAL', 'Unreadable audio must pause to PERSONAL');
    assert.equal(conv6?.pauseReason, 'handoff');

    // 7. Unreadable image without caption -> polite notice + handoff pause
    await postWh({
      event: 'Message',
      instanceName: 'lidini_mm',
      data: {
        Info: {
          Chat: '51988111007@s.whatsapp.net',
          Sender: '51988111007@s.whatsapp.net',
          IsFromMe: false,
          ID: 'mm-img-fail-1',
          PushName: 'Image Fail',
          Timestamp: new Date().toISOString(),
        },
        Message: {
          imageMessage: {
            mimetype: 'image/png',
            directPath: '/fail-img',
          },
        },
      },
    });
    await waitFor(() => sentTexts.some((s) => s.number.includes('51988111007')));
    assert.ok(
      sentTexts.find((s) => s.number.includes('51988111007'))!.text.includes('No pude abrir bien ese archivo multimedia')
    );
    const conv7 = (await listConversationsForStore(dummyPrisma, 'store-mm')).find((c) =>
      c.customerPhone.includes('51988111007')
    );
    assert.equal(conv7?.mode, 'PERSONAL', 'Unreadable image without caption must pause to PERSONAL');
    assert.equal(conv7?.pauseReason, 'handoff');

    console.log('MULTIMODAL WHATSAPP TESTS: ALL PASSED (7/7 scenarios)');
  } finally {
    await sleep(100);
    await new Promise<void>((resolve) => server.close(() => resolve()));
    globalThis.fetch = originalFetch;
  }
}

runTests().catch((err) => {
  console.error('MULTIMODAL WHATSAPP TEST FAILED:', err);
  process.exit(1);
});
