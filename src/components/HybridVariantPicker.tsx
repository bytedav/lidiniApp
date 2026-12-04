import React, { useEffect, useMemo, useState } from 'react';
import {
  Product,
  ProductSku,
  ProductVariant,
  ProductVariantOption,
} from '../types';
import {
  findMatchingProductSku,
  getCombinableVariants,
  getModifierVariants,
  getSkuRemainingStock,
  hasActiveSkuMatrix,
  isCombinableOptionReachable,
  resolveHybridCoverImage,
  validateHybridVariantSelection,
} from '../../lib/variantCombinations';
import { resolveHybridVariantUnitPrice } from '../../lib/variantPricing';
import { resolveProductCoverImage, resolveVariantOptionCoverImage } from '../../lib/variantImages';
import { formatMoney } from '../views/orders/orderHelpers';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { IoCubeOutline } from './Icons';

export interface HybridVariantPickerSelection {
  optionIds: string[];
  optionLabels: string[];
  matchedSku: ProductSku | null;
  unitPrice: number;
  coverImage: string | null;
  quantity: number;
}

interface HybridVariantPickerProps {
  product: Product;
  currency?: string;
  initialOptionIds?: string[];
  skuReservedMap?: Map<string, number>;
  optionReservedMap?: Map<string, number>;
  confirmLabel?: string;
  cancelLabel?: string;
  showQuantityStepper?: boolean;
  initialQuantity?: number;
  onConfirm: (selection: HybridVariantPickerSelection) => void;
  onCancel?: () => void;
}

function isOptionStockTracked(opt: ProductVariantOption): boolean {
  return (
    Boolean(opt.manageStock ?? opt.hasStock) &&
    typeof opt.stockQuantity === 'number' &&
    Number.isFinite(opt.stockQuantity)
  );
}

function getOptionRemaining(
  opt: ProductVariantOption,
  optionReservedMap?: Map<string, number>
): number {
  if (opt.visible === false) return 0;
  if (!isOptionStockTracked(opt)) return Infinity;
  const reserved = optionReservedMap ? optionReservedMap.get(opt.id) || 0 : 0;
  return Math.max(0, Number(opt.stockQuantity) - reserved);
}

function buildInitialSelectionMap(
  product: Product,
  initialOptionIds?: string[],
  skuReservedMap?: Map<string, number>,
  optionReservedMap?: Map<string, number>
): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const initSet = new Set((initialOptionIds || []).map((id) => String(id).trim()).filter(Boolean));

  const combinableAxes = getCombinableVariants(variants);
  const modifierGroups = getModifierVariants(variants);

  if (combinableAxes.length > 0) {
    // Prefer initialOptionIds if provided on any axis
    let anyInitialCombinable = false;
    for (const axis of combinableAxes) {
      const matched = (axis.options || []).filter((o) => initSet.has(o.id) && o.visible !== false);
      if (matched.length > 0) {
        map[axis.id] = [matched[0].id];
        anyInitialCombinable = true;
      } else {
        map[axis.id] = [];
      }
    }

    if (!anyInitialCombinable && hasActiveSkuMatrix(product)) {
      const firstAvailSku =
        (product.skus || []).find(
          (s) => s && s.visible !== false && getSkuRemainingStock(s, skuReservedMap?.get(s.id) || 0) > 0
        ) || (product.skus || []).find((s) => s && s.visible !== false);

      if (firstAvailSku) {
        const skuOptSet = new Set(
          (firstAvailSku.optionIds || []).map((id) => String(id).trim()).filter(Boolean)
        );
        for (const axis of combinableAxes) {
          const hit = (axis.options || []).find((o) => skuOptSet.has(o.id) && o.visible !== false);
          map[axis.id] = hit ? [hit.id] : [];
        }
      }
    }
  }

  for (const mod of modifierGroups) {
    const visibleOpts = (mod.options || []).filter((o) => o && o.visible !== false);
    const preIds = visibleOpts.filter((o) => initSet.has(o.id)).map((o) => o.id);
    if (preIds.length > 0) {
      map[mod.id] = mod.selectionType === 'una' ? [preIds[0]] : preIds;
      continue;
    }
    const availableOpts = visibleOpts.filter((o) => getOptionRemaining(o, optionReservedMap) > 0);
    if (mod.isRequired && visibleOpts.length > 0) {
      if (mod.selectionType === 'definir') {
        const minCount = Math.max(1, mod.minSelections || 1);
        map[mod.id] = (availableOpts.length > 0 ? availableOpts : visibleOpts)
          .slice(0, minCount)
          .map((o) => o.id);
      } else {
        const pick = availableOpts[0] || visibleOpts[0];
        map[mod.id] = pick ? [pick.id] : [];
      }
    } else {
      map[mod.id] = [];
    }
  }

  return map;
}

export const HybridVariantPicker: React.FC<HybridVariantPickerProps> = ({
  product,
  currency = 'PEN',
  initialOptionIds,
  skuReservedMap,
  optionReservedMap,
  confirmLabel = 'Agregar',
  cancelLabel = 'Cerrar',
  showQuantityStepper = false,
  initialQuantity = 1,
  onConfirm,
  onCancel,
}) => {
  const [selectedByVariant, setSelectedByVariant] = useState<Record<string, string[]>>(() =>
    buildInitialSelectionMap(product, initialOptionIds, skuReservedMap, optionReservedMap)
  );
  const [quantity, setQuantity] = useState<number>(Math.max(1, initialQuantity));

  useEffect(() => {
    setSelectedByVariant(
      buildInitialSelectionMap(product, initialOptionIds, skuReservedMap, optionReservedMap)
    );
    setQuantity(Math.max(1, initialQuantity));
  }, [product.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const combinableAxes = useMemo(() => getCombinableVariants(product.variants), [product.variants]);
  const modifierGroups = useMemo(() => getModifierVariants(product.variants), [product.variants]);
  const matrixActive = useMemo(() => hasActiveSkuMatrix(product), [product]);

  const selectedOptionIds = useMemo(() => {
    const out: string[] = [];
    for (const v of product.variants || []) {
      const chosen = selectedByVariant[v.id] || [];
      for (const opt of v.options || []) {
        if (chosen.includes(opt.id)) out.push(opt.id);
      }
    }
    return out;
  }, [product.variants, selectedByVariant]);

  const selectedOptionLabels = useMemo(() => {
    const out: string[] = [];
    for (const v of product.variants || []) {
      const chosen = selectedByVariant[v.id] || [];
      for (const opt of v.options || []) {
        if (chosen.includes(opt.id)) out.push(opt.name);
      }
    }
    return out;
  }, [product.variants, selectedByVariant]);

  const matchedSku = useMemo(
    () => (matrixActive ? findMatchingProductSku(product, selectedOptionIds) : null),
    [matrixActive, product, selectedOptionIds]
  );

  const unitPrice = useMemo(() => {
    const modifierPrices: number[] = [];
    const fallbackPrices: number[] = [];
    for (const mod of modifierGroups) {
      const chosen = selectedByVariant[mod.id] || [];
      for (const opt of mod.options || []) {
        if (chosen.includes(opt.id)) {
          modifierPrices.push(Number(opt.price || 0));
          fallbackPrices.push(Number(opt.price || 0));
        }
      }
    }
    for (const axis of combinableAxes) {
      const chosen = selectedByVariant[axis.id] || [];
      for (const opt of axis.options || []) {
        if (chosen.includes(opt.id)) {
          fallbackPrices.push(Number(opt.price || 0));
        }
      }
    }
    return resolveHybridVariantUnitPrice({
      basePrice: product.price,
      matchedSkuPrice: matchedSku?.price,
      modifierOptionPrices: modifierPrices,
      fallbackOptionPrices: fallbackPrices,
    });
  }, [product.price, matchedSku, modifierGroups, combinableAxes, selectedByVariant]);

  const coverImage = useMemo(
    () => resolveHybridCoverImage(product, selectedOptionIds) || resolveProductCoverImage(product),
    [product, selectedOptionIds]
  );

  const validation = useMemo(
    () => validateHybridVariantSelection(product, selectedOptionIds, { skuReservedMap }),
    [product, selectedOptionIds, skuReservedMap]
  );

  const skuRemainingStock = useMemo(() => {
    if (!matchedSku) return Infinity;
    return getSkuRemainingStock(matchedSku, skuReservedMap?.get(matchedSku.id) || 0);
  }, [matchedSku, skuReservedMap]);

  const maxSelectableQuantity = useMemo(() => {
    let limit =
      product.manageStock && typeof product.stockQuantity === 'number'
        ? Math.max(0, Number(product.stockQuantity))
        : Infinity;
    if (matchedSku) {
      limit = Math.min(limit, skuRemainingStock);
    }
    for (const mod of modifierGroups) {
      const chosen = selectedByVariant[mod.id] || [];
      for (const opt of mod.options || []) {
        if (chosen.includes(opt.id)) {
          limit = Math.min(limit, getOptionRemaining(opt, optionReservedMap));
        }
      }
    }
    return Math.max(0, limit);
  }, [product, matchedSku, skuRemainingStock, modifierGroups, selectedByVariant, optionReservedMap]);

  const toggleCombinableOption = (axis: ProductVariant, optId: string) => {
    setSelectedByVariant((prev) => {
      const curr = prev[axis.id] || [];
      const next = curr.includes(optId) ? [] : [optId];
      return { ...prev, [axis.id]: next };
    });
  };

  const toggleModifierOption = (mod: ProductVariant, optId: string) => {
    setSelectedByVariant((prev) => {
      const curr = prev[mod.id] || [];
      const selType = mod.selectionType || 'una';
      if (selType === 'una') {
        return { ...prev, [mod.id]: curr.includes(optId) ? [] : [optId] };
      }
      if (curr.includes(optId)) {
        return { ...prev, [mod.id]: curr.filter((id) => id !== optId) };
      }
      if (selType === 'definir' && mod.maxSelections && curr.length >= mod.maxSelections) {
        return prev;
      }
      return { ...prev, [mod.id]: [...curr, optId] };
    });
  };

  const canConfirm = validation.ok && maxSelectableQuantity > 0;

  return (
    <div className="space-y-3">
      {/* Resolved Summary Header */}
      <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center gap-2.5 min-w-0">
          {coverImage ? (
            <img
              src={coverImage}
              alt={product.name}
              className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
              <IoCubeOutline className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 truncate">{product.name}</div>
            <div className="text-[0.6875rem] text-slate-500 truncate">
              {selectedOptionLabels.length > 0
                ? selectedOptionLabels.join(' · ')
                : matrixActive
                  ? 'Elige una combinación'
                  : 'Sin opciones elegidas'}
            </div>
            {matchedSku?.sku && (
              <div className="text-[0.625rem] font-semibold text-slate-400 uppercase tracking-wide">
                SKU: {matchedSku.sku}
              </div>
            )}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-sm font-extrabold text-[#164e43] tabular-nums">
            {formatMoney(unitPrice, currency)}
          </div>
          {matchedSku && Number.isFinite(skuRemainingStock) && (
            <Badge
              variant={skuRemainingStock > 0 ? 'secondary' : 'destructive'}
              size="xs"
              className="mt-0.5 tabular-nums"
            >
              {skuRemainingStock > 0 ? `${skuRemainingStock} disp.` : 'Agotado'}
            </Badge>
          )}
        </div>
      </div>

      {/* Combinable Axes */}
      {combinableAxes.length > 0 && (
        <div className="space-y-2.5">
          {combinableAxes.map((axis) => {
            const chosenIds = selectedByVariant[axis.id] || [];
            const visibleOpts = (axis.options || []).filter((o) => o.visible !== false);
            return (
              <div key={axis.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800">{axis.title}</span>
                  <span className="text-[0.6875rem] text-slate-500">Obligatorio · 1 opción</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {visibleOpts.map((opt) => {
                    const active = chosenIds.includes(opt.id);
                    const reachable = isCombinableOptionReachable(
                      product,
                      axis.id,
                      opt.id,
                      selectedByVariant,
                      skuReservedMap
                    );
                    const optImg = resolveVariantOptionCoverImage(opt);
                    return (
                      <Button
                        key={opt.id}
                        type="button"
                        variant="outline"
                        size="xs"
                        disabled={!active && !reachable}
                        onClick={() => toggleCombinableOption(axis, opt.id)}
                        title={
                          !active && !reachable
                            ? 'Combinación no disponible o sin stock'
                            : opt.name
                        }
                        className={`h-9 sm:h-7 px-2.5 rounded-xl text-xs font-semibold gap-1.5 ${
                          active
                            ? 'bg-[#ecfdf5] border-[#164e43] text-[#164e43] hover:bg-[#ecfdf5] hover:text-[#164e43]'
                            : !reachable
                              ? 'bg-slate-50 border-slate-200 text-slate-400 line-through opacity-55'
                              : 'bg-white border-slate-200 hover:border-[#164e43] text-slate-800'
                        }`}
                      >
                        {optImg && (
                          <img
                            src={optImg}
                            alt={opt.name}
                            className="w-4 h-4 rounded object-cover border border-slate-200 shrink-0"
                          />
                        )}
                        <span>{opt.name}</span>
                      </Button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Free Modifier Groups */}
      {modifierGroups.length > 0 && (
        <div className="space-y-2.5">
          {modifierGroups.map((mod) => {
            const chosenIds = selectedByVariant[mod.id] || [];
            const visibleOpts = (mod.options || []).filter((o) => o.visible !== false);
            const hint =
              mod.selectionType === 'una'
                ? mod.isRequired
                  ? 'Obligatorio · 1 opción'
                  : 'Opcional · 1 opción'
                : mod.selectionType === 'definir'
                  ? `Mín ${mod.minSelections || 0} / Máx ${mod.maxSelections || '∞'}`
                  : mod.isRequired
                    ? 'Obligatorio · Múltiple'
                    : 'Opcional · Múltiple';

            return (
              <div key={mod.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800">{mod.title}</span>
                  <span className="text-[0.6875rem] text-slate-500">{hint}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {visibleOpts.map((opt) => {
                    const active = chosenIds.includes(opt.id);
                    const rem = getOptionRemaining(opt, optionReservedMap);
                    const exhausted = isOptionStockTracked(opt) && rem <= 0;
                    const optImg = resolveVariantOptionCoverImage(opt);

                    return (
                      <Button
                        key={opt.id}
                        type="button"
                        variant="outline"
                        size="xs"
                        disabled={!active && exhausted}
                        onClick={() => toggleModifierOption(mod, opt.id)}
                        className={`h-9 sm:h-7 px-2.5 rounded-xl text-xs font-semibold gap-1.5 tabular-nums ${
                          active
                            ? 'bg-[#ecfdf5] border-[#164e43] text-[#164e43] hover:bg-[#ecfdf5] hover:text-[#164e43]'
                            : exhausted
                              ? 'bg-slate-50 border-slate-200 text-slate-400 opacity-55'
                              : 'bg-white border-slate-200 hover:border-[#164e43] text-slate-800'
                        }`}
                      >
                        {optImg && (
                          <img
                            src={optImg}
                            alt={opt.name}
                            className="w-4 h-4 rounded object-cover border border-slate-200 shrink-0"
                          />
                        )}
                        <span>
                          {opt.name}
                          {Number(opt.price || 0) > 0 ? ` · ${formatMoney(opt.price, currency)}` : ''}
                        </span>
                        {isOptionStockTracked(opt) && (
                          <span className="text-[0.625rem] opacity-75">
                            {rem <= 0 ? '· Agotado' : `· ${rem}`}
                          </span>
                        )}
                      </Button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Optional Quantity Stepper */}
      {showQuantityStepper && (
        <div className="flex items-center justify-between pt-1">
          <span className="text-xs font-semibold text-slate-700">Cantidad</span>
          <div className="inline-flex items-center border border-slate-200 bg-white rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              disabled={quantity <= 1}
              className="w-8 h-8 flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer font-bold"
            >
              −
            </button>
            <span className="w-8 text-center text-xs font-bold tabular-nums">{quantity}</span>
            <button
              type="button"
              onClick={() =>
                setQuantity((q) =>
                  Number.isFinite(maxSelectableQuantity)
                    ? Math.min(Math.max(1, maxSelectableQuantity), q + 1)
                    : q + 1
                )
              }
              disabled={Number.isFinite(maxSelectableQuantity) && quantity >= maxSelectableQuantity}
              className="w-8 h-8 flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer font-bold"
            >
              +
            </button>
          </div>
        </div>
      )}

      {!validation.ok && validation.error && (
        <p className="text-[0.6875rem] font-medium text-amber-700 bg-amber-50 border border-amber-200/80 rounded-lg px-2.5 py-1.5">
          {validation.error}
        </p>
      )}

      <div className="flex items-center justify-end gap-2 pt-1">
        {onCancel && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onCancel}
            className="h-9 sm:h-7 px-3 text-xs font-semibold text-slate-500"
          >
            {cancelLabel}
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          disabled={!canConfirm}
          onClick={() =>
            onConfirm({
              optionIds: selectedOptionIds,
              optionLabels: selectedOptionLabels,
              matchedSku: (matchedSku as ProductSku | null) || null,
              unitPrice,
              coverImage,
              quantity: Math.max(1, quantity),
            })
          }
          className="h-9 sm:h-8 px-4 rounded-xl text-xs font-bold tabular-nums"
        >
          {confirmLabel} · {formatMoney(unitPrice * (showQuantityStepper ? quantity : 1), currency)}
        </Button>
      </div>
    </div>
  );
};
