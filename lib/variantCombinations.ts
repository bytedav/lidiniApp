import { resolveVariantOptionImages, sanitizeVariantOptionImageUrl } from './variantImages';

export const MAX_HYBRID_SKU_COMBINATIONS = 250;

export interface HybridVariantOptionLike {
  id: string;
  name: string;
  price?: number | null;
  hasStock?: boolean | null;
  manageStock?: boolean | null;
  stockQuantity?: number | null;
  visible?: boolean | null;
  sku?: string | null;
  barcode?: string | null;
  imageUrl?: string | null;
  images?: string[] | null;
}

export interface HybridVariantLike {
  id: string;
  title: string;
  isRequired?: boolean | null;
  isCombinable?: boolean | null;
  selectionType?: string | null;
  minSelections?: number | null;
  maxSelections?: number | null;
  options?: HybridVariantOptionLike[] | null;
}

export interface HybridProductSkuLike {
  id: string;
  combinationKey?: string | null;
  optionIds?: string[] | null;
  label?: string | null;
  price?: number | null;
  hasStock?: boolean | null;
  manageStock?: boolean | null;
  stockQuantity?: number | null;
  visible?: boolean | null;
  sku?: string | null;
  barcode?: string | null;
  imageUrl?: string | null;
  images?: string[] | null;
  sortOrder?: number | null;
  wholesaleTiers?: any[] | null;
}

export interface HybridProductLike {
  id?: string;
  name?: string;
  price?: number | null;
  variants?: HybridVariantLike[] | null;
  skus?: HybridProductSkuLike[] | null;
}

export function normalizeSkuLabelKey(label: string | null | undefined): string {
  return String(label || '')
    .split('/')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
    .join(' / ');
}

export function buildSkuCombinationKey(optionIds: Array<string | null | undefined>): string {
  const unique = Array.from(
    new Set(
      optionIds
        .map((id) => String(id || '').trim())
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));
  return unique.join('|');
}

export function isCombinableVariantAxis(v: HybridVariantLike | null | undefined): boolean {
  if (!v) return false;
  const selType = v.selectionType || 'una';
  return Boolean(v.isCombinable) && selType === 'una';
}

export function getCombinableVariants<T extends HybridVariantLike>(
  variants: T[] | null | undefined
): T[] {
  if (!Array.isArray(variants)) return [];
  return variants.filter((v) => isCombinableVariantAxis(v) && Array.isArray(v.options) && v.options.length > 0);
}

export function getModifierVariants<T extends HybridVariantLike>(
  variants: T[] | null | undefined
): T[] {
  if (!Array.isArray(variants)) return [];
  return variants.filter((v) => !isCombinableVariantAxis(v));
}

export function estimateHybridCombinationCount(variants: HybridVariantLike[] | null | undefined): number {
  const axes = getCombinableVariants(variants);
  if (axes.length === 0) return 0;
  let total = 1;
  for (const axis of axes) {
    const optsCount = (axis.options || []).filter((o) => o && (o.id || o.name)).length;
    if (optsCount === 0) return 0;
    total *= optsCount;
    if (total > 10000) return total;
  }
  return total;
}

export function hasActiveSkuMatrix(product: HybridProductLike | null | undefined): boolean {
  if (!product) return false;
  const axes = getCombinableVariants(product.variants);
  return axes.length > 0 && Array.isArray(product.skus) && product.skus.length > 0;
}

export function isSkuAvailable(
  sku: HybridProductSkuLike | null | undefined,
  extraReservedQty = 0
): boolean {
  if (!sku || sku.visible === false) return false;
  if (sku.hasStock === false) return false;
  if (sku.manageStock && typeof sku.stockQuantity === 'number' && Number.isFinite(sku.stockQuantity)) {
    return sku.stockQuantity - extraReservedQty > 0;
  }
  return true;
}

export function getSkuRemainingStock(
  sku: HybridProductSkuLike | null | undefined,
  reservedQty = 0
): number {
  if (!sku || sku.visible === false || sku.hasStock === false) return 0;
  if (sku.manageStock && typeof sku.stockQuantity === 'number' && Number.isFinite(sku.stockQuantity)) {
    return Math.max(0, sku.stockQuantity - reservedQty);
  }
  return Infinity;
}

export function resolveSkuImages(sku: HybridProductSkuLike | null | undefined): string[] {
  if (!sku) return [];
  const raw = Array.isArray(sku.images) ? sku.images : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = sanitizeVariantOptionImageUrl(item);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  if (out.length === 0) {
    const single = sanitizeVariantOptionImageUrl(sku.imageUrl);
    if (single) out.push(single);
  }
  return out;
}

export function generateHybridProductSkus(
  variants: HybridVariantLike[] | null | undefined,
  existingSkus: HybridProductSkuLike[] | null | undefined = [],
  options?: {
    idPrefix?: string;
    maxCombinations?: number;
  }
): Array<{
  id: string;
  combinationKey: string;
  optionIds: string[];
  label: string;
  price: number;
  hasStock: boolean;
  manageStock: boolean;
  stockQuantity: number | undefined;
  visible: boolean;
  sku: string | undefined;
  barcode: string | undefined;
  imageUrl: string | undefined;
  images: string[];
  sortOrder: number;
  wholesaleTiers?: any[];
}> {
  const axes = getCombinableVariants(variants);
  if (axes.length === 0) return [];

  const maxLimit = options?.maxCombinations ?? MAX_HYBRID_SKU_COMBINATIONS;
  const idPrefix = options?.idPrefix || `sku_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

  const existingByKey = new Map<string, HybridProductSkuLike>();
  const existingByLabel = new Map<string, HybridProductSkuLike>();
  for (const item of existingSkus || []) {
    if (!item) continue;
    const key =
      item.combinationKey?.trim() ||
      buildSkuCombinationKey(Array.isArray(item.optionIds) ? item.optionIds : []);
    if (key) existingByKey.set(key, item);
    const lblKey = normalizeSkuLabelKey(item.label);
    if (lblKey && !existingByLabel.has(lblKey)) {
      existingByLabel.set(lblKey, item);
    }
  }

  let combos: Array<{
    optionIds: string[];
    names: string[];
    anyHiddenOption: boolean;
  }> = [{ optionIds: [], names: [], anyHiddenOption: false }];

  for (const axis of axes) {
    const opts = (axis.options || []).filter((o) => o && String(o.id || '').trim());
    if (opts.length === 0) return [];
    const nextCombos: typeof combos = [];
    for (const prev of combos) {
      for (const opt of opts) {
        if (nextCombos.length >= maxLimit) break;
        const optName = String(opt.name || '').trim() || 'Opción';
        nextCombos.push({
          optionIds: [...prev.optionIds, String(opt.id).trim()],
          names: [...prev.names, optName],
          anyHiddenOption: prev.anyHiddenOption || opt.visible === false,
        });
      }
      if (nextCombos.length >= maxLimit) break;
    }
    combos = nextCombos;
  }

  return combos.map((combo, idx) => {
    const combinationKey = buildSkuCombinationKey(combo.optionIds);
    const label = combo.names.join(' / ');
    const matched =
      existingByKey.get(combinationKey) || existingByLabel.get(normalizeSkuLabelKey(label));

    const manageStock = matched
      ? matched.manageStock !== undefined
        ? Boolean(matched.manageStock)
        : Boolean(matched.hasStock) && typeof matched.stockQuantity === 'number'
      : false;
    const stockQuantity =
      manageStock && matched?.stockQuantity !== undefined && matched?.stockQuantity !== null
        ? Math.max(0, Math.trunc(Number(matched.stockQuantity) || 0))
        : undefined;
    const hasStock = manageStock
      ? stockQuantity !== undefined
        ? stockQuantity > 0
        : matched?.hasStock !== false
      : matched?.hasStock !== false;
    const visible = matched ? matched.visible !== false : !combo.anyHiddenOption;
    const imgs = resolveSkuImages(matched);

    return {
      id: matched?.id?.trim() || `${idPrefix}_${idx}`,
      combinationKey,
      optionIds: combo.optionIds,
      label,
      price: matched ? Math.max(0, Number(matched.price) || 0) : 0,
      hasStock,
      manageStock,
      stockQuantity,
      visible,
      sku: matched?.sku ? String(matched.sku).trim() : undefined,
      barcode: matched?.barcode ? String(matched.barcode).trim() : undefined,
      imageUrl: imgs[0] || undefined,
      images: imgs,
      sortOrder: idx,
      ...(Array.isArray(matched?.wholesaleTiers)
        ? { wholesaleTiers: matched.wholesaleTiers }
        : {}),
    };
  });
}

export function findMatchingProductSku<T extends HybridProductSkuLike>(
  product: (HybridProductLike & { skus?: T[] | null }) | null | undefined,
  selectedOptionIds: string[] | null | undefined
): T | null {
  if (!product || !Array.isArray(product.skus) || product.skus.length === 0) return null;
  const axes = getCombinableVariants(product.variants);
  if (axes.length === 0) return null;

  const selectedSet = new Set(
    (selectedOptionIds || []).map((id) => String(id || '').trim()).filter(Boolean)
  );
  const combinableChosenIds: string[] = [];

  for (const axis of axes) {
    const axisOptIds = new Set((axis.options || []).map((o) => String(o.id || '').trim()).filter(Boolean));
    const chosenForAxis = Array.from(selectedSet).find((id) => axisOptIds.has(id));
    if (!chosenForAxis) {
      return null;
    }
    combinableChosenIds.push(chosenForAxis);
  }

  const wantedKey = buildSkuCombinationKey(combinableChosenIds);
  for (const sku of product.skus) {
    if (!sku) continue;
    const skuKey =
      sku.combinationKey?.trim() ||
      buildSkuCombinationKey(Array.isArray(sku.optionIds) ? sku.optionIds : []);
    if (skuKey === wantedKey) {
      return sku;
    }
  }
  return null;
}

/**
 * Comprueba bidireccionalmente si elegir `candidateOptionId` dentro del eje combinable `targetVariantId`
 * permite alcanzar al menos una combinación SKU activa y con stock dada la selección actual en los demás ejes.
 */
export function isCombinableOptionReachable(
  product: HybridProductLike | null | undefined,
  targetVariantId: string,
  candidateOptionId: string,
  selectedByVariant: Record<string, string[]>,
  skuReservedMap?: Map<string, number>
): boolean {
  if (!product || !hasActiveSkuMatrix(product)) return true;
  const axes = getCombinableVariants(product.variants);
  if (!axes.some((a) => a.id === targetVariantId)) return true;

  const requiredOtherOptionIds: string[] = [];
  for (const axis of axes) {
    if (axis.id === targetVariantId) continue;
    const chosen = (selectedByVariant[axis.id] || []).filter(Boolean);
    if (chosen.length > 0) {
      requiredOtherOptionIds.push(chosen[0]);
    }
  }

  for (const sku of product.skus || []) {
    if (!sku) continue;
    const reserved = skuReservedMap ? skuReservedMap.get(sku.id) || 0 : 0;
    if (!isSkuAvailable(sku, reserved)) continue;
    const skuOptSet = new Set(
      (Array.isArray(sku.optionIds) && sku.optionIds.length > 0
        ? sku.optionIds
        : String(sku.combinationKey || '').split('|')
      )
        .map((id) => String(id || '').trim())
        .filter(Boolean)
    );
    if (!skuOptSet.has(candidateOptionId)) continue;
    const matchesOthers = requiredOtherOptionIds.every((otherId) => skuOptSet.has(otherId));
    if (matchesOthers) return true;
  }

  return false;
}

export function validateHybridVariantSelection(
  product: HybridProductLike | null | undefined,
  selectedOptionIds: string[] | null | undefined,
  options?: { skuReservedMap?: Map<string, number> }
): {
  ok: boolean;
  matchedSku: HybridProductSkuLike | null;
  error?: string;
} {
  if (!product) return { ok: false, matchedSku: null, error: 'Producto no encontrado.' };
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const selectedSet = new Set(
    (selectedOptionIds || []).map((id) => String(id || '').trim()).filter(Boolean)
  );

  for (const v of variants) {
    const visibleOpts = (v.options || []).filter((o) => o && o.visible !== false);
    if (visibleOpts.length === 0) continue;
    const optIdsSet = new Set((v.options || []).map((o) => o.id));
    const chosenCount = Array.from(selectedSet).filter((id) => optIdsSet.has(id)).length;
    const mustSelect = Boolean(v.isRequired) || isCombinableVariantAxis(v);
    if (mustSelect && chosenCount === 0) {
      return {
        ok: false,
        matchedSku: null,
        error: `Selecciona una opción en "${v.title}" para "${product.name || 'Producto'}".`,
      };
    }
    if ((v.selectionType || 'una') === 'una' && chosenCount > 1) {
      return {
        ok: false,
        matchedSku: null,
        error: `Solo puedes elegir 1 opción en "${v.title}".`,
      };
    }
    if (v.selectionType === 'definir') {
      const minSel = typeof v.minSelections === 'number' ? v.minSelections : 0;
      const maxSel = typeof v.maxSelections === 'number' ? v.maxSelections : null;
      if ((v.isRequired || chosenCount > 0) && minSel > 0 && chosenCount < minSel) {
        return {
          ok: false,
          matchedSku: null,
          error: `Selecciona al menos ${minSel} opciones en "${v.title}".`,
        };
      }
      if (maxSel !== null && maxSel > 0 && chosenCount > maxSel) {
        return {
          ok: false,
          matchedSku: null,
          error: `En "${v.title}" puedes elegir máximo ${maxSel} opciones.`,
        };
      }
    }
  }

  if (hasActiveSkuMatrix(product)) {
    const matchedSku = findMatchingProductSku(product, Array.from(selectedSet));
    if (!matchedSku) {
      return {
        ok: false,
        matchedSku: null,
        error: `Falta completar la combinación disponible para "${product.name || 'Producto'}".`,
      };
    }
    if (matchedSku.visible === false) {
      return {
        ok: false,
        matchedSku,
        error: `La combinación "${matchedSku.label || matchedSku.combinationKey}" no existe o no está disponible para "${product.name || 'Producto'}".`,
      };
    }
    const reserved = options?.skuReservedMap ? options.skuReservedMap.get(matchedSku.id) || 0 : 0;
    if (!isSkuAvailable(matchedSku, reserved)) {
      return {
        ok: false,
        matchedSku,
        error: `La combinación "${matchedSku.label || matchedSku.combinationKey}" de "${product.name || 'Producto'}" está agotada.`,
      };
    }
    return { ok: true, matchedSku };
  }

  return { ok: true, matchedSku: null };
}

export function resolveHybridCoverImage(
  product: (HybridProductLike & { imageUrl?: unknown; images?: unknown }) | null | undefined,
  selectedOptionIds: string[] | null | undefined
): string | null {
  if (!product) return null;
  const matchedSku = findMatchingProductSku(product, selectedOptionIds);
  const skuImgs = resolveSkuImages(matchedSku);
  if (skuImgs.length > 0) return skuImgs[0];

  const wanted = new Set((selectedOptionIds || []).map((id) => String(id).trim()).filter(Boolean));
  for (const v of product.variants || []) {
    for (const o of v.options || []) {
      if (o?.id && wanted.has(o.id)) {
        const imgs = resolveVariantOptionImages(o);
        if (imgs.length > 0) return imgs[0];
      }
    }
  }
  return null;
}
