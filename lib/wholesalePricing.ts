/**
 * Utilidad compartida (frontend + backend) para el cálculo y validación mayorista en 2 capas (Modelo Shopify B2B):
 * - Capa 1 (Regla general del producto): Product + ProductWholesaleTier (`fixed` | `percent`)
 * - Capa 2 (Excepción dispersa por SKU): ProductSku + ProductSkuWholesaleTier (si tiene tramos propios, sobrescribe Capa 1)
 *
 * Mantiene 100% retrocompatibilidad con tramos antiguos sin `discountType` explícito (tratados como `'fixed'`).
 */

export type WholesaleDiscountType = 'fixed' | 'percent';

export interface WholesaleTierInput {
  id?: string | null;
  minQuantity: number;
  discountType?: WholesaleDiscountType | string | null;
  unitPrice?: number | null;
  discountPercent?: number | null;
  sortOrder?: number | null;
}

export interface NormalizedWholesaleTier {
  id?: string;
  minQuantity: number;
  discountType: WholesaleDiscountType;
  unitPrice: number;
  discountPercent: number | null;
  sortOrder: number;
}

export interface WholesaleProductInput {
  id: string;
  name: string;
  price?: number | null;
  wholesaleMinQuantity?: number | null;
  wholesaleStepQuantity?: number | null;
  wholesaleMinMessage?: string | null;
  wholesaleSumVariants?: boolean | null;
  wholesaleTiers?: WholesaleTierInput[] | null;
}

export interface WholesaleSkuInput {
  id: string;
  price?: number | null;
  wholesaleTiers?: WholesaleTierInput[] | null;
}

export interface ResolveWholesaleLinePricingParams {
  isWholesaleEnabled: boolean;
  product: WholesaleProductInput;
  matchedSku?: WholesaleSkuInput | null;
  retailUnitPrice: number;
  lineQuantity: number;
  productTotalQuantity?: number;
  skuTotalQuantity?: number;
  skipQuantityValidation?: boolean;
}

export interface ResolveWholesaleLinePricingResult {
  validation: { ok: boolean; error?: string };
  retailUnitPrice: number;
  unitPrice: number;
  wholesaleApplied: boolean;
  appliedSource: 'sku' | 'product' | null;
  appliedTier: NormalizedWholesaleTier | null;
  effectiveQuantity: number;
  evaluatedQuantity: number;
  minQuantity: number;
  stepQuantity: number;
}

export function roundMoney2(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.max(0, Number(num.toFixed(2)));
}

export function normalizeWholesaleDiscountType(
  rawType: unknown,
  rawPercent?: unknown
): WholesaleDiscountType {
  if (rawType === 'percent') return 'percent';
  if (rawType === 'fixed') return 'fixed';
  const pct = Number(rawPercent);
  if (Number.isFinite(pct) && pct > 0 && rawType !== 'fixed') {
    return 'percent';
  }
  return 'fixed';
}

export function normalizeWholesaleTierRecord(
  raw: WholesaleTierInput | null | undefined,
  fallbackIdx = 0
): NormalizedWholesaleTier | null {
  if (!raw) return null;
  const minQuantity = Math.trunc(Number(raw.minQuantity));
  if (!Number.isFinite(minQuantity) || minQuantity < 2) return null;

  const discountType = normalizeWholesaleDiscountType(raw.discountType, raw.discountPercent);
  if (discountType === 'percent') {
    const pctRaw = Number(raw.discountPercent);
    if (!Number.isFinite(pctRaw) || pctRaw <= 0 || pctRaw > 99.99) {
      return null;
    }
    const discountPercent = Number(pctRaw.toFixed(2));
    return {
      ...(typeof raw.id === 'string' && raw.id.trim() ? { id: raw.id.trim() } : {}),
      minQuantity,
      discountType: 'percent',
      unitPrice: 0,
      discountPercent,
      sortOrder: typeof raw.sortOrder === 'number' && Number.isFinite(raw.sortOrder)
        ? Math.trunc(raw.sortOrder)
        : fallbackIdx,
    };
  }

  const unitPriceRaw = Number(raw.unitPrice);
  if (!Number.isFinite(unitPriceRaw) || unitPriceRaw < 0) return null;
  return {
    ...(typeof raw.id === 'string' && raw.id.trim() ? { id: raw.id.trim() } : {}),
    minQuantity,
    discountType: 'fixed',
    unitPrice: roundMoney2(unitPriceRaw),
    discountPercent: null,
    sortOrder: typeof raw.sortOrder === 'number' && Number.isFinite(raw.sortOrder)
      ? Math.trunc(raw.sortOrder)
      : fallbackIdx,
  };
}

export function normalizeWholesaleTierList(
  rawTiers: Array<WholesaleTierInput | null | undefined> | null | undefined
): NormalizedWholesaleTier[] {
  if (!Array.isArray(rawTiers) || rawTiers.length === 0) return [];
  const dedupByQty = new Map<number, NormalizedWholesaleTier>();
  rawTiers.forEach((raw, idx) => {
    const norm = normalizeWholesaleTierRecord(raw, idx);
    if (!norm) return;
    dedupByQty.set(norm.minQuantity, norm);
  });
  return Array.from(dedupByQty.values())
    .sort((a, b) => a.minQuantity - b.minQuantity)
    .map((t, idx) => ({ ...t, sortOrder: idx }));
}

export function computeWholesaleTierUnitPrice(
  retailUnitPrice: number,
  tier: Pick<NormalizedWholesaleTier, 'discountType' | 'unitPrice' | 'discountPercent'>
): number {
  const safeRetail = roundMoney2(retailUnitPrice);
  if (tier.discountType === 'percent') {
    const pct = Number(tier.discountPercent);
    if (!Number.isFinite(pct) || pct <= 0) return safeRetail;
    const clampedPct = Math.min(99.99, Math.max(0, pct));
    return roundMoney2(safeRetail * (1 - clampedPct / 100));
  }
  return roundMoney2(tier.unitPrice);
}

export function resolveWholesaleLinePricing(
  params: ResolveWholesaleLinePricingParams
): ResolveWholesaleLinePricingResult {
  const retailUnitPrice = roundMoney2(params.retailUnitPrice);
  const lineQty = Math.max(1, Math.trunc(Number(params.lineQuantity) || 1));
  const productTotalQty = Math.max(
    lineQty,
    Math.trunc(Number(params.productTotalQuantity) || lineQty)
  );
  const skuTotalQty = Math.max(
    lineQty,
    Math.trunc(Number(params.skuTotalQuantity) || lineQty)
  );
  const sumVariants = params.product.wholesaleSumVariants !== false;
  const effectiveQuantity = sumVariants ? productTotalQty : lineQty;
  const minQuantity = Math.max(1, Math.trunc(Number(params.product.wholesaleMinQuantity) || 1));
  const stepQuantity = Math.max(1, Math.trunc(Number(params.product.wholesaleStepQuantity) || 1));

  if (!params.isWholesaleEnabled) {
    return {
      validation: { ok: true },
      retailUnitPrice,
      unitPrice: retailUnitPrice,
      wholesaleApplied: false,
      appliedSource: null,
      appliedTier: null,
      effectiveQuantity,
      evaluatedQuantity: effectiveQuantity,
      minQuantity,
      stepQuantity,
    };
  }

  // 1. Validar reglas de cantidad (mínimo + múltiplos/incrementos)
  if (!params.skipQuantityValidation) {
    if (minQuantity > 1 && effectiveQuantity < minQuantity) {
      const customMsg = String(params.product.wholesaleMinMessage || '').trim();
      return {
        validation: {
          ok: false,
          error:
            customMsg ||
            `El pedido mínimo para "${params.product.name}" es de ${minQuantity} unidades.`,
        },
        retailUnitPrice,
        unitPrice: retailUnitPrice,
        wholesaleApplied: false,
        appliedSource: null,
        appliedTier: null,
        effectiveQuantity,
        evaluatedQuantity: effectiveQuantity,
        minQuantity,
        stepQuantity,
      };
    }

    if (stepQuantity > 1 && effectiveQuantity % stepQuantity !== 0) {
      return {
        validation: {
          ok: false,
          error: `La cantidad para "${params.product.name}" debe ser múltiplo de ${stepQuantity} unidades.`,
        },
        retailUnitPrice,
        unitPrice: retailUnitPrice,
        wholesaleApplied: false,
        appliedSource: null,
        appliedTier: null,
        effectiveQuantity,
        evaluatedQuantity: effectiveQuantity,
        minQuantity,
        stepQuantity,
      };
    }
  }

  // 2. Seleccionar fuente de tramos (Capa 2: SKU propio sobrescribe Capa 1: Producto)
  const rawSkuTiers = Array.isArray(params.matchedSku?.wholesaleTiers)
    ? normalizeWholesaleTierList(params.matchedSku!.wholesaleTiers)
    : [];
  const hasSkuOverride = rawSkuTiers.length > 0;
  const candidateSource: 'sku' | 'product' = hasSkuOverride ? 'sku' : 'product';
  const tiersToEvaluate = hasSkuOverride
    ? rawSkuTiers
    : normalizeWholesaleTierList(params.product.wholesaleTiers);
  const evaluatedQuantity = hasSkuOverride ? skuTotalQty : effectiveQuantity;

  // 3. Seleccionar mejor tramo alcanzado
  let bestTier: NormalizedWholesaleTier | null = null;
  for (const tier of tiersToEvaluate) {
    if (tier.minQuantity >= 2 && tier.minQuantity <= evaluatedQuantity) {
      if (!bestTier || tier.minQuantity > bestTier.minQuantity) {
        bestTier = tier;
      }
    }
  }

  if (!bestTier) {
    return {
      validation: { ok: true },
      retailUnitPrice,
      unitPrice: retailUnitPrice,
      wholesaleApplied: false,
      appliedSource: null,
      appliedTier: null,
      effectiveQuantity,
      evaluatedQuantity,
      minQuantity,
      stepQuantity,
    };
  }

  const unitPrice = computeWholesaleTierUnitPrice(retailUnitPrice, bestTier);
  return {
    validation: { ok: true },
    retailUnitPrice,
    unitPrice,
    wholesaleApplied: true,
    appliedSource: candidateSource,
    appliedTier: bestTier,
    effectiveQuantity,
    evaluatedQuantity,
    minQuantity,
    stepQuantity,
  };
}
