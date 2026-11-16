import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

async function runTests() {
  const originalDbUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = '';

  const repo = await import('../server/chatbot/chatbotStoreRepo');

  const now = new Date('2026-11-16T12:00:00.000Z');
  const eightDaysAgo = new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000);
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);

  // 1. Cutoff check
  assert.equal(repo.CHATBOT_RETENTION_DAYS, 7);
  const cutoff = repo.getChatbotRetentionCutoff(now);
  assert.equal(cutoff.toISOString(), '2026-11-09T12:00:00.000Z');

  // 2. In-memory mode: fully expired conversation & mixed conversation
  const dummyPrisma = {} as any;
  const storeId = 'store-retention-mem';

  await repo.updateChatbotConfig(dummyPrisma, storeId, {
    excludedPhones: ['51911223344'],
  });

  // Contact A: Excluded contact whose messages all expired (>7 days)
  const { conversation: convExpiredExcluded } = await repo.getOrCreateConversation(
    dummyPrisma,
    storeId,
    '51911223344@s.whatsapp.net',
    'Maria Perez',
    '51911223344'
  );
  const oldMsg1 = await repo.appendChatMessage(dummyPrisma, {
    conversationId: convExpiredExcluded.id,
    sender: 'client',
    text: 'Hola, envio foto antigua',
    mediaUrl: 'https://cdn.example.com/chatbot-media/old-photo-1.jpg',
    mediaType: 'image',
  });
  assert.ok(oldMsg1);
  // Age message & conversation beyond 7 days
  oldMsg1.createdAt = eightDaysAgo.toISOString();
  await repo.updateConversationFields(dummyPrisma, convExpiredExcluded.id, {
    mode: 'PERSONAL',
    completed: true,
    unreadCount: 4,
    cartData: { items: [{ productId: 'p1', name: 'Cafe', qty: 2, price: 10 }], step: 'checkout', checkout: { nombre: 'Maria' } },
    cartUpdatedAt: eightDaysAgo,
    rateLimitWindowStart: eightDaysAgo,
    rateLimitCount: 9,
    rateLimitBlockedUntil: twoDaysAgo,
    lastMessageAt: eightDaysAgo,
    lastMessagePreview: '📷 Hola, envio foto antigua',
  });

  // Contact B: Non-excluded contact with mixed old (8d) and recent (2d) messages + shared media test
  const { conversation: convMixed } = await repo.getOrCreateConversation(
    dummyPrisma,
    storeId,
    '51999887766@s.whatsapp.net',
    'Carlos Gomez',
    '51999887766'
  );
  const oldMsg2 = await repo.appendChatMessage(dummyPrisma, {
    conversationId: convMixed.id,
    sender: 'client',
    text: 'Audio viejo',
    mediaUrl: 'https://cdn.example.com/chatbot-media/old-audio-2.ogg',
    mediaType: 'audio',
  });
  const sharedOldMsg = await repo.appendChatMessage(dummyPrisma, {
    conversationId: convMixed.id,
    sender: 'bot',
    text: 'Catalogo viejo',
    mediaUrl: 'https://cdn.example.com/chatbot-media/shared-catalog.jpg',
    mediaType: 'image',
  });
  const recentMsg = await repo.appendChatMessage(dummyPrisma, {
    conversationId: convMixed.id,
    sender: 'client',
    text: 'Mensaje reciente',
    mediaUrl: 'https://cdn.example.com/chatbot-media/shared-catalog.jpg',
    mediaType: 'image',
  });
  assert.ok(oldMsg2 && sharedOldMsg && recentMsg);
  oldMsg2.createdAt = eightDaysAgo.toISOString();
  sharedOldMsg.createdAt = eightDaysAgo.toISOString();
  recentMsg.createdAt = twoDaysAgo.toISOString();
  await repo.updateConversationFields(dummyPrisma, convMixed.id, {
    lastMessageAt: twoDaysAgo,
    lastMessagePreview: '📷 Mensaje reciente',
  });

  const deletedMediaUrls: string[] = [];
  let storageSweepCutoff: Date | undefined;

  const memResult = await repo.purgeExpiredChatbotData(dummyPrisma, {
    now,
    deleteMediaUrl: async (url) => {
      deletedMediaUrls.push(url);
      return true;
    },
    cleanupExpiredMediaStorage: async (cutoffDate) => {
      storageSweepCutoff = cutoffDate;
      return 1;
    },
  });

  assert.equal(memResult.deletedMessages, 3);
  assert.equal(memResult.sanitizedConversations, 1);
  assert.equal(memResult.deletedMediaFiles, 3); // 2 expired unreferenced URLs + 1 from storage sweep
  assert.deepEqual(
    deletedMediaUrls.sort(),
    [
      'https://cdn.example.com/chatbot-media/old-audio-2.ogg',
      'https://cdn.example.com/chatbot-media/old-photo-1.jpg',
    ].sort()
  );
  assert.ok(storageSweepCutoff);
  assert.equal(storageSweepCutoff.toISOString(), cutoff.toISOString());

  // Verify Contact A preserved ONLY phone & name, sanitized everything else, kept PERSONAL mode
  const afterExpired = await repo.getConversationById(dummyPrisma, convExpiredExcluded.id);
  assert.ok(afterExpired);
  assert.equal(afterExpired.customerPhone, '51911223344@s.whatsapp.net');
  assert.equal(afterExpired.realPhone, '51911223344');
  assert.equal(afterExpired.customerName, 'Maria Perez');
  assert.equal(afterExpired.mode, 'PERSONAL');
  assert.equal(afterExpired.messages.length, 0);
  assert.equal(afterExpired.lastMessagePreview, '');
  assert.equal(afterExpired.unreadCount, 0);
  assert.equal(afterExpired.completed, false);
  assert.equal(afterExpired.cartUpdatedAt, null);
  assert.deepEqual(afterExpired.cartData.items, []);
  assert.equal(afterExpired.rateLimitCount, 0);
  assert.equal(afterExpired.rateLimitWindowStart, null);
  assert.equal(afterExpired.rateLimitBlockedUntil, null);

  // Verify Contact B kept recent message and deleted old ones
  const afterMixed = await repo.getConversationById(dummyPrisma, convMixed.id);
  assert.ok(afterMixed);
  assert.equal(afterMixed.messages.length, 1);
  assert.equal(afterMixed.messages[0].text, 'Mensaje reciente');
  assert.equal(afterMixed.lastMessagePreview, '📷 Mensaje reciente');

  // 3. DB mode (mocked Prisma)
  process.env.DATABASE_URL = 'postgresql://mock:mock@localhost:5432/mock';
  let dbMessages = [
    {
      id: 'm-old-img',
      conversationId: 'c-old',
      mediaUrl: 'https://r2.example.com/chatbot-media/expired-1.jpg',
      createdAt: eightDaysAgo,
    },
    {
      id: 'm-old-shared',
      conversationId: 'c-old',
      mediaUrl: 'https://r2.example.com/chatbot-media/still-active.jpg',
      createdAt: eightDaysAgo,
    },
    {
      id: 'm-recent',
      conversationId: 'c-active',
      mediaUrl: 'https://r2.example.com/chatbot-media/still-active.jpg',
      createdAt: twoDaysAgo,
    },
  ];

  let dbConversations = [
    {
      id: 'c-old',
      storeId: 'store-db-1',
      customerPhone: '51955443322@s.whatsapp.net',
      realPhone: '51955443322',
      customerName: 'Ana Torres',
      mode: 'PERSONAL' as const,
      completed: true,
      unreadCount: 2,
      cartData: { items: [{ productId: 'x', qty: 1 }], step: 'payment' },
      cartUpdatedAt: eightDaysAgo,
      rateLimitWindowStart: eightDaysAgo,
      rateLimitCount: 5,
      rateLimitBlockedUntil: eightDaysAgo,
      lastMessageAt: eightDaysAgo,
      lastMessagePreview: '📷 Comprobante antiguo',
    },
    {
      id: 'c-active',
      storeId: 'store-db-1',
      customerPhone: '51900112233@s.whatsapp.net',
      realPhone: '51900112233',
      customerName: 'Luis Diaz',
      mode: 'IA' as const,
      completed: false,
      unreadCount: 1,
      cartData: { items: [], step: 'menu' },
      cartUpdatedAt: null,
      rateLimitWindowStart: null,
      rateLimitCount: 0,
      rateLimitBlockedUntil: null,
      lastMessageAt: twoDaysAgo,
      lastMessagePreview: 'Hola',
    },
  ];

  const mockDbPrisma = {
    chatbotMessage: {
      findMany: async ({ where }: any) => {
        if (where?.createdAt?.lt && where?.mediaUrl?.not === null) {
          return dbMessages
            .filter((m) => m.createdAt < where.createdAt.lt && m.mediaUrl !== null)
            .map((m) => ({ mediaUrl: m.mediaUrl }));
        }
        if (where?.mediaUrl?.in) {
          return dbMessages
            .filter((m) => m.mediaUrl && where.mediaUrl.in.includes(m.mediaUrl))
            .map((m) => ({ mediaUrl: m.mediaUrl }));
        }
        return [];
      },
      deleteMany: async ({ where }: any) => {
        const before = dbMessages.length;
        dbMessages = dbMessages.filter((m) => !(m.createdAt < where.createdAt.lt));
        return { count: before - dbMessages.length };
      },
    },
    chatbotConversation: {
      findMany: async ({ where }: any) => {
        return dbConversations.filter((c) => {
          const hasNoMsgs = !dbMessages.some((m) => m.conversationId === c.id);
          return c.lastMessageAt < where.lastMessageAt.lt && hasNoMsgs;
        });
      },
      update: async ({ where, data }: any) => {
        const target = dbConversations.find((c) => c.id === where.id);
        assert.ok(target);
        Object.assign(target, data);
        return target;
      },
    },
    chatbotConfig: {
      findMany: async () => [{ storeId: 'store-db-1', excludedPhones: [] }],
    },
  } as any;

  const dbDeletedUrls: string[] = [];
  const dbResult = await repo.purgeExpiredChatbotData(mockDbPrisma, {
    now,
    deleteMediaUrl: async (url) => {
      dbDeletedUrls.push(url);
      return true;
    },
    cleanupExpiredMediaStorage: async () => 2,
  });

  assert.equal(dbResult.deletedMessages, 2);
  assert.equal(dbResult.deletedMediaFiles, 3); // 1 deleted url + 2 storage sweep
  assert.equal(dbResult.sanitizedConversations, 1);
  assert.deepEqual(dbDeletedUrls, ['https://r2.example.com/chatbot-media/expired-1.jpg']);

  const cleanedDbConv = dbConversations.find((c) => c.id === 'c-old')!;
  assert.equal(cleanedDbConv.customerPhone, '51955443322@s.whatsapp.net');
  assert.equal(cleanedDbConv.realPhone, '51955443322');
  assert.equal(cleanedDbConv.customerName, 'Ana Torres');
  assert.equal(cleanedDbConv.mode, 'IA');
  assert.equal(cleanedDbConv.lastMessagePreview, '');
  assert.equal(cleanedDbConv.unreadCount, 0);
  assert.equal(cleanedDbConv.completed, false);
  assert.equal(cleanedDbConv.cartUpdatedAt, null);
  assert.deepEqual(cleanedDbConv.cartData.items, []);

  // 4. Verify UI shows expired message cleanly on 404 while NOT mentioning 1-week / 7-day retention
  const chatbotViewSource = fs.readFileSync(
    path.resolve('src/views/ChatbotView.tsx'),
    'utf8'
  );
  assert.ok(
    chatbotViewSource.includes('Archivo expirado, consúltalo en tu WhatsApp'),
    'ChatbotView.tsx must show "Archivo expirado, consúltalo en tu WhatsApp" on 404'
  );
  assert.equal(
    /semana|7\s*d[ií]as|retenci[oó]n|borr(a|an|ar[aá]n)\s+en/i.test(chatbotViewSource),
    false,
    'ChatbotView.tsx must not mention 1-week / 7-day automatic deletion'
  );

  // 5. Verify expired chatbot media referenced by balance_transactions or chatbot_payment_requests is promoted to private/receipts/ instead of deleted
  const receiptLinkedChatbotUrl = '/api/media/private?key=private%2Fchatbot-media%2Flinked-voucher.jpg';
  const unpromotedProtectedUrl = '/api/media/private?key=private%2Fchatbot-media%2Fprotect-if-fail.jpg';
  const disposableChatbotUrl = '/api/media/private?key=private%2Fchatbot-media%2Fdisposable.jpg';
  const promotedReceiptUrl = '/api/media/private?key=private%2Freceipts%2Fpromoted-voucher.jpg';

  let promoMessages = [
    { id: 'pm-1', conversationId: 'pc-1', mediaUrl: receiptLinkedChatbotUrl, createdAt: eightDaysAgo },
    { id: 'pm-2', conversationId: 'pc-1', mediaUrl: unpromotedProtectedUrl, createdAt: eightDaysAgo },
    { id: 'pm-3', conversationId: 'pc-1', mediaUrl: disposableChatbotUrl, createdAt: eightDaysAgo },
  ];
  const promoTxs = [
    { id: 'tx-promo-1', receiptUrl: receiptLinkedChatbotUrl, store: { userId: 'owner-1' } },
  ];
  const promoPayReqs = [
    { id: 'pr-promo-1', receiptUrl: unpromotedProtectedUrl, store: { userId: 'owner-1' } },
  ];

  const promoPrisma = {
    chatbotMessage: {
      findMany: async ({ where }: any) => {
        if (where?.createdAt?.lt && where?.mediaUrl?.not === null) {
          return promoMessages.map((m) => ({ mediaUrl: m.mediaUrl }));
        }
        if (where?.mediaUrl?.in) {
          return promoMessages
            .filter((m) => where.mediaUrl.in.includes(m.mediaUrl))
            .map((m) => ({ mediaUrl: m.mediaUrl }));
        }
        return [];
      },
      deleteMany: async ({ where }: any) => {
        const before = promoMessages.length;
        promoMessages = promoMessages.filter((m) => !(m.createdAt < where.createdAt.lt));
        return { count: before - promoMessages.length };
      },
    },
    balanceTransaction: {
      findMany: async ({ where }: any) =>
        promoTxs.filter((t) => where?.receiptUrl?.in?.includes(t.receiptUrl)),
      update: async ({ where, data }: any) => {
        const target = promoTxs.find((t) => t.id === where.id);
        if (target) Object.assign(target, data);
        return target;
      },
    },
    chatbotPaymentRequest: {
      findMany: async ({ where }: any) =>
        promoPayReqs.filter((p) => where?.receiptUrl?.in?.includes(p.receiptUrl)),
      update: async ({ where, data }: any) => {
        const target = promoPayReqs.find((p) => p.id === where.id);
        if (target) Object.assign(target, data);
        return target;
      },
    },
    chatbotConversation: {
      findMany: async () => [],
    },
  } as any;

  const deletedInPromo: string[] = [];
  const promoResult = await repo.purgeExpiredChatbotData(promoPrisma, {
    now,
    promoteMediaToReceipt: async (url) => {
      if (url === receiptLinkedChatbotUrl) return promotedReceiptUrl;
      return null; // simulate transient promotion failure for unpromotedProtectedUrl
    },
    deleteMediaUrl: async (url) => {
      deletedInPromo.push(url);
      return true;
    },
  });

  assert.equal(promoResult.promotedReceipts, 1);
  assert.equal(promoTxs[0].receiptUrl, promotedReceiptUrl, 'balance_transaction must be repointed to private/receipts/');
  // disposable & old source copy of promoted receipt can be removed, but failed-promotion receipt MUST NOT be deleted
  assert.equal(deletedInPromo.includes(unpromotedProtectedUrl), false, 'Unpromoted receipt media must never be deleted');
  assert.equal(deletedInPromo.includes(disposableChatbotUrl), true);

  process.env.DATABASE_URL = originalDbUrl;
  console.log('ALL CHATBOT 7-DAY RETENTION & R2 CLEANUP TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
