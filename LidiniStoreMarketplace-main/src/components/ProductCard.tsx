import React from 'react';
import { Plus, Tag, Check } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Product } from '../types/store';
import {
  formatMoney,
  isProductOutOfStock,
  isProductConsultation,
  isProductPromotional,
  isProductUnavailable,
  getDiscountPercentage,
  getWholesaleMinQuantity,
  getSortedWholesaleTiers,
  stripDescriptionLinks,
  getProductPrimaryImage,
} from '../utils/formatters';
import { useTheme } from '../context/ThemeContext';
import { useCart } from '../context/CartContext';
import { ProductBadge } from './ProductBadge';

interface ProductCardProps {
  product: Product;
  layoutBlock: 'horizontal' | 'vertical';
  hideDecimals: boolean;
  currencySymbol?: string;
  storeSlug?: string;
  isWholesaleEnabled?: boolean;
  onOpenProductModal: (product: Product) => void;
}

export const ProductCard: React.FC<ProductCardProps> = React.memo(({
  product,
  layoutBlock,
  hideDecimals,
  currencySymbol = 'S/',
  isWholesaleEnabled = true,
  onOpenProductModal,
}) => {
  const { primaryColor } = useTheme();
  const { addItem, items } = useCart();

  const hasVariants = product.variants && product.variants.length > 0;
  const isAvailable = !isProductUnavailable(product);
  const stockQty = product.stockQuantity ?? 0;
  const isOutOfStock = isProductOutOfStock(product);
  const isConsultation = isProductConsultation(product.productType);
  const isLowStock =
    !isOutOfStock &&
    !isConsultation &&
    isAvailable &&
    product.manageStock !== false &&
    product.stockQuantity !== null &&
    product.stockQuantity !== undefined &&
    stockQty > 0 &&
    stockQty <= 5;

  const currentPrice = typeof product.price === 'string' ? parseFloat(product.price) : product.price || 0;
  const prevPrice = product.previousPrice
    ? typeof product.previousPrice === 'string'
      ? parseFloat(product.previousPrice)
      : product.previousPrice
    : null;
  const isPromo = isProductPromotional(product);
  const discountPct =
    isPromo && prevPrice && prevPrice > currentPrice ? getDiscountPercentage(currentPrice, prevPrice) : null;

  const cardBadges = React.useMemo(() => {
    const list = [...(product.badges || [])];
    if (isConsultation && !list.some((b) => b.toLowerCase().includes('consultar'))) {
      list.unshift('A consultar');
    } else if (
      !isAvailable &&
      !list.some((b) => b.toLowerCase().includes('disponible') || b.toLowerCase().includes('agotado'))
    ) {
      list.unshift('No disponible');
    } else if (isOutOfStock && !list.some((b) => b.toLowerCase().includes('stock'))) {
      list.unshift('Sin stock');
    }
    if (discountPct && !list.some((b) => b.includes('%'))) {
      list.unshift(`-${discountPct}%`);
    } else if (
      isPromo &&
      !list.some((b) => b.toLowerCase().includes('oferta') || b.toLowerCase().includes('promo'))
    ) {
      list.unshift('Oferta');
    }
    return list;
  }, [product.badges, isAvailable, isOutOfStock, isConsultation, discountPct, isPromo]);

  const quantityInCart = items
    .filter((item) => item.productId === product.id)
    .reduce((sum, item) => sum + item.quantity, 0);

  const cleanDescription = React.useMemo(
    () => stripDescriptionLinks(product.description),
    [product.description]
  );

  const primaryImage = getProductPrimaryImage(product);
  const wholesaleMinQty = getWholesaleMinQuantity(product, isWholesaleEnabled);
  const wholesaleTiers = React.useMemo(
    () => getSortedWholesaleTiers(product, isWholesaleEnabled),
    [product, isWholesaleEnabled]
  );
  const lowestWholesaleTier = wholesaleTiers.length > 0 ? wholesaleTiers[wholesaleTiers.length - 1] : null;
  const firstWholesaleTier = wholesaleTiers[0] || null;
  const wholesaleHint =
    !isConsultation && isAvailable && !isOutOfStock
      ? lowestWholesaleTier
        ? `Mayorista desde ${formatMoney(lowestWholesaleTier.unitPrice, hideDecimals, currencySymbol)} (${(firstWholesaleTier || lowestWholesaleTier).minQuantity}+ u.)`
        : wholesaleMinQty > 1
        ? `Mín. ${wholesaleMinQty} u.`
        : null
      : null;

  const handleQuickAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isAvailable || isOutOfStock) return;

    if (hasVariants) {
      onOpenProductModal(product);
    } else {
      addItem(product, wholesaleMinQty, []);
    }
  };

  if (layoutBlock === 'horizontal') {
    return (
      <Card
        onClick={() => onOpenProductModal(product)}
        className={`group relative rounded-2xl p-3.5 sm:p-4 gap-0 shadow-sm hover:shadow-md transition-all cursor-pointer flex flex-col justify-between ring-0 ${
          isPromo
            ? 'bg-gradient-to-r from-amber-50/95 via-orange-50/45 to-amber-100/30 dark:from-amber-950/40 dark:via-orange-950/25 dark:to-[#242424] border-2 border-amber-400 dark:border-amber-500 ring-2 ring-amber-300/40 dark:ring-amber-500/20 shadow-amber-500/10 hover:border-amber-500'
            : 'bg-white dark:bg-[#242424] border border-slate-200/80 dark:border-neutral-700/70 hover:border-slate-300 dark:hover:border-neutral-600'
        }`}
      >
        <div className="flex gap-3.5 sm:gap-4 items-start">
          {/* Content Left */}
          <div className="flex-1 min-w-0">
            {cardBadges && cardBadges.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
                {cardBadges.map((badge, idx) => (
                  <ProductBadge key={idx} badge={badge} size="xs" />
                ))}
              </div>
            )}

            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors line-clamp-2">
              {product.name}
            </h3>

            {cleanDescription && (
              <p className="text-xs text-slate-500 dark:text-neutral-400 mt-1 line-clamp-2 leading-relaxed">
                {cleanDescription}
              </p>
            )}
          </div>

          {/* Image Right */}
          <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden bg-slate-100 dark:bg-[#2b2b2b] shrink-0 border border-slate-100 dark:border-neutral-700/70">
            {primaryImage ? (
              <img
                src={primaryImage}
                alt={product.name}
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = 'none';
                }}
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-2 text-slate-400 dark:text-neutral-400 bg-slate-50 dark:bg-[#2b2b2b]">
                <Tag className="w-6 h-6 stroke-1 mb-1 text-slate-400 dark:text-neutral-500" />
                <span className="text-[12px] text-center font-medium line-clamp-1">
                  {product.name}
                </span>
              </div>
            )}

            {quantityInCart > 0 && (
              <Badge
                style={{ backgroundColor: primaryColor }}
                className="absolute top-1.5 right-1.5 size-5 p-0 rounded-full text-white text-[12px] font-bold flex items-center justify-center shadow-md ring-2 ring-white dark:ring-[#242424] border-0 tabular-nums"
              >
                {quantityInCart}
              </Badge>
            )}
          </div>
        </div>

        {/* Bottom Price & Add Action Row */}
        <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-100 dark:border-neutral-700/70">
          <div>
            <div className="flex items-baseline gap-2">
              {isConsultation ? (
                <span className="text-sm sm:text-base font-extrabold text-sky-600 dark:text-sky-400">
                  A consultar
                </span>
              ) : (
                <>
                  <span className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {formatMoney(currentPrice, hideDecimals, currencySymbol)}
                  </span>
                  {prevPrice && prevPrice > currentPrice && (
                    <span className="text-xs text-slate-400 line-through tabular-nums">
                      {formatMoney(prevPrice, hideDecimals, currencySymbol)}
                    </span>
                  )}
                </>
              )}
            </div>
            {wholesaleHint && (
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5 leading-snug">
                {wholesaleHint}
              </p>
            )}
            {isLowStock && (
              <p className="text-[12px] sm:text-[13px] font-medium text-orange-700 dark:text-amber-400 mt-0.5 leading-snug">
                {stockQty === 1 ? 'Última 1 disponible' : `Últimas ${stockQty} disponibles`}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {isConsultation ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenProductModal(product);
                }}
                className="px-3 py-1.5 h-auto text-xs font-bold rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800 hover:bg-sky-100"
              >
                Consultar
              </Button>
            ) : isOutOfStock ? (
              <Badge variant="secondary" className="px-3 py-1.5 h-auto text-xs font-bold rounded-xl bg-slate-100 dark:bg-neutral-700/60 text-slate-400 dark:text-neutral-400 cursor-not-allowed select-none">
                Sin stock
              </Badge>
            ) : !isAvailable ? (
              <Badge variant="secondary" className="px-3 py-1.5 h-auto text-xs font-semibold rounded-xl bg-slate-100 dark:bg-neutral-700/60 text-slate-400 dark:text-neutral-400 cursor-not-allowed">
                No disponible
              </Badge>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={handleQuickAdd}
                style={{ backgroundColor: primaryColor }}
                className="h-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white shadow-sm hover:opacity-95 active:scale-95 transition-all border-0"
              >
                {hasVariants ? (
                  <span>Opciones</span>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Agregar</span>
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card
      onClick={() => onOpenProductModal(product)}
      className={`group relative rounded-2xl overflow-hidden py-0 gap-0 shadow-sm hover:shadow-md transition-all cursor-pointer flex flex-col justify-between ring-0 ${
        isPromo
          ? 'bg-gradient-to-b from-amber-50/95 via-orange-50/45 to-amber-100/30 dark:from-amber-950/40 dark:via-orange-950/25 dark:to-[#242424] border-2 border-amber-400 dark:border-amber-500 ring-2 ring-amber-300/40 dark:ring-amber-500/20 shadow-amber-500/10 hover:border-amber-500'
          : 'bg-white dark:bg-[#242424] border border-slate-200/80 dark:border-neutral-700/70 hover:border-slate-300 dark:hover:border-neutral-600'
      }`}
    >
      {/* Top Image */}
      <div className="relative aspect-square w-full overflow-hidden bg-slate-100 dark:bg-[#2b2b2b]">
        {primaryImage ? (
          <img
            src={primaryImage}
            alt={product.name}
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
            onError={(e) => {
              (e.target as HTMLElement).style.display = 'none';
            }}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-3 text-slate-400 dark:text-neutral-400 bg-slate-50 dark:bg-[#2b2b2b]">
            <Tag className="w-8 h-8 stroke-1 mb-1 text-slate-400 dark:text-neutral-500" />
            <span className="text-xs text-center font-medium line-clamp-2 px-2">
              {product.name}
            </span>
          </div>
        )}

        {cardBadges && cardBadges.length > 0 && (
          <div className="absolute top-2 left-2 flex flex-col gap-1 items-start max-w-[80%] pointer-events-none z-10">
            {cardBadges.map((badge, idx) => (
              <ProductBadge key={idx} badge={badge} size="xs" />
            ))}
          </div>
        )}

        {quantityInCart > 0 && (
          <Badge
            style={{ backgroundColor: primaryColor }}
            className="absolute top-2 right-2 px-2 py-0.5 h-auto rounded-full text-white text-[13px] font-bold shadow-md flex items-center gap-1 border-0 tabular-nums"
          >
            <Check className="w-3 h-3" />
            <span>{quantityInCart}</span>
          </Badge>
        )}
      </div>

      {/* Body Info */}
      <div className="p-3.5 flex flex-col flex-1 justify-between">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
            {product.name}
          </h3>

          {cleanDescription && (
            <p className="text-xs text-slate-500 dark:text-neutral-400 mt-1 line-clamp-2">
              {cleanDescription}
            </p>
          )}
        </div>

        {/* Bottom Price & Button */}
        <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-100 dark:border-neutral-700/70">
          <div>
            {isConsultation ? (
              <span className="text-xs sm:text-sm font-extrabold text-sky-600 dark:text-sky-400">
                A consultar
              </span>
            ) : (
              <>
                <div className="text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {formatMoney(currentPrice, hideDecimals, currencySymbol)}
                </div>
                {prevPrice && prevPrice > currentPrice && (
                  <div className="text-[13px] text-slate-400 dark:text-neutral-500 line-through tabular-nums">
                    {formatMoney(prevPrice, hideDecimals, currencySymbol)}
                  </div>
                )}
              </>
            )}
            {wholesaleHint && (
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5 leading-snug">
                {wholesaleHint}
              </p>
            )}
            {isLowStock && (
              <p className="text-[12px] sm:text-[13px] font-medium text-orange-700 dark:text-amber-400 mt-0.5 leading-snug">
                {stockQty === 1 ? 'Última 1 disponible' : `Últimas ${stockQty} disponibles`}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1">
            {isConsultation ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenProductModal(product);
                }}
                className="px-2.5 py-1 h-auto text-xs font-bold rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800 hover:bg-sky-100"
              >
                Consultar
              </Button>
            ) : isOutOfStock ? (
              <Badge variant="secondary" className="px-2.5 py-1 h-auto text-xs font-bold rounded-lg bg-slate-100 dark:bg-neutral-700 text-slate-400 dark:text-neutral-400 cursor-not-allowed select-none">
                Sin stock
              </Badge>
            ) : !isAvailable ? (
              <Badge variant="secondary" className="px-2.5 py-1 h-auto text-xs font-semibold rounded-lg bg-slate-100 dark:bg-neutral-700 text-slate-400 dark:text-neutral-400 cursor-not-allowed">
                No disponible
              </Badge>
            ) : (
              <Button
                type="button"
                size="icon"
                onClick={handleQuickAdd}
                style={{ backgroundColor: primaryColor }}
                className="p-2 rounded-xl text-white shadow-sm hover:opacity-95 active:scale-95 transition-all border-0"
                title={hasVariants ? 'Elegir opciones' : 'Agregar al carrito'}
                aria-label={hasVariants ? 'Elegir opciones' : 'Agregar al carrito'}
              >
                <Plus className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
});


