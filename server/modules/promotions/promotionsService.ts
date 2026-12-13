import type { PrismaClient } from '@prisma/client';
import { domainEventBus } from '../../core';
import { publishStoreInvalidate } from '../../chatbot/chatbotRealtime';
import {
  countPromotionOrderUses,
  createPromotionHistoryInRepo,
  deletePromotionFromRepo,
  deletePromotionHistoryFromRepo,
  findActivePromotionByCodeOrId,
  findPromotionByIdOrNameInRepo,
  findPromotionHistoryByIdInRepo,
  findPromotionsAndHistoryByStore,
  mapDbHistoryRow,
  mapDbPromotionRow,
  upsertPromotionInStoreRepo,
} from './promotionsRepo';

export { mapDbHistoryRow, mapDbPromotionRow };

export interface PromotionsServiceDeps {
  prisma: PrismaClient;
  invalidateStoreLookupCache: (keyOrId?: string) => void;
}

export interface EvaluableOrderItem {
  productId: string | null;
  categoryId?: string | null;
  categoryIds?: string[] | null;
  price: number;
  quantity: number;
}

export interface PromotionEvaluationResult {
  applied: boolean;
  promotionId: string | null;
  promotionName: string | null;
  discountAmount: number;
  freeShipping: boolean;
  giftDescription: string | null;
  reason?: string;
}

export async function listStorePromotionsAndHistory(prisma: PrismaClient, storeId: string) {
  return findPromotionsAndHistoryByStore(prisma, storeId);
}

export async function upsertPromotionRecord(prisma: any, storeId: string, p: any) {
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

  return upsertPromotionInStoreRepo(prisma, storeId, normalized);
}

export async function appendPromotionHistory(
  prisma: any,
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

  return createPromotionHistoryInRepo(prisma, storeId, histEntry);
}

/**
 * Evaluador único y determinístico de promociones y cupones para Web, Caja y Chatbot.
 * Soporta `descuento` (porcentaje/monto fijo + tope), `2x1`/NxM, `envio_gratis`, `regalo`,
 * alcance (`todo_catalogo`, `productos`, `categorias`), exclusiones, vigencia y límites de uso.
 */
export async function evaluatePromotionForOrder(
  prisma: PrismaClient,
  params: {
    storeId: string;
    couponCode?: string | null;
    promotionId?: string | null;
    items: EvaluableOrderItem[];
    itemsSubtotal: number;
    customerId?: string | null;
    customerPhone?: string | null;
  }
): Promise<PromotionEvaluationResult> {
  const empty: PromotionEvaluationResult = {
    applied: false,
    promotionId: null,
    promotionName: null,
    discountAmount: 0,
    freeShipping: false,
    giftDescription: null,
  };

  const promo = await findActivePromotionByCodeOrId(prisma, params.storeId, {
    couponCode: params.couponCode,
    promotionId: params.promotionId,
  });
  if (!promo || promo.isActive === false) {
    return { ...empty, reason: 'PROMOTION_NOT_FOUND' };
  }

  const nowMs = Date.now();
  if (promo.startDate && !Number.isNaN(Date.parse(promo.startDate)) && Date.parse(promo.startDate) > nowMs) {
    return { ...empty, reason: 'PROMOTION_NOT_STARTED' };
  }
  if (promo.endDate && !Number.isNaN(Date.parse(promo.endDate)) && Date.parse(promo.endDate) < nowMs) {
    return { ...empty, reason: 'PROMOTION_EXPIRED' };
  }

  if (promo.maxTotalUses != null || promo.maxUsesPerCustomer != null || promo.firstPurchaseOnly) {
    const usage = await countPromotionOrderUses(
      prisma,
      params.storeId,
      promo.id,
      params.customerId,
      params.customerPhone
    );
    if (promo.firstPurchaseOnly && usage.customerHasPreviousOrders) {
      return { ...empty, reason: 'FIRST_PURCHASE_ONLY' };
    }
    if (promo.maxTotalUses != null && usage.totalUses >= Number(promo.maxTotalUses)) {
      return { ...empty, reason: 'MAX_TOTAL_USES_REACHED' };
    }
    if (promo.maxUsesPerCustomer != null && usage.customerUses >= Number(promo.maxUsesPerCustomer)) {
      return { ...empty, reason: 'MAX_CUSTOMER_USES_REACHED' };
    }
  }

  const excludedSet = new Set<string>(Array.isArray(promo.excludedProductIds) ? promo.excludedProductIds : []);
  const targetProdSet = new Set<string>(Array.isArray(promo.productIds) ? promo.productIds : []);
  const targetCatSet = new Set<string>(Array.isArray(promo.categoryIds) ? promo.categoryIds : []);

  const isScopedToProducts =
    (promo.scope === 'productos' || promo.scope === 'productos_especificos') && targetProdSet.size > 0;
  const isScopedToCategories =
    (promo.scope === 'categorias' ||
      promo.scope === 'categorias_especificas' ||
      promo.tagFilterMode === 'por_categoria') &&
    targetCatSet.size > 0;

  if (isScopedToCategories && typeof (prisma as any)?.category?.findMany === 'function') {
    const storeCats = await prisma.category
      .findMany({
        where: { storeId: params.storeId },
        select: { id: true, parentId: true },
      })
      .catch(() => []);
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const c of storeCats) {
        if (c.parentId && targetCatSet.has(c.parentId) && !targetCatSet.has(c.id)) {
          targetCatSet.add(c.id);
          expanded = true;
        }
      }
    }
  }

  const eligibleItems = (params.items || []).filter((it) => {
    if (it.productId && excludedSet.has(it.productId)) return false;
    if (isScopedToProducts) {
      return Boolean(it.productId && targetProdSet.has(it.productId));
    }
    if (isScopedToCategories) {
      const itemCats = [
        it.categoryId,
        ...(Array.isArray(it.categoryIds) ? it.categoryIds : []),
      ];
      return itemCats.some((cid) => Boolean(cid && targetCatSet.has(cid)));
    }
    return true;
  });

  if (eligibleItems.length === 0) {
    return { ...empty, reason: 'NO_ELIGIBLE_ITEMS' };
  }

  const eligibleSubtotal = eligibleItems.reduce(
    (sum, it) => sum + Math.max(0, Number(it.price) || 0) * Math.max(1, Number(it.quantity) || 1),
    0
  );
  const minPurchase = Number(promo.minPurchase || 0);
  if (params.itemsSubtotal < minPurchase) {
    return { ...empty, reason: 'MIN_PURCHASE_NOT_MET' };
  }

  let discountAmount = 0;
  let freeShipping = false;
  let giftDescription: string | null = null;

  if (
    promo.type === '2x1' ||
    promo.type === 'por_cantidad' ||
    ((promo.type === 'pack' || promo.type === 'combo') && promo.buyQuantity && promo.payQuantity)
  ) {
    const buyQty = Math.max(2, Number(promo.buyQuantity || 2));
    const payQty = Math.min(buyQty - 1, Math.max(1, Number(promo.payQuantity || 1)));
    const freePerGroup = buyQty - payQty;
    const expandedUnitPrices: number[] = [];
    for (const it of eligibleItems) {
      const unitPrice = Math.max(0, Number(it.price) || 0);
      const qty = Math.max(1, Math.floor(Number(it.quantity) || 1));
      for (let i = 0; i < qty; i++) {
        expandedUnitPrices.push(unitPrice);
      }
    }
    expandedUnitPrices.sort((a, b) => a - b);
    const totalFreeUnits = Math.floor(expandedUnitPrices.length / buyQty) * freePerGroup;
    for (let i = 0; i < totalFreeUnits; i++) {
      discountAmount += expandedUnitPrices[i] || 0;
    }
  } else if (promo.type === 'pack' || promo.type === 'combo') {
    const val = Math.max(0, Number(promo.discountValue || 0));
    if (val <= 0) {
      return { ...empty, reason: 'PROMOTION_NOT_APPLIED' };
    }
    if (isScopedToProducts && targetProdSet.size >= 2) {
      const qtyByProd = new Map<string, number>();
      const sumByProd = new Map<string, number>();
      for (const it of eligibleItems) {
        if (!it.productId) continue;
        const q = Math.max(1, Math.floor(Number(it.quantity) || 1));
        const p = Math.max(0, Number(it.price) || 0);
        qtyByProd.set(it.productId, (qtyByProd.get(it.productId) || 0) + q);
        sumByProd.set(it.productId, (sumByProd.get(it.productId) || 0) + p * q);
      }
      const requiredIds = Array.from(targetProdSet);
      const comboCount = Math.min(...requiredIds.map((pid) => qtyByProd.get(pid) || 0));
      if (comboCount < 1) {
        return { ...empty, reason: 'PACK_ITEMS_INCOMPLETE' };
      }
      const comboUnitSum = requiredIds.reduce((acc, pid) => {
        const q = qtyByProd.get(pid) || 1;
        const total = sumByProd.get(pid) || 0;
        return acc + total / q;
      }, 0);
      const comboBase = comboUnitSum * comboCount;
      let calc = promo.discountMode === 'porcentaje' ? (comboBase * Math.min(100, val)) / 100 : val * comboCount;
      if (promo.maxDiscountCap != null && Number(promo.maxDiscountCap) > 0) {
        calc = Math.min(calc, Number(promo.maxDiscountCap));
      }
      discountAmount = Math.min(comboBase, Math.max(0, Number(calc.toFixed(2))));
    } else {
      const eligibleUnits = eligibleItems.reduce(
        (sum, it) => sum + Math.max(1, Math.floor(Number(it.quantity) || 1)),
        0
      );
      if (eligibleUnits < 2) {
        return { ...empty, reason: 'PACK_ITEMS_INCOMPLETE' };
      }
      let calc = promo.discountMode === 'porcentaje' ? (eligibleSubtotal * Math.min(100, val)) / 100 : val;
      if (promo.maxDiscountCap != null && Number(promo.maxDiscountCap) > 0) {
        calc = Math.min(calc, Number(promo.maxDiscountCap));
      }
      discountAmount = Math.min(eligibleSubtotal, Math.max(0, Number(calc.toFixed(2))));
    }
  } else if (promo.type === 'envio_gratis') {
    freeShipping = true;
  } else if (promo.type === 'regalo' || promo.type === 'regalo_compra') {
    giftDescription = promo.giftDescription ? String(promo.giftDescription) : promo.name;
  } else {
    const val = Math.max(0, Number(promo.discountValue || 0));
    const base = isScopedToProducts || isScopedToCategories ? eligibleSubtotal : params.itemsSubtotal;
    let calc = promo.discountMode === 'porcentaje' ? (base * val) / 100 : val;
    if (promo.maxDiscountCap != null && Number(promo.maxDiscountCap) > 0) {
      calc = Math.min(calc, Number(promo.maxDiscountCap));
    }
    discountAmount = Math.min(params.itemsSubtotal, Math.max(0, Number(calc.toFixed(2))));
  }

  discountAmount = Math.min(params.itemsSubtotal, Math.max(0, Number(discountAmount.toFixed(2))));

  return {
    applied: discountAmount > 0 || freeShipping || Boolean(giftDescription),
    promotionId: promo.id,
    promotionName: promo.name,
    discountAmount,
    freeShipping,
    giftDescription,
  };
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

  const isKnownNew = action === 'create' || action === 'duplicate';
  const existing =
    !isKnownNew && promotion?.id
      ? await findPromotionByIdOrNameInRepo(prisma, storeId, { promoId: String(promotion.id) })
      : null;

  const targetPromoId = String(promotion?.id || `promo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const promoWithId = promotion?.id ? promotion : { ...promotion, id: targetPromoId };
  const targetPromoName = String(promoWithId?.name || 'Promoción').trim() || 'Promoción';

  const saved = await prisma.$transaction(async (tx) => {
    const upserted = await upsertPromotionRecord(tx, storeId, promoWithId);
    await appendPromotionHistory(tx, storeId, {
      action: action || (existing ? 'update' : 'create'),
      summary: String(historySummary || targetPromoName),
      targetPromotionId: targetPromoId,
      previousPromotion: existing,
      actorLabel,
    });
    return upserted;
  });

  if (saved.isActive || (existing && existing.isActive !== saved.isActive)) {
    void domainEventBus.emit(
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
  } else {
    publishStoreInvalidate(storeId, ['promotions', 'catalog'], saved.id);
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

  const entry = await findPromotionHistoryByIdInRepo(prisma, storeId, historyId);
  if (!entry) {
    return { found: false };
  }

  await prisma.$transaction(async (tx) => {
    if (entry.action === 'create' || entry.action === 'duplicate') {
      await deletePromotionFromRepo(tx, storeId, entry.targetPromotionId);
    } else if (entry.previousPromotion) {
      await upsertPromotionRecord(tx, storeId, entry.previousPromotion);
    }
    await deletePromotionHistoryFromRepo(tx, storeId, historyId);
  });

  invalidateStoreLookupCache(storeId);
  publishStoreInvalidate(storeId, ['promotions', 'catalog']);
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

  const existing = await findPromotionByIdOrNameInRepo(prisma, storeId, { promoId, promoName });
  if (!existing) return null;

  const saved = await prisma.$transaction(async (tx) => {
    const upserted = await upsertPromotionRecord(tx, storeId, { ...existing, isActive });
    await appendPromotionHistory(tx, storeId, {
      action: 'toggle',
      summary: String(historySummary || existing.name),
      targetPromotionId: existing.id,
      previousPromotion: existing,
      actorLabel,
    });
    return upserted;
  });

  void domainEventBus.emit(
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

  const existing = await findPromotionByIdOrNameInRepo(prisma, storeId, { promoId });
  if (!existing) return null;

  const deletedRes = await prisma.$transaction(async (tx) => {
    const del = await deletePromotionFromRepo(tx, storeId, promoId);
    if (del.count === 0) return del;
    await appendPromotionHistory(tx, storeId, {
      action: 'delete',
      summary: historySummary || `Eliminada: ${existing.name}`,
      targetPromotionId: promoId,
      previousPromotion: existing,
      actorLabel,
    });
    return del;
  });

  if (!deletedRes.count) return null;

  invalidateStoreLookupCache(storeId);
  publishStoreInvalidate(storeId, ['promotions', 'catalog'], promoId);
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
