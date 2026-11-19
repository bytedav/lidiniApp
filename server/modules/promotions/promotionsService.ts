import type { PrismaClient } from '@prisma/client';
import { domainEventBus } from '../../core';

export interface PromotionsServiceDeps {
  prisma: PrismaClient;
  invalidateStoreLookupCache: (keyOrId?: string) => void;
}

const memoryPromotionsByStore = new Map<string, any[]>();
const memoryPromotionHistoryByStore = new Map<string, any[]>();

function hasDatabaseUrl(): boolean {
  return Boolean(process.env.DATABASE_URL);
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
    excludedProductIds,
    firstPurchaseOnly: Boolean(row.firstPurchaseOnly),
    code: row.code ? String(row.code) : null,
    startDate: row.startDate ? String(row.startDate) : null,
    endDate: row.endDate ? String(row.endDate) : null,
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

export async function listStorePromotionsAndHistory(prisma: PrismaClient, storeId: string) {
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
        promotionCategories: { include: { category: { select: { name: true } } } },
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

export async function upsertPromotionRecord(prisma: PrismaClient, storeId: string, p: any) {
  const nowIso = new Date().toISOString();
  const promoId = String(p.id || `promo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const normalized = {
    id: promoId,
    storeId,
    name: String(p.name || 'Promoción').trim() || 'Promoción',
    type: String(p.type || 'descuento'),
    discountMode: p.discountMode ? String(p.discountMode) : 'porcentaje',
    discountValue:
      p.discountValue != null && Number.isFinite(Number(p.discountValue))
        ? Number(p.discountValue)
        : 0,
    minPurchase:
      p.minPurchase != null && Number.isFinite(Number(p.minPurchase))
        ? Number(p.minPurchase)
        : null,
    maxDiscountCap:
      p.maxDiscountCap != null && Number.isFinite(Number(p.maxDiscountCap))
        ? Number(p.maxDiscountCap)
        : null,
    buyQuantity:
      p.buyQuantity != null && Number.isFinite(Number(p.buyQuantity))
        ? Number(p.buyQuantity)
        : null,
    payQuantity:
      p.payQuantity != null && Number.isFinite(Number(p.payQuantity))
        ? Number(p.payQuantity)
        : null,
    giftDescription: p.giftDescription ? String(p.giftDescription) : null,
    scope: String(p.scope || 'todo_catalogo'),
    productIds: Array.isArray(p.productIds) ? p.productIds.map(String) : [],
    tagFilterMode: String(p.tagFilterMode || 'todos'),
    categoryNames: Array.isArray(p.categoryNames) ? p.categoryNames.map(String) : [],
    excludedProductIds: Array.isArray(p.excludedProductIds) ? p.excludedProductIds.map(String) : [],
    firstPurchaseOnly: Boolean(p.firstPurchaseOnly),
    code: p.code ? String(p.code).trim().toUpperCase() : null,
    startDate: p.startDate ? String(p.startDate).trim() : null,
    endDate: p.endDate ? String(p.endDate).trim() : null,
    maxTotalUses:
      p.maxTotalUses != null && Number.isFinite(Number(p.maxTotalUses))
        ? Number(p.maxTotalUses)
        : null,
    maxUsesPerCustomer:
      p.maxUsesPerCustomer != null && Number.isFinite(Number(p.maxUsesPerCustomer))
        ? Number(p.maxUsesPerCustomer)
        : null,
    isActive: p.isActive !== false,
    createdAt: p.createdAt ? String(p.createdAt) : nowIso,
    updatedAt: nowIso,
  };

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
    startDate: normalized.startDate,
    endDate: normalized.endDate,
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

export async function appendPromotionHistory(
  prisma: PrismaClient,
  storeId: string,
  entry: {
    action: string;
    summary: string;
    targetPromotionId: string;
    previousPromotion?: any;
    actorLabel?: string;
  }
) {
  const histEntry = {
    id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    storeId,
    action: entry.action,
    summary: entry.summary,
    actorLabel: entry.actorLabel || 'Tú · desde el panel',
    targetPromotionId: entry.targetPromotionId,
    previousPromotion: entry.previousPromotion || null,
    createdAt: new Date().toISOString(),
  };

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

/**
 * Crea o actualiza una promoción registrando su historial reversible y emitiendo `promotion.activated`.
 */
export async function savePromotionWithHistory(
  deps: PromotionsServiceDeps,
  params: {
    storeId: string;
    promotion: any;
    historySummary?: string;
    action?: string;
    actorLabel?: string;
  }
) {
  const { prisma, invalidateStoreLookupCache } = deps;
  const { storeId, promotion, historySummary, action, actorLabel } = params;

  const currentData = await listStorePromotionsAndHistory(prisma, storeId);
  const existing =
    currentData.promotions.find((item: any) => item && item.id === promotion.id) || null;
  const saved = await upsertPromotionRecord(prisma, storeId, promotion);
  await appendPromotionHistory(prisma, storeId, {
    action: action || (existing ? 'update' : 'create'),
    summary: String(historySummary || saved.name),
    targetPromotionId: saved.id,
    previousPromotion: existing,
    actorLabel,
  });

  if (saved.isActive || (existing && existing.isActive !== saved.isActive)) {
    await domainEventBus.emit(
      'promotion.activated',
      {
        storeId,
        promotionId: saved.id,
        name: saved.name,
        type: saved.type,
        code: saved.code ?? null,
        isActive: Boolean(saved.isActive),
        actor: actorLabel || 'Tú · desde el panel',
        activatedAt: new Date().toISOString(),
      },
      'promotions'
    );
  }

  invalidateStoreLookupCache(storeId);
  const updated = await listStorePromotionsAndHistory(prisma, storeId);
  return { promotion: saved, ...updated };
}

/**
 * Revierte una entrada del historial de promociones.
 */
export async function undoPromotionHistoryEntry(
  deps: PromotionsServiceDeps,
  params: { storeId: string; historyId: string }
): Promise<{ found: false } | ({ found: true } & Awaited<ReturnType<typeof listStorePromotionsAndHistory>>)> {
  const { prisma, invalidateStoreLookupCache } = deps;
  const { storeId, historyId } = params;

  const currentData = await listStorePromotionsAndHistory(prisma, storeId);
  const entry = currentData.history.find((h: any) => h && h.id === historyId);
  if (!entry) {
    return { found: false };
  }

  if (entry.action === 'create' || entry.action === 'duplicate') {
    if (!hasDatabaseUrl()) {
      const list = memoryPromotionsByStore.get(storeId) || [];
      memoryPromotionsByStore.set(
        storeId,
        list.filter((item) => item.id !== entry.targetPromotionId)
      );
    } else {
      await prisma.promotion.deleteMany({
        where: { storeId, id: entry.targetPromotionId },
      });
    }
  } else if (entry.previousPromotion) {
    await upsertPromotionRecord(prisma, storeId, entry.previousPromotion);
  }

  if (!hasDatabaseUrl()) {
    const hist = memoryPromotionHistoryByStore.get(storeId) || [];
    memoryPromotionHistoryByStore.set(
      storeId,
      hist.filter((h) => h.id !== historyId)
    );
  } else {
    await prisma.promotionHistory.deleteMany({
      where: { storeId, id: historyId },
    });
  }

  invalidateStoreLookupCache(storeId);
  const updated = await listStorePromotionsAndHistory(prisma, storeId);
  return { found: true, ...updated };
}

/**
 * Activa o desactiva una promoción por ID (o por nombre desde tools) registrando historial y emitiendo evento.
 */
export async function togglePromotionActiveStatus(
  deps: PromotionsServiceDeps,
  params: {
    storeId: string;
    promoId?: string;
    promoName?: string;
    isActive: boolean;
    historySummary?: string;
    actorLabel?: string;
  }
) {
  const { prisma, invalidateStoreLookupCache } = deps;
  const { storeId, promoId, promoName, isActive, historySummary, actorLabel } = params;

  const currentData = await listStorePromotionsAndHistory(prisma, storeId);
  let existing: any = null;
  if (promoId) {
    existing = currentData.promotions.find((item: any) => item && item.id === promoId) || null;
  }
  if (!existing && promoName) {
    const targetLower = promoName.trim().toLowerCase();
    existing =
      currentData.promotions.find(
        (item: any) => item && String(item.name || '').trim().toLowerCase() === targetLower
      ) ||
      currentData.promotions.find(
        (item: any) => item && String(item.name || '').trim().toLowerCase().includes(targetLower)
      ) ||
      null;
  }

  if (!existing) return null;

  const saved = await upsertPromotionRecord(prisma, storeId, { ...existing, isActive });
  await appendPromotionHistory(prisma, storeId, {
    action: 'toggle',
    summary: String(historySummary || existing.name),
    targetPromotionId: existing.id,
    previousPromotion: existing,
    actorLabel,
  });

  await domainEventBus.emit(
    'promotion.activated',
    {
      storeId,
      promotionId: existing.id,
      name: existing.name,
      type: existing.type,
      code: existing.code ?? null,
      isActive,
      actor: actorLabel || 'Tú · desde el panel',
      activatedAt: new Date().toISOString(),
    },
    'promotions'
  );

  invalidateStoreLookupCache(storeId);
  const updated = await listStorePromotionsAndHistory(prisma, storeId);
  return { promotion: saved, ...updated };
}

/**
 * Elimina una promoción por ID registrando historial para deshacer.
 */
export async function deletePromotionRecord(
  deps: PromotionsServiceDeps,
  params: { storeId: string; promoId: string; historySummary?: string; actorLabel?: string }
) {
  const { prisma, invalidateStoreLookupCache } = deps;
  const { storeId, promoId, historySummary, actorLabel } = params;

  const currentData = await listStorePromotionsAndHistory(prisma, storeId);
  const existing = currentData.promotions.find((item: any) => item && item.id === promoId);
  if (!existing) return null;

  if (!hasDatabaseUrl()) {
    const list = memoryPromotionsByStore.get(storeId) || [];
    memoryPromotionsByStore.set(
      storeId,
      list.filter((item) => item.id !== promoId)
    );
  } else {
    await prisma.promotion.deleteMany({
      where: { storeId, id: promoId },
    });
  }

  await appendPromotionHistory(prisma, storeId, {
    action: 'delete',
    summary: historySummary || `Eliminada: ${existing.name}`,
    targetPromotionId: promoId,
    previousPromotion: existing,
    actorLabel,
  });

  invalidateStoreLookupCache(storeId);
  const updated = await listStorePromotionsAndHistory(prisma, storeId);
  return { deletedId: promoId, ...updated };
}

/**
 * Consulta ligera de promociones de una tienda para herramientas del agente IA.
 */
export async function listStorePromotionsForAgent(
  prisma: PrismaClient,
  storeId: string,
  options?: { onlyActive?: boolean; search?: string }
) {
  const { promotions } = await listStorePromotionsAndHistory(prisma, storeId);
  let filtered = promotions;
  if (options?.onlyActive) {
    filtered = filtered.filter((p: any) => p.isActive);
  }
  if (options?.search && options.search.trim()) {
    const q = options.search.trim().toLowerCase();
    filtered = filtered.filter(
      (p: any) =>
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.code || '').toLowerCase().includes(q) ||
        String(p.type || '').toLowerCase().includes(q)
    );
  }
  return filtered;
}
