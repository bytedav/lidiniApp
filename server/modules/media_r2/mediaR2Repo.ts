import type { PrismaClient } from '@prisma/client';

export async function findReferencedMediaUrls(
  prisma: PrismaClient,
  uniqueUrls: string[]
): Promise<Set<string>> {
  const [refStores, refCategories, refBrands, refProducts, refVariantOptions, refTxs, refChatMsgs, refPayConfigs, refManualMethods, refAgentConfigs] = await Promise.all([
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
    prisma.category.findMany({
      where: { imageUrl: { in: uniqueUrls } },
      select: { imageUrl: true },
    }),
    prisma.brand.findMany({
      where: { imageUrl: { in: uniqueUrls } },
      select: { imageUrl: true },
    }),
    prisma.product.findMany({
      where: { images: { hasSome: uniqueUrls } },
      select: { images: true },
    }),
    prisma.productVariantOption.findMany({
      where: {
        OR: [
          { imageUrl: { in: uniqueUrls } },
          { images: { hasSome: uniqueUrls } },
        ],
      },
      select: { imageUrl: true, images: true },
    }),
    prisma.balanceTransaction.findMany({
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
    prisma.storeManualPaymentMethod.findMany({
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
  for (const c of refCategories) {
    if (c.imageUrl) stillReferenced.add(c.imageUrl.trim());
  }
  for (const b of refBrands) {
    if (b.imageUrl) stillReferenced.add(b.imageUrl.trim());
  }
  for (const p of refProducts) {
    for (const img of p.images || []) {
      if (img) stillReferenced.add(img.trim());
    }
  }
  for (const vo of refVariantOptions) {
    if (vo.imageUrl) stillReferenced.add(vo.imageUrl.trim());
    for (const img of vo.images || []) {
      if (img) stillReferenced.add(img.trim());
    }
  }
  for (const t of refTxs) if (t.receiptUrl) stillReferenced.add(t.receiptUrl.trim());
  for (const cm of refChatMsgs) if (cm.mediaUrl) stillReferenced.add(cm.mediaUrl.trim());
  for (const pc of refPayConfigs) {
    for (const qr of pc.qrImages || []) {
      if (qr) stillReferenced.add(qr.trim());
    }
  }
  for (const mm of refManualMethods) {
    for (const qr of mm.qrImages || []) {
      if (qr) stillReferenced.add(qr.trim());
    }
  }
  const uniqueUrlSet = new Set(uniqueUrls);
  for (const ac of refAgentConfigs) {
    const collectConfigUrls = (node: any) => {
      const vc = node?.visualCatalog;
      if (vc && typeof vc === 'object') {
        for (const list of [vc.draftItems, vc.publishedItems]) {
          if (!Array.isArray(list)) continue;
          for (const item of list) {
            const u = typeof item?.url === 'string' ? item.url.trim() : '';
            if (u && uniqueUrlSet.has(u)) stillReferenced.add(u);
          }
        }
      }
      if (Array.isArray(node?.faqs)) {
        for (const faq of node.faqs) {
          const u = typeof faq?.mediaUrl === 'string' ? faq.mediaUrl.trim() : '';
          if (u && uniqueUrlSet.has(u)) stillReferenced.add(u);
        }
      }
    };
    collectConfigUrls(ac.draftJson);
    collectConfigUrls(ac.publishedJson);
  }

  return stillReferenced;
}

export async function findActiveChatbotAndReceiptMedia(prisma: PrismaClient) {
  if (typeof (prisma.chatbotMessage as any)?.findMany !== 'function') {
    return [[], []] as const;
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
  ]);
}

export async function checkAssetOwnedByOtherUserInDb(
  prisma: PrismaClient,
  userId: string,
  key: string,
  dbUserId = '',
  userEmail = ''
): Promise<boolean> {
  const pattern = `%${key}%`;
  const encodedPattern = `%${encodeURIComponent(key)}%`;
  const cleanDbId = String(dbUserId || userId).trim();
  const cleanEmail = String(userEmail || '').trim().toLowerCase();
  const notAuthorizedPredicate = `NOT (
    s."userId" = $1 OR ($4 <> '' AND s."userId" = $4)
    OR EXISTS (
      SELECT 1 FROM "store_members" sm
      WHERE sm."storeId" = s.id
        AND LOWER(COALESCE(sm.status, 'active')) = 'active'
        AND (
          sm."userId" = $1
          OR ($4 <> '' AND sm."userId" = $4)
          OR ($5 <> '' AND LOWER(sm.email) = $5)
        )
    )
  )`;
  const rows = await prisma
    .$queryRawUnsafe<Array<{ found: number }>>(
      `SELECT 1 AS found FROM stores s
       WHERE ${notAuthorizedPredicate}
         AND (s."logoUrl" LIKE $2 OR s."bannerUrl" LIKE $2 OR s."mobileBannerUrl" LIKE $2)
       UNION ALL
       SELECT 1 AS found FROM categories c
       JOIN stores s ON s.id = c."storeId"
       WHERE ${notAuthorizedPredicate}
         AND c."imageUrl" LIKE $2
       UNION ALL
       SELECT 1 AS found FROM brands b
       JOIN stores s ON s.id = b."storeId"
       WHERE ${notAuthorizedPredicate}
         AND b."imageUrl" LIKE $2
       UNION ALL
       SELECT 1 AS found FROM products p
       JOIN stores s ON s.id = p."storeId"
       WHERE ${notAuthorizedPredicate}
         AND EXISTS (SELECT 1 FROM unnest(p.images) img WHERE img LIKE $2)
       UNION ALL
       SELECT 1 AS found FROM product_variant_options pvo
       JOIN product_variants pv ON pv.id = pvo."variantId"
       JOIN products p ON p.id = pv."productId"
       JOIN stores s ON s.id = p."storeId"
       WHERE ${notAuthorizedPredicate}
         AND (pvo."imageUrl" LIKE $2 OR EXISTS (SELECT 1 FROM unnest(pvo."images") img WHERE img LIKE $2))
       UNION ALL
       SELECT 1 AS found FROM product_skus ps
       JOIN products p ON p.id = ps."productId"
       JOIN stores s ON s.id = p."storeId"
       WHERE ${notAuthorizedPredicate}
         AND (ps."imageUrl" LIKE $2 OR EXISTS (SELECT 1 FROM unnest(ps."images") img WHERE img LIKE $2))
       UNION ALL
       SELECT 1 AS found FROM balance_transactions bt
       JOIN stores s ON s.id = bt."storeId"
       WHERE ${notAuthorizedPredicate}
         AND (bt."receiptUrl" LIKE $2 OR bt."receiptUrl" LIKE $3)
       UNION ALL
       SELECT 1 AS found FROM chatbot_messages cm
       JOIN chatbot_conversations cc ON cc.id = cm."conversationId"
       JOIN stores s ON s.id = cc."storeId"
       WHERE ${notAuthorizedPredicate}
         AND (cm."mediaUrl" LIKE $2 OR cm."mediaUrl" LIKE $3)
       UNION ALL
       SELECT 1 AS found FROM store_payment_configs spc
       JOIN stores s ON s.id = spc."storeId"
       WHERE ${notAuthorizedPredicate}
         AND EXISTS (SELECT 1 FROM unnest(spc."qrImages") qi WHERE qi LIKE $2)
       UNION ALL
       SELECT 1 AS found FROM store_manual_payment_methods smm
       JOIN stores s ON s.id = smm."storeId"
       WHERE ${notAuthorizedPredicate}
         AND EXISTS (SELECT 1 FROM unnest(smm."qrImages") qi WHERE qi LIKE $2)
       LIMIT 1`,
      userId,
      pattern,
      encodedPattern,
      cleanDbId,
      cleanEmail
    )
    .catch(() => []);
  return Boolean(rows && rows.length > 0);
}

export async function checkUserAccessPrivateMediaInDb(
  prisma: PrismaClient,
  uid1: string,
  uid2: string,
  key: string,
  userEmail = ''
): Promise<boolean> {
  const pattern = `%${key}%`;
  const encodedPattern = `%${encodeURIComponent(key)}%`;
  const cleanEmail = String(userEmail || '').trim().toLowerCase();
  const staffAuthorizedPredicate = `(
    s."userId" = $1 OR s."userId" = $2
    OR EXISTS (
      SELECT 1 FROM "store_members" sm
      WHERE sm."storeId" = s.id
        AND LOWER(COALESCE(sm.status, 'active')) = 'active'
        AND (
          sm."userId" = $1
          OR sm."userId" = $2
          OR ($5 <> '' AND LOWER(sm.email) = $5)
        )
    )
  )`;
  const managerAuthorizedPredicate = `(
    s."userId" = $1 OR s."userId" = $2
    OR EXISTS (
      SELECT 1 FROM "store_members" sm
      WHERE sm."storeId" = s.id
        AND LOWER(COALESCE(sm.status, 'active')) = 'active'
        AND LOWER(COALESCE(sm.role, '')) = 'admin'
        AND (
          sm."userId" = $1
          OR sm."userId" = $2
          OR ($5 <> '' AND LOWER(sm.email) = $5)
        )
    )
  )`;
  const rows = await prisma
    .$queryRawUnsafe<Array<{ found: number }>>(
      `SELECT 1 AS found FROM chatbot_messages cm
       JOIN chatbot_conversations cc ON cc.id = cm."conversationId"
       JOIN stores s ON s.id = cc."storeId"
       WHERE ${staffAuthorizedPredicate}
         AND (cm."mediaUrl" LIKE $3 OR cm."mediaUrl" LIKE $4)
       UNION ALL
       SELECT 1 AS found FROM balance_transactions bt
       JOIN stores s ON s.id = bt."storeId"
       WHERE ${managerAuthorizedPredicate}
         AND (bt."receiptUrl" LIKE $3 OR bt."receiptUrl" LIKE $4)
       LIMIT 1`,
      uid1,
      uid2,
      pattern,
      encodedPattern,
      cleanEmail
    )
    .catch(() => []);

  return Boolean(rows && rows.length > 0);
}
