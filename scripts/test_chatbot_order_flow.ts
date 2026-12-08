import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';

process.env.DATABASE_URL = '';
process.env.EVOLUTION_GO_URL = 'https://mock-evo.local';
process.env.EVOLUTION_GO_API_KEY = 'mock-global-key';
process.env.EVOLUTION_GO_WEBHOOK_SECRET = 'test-webhook-secret';
process.env.PUBLIC_APP_URL = 'https://lidini.com';
process.env.CHATBOT_INCOMING_DEBOUNCE_MS = '0';
process.env.CHATBOT_HUMAN_READ_DELAY_MIN_MS = '0';
process.env.CHATBOT_HUMAN_READ_DELAY_MAX_MS = '0';
process.env.CHATBOT_HUMAN_TYPING_MIN_MS = '0';
process.env.CHATBOT_HUMAN_TYPING_MAX_MS = '0';
process.env.CHATBOT_HUMAN_CHUNK_GAP_MIN_MS = '0';
process.env.CHATBOT_HUMAN_CHUNK_GAP_MAX_MS = '0';
process.env.CHATBOT_INSTANCE_SEND_MIN_INTERVAL_MS = '0';

import { createEmptyCartState, runChatbotAiTurn } from '../server/chatbot/aiEngine';
import { buildStoreContextFromFullStore } from '../server/chatbot/storeContext';

function makeKaelosStore() {
  return {
    id: '34fb7c2e-4c39-4f3b-b322-b2d809a1d66b',
    userId: 'owner-kaelos',
    username: 'kaelos',
    businessName: 'kaelos',
    description: 'Motos y repuestos',
    country: 'Perú',
    whatsappNumber: '51945524929',
    personalPhone: '51945524929',
    address: 'Av. Principal 500',
    hasBusinessHours: false,
    businessHoursTimezone: 'America/Lima',
    schedules: [],
    hideDecimals: true,
    minOrderGeneral: 0,
    minOrderPickup: null,
    minOrderDelivery: null,
    products: [
      {
        id: 'prod-tvs',
        name: 'TVS RAIDER 125 INYECTADA',
        price: 55,
        categoryName: 'Motos',
        description: 'Moto 125cc inyectada nueva',
        productType: 'Disponible:',
        isAvailable: true,
        hasStock: true,
        manageStock: false,
        variants: [],
      },
    ],
    paymentMethods: [
      {
        methodKey: 'cash',
        name: 'Efectivo',
        isActive: true,
        instructions: 'Pago contra entrega',
      },
    ],
    shippingZones: [
      {
        id: 'zone-kaelos',
        name: 'Trujillo y alrededores',
        isActive: true,
        regions: ['La Libertad'],
        deliveryTypes: [
          {
            id: 'dt-kaelos-dom',
            template: 'personalizado',
            customName: 'Envío a domicilio',
            isReady: true,
            costMode: 'gratis',
            fixedCost: null,
            minCost: null,
            maxCost: null,
            freeShippingFrom: null,
            carrierReference: '',
            pickupPointName: '',
            pickupAddress: '',
            requiredFields: ['nombre', 'direccion'],
            deliverySchedules: [],
          },
          {
            id: 'dt-kaelos-retiro',
            template: 'recojo_tienda',
            customName: 'Retiro en el comercio',
            isReady: true,
            costMode: 'gratis',
            fixedCost: null,
            minCost: null,
            maxCost: null,
            freeShippingFrom: null,
            carrierReference: '',
            pickupPointName: 'Tienda Principal',
            pickupAddress: 'Av. Principal 500',
            requiredFields: ['nombre'],
            deliverySchedules: [],
          },
        ],
      },
    ],
    promotions: [],
  };
}

function makeMultiStore() {
  return {
    id: 'store-multi',
    userId: 'owner-multi',
    username: 'burgerhouse',
    businessName: 'Burger House',
    country: 'Perú',
    whatsappNumber: '51911111111',
    personalPhone: '51911111111',
    hasBusinessHours: false,
    schedules: [],
    hideDecimals: true,
    minOrderGeneral: 0,
    products: [
      {
        id: 'p-burger-clasica',
        name: 'Burger Clásica',
        price: 20,
        categoryName: 'Burgers',
        description: 'Carne 150g con queso cheddar',
        isAvailable: true,
        hasStock: true,
        manageStock: false,
        variants: [
          {
            id: 'v-tam',
            title: 'Tamaño',
            isRequired: true,
            selectionType: 'una',
            minSelections: 1,
            maxSelections: 1,
            options: [
              { id: 'opt-simple', name: 'Simple', price: 0, visible: true, hasStock: true },
              { id: 'opt-doble', name: 'Doble', price: 28, visible: true, hasStock: true },
            ],
          },
        ],
      },
      {
        id: 'p-burger-bbq',
        name: 'Burger BBQ',
        price: 24,
        categoryName: 'Burgers',
        isAvailable: true,
        hasStock: true,
        manageStock: false,
        variants: [],
      },
      {
        id: 'p-papas',
        name: 'Papas Fritas',
        price: 10,
        categoryName: 'Extras',
        isAvailable: true,
        hasStock: true,
        manageStock: false,
        variants: [],
      },
    ],
    paymentMethods: [
      { methodKey: 'cash', name: 'Efectivo', isActive: true },
      { methodKey: 'yapePlin', name: 'Yape / Plin', isActive: true, phone: '999888777' },
    ],
    shippingZones: [
      {
        id: 'zone-multi',
        name: 'Lima Metropolitana',
        isActive: true,
        regions: ['Lima'],
        deliveryTypes: [
          {
            id: 'dt-multi-retiro',
            template: 'recojo_tienda',
            customName: 'Retiro en el comercio',
            isReady: true,
            costMode: 'gratis',
            fixedCost: null,
            minCost: null,
            maxCost: null,
            freeShippingFrom: null,
            carrierReference: '',
            pickupPointName: 'Burger House Local',
            pickupAddress: 'Calle Pizza 123',
            requiredFields: ['nombre'],
            deliverySchedules: [],
          },
          {
            id: 'dt-multi-dom',
            template: 'motorizado',
            customName: 'Envío a domicilio',
            isReady: true,
            costMode: 'fijo',
            fixedCost: 5,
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
    promotions: [
      {
        id: 'c1',
        name: 'Promo 10%',
        type: 'descuento',
        code: 'PROMO10',
        discountMode: 'porcentaje',
        discountValue: 10,
        minPurchase: 20,
        isActive: true,
      },
    ],
  };
}

function buildMockGeminiChatbotOrderReply(requestBody: any): Record<string, unknown> {
  const systemText = String(requestBody?.systemInstruction?.parts?.[0]?.text || '');
  const rawUserText = String(requestBody?.contents?.[0]?.parts?.[0]?.text || '');
  const jsonStart = rawUserText.indexOf('{');
  const data = jsonStart >= 0 ? JSON.parse(rawUserText.slice(jsonStart)) : {};
  const msg = String(data.customerMessage || '').trim();
  const msgLow = msg.toLowerCase();
  const step = data?.state?.step || 'menu';
  const catalog: Array<{ id: string; name: string; variants?: any[] }> = data?.catalog || [];
  const storeName = data?.storeInfo?.businessName || 'la tienda';
  const storeUrl = data?.storeInfo?.storeUrl || '';

  // Force-simulate LLM misclassifying interest or returning duplicate matchedProducts
  if (msgLow.includes('me interesa tvs raider') && catalog[0]) {
    return {
      intent: 'add_items',
      matchedProducts: [
        { productId: catalog[0].id, quantity: 1 },
        { productId: catalog[0].id, quantity: 1 },
      ],
      answerToCustomerQuestion: 'Aquí tienes el resumen de tu pedido.',
    };
  }

  if (msgLow.includes('pedido duplicado tvs raider') && catalog[0]) {
    return {
      intent: 'add_items',
      matchedProducts: [
        { productId: catalog[0].id, quantity: 1 },
        { productId: catalog[0].id, quantity: 1 },
      ],
    };
  }

  // Return custom configured saludo only when message is a standalone greeting
  if (/^(hola|buenas)[!.,\s]*$/i.test(msgLow)) {
    const customSaludoMatch = systemText.match(/Nodo "Saludo"[^—]*—[^\n]*Mensajes configurados del nodo[^:]*:\s*"([^"]+)"/);
    return {
      intent: 'greeting',
      activeNodeId: 'saludo',
      answerToCustomerQuestion:
        customSaludoMatch?.[1] || `¡Hola! Soy parte de ${storeName}. ¿En qué producto te puedo ayudar hoy?`,
    };
  }

  if (/quiero pedir|hacer pedido|empezar pedido/i.test(msgLow) && !catalog.some((p) => msgLow.includes(p.name.toLowerCase().split(' ')[0]))) {
    return {
      intent: 'start_order',
      activeNodeId: 'recomendacion',
      answerToCustomerQuestion: `¡Con gusto! ¿Qué producto te gustaría pedir? También puedes ver el catálogo aquí: ${storeUrl}`,
    };
  }

  if (/porque no respondes/i.test(msgLow)) {
    return {
      intent: 'unknown',
      activeNodeId: 'asesoria',
      answerToCustomerQuestion: `Disculpa la demora, sigo aquí atento. ¿Qué producto de ${storeName} te gustaría pedir?`,
    };
  }

  if (step === 'confirming_order') {
    if (/^(si|sí|si confirmo)$/i.test(msgLow)) {
      return {
        intent: 'confirm_order',
        explicitConfirm: true,
        activeNodeId: 'confirmacion_custom',
        answerToCustomerQuestion: `¡Listo! Gracias por confiar en ${storeName}, ya registramos tu pedido.`,
      };
    }
    return {
      intent: 'ask_during_summary',
      explicitConfirm: false,
      answerToCustomerQuestion: 'Claro, revisemos tu resumen antes de confirmar.',
    };
  }

  if (step === 'checkout_field') {
    if (msgLow.includes('yape') && msg.includes('?')) {
      return {
        intent: 'store_info',
        activeNodeId: 'asesoria',
        answerToCustomerQuestion: 'Por ahora contamos con pago en Efectivo contra entrega.',
      };
    }
    return {
      intent: 'answer_checkout_field',
      fieldAnswer: msg,
    };
  }

  if (msgLow.includes('cupon') || msgLow.includes('cupón') || msgLow.includes('promo10')) {
    return {
      intent: 'apply_coupon',
      couponCode: 'PROMO10',
    };
  }

  if (/^(finalizar|eso es todo|pagar|listo)$/i.test(msgLow)) {
    return { intent: 'checkout_start' };
  }

  if (msgLow.includes('una burger') && catalog.length > 1) {
    return {
      intent: 'view_catalog',
      activeNodeId: 'recomendacion',
      answerToCustomerQuestion:
        'Tenemos Burger Clásica y Burger BBQ disponibles. ¿Cuál de las dos prefieres?',
    };
  }

  if (msgLow.includes('dos burger clasica doble') && msgLow.includes('papas fritas')) {
    const burger = catalog.find((p) => p.name === 'Burger Clásica');
    const papas = catalog.find((p) => p.name === 'Papas Fritas');
    return {
      intent: 'add_items',
      matchedProducts: [
        ...(burger ? [{ productId: burger.id, quantity: 2, optionNames: ['Doble'] }] : []),
        ...(papas ? [{ productId: papas.id, quantity: 1 }] : []),
      ],
      answerToCustomerQuestion: '¡Excelente elección!',
    };
  }

  if (msgLow.includes('quiero 2 tvs raider 125') && catalog[0]) {
    return {
      intent: 'add_items',
      matchedProducts: [{ productId: catalog[0].id, quantity: 2 }],
    };
  }

  if ((msgLow.includes('tvs') || msgLow.includes('raider') || (step === 'browsing' && msgLow === 'si')) && catalog[0]) {
    return {
      intent: 'add_items',
      matchedProducts: [{ productId: catalog[0].id, quantity: 1 }],
    };
  }

  if (/gracias/i.test(msgLow)) {
    return {
      intent: 'thanks',
      answerToCustomerQuestion: `¡Gracias a ti por elegir ${storeName}! Cualquier consulta me escribes.`,
    };
  }

  return { intent: 'unknown' };
}

async function runTests() {
  const originalFetch = globalThis.fetch;
  const { resetAiProviderCache } = await import('../server/chatbot/aiProvider');
  process.env.AI_PROVIDER = 'gemini';
  process.env.AI_API_KEY = 'mock-order-flow-key';
  process.env.AI_MODEL = 'gemini-4-hydrogen';
  resetAiProviderCache();

  const capturedSystemPrompts: string[] = [];
  const sentMessages: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (url.hostname === 'generativelanguage.googleapis.com') {
      capturedSystemPrompts.push(String(body?.systemInstruction?.parts?.[0]?.text || ''));
      const mockParsed = buildMockGeminiChatbotOrderReply(body);
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(mockParsed) }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.pathname === '/send/text') {
      sentMessages.push(String(body.text || ''));
      return new Response(JSON.stringify({ data: { Info: { ID: `out-${sentMessages.length}` } } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as typeof fetch;

  try {
    // -------------------------------------------------------------------------
    // 1. Kaelos exact reproduction: NO hardcoded menu loop, respects custom Agente AI
    // -------------------------------------------------------------------------
    const kaelosCtx = buildStoreContextFromFullStore(makeKaelosStore(), 'https://lidini.com', {
      agentConfig: {
        personality: {
          sellerName: 'Sofía',
          gender: 'femenino',
          tone: 'amigable',
          responseLength: 'corto',
          emojiUsage: 'moderado',
          persuasionLevel: 70,
          useCustomerName: true,
          avoidRobotPhrases: true,
          customInstructions: 'Siempre menciona que entregamos motos listas para rodar.',
        },
        messages: {
          handoffSituations: 'Reclamos de garantía',
          pauseOnTransfer: true,
          transferMessage: 'Te paso con un asesor de Kaelos al instante.',
          offlineEnabled: false,
          offlineMode: 'business_hours',
          offlineSchedule: [],
          offlineMessage: '',
          antiSpamEnabled: true,
          groupingDelaySeconds: 5,
          maxMessagesBeforeGrouping: 5,
        },
        flows: {
          canvasMode: 'canvas',
          nodes: [
            {
              id: 'saludo',
              title: 'Saludo',
              subtitle: 'Mensaje inicial personalizado',
              kind: 'saludo',
              isActive: true,
              accessibleFromAnywhere: false,
              prompt: 'Saluda con energía y calidez',
              stepsInstructions: '1. Saluda usando el texto configurado.',
              additionalInstructions: '',
              dataSlots: [],
              mediaItems: [],
              position: { x: 40, y: 185 },
              messages: ['¡Hola! Soy Sofía de Kaelos Motos. ¿Qué modelo buscas hoy?'],
            },
          ],
          edges: [],
        },
        faqs: [],
        reminders: {
          enabled: false,
          maxRemindersPerConversation: 2,
          quietHoursEnabled: false,
          quietHoursStart: '22:00',
          quietHoursEnd: '08:00',
          rules: [],
        },
        visualCatalog: {
          draftItems: [],
          publishedItems: [],
        },
        publishedAt: new Date().toISOString(),
      },
    });

    let state = createEmptyCartState();

    const t1 = await runChatbotAiTurn({
      message: 'Hola',
      customerPhone: '51945524929',
      rawState: state,
      ctx: kaelosCtx,
      recentHistory: [],
      isFirstMessageEver: true,
    });
    assert.ok(
      t1.replyText.includes('Sofía de Kaelos Motos'),
      'Debe usar el saludo personalizado configurado en Agente AI'
    );
    assert.ok(
      !t1.replyText.includes('1️⃣ Información de la tienda'),
      'No debe emitir menú numérico hardcodeado'
    );
    assert.ok(
      capturedSystemPrompts[0]?.includes('Sofía') &&
        capturedSystemPrompts[0]?.includes('entregamos motos listas para rodar') &&
        capturedSystemPrompts[0]?.includes('Te paso con un asesor de Kaelos'),
      'El systemPrompt debe incluir Personalidad, Mensajes y Flujos del agente'
    );
    assert.equal(t1.nextState.step, 'menu');
    state = t1.nextState;

    const t2 = await runChatbotAiTurn({
      message: 'Quiero pedir',
      customerPhone: '51945524929',
      rawState: state,
      ctx: kaelosCtx,
      recentHistory: [{ sender: 'bot', text: t1.replyText }],
    });
    assert.equal(t2.nextState.step, 'browsing');
    assert.ok(
      t2.replyText.includes(kaelosCtx.storeUrl),
      'Debe compartir el enlace al catálogo al iniciar pedido'
    );
    state = t2.nextState;

    // Unrecognized text in browsing MUST NOT loop back to full welcome menu
    const tUnknown = await runChatbotAiTurn({
      message: 'Porque no respondes',
      customerPhone: '51945524929',
      rawState: state,
      ctx: kaelosCtx,
      recentHistory: [{ sender: 'bot', text: t2.replyText }],
    });
    assert.ok(!tUnknown.replyText.includes('1️⃣ Información de la tienda'), 'No debe volver al menú principal en bucle');
    assert.equal(tUnknown.nextState.step, 'browsing');
    state = tUnknown.nextState;

    const t3 = await runChatbotAiTurn({
      message: 'Tvs raider 125',
      customerPhone: '51945524929',
      rawState: state,
      ctx: kaelosCtx,
      recentHistory: [],
    });
    assert.equal(t3.nextState.items.length, 1);
    assert.equal(t3.nextState.items[0].productId, 'prod-tvs');
    assert.equal(t3.nextState.items[0].quantity, 1);
    assert.ok(t3.replyText.includes('TVS RAIDER 125 INYECTADA'));
    state = t3.nextState;

    // Mid-checkout question handling + active orderFields sequence
    const t4 = await runChatbotAiTurn({
      message: 'finalizar',
      customerPhone: '51945524929',
      rawState: state,
      ctx: kaelosCtx,
      recentHistory: [],
    });
    assert.equal(t4.nextState.step, 'checkout_field');
    assert.ok(t4.replyText.includes('Nombre completo'));
    state = t4.nextState;

    const tQuestionMidCheckout = await runChatbotAiTurn({
      message: '¿aceptan yape?',
      customerPhone: '51945524929',
      rawState: state,
      ctx: kaelosCtx,
      recentHistory: [],
    });
    assert.equal(tQuestionMidCheckout.nextState.step, 'checkout_field');
    assert.equal(tQuestionMidCheckout.nextState.checkout.customerName, undefined, 'No debe guardar la pregunta como nombre');
    assert.ok(tQuestionMidCheckout.replyText.includes('Efectivo'));
    assert.ok(tQuestionMidCheckout.replyText.includes('Nombre completo'), 'Debe volver a preguntar el campo pendiente');
    state = tQuestionMidCheckout.nextState;

    const t5 = await runChatbotAiTurn({
      message: 'David',
      customerPhone: '51945524929',
      rawState: state,
      ctx: kaelosCtx,
      recentHistory: [],
    });
    assert.equal(t5.nextState.checkout.customerName, 'David');
    assert.ok(t5.replyText.includes('Método de entrega'));
    state = t5.nextState;

    const t6 = await runChatbotAiTurn({
      message: '1',
      customerPhone: '51945524929',
      rawState: state,
      ctx: kaelosCtx,
      recentHistory: [],
    });
    assert.equal(t6.nextState.checkout.deliveryMethod, 'Envío a domicilio');
    assert.ok(t6.replyText.includes('Dirección de envío'));
    state = t6.nextState;

    const t7 = await runChatbotAiTurn({
      message: 'Trujillo',
      customerPhone: '51945524929',
      rawState: state,
      ctx: kaelosCtx,
      recentHistory: [],
    });
    assert.equal(t7.nextState.checkout.shippingAddress, 'Trujillo');
    assert.ok(t7.replyText.includes('Forma de pago'));
    assert.ok(t7.replyText.includes('1) Efectivo'));
    state = t7.nextState;

    const t8 = await runChatbotAiTurn({
      message: 'en efectivo',
      customerPhone: '51945524929',
      rawState: state,
      ctx: kaelosCtx,
      recentHistory: [],
    });
    assert.equal(t8.nextState.checkout.paymentMethod, 'Efectivo');
    assert.ok(t8.replyText.includes('Aclaraciones'));
    state = t8.nextState;

    const t8b = await runChatbotAiTurn({
      message: 'ninguna',
      customerPhone: '51945524929',
      rawState: state,
      ctx: kaelosCtx,
      recentHistory: [],
    });
    assert.equal(t8b.nextState.step, 'confirming_order');
    assert.ok(t8b.replyText.includes('Resumen de tu pedido'));
    assert.ok(t8b.replyText.includes('Nombre: David'));
    assert.ok(t8b.replyText.includes('Dirección de envío: Trujillo'));
    state = t8b.nextState;

    const t9 = await runChatbotAiTurn({
      message: 'Si',
      customerPhone: '51945524929',
      rawState: state,
      ctx: kaelosCtx,
      recentHistory: [],
    });
    assert.ok(t9.createOrderPayload, 'Debe generar payload de creación de pedido');
    assert.ok(t9.replyText.includes('Gracias por confiar en kaelos'));
    assert.equal(t9.createOrderPayload.amount, 55);
    assert.equal(t9.createOrderPayload.customerName, 'David');
    assert.equal(t9.createOrderPayload.paymentMethod, 'Efectivo');
    assert.equal(t9.createOrderPayload.deliveryMethod, 'Envío a domicilio');
    assert.equal(t9.createOrderPayload.shippingAddress, 'Trujillo');
    assert.equal(t9.createOrderPayload.items[0].productId, 'prod-tvs');
    assert.equal(t9.createOrderPayload.items[0].quantity, 1);

    const phrase1 = await runChatbotAiTurn({
      message: 'Hacer pedido de tvs raider',
      customerPhone: '51900000001',
      rawState: createEmptyCartState(),
      ctx: kaelosCtx,
      recentHistory: [],
    });
    assert.equal(phrase1.nextState.items.length, 1);
    assert.equal(phrase1.nextState.items[0].quantity, 1);

    const phrase2 = await runChatbotAiTurn({
      message: 'quiero 2 tvs raider 125',
      customerPhone: '51900000001',
      rawState: createEmptyCartState(),
      ctx: kaelosCtx,
      recentHistory: [],
    });
    assert.equal(phrase2.nextState.items.length, 1);
    assert.equal(phrase2.nextState.items[0].quantity, 2);

    const singleYes = await runChatbotAiTurn({
      message: 'Si',
      customerPhone: '51900000001',
      rawState: { ...createEmptyCartState(), step: 'browsing' },
      ctx: kaelosCtx,
      recentHistory: [],
    });
    assert.equal(singleYes.nextState.items.length, 1);
    assert.equal(singleYes.nextState.items[0].productId, 'prod-tvs');

    // -------------------------------------------------------------------------
    // 2. Multi-product, variants, disambiguation, custom radio, pickup, coupon
    // -------------------------------------------------------------------------
    const multiCtx = buildStoreContextFromFullStore(makeMultiStore(), 'https://lidini.com');

    const ambig = await runChatbotAiTurn({
      message: 'quiero una burger',
      customerPhone: '51922222222',
      rawState: createEmptyCartState(),
      ctx: multiCtx,
      recentHistory: [],
    });
    assert.equal(ambig.nextState.items.length, 0);
    assert.ok(ambig.replyText.includes('Burger Clásica') && ambig.replyText.includes('Burger BBQ'));

    const multiAdd = await runChatbotAiTurn({
      message: 'quiero dos burger clasica doble y 1 papas fritas',
      customerPhone: '51922222222',
      rawState: createEmptyCartState(),
      ctx: multiCtx,
      recentHistory: [],
    });
    assert.equal(multiAdd.nextState.items.length, 2);
    assert.equal(multiAdd.nextState.items[0].quantity, 2);
    assert.equal(multiAdd.nextState.items[0].selectedOptions[0].optionName, 'Doble');
    assert.equal(multiAdd.nextState.items[1].quantity, 1);

    let mState = multiAdd.nextState;
    const cRes = await runChatbotAiTurn({
      message: 'tengo cupon PROMO10',
      customerPhone: '51922222222',
      rawState: mState,
      ctx: multiCtx,
      recentHistory: [],
    });
    assert.equal(cRes.nextState.couponCode, 'PROMO10');
    mState = cRes.nextState;

    const startMulti = await runChatbotAiTurn({
      message: 'eso es todo',
      customerPhone: '51922222222',
      rawState: mState,
      ctx: multiCtx,
      recentHistory: [],
    });
    assert.equal(startMulti.nextState.step, 'checkout_field');
    mState = startMulti.nextState;

    mState = (await runChatbotAiTurn({ message: 'Ana', customerPhone: '51922222222', rawState: mState, ctx: multiCtx, recentHistory: [] })).nextState;

    const pickupStep = await runChatbotAiTurn({ message: 'retiro en tienda', customerPhone: '51922222222', rawState: mState, ctx: multiCtx, recentHistory: [] });
    assert.equal(pickupStep.nextState.checkout.deliveryMethod, 'Retiro en el comercio');
    assert.ok(pickupStep.replyText.includes('Forma de pago'));
    mState = pickupStep.nextState;

    const yapeQ = await runChatbotAiTurn({ message: 'con yape', customerPhone: '51922222222', rawState: mState, ctx: multiCtx, recentHistory: [] });
    assert.equal(yapeQ.nextState.checkout.paymentMethod, 'Yape / Plin');
    assert.ok(yapeQ.replyText.includes('Aclaraciones'));
    mState = yapeQ.nextState;

    const notesStep = await runChatbotAiTurn({ message: 'ninguna', customerPhone: '51922222222', rawState: mState, ctx: multiCtx, recentHistory: [] });
    assert.equal(notesStep.nextState.step, 'confirming_order');
    mState = notesStep.nextState;

    const confirmMulti = await runChatbotAiTurn({ message: 'si confirmo', customerPhone: '51922222222', rawState: mState, ctx: multiCtx, recentHistory: [] });
    assert.ok(confirmMulti.createOrderPayload);
    // Subtotal = 2 * 28 + 1 * 10 = 66 (precio independiente, no sumativo). 10% coupon PROMO10 = -6.6 -> 59.4
    assert.equal(confirmMulti.createOrderPayload.amount, 59.4);
    assert.equal(confirmMulti.createOrderPayload.shippingAddress, null);

    // -------------------------------------------------------------------------
    // 3. End-to-end Webhook -> prisma.order.create verification
    // -------------------------------------------------------------------------
    const createdOrdersInPrisma: any[] = [];
    const { createChatbotModule } = await import('../server/chatbot/chatbotRouter');

    const kaelosRawStore = makeKaelosStore();
    let memConfig: any = {
      id: 'cfg-1',
      storeId: kaelosRawStore.id,
      evolutionInstanceName: 'lidini_kaelos',
      connectionStatus: 'connected',
      hasConnectedBefore: true,
      connectedPhone: '51945524929',
      lastQrCode: null,
      lastQrAt: null,
      lastHealthCheckAt: null,
      disconnectNotifiedAt: null,
    };
    let memConv: any = null;
    const memMsgs: any[] = [];

    const mockPrisma = {
      store: {
        findFirst: async () => ({
          id: kaelosRawStore.id,
          userId: kaelosRawStore.userId,
          username: kaelosRawStore.username,
          businessName: kaelosRawStore.businessName,
          whatsappNumber: kaelosRawStore.whatsappNumber,
          personalPhone: kaelosRawStore.personalPhone,
        }),
      },
      chatbotConfig: {
        findUnique: async () => memConfig,
        create: async (args: any) => (memConfig = { id: 'cfg-1', ...args.data }),
        upsert: async (args: any) => (memConfig = { ...memConfig, ...args.update }),
      },
      chatbotConversation: {
        findUnique: async () => (memConv ? { ...memConv, messages: [...memMsgs].reverse().slice(0, 30) } : null),
        create: async (args: any) => {
          memConv = {
            id: 'conv-1',
            unreadCount: 0,
            rateLimitWindowStart: null,
            rateLimitCount: 0,
            rateLimitBlockedUntil: null,
            cartUpdatedAt: null,
            lastMessageAt: new Date(),
            lastMessagePreview: '',
            ...args.data,
          };
          return { ...memConv, messages: [] };
        },
        update: async (args: any) => {
          const incUnread = args.data?.unreadCount?.increment;
          const nextData = { ...args.data };
          if (incUnread) {
            delete nextData.unreadCount;
            memConv.unreadCount = (memConv.unreadCount || 0) + incUnread;
          }
          memConv = { ...memConv, ...nextData };
          return { ...memConv, messages: [...memMsgs].reverse().slice(0, 30) };
        },
      },
      chatbotMessage: {
        create: async (args: any) => {
          const m = {
            id: `m-${memMsgs.length + 1}`,
            createdAt: new Date(),
            ...args.data,
          };
          memMsgs.push(m);
          return m;
        },
        update: async (args: any) => {
          const idx = memMsgs.findIndex((m) => m.id === args.where.id);
          if (idx >= 0) memMsgs[idx] = { ...memMsgs[idx], ...args.data };
          return memMsgs[idx];
        },
      },
      order: {
        create: async (args: any) => {
          createdOrdersInPrisma.push(args.data);
          return { id: args.data.id, ...args.data };
        },
      },
    } as any;

    process.env.DATABASE_URL = 'postgresql://mock-test';

    const mod = createChatbotModule({
      prisma: mockPrisma,
      getVerifiedAuth: async () => ({ authenticated: true, user: { id: 'owner-kaelos' } }),
      getVerifiedAdminUser: async () => ({ authorized: false }),
      isStoreOwnerOrAdmin: () => true,
      fetchFullStoreBySlug: async () => kaelosRawStore,
      fetchFullStoreByOwner: async () => kaelosRawStore,
    });

    const app = express();
    app.use(express.json());
    app.post('/api/chatbot/webhook/:storeId', mod.handleWebhook);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as any;
    const whUrl = `http://127.0.0.1:${addr.port}/api/chatbot/webhook/${kaelosRawStore.id}?secret=test-webhook-secret`;

    const sendWhMsg = async (msgText: string, idx: number) => {
      const before = sentMessages.length;
      const resp = await originalFetch(whUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'MESSAGE',
          instance: 'lidini_kaelos',
          data: {
            key: {
              remoteJid: '42812854800433@lid',
              remoteJidAlt: '51945524929@s.whatsapp.net',
              fromMe: false,
              id: `wh-msg-${idx}`,
            },
            pushName: 'Cliente Real',
            message: { conversation: msgText },
            messageTimestamp: Math.floor(Date.now() / 1000),
          },
        }),
      });
      assert.equal(resp.status, 200);
      const start = Date.now();
      while (sentMessages.length === before) {
        if (Date.now() - start > 4000) throw new Error(`Timeout waiting bot reply for "${msgText}"`);
        await new Promise((r) => setTimeout(r, 15));
      }
      return sentMessages[sentMessages.length - 1];
    };

    try {
      const r1 = await sendWhMsg('Hola', 1);
      assert.ok(r1.includes('kaelos') && !r1.includes('4️⃣ Hacer un pedido'));

      const r2 = await sendWhMsg('Quiero pedir', 2);
      assert.ok(r2.includes('kaelos'));

      const r3 = await sendWhMsg('Tvs raider 125', 3);
      assert.ok(r3.includes('1× TVS RAIDER 125 INYECTADA'));

      const r4 = await sendWhMsg('Finalizar', 4);
      assert.ok(r4.includes('Nombre completo'));

      const r5 = await sendWhMsg('David', 5);
      assert.ok(r5.includes('Método de entrega'));

      const r6 = await sendWhMsg('1', 6);
      assert.ok(r6.includes('Dirección de envío'));

      const r7 = await sendWhMsg('Trujillo', 7);
      assert.ok(r7.includes('Forma de pago'));

      const r8 = await sendWhMsg('Efectivo', 8);
      assert.ok(r8.includes('Aclaraciones'));

      const r8b = await sendWhMsg('ninguna', 88);
      assert.ok(r8b.includes('Resumen de tu pedido'));

      const r9 = await sendWhMsg('Si', 9);
      assert.ok(r9.includes('ya registramos tu pedido'), 'Debe usar confirmación generada por IA');
      assert.ok(r9.includes('https://orders.lidini.com/?id='), 'Debe incluir link de seguimiento');

      assert.equal(createdOrdersInPrisma.length, 1, 'Debe haber creado exactamente 1 pedido en prisma.order.create');
      assert.equal(createdOrdersInPrisma[0].storeId, kaelosRawStore.id);
      assert.equal(createdOrdersInPrisma[0].customerPhone, '51945524929');
      assert.equal(createdOrdersInPrisma[0].customerName, 'David');
      assert.equal(createdOrdersInPrisma[0].paymentMethod, 'Efectivo');
      assert.equal(createdOrdersInPrisma[0].deliveryMethod, 'Envío a domicilio');
      assert.equal(createdOrdersInPrisma[0].shippingAddress, 'Trujillo');
      assert.equal(createdOrdersInPrisma[0].amount, 55);

      const r10 = await sendWhMsg('Gracias', 10);
      assert.ok(r10.includes('Gracias a ti'), 'Gracias después del pedido debe responder con IA amablemente');

      // -----------------------------------------------------------------------
      // 4. Regressions: interest vs order, duplicate matchedProducts dedup,
      //    burst debounce on greetings, and exact_no_reply / exact_and_reply
      // -----------------------------------------------------------------------
      const { computeAdaptiveDebounceMs } = await import('../server/modules/chatbot/chatbotRuntime');
      assert.equal(
        computeAdaptiveDebounceMs(2500, ['Hola']),
        2500,
        'Un saludo corto ("Hola") debe esperar toda la ventana debounce para agrupar la ráfaga'
      );
      assert.equal(
        computeAdaptiveDebounceMs(2500, ['Hola', 'Me interesa', 'La NK 250']),
        2500,
        'Ráfaga de interés sin pregunta cerrada debe mantener el debounce completo'
      );

      // 4a. Interest / bare product mention on menu MUST NOT add to cart
      const interestTurn = await runChatbotAiTurn({
        message: 'Me interesa tvs raider',
        customerPhone: '51900000099',
        rawState: createEmptyCartState(),
        ctx: kaelosCtx,
        recentHistory: [],
      });
      assert.equal(interestTurn.nextState.items.length, 0, 'Expresar interés NO debe agregar al carrito');
      assert.equal(interestTurn.nextState.step, 'menu');
      assert.ok(
        interestTurn.replyText.includes('TVS RAIDER 125 INYECTADA') &&
          !interestTurn.replyText.toLowerCase().includes('resumen de tu pedido'),
        'Debe responder con detalles del producto y sin resumen de pedido'
      );

      // 4b. Duplicate matchedProducts entries in same AI response MUST collapse to 1 item
      const dedupTurn = await runChatbotAiTurn({
        message: 'Hacer pedido duplicado tvs raider',
        customerPhone: '51900000099',
        rawState: createEmptyCartState(),
        ctx: kaelosCtx,
        recentHistory: [{ sender: 'user', text: 'Me interesa tvs raider' }],
      });
      assert.equal(dedupTurn.nextState.items.length, 1, 'No debe duplicar el mismo producto en el carrito');
      assert.equal(dedupTurn.nextState.items[0].quantity, 1, 'La cantidad debe mantenerse en 1');

      // 4c. exact_no_reply sends static greeting for "Hola" alone, but answers burst with product inquiry
      const kaelosExactNoReplyCtx = buildStoreContextFromFullStore(makeKaelosStore(), 'https://lidini.com', {
        agentConfig: {
          ...kaelosCtx.agentConfig!,
          flows: {
            ...kaelosCtx.agentConfig!.flows,
            nodes: kaelosCtx.agentConfig!.flows.nodes.map((nd) =>
              nd.id === 'saludo'
                ? {
                    ...nd,
                    greetingSendMode: 'exact_no_reply' as const,
                    messages: ['Hola, dígame que esta buscando?'],
                  }
                : nd
            ),
          },
        },
      });
      const pureGreetingTurn = await runChatbotAiTurn({
        message: 'Hola',
        customerPhone: '51900000100',
        rawState: createEmptyCartState(),
        ctx: kaelosExactNoReplyCtx,
        recentHistory: [],
        isFirstMessageEver: true,
      });
      assert.equal(
        pureGreetingTurn.replyText.trim(),
        'Hola, dígame que esta buscando?',
        'Saludo puro con exact_no_reply debe enviar solo el texto exacto'
      );

      const firstBurstWithProductTurn = await runChatbotAiTurn({
        message: 'Hola\nMe interesa tvs raider',
        customerPhone: '51900000101',
        rawState: createEmptyCartState(),
        ctx: kaelosExactNoReplyCtx,
        recentHistory: [],
        isFirstMessageEver: true,
      });
      assert.equal(firstBurstWithProductTurn.nextState.items.length, 0);
      assert.ok(
        firstBurstWithProductTurn.replyText.includes('TVS RAIDER 125 INYECTADA'),
        'Una ráfaga inicial que ya nombra producto NO debe ser ignorada por exact_no_reply'
      );

      // 4d. exact_and_reply prepends exact greeting and executes substantive intent
      const kaelosExactAndReplyCtx = buildStoreContextFromFullStore(makeKaelosStore(), 'https://lidini.com', {
        agentConfig: {
          ...kaelosCtx.agentConfig!,
          flows: {
            ...kaelosCtx.agentConfig!.flows,
            nodes: kaelosCtx.agentConfig!.flows.nodes.map((nd) =>
              nd.id === 'saludo'
                ? {
                    ...nd,
                    greetingSendMode: 'exact_and_reply' as const,
                    messages: ['¡Bienvenido a Kaelos!'],
                  }
                : nd
            ),
          },
        },
      });
      const exactAndOrderTurn = await runChatbotAiTurn({
        message: 'Hola\nHacer pedido tvs raider',
        customerPhone: '51900000102',
        rawState: createEmptyCartState(),
        ctx: kaelosExactAndReplyCtx,
        recentHistory: [],
        isFirstMessageEver: true,
      });
      assert.equal(exactAndOrderTurn.nextState.items.length, 1);
      assert.ok(
        exactAndOrderTurn.replyMessages?.[0]?.includes('¡Bienvenido a Kaelos!') &&
          exactAndOrderTurn.replyText.includes('TVS RAIDER 125 INYECTADA'),
        'exact_and_reply debe anteponer el saludo exacto y ejecutar el intent sustantivo'
      );

      console.log('ALL CHATBOT ORDER FLOW E2E TESTS PASSED');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.AI_PROVIDER;
    delete process.env.AI_API_KEY;
    delete process.env.AI_MODEL;
    resetAiProviderCache();
  }
}

runTests().catch((err) => {
  console.error('ORDER FLOW TEST FAILED:', err);
  process.exit(1);
});
