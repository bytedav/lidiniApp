/**
 * Utilidad compartida (frontend + backend) para el cálculo independiente (no sumativo)
 * de precios por variante.
 *
 * Regla:
 * - Si el usuario selecciona opciones y al menos una tiene precio propio (> 0),
 *   ese precio reemplaza al precio base del producto (no se suma al precio base ni entre opciones).
 * - Si ninguna opción seleccionada tiene precio propio (> 0), se conserva el precio base.
 */

export function resolveIndependentVariantUnitPrice(
  basePrice: number | null | undefined,
  selectedOptionPrices: Array<number | null | undefined>
): number {
  const safeBase = Math.max(0, Number(basePrice) || 0);
  let resolvedVariantPrice: number | null = null;

  for (const raw of selectedOptionPrices) {
    const p = Number(raw);
    if (Number.isFinite(p) && p > 0) {
      if (resolvedVariantPrice === null || p > resolvedVariantPrice) {
        resolvedVariantPrice = p;
      }
    }
  }

  const finalPrice = resolvedVariantPrice !== null ? resolvedVariantPrice : safeBase;
  return Math.max(0, Number(finalPrice.toFixed(2)));
}

export function resolveVariantOptionDisplayPrice(
  basePrice: number | null | undefined,
  optionPrice: number | null | undefined
): number {
  const opt = Number(optionPrice);
  if (Number.isFinite(opt) && opt > 0) {
    return Number(opt.toFixed(2));
  }
  return Math.max(0, Number((Number(basePrice) || 0).toFixed(2)));
}

/**
 * Resuelve el precio unitario en arquitectura Híbrido Modular:
 * - Si el producto tiene un SKU combinado coincidente con precio propio (> 0), ese precio reemplaza al precio base
 *   (ignorando precios individuales de los ejes combinables, que quedan cubiertos por el SKU).
 * - Si hay opciones modificadoras libres con precio propio (> 0), prevalece el mayor precio positivo según la regla
 *   independiente de Lidini.
 */
export function resolveHybridVariantUnitPrice(params: {
  basePrice: number | null | undefined;
  matchedSkuPrice?: number | null | undefined;
  modifierOptionPrices?: Array<number | null | undefined>;
  fallbackOptionPrices?: Array<number | null | undefined>;
}): number {
  const safeBase = Math.max(0, Number(params.basePrice) || 0);
  const skuPriceNum = Number(params.matchedSkuPrice);
  const hasSkuOverride = Number.isFinite(skuPriceNum) && skuPriceNum > 0;

  const optionPricesToEvaluate = hasSkuOverride
    ? [skuPriceNum, ...(params.modifierOptionPrices || [])]
    : params.modifierOptionPrices && params.modifierOptionPrices.length > 0
      ? [...params.modifierOptionPrices, ...(params.fallbackOptionPrices || [])]
      : params.fallbackOptionPrices || [];

  return resolveIndependentVariantUnitPrice(safeBase, optionPricesToEvaluate);
}
