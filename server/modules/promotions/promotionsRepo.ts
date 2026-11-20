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
  prisma: PrismaClient,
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

  const [validProdRows, storeCats] = await Promise.all([
    allCandidateProdIds.length > 0
      ? prisma.product.findMany({
          where: { storeId, id: { in: allCandidateProdIds } },
          select: { id: true },
        })
      : Promise.resolve([]),
    normalized.categoryNames.length > 0
      ? prisma.category.findMany({
          where: { storeId },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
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
  const createdDate = new Date(normalized.createdAt);

  await prisma.$transaction(async (tx) => {
    await tx.promotion.upsert({
      where: { id: normalized.id },
      create: {
        id: normalized.id,
        storeId,
        ...updateFields,
        createdAt: Number.isNaN(createdDate.getTime()) ? new Date() : createdDate,
      },
      update: updateFields,
    });
    await tx.promotionProduct.deleteMany({ where: { promotionId: normalized.id } });
    await tx.promotionCategory.deleteMany({ where: { promotionId: normalized.id } });
    const ppRows = [
      ...syncedProductIds.map((productId) => ({
        promotionId: normalized.id,
        productId,
        isExcluded: false,
      })),
      ...syncedExcludedIds.map((productId) => ({
        promotionId: normalized.id,
        productId,
        isExcluded: true,
      })),
    ];
    if (ppRows.length > 0) {
      await tx.promotionProduct.createMany({ data: ppRows, skipDuplicates: true });
    }
    if (matchedCatRows.length > 0) {
      await tx.promotionCategory.createMany({
        data: matchedCatRows.map((c) => ({ promotionId: normalized.id, categoryId: c.id })),
        skipDuplicates: true,
      });
    }
  });

  return {
    ...normalized,
    productIds: syncedProductIds,
    excludedProductIds: syncedExcludedIds,
    categoryNames: syncedCategoryNames,
  };
}

export async function createPromotionHistoryInRepo(
  prisma: PrismaClient,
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
  prisma: PrismaClient,
  storeId: string,
  promoId: string
) {
  if (!hasDatabaseUrl()) {
    const list = memoryPromotionsByStore.get(storeId) || [];
    memoryPromotionsByStore.set(
      storeId,
      list.filter((item) => item.id !== promoId)
    );
    return;
  }
  await prisma.promotion.deleteMany({
    where: { storeId, id: promoId },
  });
}

export async function deletePromotionHistoryFromRepo(
  prisma: PrismaClient,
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
