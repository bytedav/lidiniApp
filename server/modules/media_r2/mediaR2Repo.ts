import type { PrismaClient } from '@prisma/client';
import {
  extractAgentConfigMediaUrls,
  extractOwnedStorageKey,
  type MaintenanceR2Config,
} from '../../maintenanceAudit';

function getRuntimeR2ConfigForMatch(): Pick<
  MaintenanceR2Config,
  'bucketName' | 'privateBucketName' | 'publicUrl'
> {
  return {
    bucketName: (process.env.R2_BUCKET_NAME || '').trim() || 'lidini',
    privateBucketName: (process.env.R2_PRIVATE_BUCKET_NAME || '').trim(),
    publicUrl: (process.env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, ''),
  };
}

export async function findReferencedMediaUrls(
  prisma: PrismaClient,
  uniqueUrls: string[]
): Promise<Set<string>> {
  const r2Cfg = getRuntimeR2ConfigForMatch();
  const expandedUrlSet = new Set<string>();
  const targetKeys = new Set<string>();

  for (const raw of uniqueUrls) {
    const clean = typeof raw === 'string' ? raw.trim() : '';
    if (!clean) continue;
    expandedUrlSet.add(clean);
    const key = extractOwnedStorageKey(clean, r2Cfg);
    if (key) {
      targetKeys.add(key);
      expandedUrlSet.add(key);
      expandedUrlSet.add(`/uploads/${key}`);
      expandedUrlSet.add(`/api/media/private?key=${key}`);
      expandedUrlSet.add(`/api/media/private?key=${encodeURIComponent(key)}`);
      if (r2Cfg.publicUrl) {
        expandedUrlSet.add(`${r2Cfg.publicUrl}/${key}`);
      }
    }
  }

  const candidateUrls = Array.from(expandedUrlSet);
  if (candidateUrls.length === 0) return new Set<string>();

  const hasSkuModel = typeof (prisma as any)?.productSku?.findMany === 'function';
  const hasFlowMediaModel = typeof (prisma as any)?.agentFlowMediaItem?.findMany === 'function';

  const [
    refStores,
    refCategories,
    refBrands,
    refProducts,
    refVariantOptions,
    refSkus,
    refTxs,
    refChatMsgs,
    refPayConfigs,
    refManualMethods,
    refFlowMediaItems,
    refAgentConfigs,
  ] = await Promise.all([
    prisma.store.findMany({
      where: {
        OR: [
          { logoUrl: { in: candidateUrls } },
          { bannerUrl: { in: candidateUrls } },
          { mobileBannerUrl: { in: candidateUrls } },
        ],
      },
      select: { logoUrl: true, bannerUrl: true, mobileBannerUrl: true },
    }),
    prisma.category.findMany({
      where: { imageUrl: { in: candidateUrls } },
      select: { imageUrl: true },
    }),
    prisma.brand.findMany({
      where: { imageUrl: { in: candidateUrls } },
      select: { imageUrl: true },
    }),
    prisma.product.findMany({
      where: { images: { hasSome: candidateUrls } },
      select: { images: true },
    }),
    prisma.productVariantOption.findMany({
      where: {
        OR: [
          { imageUrl: { in: candidateUrls } },
          { images: { hasSome: candidateUrls } },
        ],
      },
      select: { imageUrl: true, images: true },
    }),
    hasSkuModel
      ? prisma.productSku.findMany({
          where: {
            OR: [
              { imageUrl: { in: candidateUrls } },
              { images: { hasSome: candidateUrls } },
            ],
          },
          select: { imageUrl: true, images: true },
        })
      : Promise.resolve([]),
    prisma.balanceTransaction.findMany({
      where: { receiptUrl: { in: candidateUrls } },
      select: { receiptUrl: true },
    }),
    prisma.chatbotMessage.findMany({
      where: { mediaUrl: { in: candidateUrls } },
      select: { mediaUrl: true },
    }),
    prisma.storePaymentConfig.findMany({
      where: { qrImages: { hasSome: candidateUrls } },
      select: { qrImages: true },
    }),
    prisma.storeManualPaymentMethod.findMany({
      where: { qrImages: { hasSome: candidateUrls } },
      select: { qrImages: true },
    }),
    hasFlowMediaModel
      ? prisma.agentFlowMediaItem.findMany({
          where: { url: { in: candidateUrls } },
          select: { url: true },
        })
      : Promise.resolve([]),
    prisma.chatbotAgentConfig.findMany({
      select: { draftJson: true, publishedJson: true },
    }),
  ]);

  const stillReferenced = new Set<string>();
  const addRef = (rawUrl: string | null | undefined) => {
    if (typeof rawUrl !== 'string') return;
    const clean = rawUrl.trim();
    if (!clean) return;
    stillReferenced.add(clean);
    const k = extractOwnedStorageKey(clean, r2Cfg);
    if (k) stillReferenced.add(`key:${k}`);
  };

  for (const s of refStores) {
    if (s.logoUrl) addRef(s.logoUrl);
    if (s.bannerUrl) addRef(s.bannerUrl);
    if (s.mobileBannerUrl) addRef(s.mobileBannerUrl);
  }
  for (const c of refCategories) {
    if (c.imageUrl) addRef(c.imageUrl);
  }
  for (const b of refBrands) {
    if (b.imageUrl) addRef(b.imageUrl);
  }
  for (const p of refProducts) {
    for (const img of p.images || []) {
      if (img) addRef(img);
    }
  }
  for (const vo of refVariantOptions) {
    if (vo.imageUrl) addRef(vo.imageUrl);
    for (const img of vo.images || []) {
      if (img) addRef(img);
    }
  }
  for (const sku of refSkus) {
    if (sku.imageUrl) addRef(sku.imageUrl);
    for (const img of sku.images || []) {
      if (img) addRef(img);
    }
  }
  for (const t of refTxs) if (t.receiptUrl) addRef(t.receiptUrl);
  for (const cm of refChatMsgs) if (cm.mediaUrl) addRef(cm.mediaUrl);
  for (const pc of refPayConfigs) {
    for (const qr of pc.qrImages || []) {
      if (qr) addRef(qr);
    }
  }
  for (const mm of refManualMethods) {
    for (const qr of mm.qrImages || []) {
      if (qr) addRef(qr);
    }
  }
  for (const fm of refFlowMediaItems) {
    if (fm.url) addRef(fm.url);
  }

  for (const ac of refAgentConfigs) {
    for (const u of extractAgentConfigMediaUrls(ac.draftJson)) {
      const k = extractOwnedStorageKey(u, r2Cfg);
      if (expandedUrlSet.has(u) || (k && targetKeys.has(k))) {
        addRef(u);
      }
    }
    for (const u of extractAgentConfigMediaUrls(ac.publishedJson)) {
      const k = extractOwnedStorageKey(u, r2Cfg);
      if (expandedUrlSet.has(u) || (k && targetKeys.has(k))) {
        addRef(u);
      }
    }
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
