import type { PrismaClient } from '@prisma/client';

const memoryPromotionsByStore = new Map<string, any[]>();
const memoryPromotionHistoryByStore = new Map<string, any[]>();

export function hasDatabaseUrl(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

function formatPromoDateOnly(val: any): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val.toISOString().slice(0, 10);
  }
  const str = String(val).trim();
  if (!str) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

function parsePromoDateOnly(val: any): Date | null {
  if (!val) return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val;
  const str = String(val).trim();
  if (!str) return null;
  const datePart = /^\d{4}-\d{2}-\d{2}/.test(str) ? str.slice(0, 10) : null;
  const dt = datePart ? new Date(`${datePart}T00:00:00.000Z`) : new Date(str);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function mapDbPromotionRow(row: any) {
  if (!row) return null;
  const productIds: string[] = Array.isArray(row.promotionProducts)
    ? row.promotionProducts.filter((pp: any) => !pp.isExcluded).map((pp: any) => String(pp.productId))
    : Array.isArray(row.normalizedProductIds)
      ? row.normalizedProductIds.map(String)
      : [];
  const excludedProductIds: string[] = Array.isArray(row.promotionProducts)
    ? row.promotionProducts.filter((pp: any) => pp.isExcluded).map((pp: any) => String(pp.productId))
    : Array.isArray(row.normalizedExcludedProductIds)
      ? row.normalizedExcludedProductIds.map(String)
      : [];
  const categoryNames: string[] = Array.isArray(row.promotionCategories)
    ? row.promotionCategories.map((pc: any) => String(pc?.category?.name || '')).filter(Boolean)
    : Array.isArray(row.normalizedCategoryNames)
      ? row.normalizedCategoryNames.map(String).filter(Boolean)
      : [];
  const categoryIds: string[] = Array.isArray(row.promotionCategories)
    ? row.promotionCategories.map((pc: any) => String(pc?.categoryId || '')).filter(Boolean)
    : [];

  return {
    id: String(row.id),
    storeId: String(row.storeId || ''),
    name: String(row.name || ''),
    type: String(row.type || 'descuento'),
    discountMode: row.discountMode ? String(row.discountMode) : 'porcentaje',
    discountValue: row.discountValue != null ? Number(row.discountValue) : 0,
    minPurchase: row.minPurchase != null ? Number(row.minPurchase) : null,
    maxDiscountCap: row.maxDiscountCap != null ? Number(row.maxDiscountCap) : null,
    buyQuantity: row.buyQuantity != null ? Number(row.buyQuantity) : undefined,
    payQuantity: row.payQuantity != null ? Number(row.payQuantity) : undefined,
    giftDescription: row.giftDescription != null ? String(row.giftDescription) : undefined,
    scope: String(row.scope || 'todo_catalogo'),
    productIds,
    tagFilterMode: String(row.tagFilterMode || 'todos'),
    categoryNames,
    categoryIds,
    excludedProductIds,
    firstPurchaseOnly: Boolean(row.firstPurchaseOnly),
    code: row.code ? String(row.code) : null,
    startDate: formatPromoDateOnly(row.startDate),
    endDate: formatPromoDateOnly(row.endDate),
    maxTotalUses: row.maxTotalUses != null ? Number(row.maxTotalUses) : null,
    maxUsesPerCustomer: row.maxUsesPerCustomer != null ? Number(row.maxUsesPerCustomer) : null,
    isActive: row.isActive !== false,
    createdAt:
      row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : String(row.createdAt || new Date().toISOString()),
    updatedAt:
      row.updatedAt instanceof Date
        ? row.updatedAt.toISOString()
        : String(row.updatedAt || new Date().toISOString()),
  };
}

export function mapDbHistoryRow(row: any) {
  if (!row) return null;
  let prevPromo: any = null;
  if (row.previousPromotion) {
    if (typeof row.previousPromotion === 'string') {
      try {
        prevPromo = JSON.parse(row.previousPromotion);
      } catch {
        prevPromo = null;
      }
    } else {
      prevPromo = row.previousPromotion;
    }
  }
  return {
    id: String(row.id),
    action: String(row.action || 'create'),
    summary: String(row.summary || ''),
    actorLabel: String(row.actorLabel || 'Tú · desde el panel'),
    targetPromotionId: String(row.targetPromotionId || ''),
    previousPromotion: prevPromo,
    createdAt:
      row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : String(row.createdAt || new Date().toISOString()),
  };
}

export async function findPromotionsAndHistoryByStore(prisma: PrismaClient, storeId: string) {
  if (!hasDatabaseUrl()) {
    return {
      promotions: [...(memoryPromotionsByStore.get(storeId) || [])],
      history: [...(memoryPromotionHistoryByStore.get(storeId) || [])],
    };
  }
  const [promoRows, histRows] = await Promise.all([
    prisma.promotion.findMany({
      where: { storeId },
      orderBy: { createdAt: 'desc' },
      include: {
        promotionProducts: { select: { productId: true, isExcluded: true } },
        promotionCategories: {
          include: { category: { select: { id: true, name: true } } },
        },
      },
    }),
    prisma.promotionHistory.findMany({
      where: { storeId },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
  ]);
  return {
    promotions: (promoRows || []).map(mapDbPromotionRow).filter(Boolean),
    history: (histRows || []).map(mapDbHistoryRow).filter(Boolean),
  };
}

export async function findPromotionByIdOrNameInRepo(
  prisma: PrismaClient,
  storeId: string,
  params: { promoId?: string; promoName?: string }
) {
  const { promoId, promoName } = params;
  if (!hasDatabaseUrl()) {
    const list = memoryPromotionsByStore.get(storeId) || [];
    if (promoId) {
      return list.find((item) => item && item.id === promoId) || null;
    }
    if (promoName) {
      const targetLower = promoName.trim().toLowerCase();
      return (
        list.find((item) => item && String(item.name || '').trim().toLowerCase() === targetLower) ||
        list.find((item) => item && String(item.name || '').trim().toLowerCase().includes(targetLower)) ||
        null
      );
    }
    return null;
  }

  const includeOpts = {
    promotionProducts: { select: { productId: true, isExcluded: true } },
    promotionCategories: {
      include: { category: { select: { id: true, name: true } } },
    },
  };

  if (promoId) {
    const row = await prisma.promotion.findFirst({
      where: { storeId, id: promoId },
      include: includeOpts,
    });
    return mapDbPromotionRow(row);
  }

  if (promoName) {
    const cleanName = promoName.trim();
    const exact = await prisma.promotion.findFirst({
      where: { storeId, name: { equals: cleanName, mode: 'insensitive' } },
      include: includeOpts,
    });
    if (exact) return mapDbPromotionRow(exact);

    const partial = await prisma.promotion.findFirst({
      where: { storeId, name: { contains: cleanName, mode: 'insensitive' } },
      orderBy: { createdAt: 'desc' },
      include: includeOpts,
    });
    return mapDbPromotionRow(partial);
  }

  return null;
}

export async function findPromotionHistoryByIdInRepo(
  prisma: PrismaClient,
  storeId: string,
  historyId: string
) {
  if (!hasDatabaseUrl()) {
    const hist = memoryPromotionHistoryByStore.get(storeId) || [];
    return hist.find((h) => h && h.id === historyId) || null;
  }
  const row = await prisma.promotionHistory.findFirst({
    where: { storeId, id: historyId },
  });
  return mapDbHistoryRow(row);
}

export async function findActivePromotionByCodeOrId(
  prisma: PrismaClient,
  storeId: string,
  params: { couponCode?: string | null; promotionId?: string | null }
) {
  const cleanCode = typeof params.couponCode === 'string' ? params.couponCode.trim() : '';
  const cleanId = typeof params.promotionId === 'string' ? params.promotionId.trim() : '';
  if (!cleanCode && !cleanId) return null;

  if (!hasDatabaseUrl()) {
    const list = memoryPromotionsByStore.get(storeId) || [];
    const found = list.find((p) => {
      if (p.isActive === false) return false;
      if (cleanId && p.id === cleanId) return true;
      if (cleanCode && p.code && String(p.code).toLowerCase() === cleanCode.toLowerCase()) {
        return true;
      }
      return false;
    });
    return found || null;
  }

  const row = await prisma.promotion.findFirst({
    where: {
      storeId,
      isActive: true,
      ...(cleanId
        ? { id: cleanId }
        : { code: { equals: cleanCode, mode: 'insensitive' } }),
    },
    include: {
      promotionProducts: { select: { productId: true, isExcluded: true } },
      promotionCategories: {
        include: { category: { select: { id: true, name: true } } },
      },
    },
  });
  return mapDbPromotionRow(row);
}

export async function countPromotionOrderUses(
  prisma: PrismaClient,
  storeId: string,
  promotionId: string,
  customerId?: string | null,
  customerPhone?: string | null
) {
  if (!hasDatabaseUrl()) {
    return { totalUses: 0, customerUses: 0, customerHasPreviousOrders: false };
  }

  const cleanPhone = String(customerPhone || '').replace(/\D/g, '');
  const [totalUses, customerUses, customerPrevOrders] = await Promise.all([
    prisma.order.count({
      where: {
        storeId,
        promotionId,
        isTestOrder: false,
        status: { notIn: ['Cancelado', 'Rechazado'] },
      },
    }),
    customerId || cleanPhone
      ? prisma.order.count({
          where: {
            storeId,
            promotionId,
            isTestOrder: false,
            status: { notIn: ['Cancelado', 'Rechazado'] },
            OR: [
              ...(customerId ? [{ customerId }] : []),
              ...(cleanPhone ? [{ customerPhone: cleanPhone }] : []),
            ],
          },
        })
      : Promise.resolve(0),
    customerId || cleanPhone
      ? prisma.order.count({
          where: {
            storeId,
            isTestOrder: false,
            status: { notIn: ['Cancelado', 'Rechazado'] },
            OR: [
              ...(customerId ? [{ customerId }] : []),
              ...(cleanPhone ? [{ customerPhone: cleanPhone }] : []),
            ],
          },
        })
      : Promise.resolve(0),
  ]);

  return {
    totalUses,
    customerUses,
    customerHasPreviousOrders: customerPrevOrders > 0,
  };
}

export async function upsertPromotionInStoreRepo(
  prisma: any,
  storeId: string,
  normalized: any
) {
  if (!hasDatabaseUrl()) {
    const list = memoryPromotionsByStore.get(storeId) || [];
    const idx = list.findIndex((item) => item.id === normalized.id);
    if (idx >= 0) {
      list[idx] = { ...normalized, createdAt: list[idx].createdAt };
    } else {
      list.unshift(normalized);
    }
    memoryPromotionsByStore.set(storeId, list);
    return normalized;
  }

  const updateFields = {
    name: normalized.name,
    type: normalized.type,
    discountMode: normalized.discountMode,
    discountValue: normalized.discountValue,
    minPurchase: normalized.minPurchase,
    maxDiscountCap: normalized.maxDiscountCap,
    buyQuantity: normalized.buyQuantity,
    payQuantity: normalized.payQuantity,
    giftDescription: normalized.giftDescription,
    scope: normalized.scope,
    tagFilterMode: normalized.tagFilterMode,
    firstPurchaseOnly: normalized.firstPurchaseOnly,
    code: normalized.code,
    startDate: parsePromoDateOnly(normalized.startDate),
    endDate: parsePromoDateOnly(normalized.endDate),
    maxTotalUses: normalized.maxTotalUses,
    maxUsesPerCustomer: normalized.maxUsesPerCustomer,
    isActive: normalized.isActive,
  };

  const requestedProductIds = Array.from(
    new Set<string>((normalized.productIds as unknown[]).map((id) => String(id)).filter(Boolean))
  );
  const requestedExcludedIds = Array.from(
    new Set<string>(
      (normalized.excludedProductIds as unknown[])
        .map((id) => String(id))
        .filter((id) => Boolean(id) && !requestedProductIds.includes(id))
    )
  );
  const allCandidateProdIds = [...requestedProductIds, ...requestedExcludedIds];

  const [validProdRows, storeCats]: [
    Array<{ id: string }>,
    Array<{ id: string; name: string }>,
  ] = await Promise.all([
    allCandidateProdIds.length > 0
      ? prisma.product.findMany({
          where: { storeId, id: { in: allCandidateProdIds } },
          select: { id: true },
        })
      : Promise.resolve([] as Array<{ id: string }>),
    normalized.categoryNames.length > 0
      ? prisma.category.findMany({
          where: { storeId },
          select: { id: true, name: true },
        })
      : Promise.resolve([] as Array<{ id: string; name: string }>),
  ]);

  const validProdSet = new Set(validProdRows.map((pr) => pr.id));
  const syncedProductIds = requestedProductIds.filter((id) => validProdSet.has(id));
  const syncedExcludedIds = requestedExcludedIds.filter((id) => validProdSet.has(id));

  const catByLowerName = new Map(storeCats.map((c) => [c.name.trim().toLowerCase(), c]));
  const matchedCatRows: Array<{ id: string; name: string }> = [];
  const seenCatIds = new Set<string>();
  for (const rawName of normalized.categoryNames) {
    const matched = catByLowerName.get(String(rawName || '').trim().toLowerCase());
    if (matched && !seenCatIds.has(matched.id)) {
      seenCatIds.add(matched.id);
      matchedCatRows.push(matched);
    }
  }

  const syncedCategoryNames = matchedCatRows.length > 0 ? matchedCatRows.map((c) => c.name) : [];
  const parsedCreatedDate = new Date(normalized.createdAt);
  const safeCreatedAt = Number.isNaN(parsedCreatedDate.getTime()) ? new Date() : parsedCreatedDate;

  const ppEntries = [
    ...syncedProductIds.map((productId) => ({
      id: `pp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      productId,
      isExcluded: false,
    })),
    ...syncedExcludedIds.map((productId) => ({
      id: `pp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      productId,
      isExcluded: true,
    })),
  ];
  const pcEntries = matchedCatRows.map((c) => ({
    id: `pc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    categoryId: c.id,
  }));

  await prisma.$executeRawUnsafe(
    `WITH up_promo AS (
       INSERT INTO "promotions" (
         "id", "storeId", "name", "type", "discountMode", "discountValue", "minPurchase",
         "maxDiscountCap", "buyQuantity", "payQuantity", "giftDescription", "scope",
         "tagFilterMode", "firstPurchaseOnly", "code", "startDate", "endDate",
         "maxTotalUses", "maxUsesPerCustomer", "isActive", "createdAt", "updatedAt"
       )
       VALUES (
         $1, $2, $3, $4, $5, $6::numeric(10,2), $7::numeric(10,2),
         $8::numeric(10,2), $9::int4, $10::int4, $11, $12,
         $13, $14::boolean, $15, $16::date, $17::date,
         $18::int4, $19::int4, $20::boolean, $21::timestamptz, NOW()
       )
       ON CONFLICT ("id") DO UPDATE SET
         "name" = EXCLUDED."name",
         "type" = EXCLUDED."type",
         "discountMode" = EXCLUDED."discountMode",
         "discountValue" = EXCLUDED."discountValue",
         "minPurchase" = EXCLUDED."minPurchase",
         "maxDiscountCap" = EXCLUDED."maxDiscountCap",
         "buyQuantity" = EXCLUDED."buyQuantity",
         "payQuantity" = EXCLUDED."payQuantity",
         "giftDescription" = EXCLUDED."giftDescription",
         "scope" = EXCLUDED."scope",
         "tagFilterMode" = EXCLUDED."tagFilterMode",
         "firstPurchaseOnly" = EXCLUDED."firstPurchaseOnly",
         "code" = EXCLUDED."code",
         "startDate" = EXCLUDED."startDate",
         "endDate" = EXCLUDED."endDate",
         "maxTotalUses" = EXCLUDED."maxTotalUses",
         "maxUsesPerCustomer" = EXCLUDED."maxUsesPerCustomer",
         "isActive" = EXCLUDED."isActive",
         "updatedAt" = NOW()
       WHERE "promotions"."storeId" = $2
       RETURNING "id"
     ),
     del_pp AS (
       DELETE FROM "promotion_products"
       WHERE "promotionId" = $1
         AND EXISTS (SELECT 1 FROM up_promo)
         AND (cardinality($23::text[]) = 0 OR "productId" <> ALL($23::text[]))
     ),
     ins_pp AS (
       INSERT INTO "promotion_products" ("id", "promotionId", "productId", "isExcluded", "createdAt")
       SELECT v.id, up_promo.id, v.prod_id, v.is_excl, NOW()
       FROM up_promo
       CROSS JOIN unnest($22::text[], $23::text[], $24::boolean[]) AS v(id, prod_id, is_excl)
       ON CONFLICT ("promotionId", "productId") DO UPDATE SET
         "isExcluded" = EXCLUDED."isExcluded"
     ),
     del_pc AS (
       DELETE FROM "promotion_categories"
       WHERE "promotionId" = $1
         AND EXISTS (SELECT 1 FROM up_promo)
         AND (cardinality($26::text[]) = 0 OR "categoryId" <> ALL($26::text[]))
     )
     INSERT INTO "promotion_categories" ("id", "promotionId", "categoryId", "createdAt")
     SELECT v.id, up_promo.id, v.cat_id, NOW()
     FROM up_promo
     CROSS JOIN unnest($25::text[], $26::text[]) AS v(id, cat_id)
     ON CONFLICT ("promotionId", "categoryId") DO NOTHING`,
    normalized.id,
    storeId,
    updateFields.name,
    updateFields.type,
    updateFields.discountMode,
    updateFields.discountValue,
    updateFields.minPurchase,
    updateFields.maxDiscountCap,
    updateFields.buyQuantity,
    updateFields.payQuantity,
    updateFields.giftDescription,
    updateFields.scope,
    updateFields.tagFilterMode,
    updateFields.firstPurchaseOnly,
    updateFields.code,
    updateFields.startDate,
    updateFields.endDate,
    updateFields.maxTotalUses,
    updateFields.maxUsesPerCustomer,
    updateFields.isActive,
    safeCreatedAt,
    ppEntries.map((e) => e.id),
    ppEntries.map((e) => e.productId),
    ppEntries.map((e) => e.isExcluded),
    pcEntries.map((e) => e.id),
    pcEntries.map((e) => e.categoryId)
  );

  return {
    ...normalized,
    productIds: syncedProductIds,
    excludedProductIds: syncedExcludedIds,
    categoryNames: syncedCategoryNames,
  };
}

export async function createPromotionHistoryInRepo(
  prisma: Pick<PrismaClient, 'promotionHistory'>,
  storeId: string,
  histEntry: {
    id: string;
    storeId: string;
    action: string;
    summary: string;
    actorLabel: string;
    targetPromotionId: string;
    previousPromotion: any;
    createdAt: string;
  }
) {
  if (!hasDatabaseUrl()) {
    const list = memoryPromotionHistoryByStore.get(storeId) || [];
    list.unshift(histEntry);
    memoryPromotionHistoryByStore.set(storeId, list.slice(0, 10));
    return histEntry;
  }
  await prisma.promotionHistory.create({
    data: {
      id: histEntry.id,
      storeId,
      action: histEntry.action,
      summary: histEntry.summary,
      actorLabel: histEntry.actorLabel,
      targetPromotionId: histEntry.targetPromotionId,
      previousPromotion: histEntry.previousPromotion ?? undefined,
    },
  });
  return histEntry;
}

export async function deletePromotionFromRepo(
  prisma: Pick<PrismaClient, 'promotion'>,
  storeId: string,
  promoId: string
): Promise<{ count: number }> {
  if (!hasDatabaseUrl()) {
    const list = memoryPromotionsByStore.get(storeId) || [];
    const filtered = list.filter((item) => item.id !== promoId);
    memoryPromotionsByStore.set(storeId, filtered);
    return { count: list.length - filtered.length };
  }
  const deleted = await prisma.promotion.deleteMany({
    where: { storeId, id: promoId },
  });
  return { count: deleted.count };
}

export async function deletePromotionHistoryFromRepo(
  prisma: Pick<PrismaClient, 'promotionHistory'>,
  storeId: string,
  historyId: string
) {
  if (!hasDatabaseUrl()) {
    const hist = memoryPromotionHistoryByStore.get(storeId) || [];
    memoryPromotionHistoryByStore.set(
      storeId,
      hist.filter((h) => h.id !== historyId)
    );
    return;
  }
  await prisma.promotionHistory.deleteMany({
    where: { storeId, id: historyId },
  });
}
