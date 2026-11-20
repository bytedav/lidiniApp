import type { PrismaClient } from '@prisma/client';

export async function findReferencedMediaUrls(
  prisma: PrismaClient,
  uniqueUrls: string[]
): Promise<Set<string>> {
  const [refStores, refProducts, refTxs, refChatPay, refChatMsgs, refPayConfigs, refAgentConfigs] = await Promise.all([
    prisma.store.findMany({
      where: {
        OR: [
          { logoUrl: { in: uniqueUrls } },
          { bannerUrl: { in: uniqueUrls } },
          { mobileBannerUrl: { in: uniqueUrls } },
        ],
      },
      select: { logoUrl: true, bannerUrl: true, mobileBannerUrl: true },
    }),
    prisma.product.findMany({
      where: { images: { hasSome: uniqueUrls } },
      select: { images: true },
    }),
    prisma.balanceTransaction.findMany({
      where: { receiptUrl: { in: uniqueUrls } },
      select: { receiptUrl: true },
    }),
    prisma.chatbotPaymentRequest.findMany({
      where: { receiptUrl: { in: uniqueUrls } },
      select: { receiptUrl: true },
    }),
    prisma.chatbotMessage.findMany({
      where: { mediaUrl: { in: uniqueUrls } },
      select: { mediaUrl: true },
    }),
    prisma.storePaymentConfig.findMany({
      where: { qrImages: { hasSome: uniqueUrls } },
      select: { qrImages: true },
    }),
    prisma.chatbotAgentConfig.findMany({
      select: { draftJson: true, publishedJson: true },
    }),
  ]);

  const stillReferenced = new Set<string>();
  for (const s of refStores) {
    if (s.logoUrl) stillReferenced.add(s.logoUrl.trim());
    if (s.bannerUrl) stillReferenced.add(s.bannerUrl.trim());
    if (s.mobileBannerUrl) stillReferenced.add(s.mobileBannerUrl.trim());
  }
  for (const p of refProducts) {
    for (const img of p.images || []) {
      if (img) stillReferenced.add(img.trim());
    }
  }
  for (const t of refTxs) if (t.receiptUrl) stillReferenced.add(t.receiptUrl.trim());
  for (const pr of refChatPay) if (pr.receiptUrl) stillReferenced.add(pr.receiptUrl.trim());
  for (const cm of refChatMsgs) if (cm.mediaUrl) stillReferenced.add(cm.mediaUrl.trim());
  for (const pc of refPayConfigs) {
    for (const qr of pc.qrImages || []) {
      if (qr) stillReferenced.add(qr.trim());
    }
  }
  const uniqueUrlSet = new Set(uniqueUrls);
  for (const ac of refAgentConfigs) {
    const collectCatalogUrls = (node: any) => {
      const vc = node?.visualCatalog;
      if (!vc || typeof vc !== 'object') return;
      for (const list of [vc.draftItems, vc.publishedItems]) {
        if (!Array.isArray(list)) continue;
        for (const item of list) {
          const u = typeof item?.url === 'string' ? item.url.trim() : '';
          if (u && uniqueUrlSet.has(u)) stillReferenced.add(u);
        }
      }
    };
    collectCatalogUrls(ac.draftJson);
    collectCatalogUrls(ac.publishedJson);
  }

  return stillReferenced;
}

export async function findActiveChatbotAndReceiptMedia(prisma: PrismaClient) {
  if (typeof (prisma.chatbotMessage as any)?.findMany !== 'function') {
    return [[], [], []] as const;
  }
  return Promise.all([
    prisma.chatbotMessage.findMany({
      where: { mediaUrl: { not: null } },
      select: { mediaUrl: true },
    }),
    typeof (prisma.balanceTransaction as any)?.findMany === 'function'
      ? prisma.balanceTransaction.findMany({
          where: { receiptUrl: { not: null } },
          select: { id: true, receiptUrl: true, store: { select: { userId: true } } },
        })
      : Promise.resolve([]),
    typeof (prisma.chatbotPaymentRequest as any)?.findMany === 'function'
      ? prisma.chatbotPaymentRequest.findMany({
          where: { receiptUrl: { not: null } },
          select: { id: true, receiptUrl: true, store: { select: { userId: true } } },
        })
      : Promise.resolve([]),
  ]);
}

export async function updateBalanceTransactionReceiptUrl(
  prisma: PrismaClient,
  id: string,
  receiptUrl: string
) {
  return prisma.balanceTransaction.update({
    where: { id },
    data: { receiptUrl },
  });
}

export async function updateChatbotPaymentRequestReceiptUrl(
  prisma: PrismaClient,
  id: string,
  receiptUrl: string
) {
  return prisma.chatbotPaymentRequest.update({
    where: { id },
    data: { receiptUrl },
  });
}

export async function updateChatbotMessageMediaUrl(
  prisma: PrismaClient,
  id: string,
  mediaUrl: string
) {
  return prisma.chatbotMessage.update({
    where: { id },
    data: { mediaUrl },
  });
}

export async function findLegacyPrivateMediaRows(prisma: PrismaClient) {
  return Promise.all([
    prisma.chatbotMessage.findMany({
      where: { mediaUrl: { not: null } },
      select: {
        id: true,
        mediaUrl: true,
        mediaMimeType: true,
        mediaFileName: true,
        conversation: { select: { store: { select: { userId: true } } } },
      },
    }),
    prisma.balanceTransaction.findMany({
      where: { receiptUrl: { not: null } },
      select: {
        id: true,
        receiptUrl: true,
        receiptName: true,
        store: { select: { userId: true } },
      },
    }),
    prisma.chatbotPaymentRequest.findMany({
      where: { receiptUrl: { not: null } },
      select: {
        id: true,
        receiptUrl: true,
        store: { select: { userId: true } },
      },
    }),
  ]);
}

export async function findRemainingPrivateMediaUrls(prisma: PrismaClient) {
  return Promise.all([
    prisma.chatbotMessage.findMany({
      where: { mediaUrl: { not: null } },
      select: { mediaUrl: true },
    }),
    prisma.balanceTransaction.findMany({
      where: { receiptUrl: { not: null } },
      select: { receiptUrl: true },
    }),
    prisma.chatbotPaymentRequest.findMany({
      where: { receiptUrl: { not: null } },
      select: { receiptUrl: true },
    }),
  ]);
}

export async function checkAssetOwnedByOtherUserInDb(
  prisma: PrismaClient,
  userId: string,
  key: string
): Promise<boolean> {
  const pattern = `%${key}%`;
  const encodedPattern = `%${encodeURIComponent(key)}%`;
  const rows = await prisma
    .$queryRawUnsafe<Array<{ found: number }>>(
      `SELECT 1 AS found FROM stores s
       WHERE (s."userId" IS DISTINCT FROM $1)
         AND (s."logoUrl" LIKE $2 OR s."bannerUrl" LIKE $2 OR s."mobileBannerUrl" LIKE $2)
       UNION ALL
       SELECT 1 AS found FROM products p
       JOIN stores s ON s.id = p."storeId"
       WHERE (s."userId" IS DISTINCT FROM $1)
         AND EXISTS (SELECT 1 FROM unnest(p.images) img WHERE img LIKE $2)
       UNION ALL
       SELECT 1 AS found FROM balance_transactions bt
       JOIN stores s ON s.id = bt."storeId"
       WHERE (s."userId" IS DISTINCT FROM $1)
         AND (bt."receiptUrl" LIKE $2 OR bt."receiptUrl" LIKE $3)
       UNION ALL
       SELECT 1 AS found FROM chatbot_payment_requests cpr
       JOIN stores s ON s.id = cpr."storeId"
       WHERE (s."userId" IS DISTINCT FROM $1)
         AND (cpr."receiptUrl" LIKE $2 OR cpr."receiptUrl" LIKE $3)
       UNION ALL
       SELECT 1 AS found FROM chatbot_messages cm
       JOIN chatbot_conversations cc ON cc.id = cm."conversationId"
       JOIN stores s ON s.id = cc."storeId"
       WHERE (s."userId" IS DISTINCT FROM $1)
         AND (cm."mediaUrl" LIKE $2 OR cm."mediaUrl" LIKE $3)
       UNION ALL
       SELECT 1 AS found FROM store_payment_configs spc
       JOIN stores s ON s.id = spc."storeId"
       WHERE (s."userId" IS DISTINCT FROM $1)
         AND EXISTS (SELECT 1 FROM unnest(spc."qrImages") qi WHERE qi LIKE $2)
       LIMIT 1`,
      userId,
      pattern,
      encodedPattern
    )
    .catch(() => []);
  return Boolean(rows && rows.length > 0);
}

export async function checkUserAccessPrivateMediaInDb(
  prisma: PrismaClient,
  uid1: string,
  uid2: string,
  key: string
): Promise<boolean> {
  const pattern = `%${key}%`;
  const encodedPattern = `%${encodeURIComponent(key)}%`;
  const rows = await prisma
    .$queryRawUnsafe<Array<{ found: number }>>(
      `SELECT 1 AS found FROM chatbot_messages cm
       JOIN chatbot_conversations cc ON cc.id = cm."conversationId"
       JOIN stores s ON s.id = cc."storeId"
       WHERE (s."userId" = $1 OR s."userId" = $2)
         AND (cm."mediaUrl" LIKE $3 OR cm."mediaUrl" LIKE $4)
       UNION ALL
       SELECT 1 AS found FROM balance_transactions bt
       JOIN stores s ON s.id = bt."storeId"
       WHERE (s."userId" = $1 OR s."userId" = $2)
         AND (bt."receiptUrl" LIKE $3 OR bt."receiptUrl" LIKE $4)
       UNION ALL
       SELECT 1 AS found FROM chatbot_payment_requests cpr
       JOIN stores s ON s.id = cpr."storeId"
       WHERE (s."userId" = $1 OR s."userId" = $2)
         AND (cpr."receiptUrl" LIKE $3 OR cpr."receiptUrl" LIKE $4)
       LIMIT 1`,
      uid1,
      uid2,
      pattern,
      encodedPattern
    )
    .catch(() => []);

  return Boolean(rows && rows.length > 0);
}
