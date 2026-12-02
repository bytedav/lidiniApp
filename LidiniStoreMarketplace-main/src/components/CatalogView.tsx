import React, { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react';
import Fuse from 'fuse.js';
import { useVirtualizer, useWindowVirtualizer } from '@tanstack/react-virtual';
import { ChevronDown, ChevronLeft, ChevronRight, Tag } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Store, Product, Category } from '../types/store';
import {
  formatMoney,
  getCurrencyInfo,
  isProductHidden,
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
import { ProductBadge } from './ProductBadge';

function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function computeProductCardMetrics(product: Product, isWholesaleEnabled: boolean = true) {
  const price =
    typeof product.price === 'string' ? parseFloat(product.price) : product.price || 0;
  const prevPrice = product.previousPrice
    ? typeof product.previousPrice === 'string'
      ? parseFloat(product.previousPrice)
      : product.previousPrice
    : null;
  const isOutOfStock = isProductOutOfStock(product);
  const isUnavailable = isProductUnavailable(product);
  const isConsultation = isProductConsultation(product.productType);
  const isPromo = isProductPromotional(product);
  const stockQty = product.stockQuantity ?? 0;
  const isLowStock =
    !isOutOfStock &&
    !isConsultation &&
    !isUnavailable &&
    product.manageStock !== false &&
    product.stockQuantity !== null &&
    product.stockQuantity !== undefined &&
    stockQty > 0 &&
    stockQty <= 5;
  const discountPct =
    isPromo && prevPrice && prevPrice > price ? getDiscountPercentage(price, prevPrice) : null;

  const displayBadges = [...(product.badges || [])];
  if (isConsultation && !displayBadges.some((b) => b.toLowerCase().includes('consultar'))) {
    displayBadges.unshift('A consultar');
  } else if (
    isUnavailable &&
    !displayBadges.some(
      (b) => b.toLowerCase().includes('disponible') || b.toLowerCase().includes('agotado')
    )
  ) {
    displayBadges.unshift('No disponible');
  } else if (
    isOutOfStock &&
    !displayBadges.some(
      (b) => b.toLowerCase().includes('stock') || b.toLowerCase().includes('agotado')
    )
  ) {
    displayBadges.unshift('Sin stock');
  }
  if (discountPct && !displayBadges.some((b) => b.includes('%'))) {
    displayBadges.unshift(`-${discountPct}%`);
  } else if (
    isPromo &&
    !displayBadges.some((b) => b.toLowerCase().includes('oferta') || b.toLowerCase().includes('promo'))
  ) {
    displayBadges.unshift('Oferta');
  }

  const wholesaleMinQty = getWholesaleMinQuantity(product, isWholesaleEnabled);
  const wholesaleTiers = getSortedWholesaleTiers(product, isWholesaleEnabled);
  const lowestWholesaleTier =
    wholesaleTiers.length > 0 ? wholesaleTiers[wholesaleTiers.length - 1] : null;
  const firstWholesaleTier = wholesaleTiers[0] || null;

  return {
    displayBadges,
    price,
    prevPrice,
    isOutOfStock,
    isUnavailable,
    isConsultation,
    isPromo,
    isLowStock,
    stockQty,
    wholesaleMinQty,
    lowestWholesaleTier,
    firstWholesaleTier,
  };
}

interface ProductCardSharedProps {
  product: Product;
  primaryColor: string;
  hideDecimals: boolean;
  currencySymbol: string;
  showBadges: boolean;
  showPreviousPrice: boolean;
  showStockWarning: boolean;
  showShortDescription?: boolean;
  isWholesaleEnabled: boolean;
  onOpenProductModal: (product: Product) => void;
}

const VerticalProductCard: React.FC<ProductCardSharedProps> = React.memo(
  ({
    product,
    primaryColor,
    hideDecimals,
    currencySymbol,
    showBadges,
    showPreviousPrice,
    showStockWarning,
    isWholesaleEnabled,
    onOpenProductModal,
  }) => {
    const img = getProductPrimaryImage(product);
    const {
      displayBadges,
      price,
      prevPrice,
      isOutOfStock,
      isUnavailable,
      isConsultation,
      isPromo,
      isLowStock,
      stockQty,
      wholesaleMinQty,
      lowestWholesaleTier,
      firstWholesaleTier,
    } = useMemo(() => computeProductCardMetrics(product, isWholesaleEnabled), [product, isWholesaleEnabled]);

    return (
      <Card
        onClick={() => onOpenProductModal(product)}
        className={`rounded-xl overflow-hidden py-0 gap-0 active:scale-[0.985] transition-all duration-200 cursor-pointer flex flex-col justify-between group ring-0 ${
          isPromo
            ? 'bg-gradient-to-b from-amber-50/95 via-orange-50/45 to-amber-100/30 dark:from-amber-950/40 dark:via-orange-950/25 dark:to-[#242424] border-2 border-amber-400 dark:border-amber-500 ring-2 ring-amber-300/40 dark:ring-amber-500/20 shadow-md shadow-amber-500/10 hover:border-amber-500 dark:hover:border-amber-400'
            : 'bg-white dark:bg-[#242424] sm:bg-slate-50 sm:dark:bg-[#1e1e1e] border border-slate-200 dark:border-neutral-700/70 hover:border-slate-300 dark:hover:border-neutral-600'
        }`}
      >
        <div className="aspect-square w-full bg-slate-200 dark:bg-[#2b2b2b] overflow-hidden relative">
          {showBadges && displayBadges.length > 0 && (
            <div className="absolute top-2 left-2 z-10 flex flex-col gap-1 pointer-events-none max-w-[85%]">
              {displayBadges.map((badge, bIdx) => (
                <ProductBadge key={bIdx} badge={badge} size="xs" />
              ))}
            </div>
          )}
          {img ? (
            <img
              key={img}
              src={img}
              alt={product.name}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover transition-transform duration-300 hover:scale-105"
              onLoad={(e) => {
                (e.currentTarget as HTMLElement).style.display = '';
              }}
              onError={(e) => {
                (e.currentTarget as HTMLElement).style.display = 'none';
              }}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-slate-400 dark:text-neutral-500">
              <Tag className="w-6 h-6 stroke-1" />
            </div>
          )}
        </div>
        <div className="p-2.5">
          <h4 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
            {product.name}
          </h4>
          <div className="mt-1">
            {isConsultation ? (
              <span className="font-bold text-xs sm:text-sm text-sky-600 dark:text-sky-400">
                A consultar
              </span>
            ) : isUnavailable ? (
              <span className="font-bold text-[13px] text-slate-400 dark:text-neutral-500">
                No disponible
              </span>
            ) : isOutOfStock ? (
              <div className="flex items-center gap-1">
                <span className="font-bold text-[13px] text-rose-500">Sin stock</span>
              </div>
            ) : (
              <div className="flex items-baseline gap-1.5">
                <p
                  className="font-bold text-xs sm:text-sm tabular-nums"
                  style={{ color: primaryColor }}
                >
                  {formatMoney(price, hideDecimals, currencySymbol)}
                </p>
                {showPreviousPrice && prevPrice && prevPrice > price && (
                  <span className="text-[12px] text-slate-400 dark:text-neutral-500 line-through tabular-nums">
                    {formatMoney(prevPrice, hideDecimals, currencySymbol)}
                  </span>
                )}
              </div>
            )}
          </div>
          {!isConsultation && !isUnavailable && !isOutOfStock && (lowestWholesaleTier || wholesaleMinQty > 1) && (
            <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5 leading-snug truncate">
              {lowestWholesaleTier
                ? `Mayorista desde ${formatMoney(lowestWholesaleTier.unitPrice, hideDecimals, currencySymbol)} (${(firstWholesaleTier || lowestWholesaleTier).minQuantity}+ u.)`
                : `Mín. ${wholesaleMinQty} u.`}
            </p>
          )}
          {showStockWarning && isLowStock && (
            <p className="text-[12px] sm:text-[13px] font-medium text-orange-700 dark:text-amber-400 mt-0.5 leading-snug">
              {stockQty === 1 ? 'Última 1 disponible' : `Últimas ${stockQty} disponibles`}
            </p>
          )}
        </div>
      </Card>
    );
  }
);

const HorizontalProductCard: React.FC<ProductCardSharedProps> = React.memo(
  ({
    product,
    primaryColor,
    hideDecimals,
    currencySymbol,
    showBadges,
    showPreviousPrice,
    showStockWarning,
    showShortDescription = true,
    isWholesaleEnabled,
    onOpenProductModal,
  }) => {
    const img = getProductPrimaryImage(product);
    const {
      displayBadges,
      price,
      prevPrice,
      isOutOfStock,
      isUnavailable,
      isConsultation,
      isPromo,
      isLowStock,
      stockQty,
      wholesaleMinQty,
      lowestWholesaleTier,
      firstWholesaleTier,
    } = useMemo(() => computeProductCardMetrics(product, isWholesaleEnabled), [product, isWholesaleEnabled]);

    const cleanDescription = useMemo(
      () => stripDescriptionLinks(product.description),
      [product.description]
    );

    const visibleBadges = useMemo(() => {
      if (!showBadges) return [];
      return displayBadges.filter((b) => {
        const normalized = b.trim().toLowerCase();
        return normalized !== 'no disponible' && normalized !== 'a consultar';
      });
    }, [showBadges, displayBadges]);

    return (
      <Card
        onClick={() => onOpenProductModal(product)}
        className={`mx-3 sm:mx-0 p-3 gap-3 rounded-xl active:scale-[0.99] transition-all duration-200 cursor-pointer flex-row items-center justify-between group ring-0 ${
          isPromo
            ? 'bg-gradient-to-r from-amber-50/95 via-orange-50/45 to-amber-100/30 dark:from-amber-950/40 dark:via-orange-950/25 dark:to-[#242424] border-2 border-amber-400 dark:border-amber-500 ring-2 ring-amber-300/40 dark:ring-amber-500/20 shadow-md shadow-amber-500/10 hover:border-amber-500 dark:hover:border-amber-400'
            : 'bg-white dark:bg-[#242424] sm:bg-slate-50 sm:dark:bg-[#1e1e1e] border border-slate-200 dark:border-neutral-700/70 hover:border-slate-300 dark:hover:border-neutral-600'
        }`}
      >
        {/* Left: Name, Description & Price */}
        <div className="min-w-0 flex-1">
          {visibleBadges.length > 0 && (
            <div className="flex flex-wrap gap-1 mb-1.5">
              {visibleBadges.map((badge, bIdx) => (
                <ProductBadge key={bIdx} badge={badge} size="xs" />
              ))}
            </div>
          )}
          <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wide truncate">
            {product.name}
          </h4>
          {showShortDescription && cleanDescription && (
            <p className="text-[13px] text-slate-500 dark:text-neutral-400 mt-0.5 line-clamp-1 leading-snug">
              {cleanDescription}
            </p>
          )}
          <div className="mt-2">
            {isConsultation ? (
              <span className="font-extrabold text-sm sm:text-base text-sky-600 dark:text-sky-400">
                A consultar
              </span>
            ) : isUnavailable ? (
              <span className="font-bold text-xs text-slate-400 dark:text-neutral-500">
                No disponible
              </span>
            ) : isOutOfStock ? (
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-xs text-rose-500">Sin stock</span>
                <span className="text-xs text-slate-400 dark:text-neutral-500 line-through tabular-nums">
                  {formatMoney(price, hideDecimals, currencySymbol)}
                </span>
              </div>
            ) : (
              <div className="flex items-baseline gap-2">
                <p
                  className="font-extrabold text-sm sm:text-base tabular-nums"
                  style={{ color: primaryColor }}
                >
                  {formatMoney(price, hideDecimals, currencySymbol)}
                </p>
                {showPreviousPrice && prevPrice && prevPrice > price && (
                  <span className="text-xs text-slate-400 dark:text-neutral-500 line-through tabular-nums">
                    {formatMoney(prevPrice, hideDecimals, currencySymbol)}
                  </span>
                )}
              </div>
            )}
          </div>
          {!isConsultation && !isUnavailable && !isOutOfStock && (lowestWholesaleTier || wholesaleMinQty > 1) && (
            <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5 leading-snug truncate">
              {lowestWholesaleTier
                ? `Mayorista desde ${formatMoney(lowestWholesaleTier.unitPrice, hideDecimals, currencySymbol)} (${(firstWholesaleTier || lowestWholesaleTier).minQuantity}+ u.)`
                : `Mín. ${wholesaleMinQty} u.`}
            </p>
          )}
          {showStockWarning && isLowStock && (
            <p className="text-[12px] sm:text-[13px] font-medium text-orange-700 dark:text-amber-400 mt-0.5 leading-snug">
              {stockQty === 1 ? 'Última 1 disponible' : `Últimas ${stockQty} disponibles`}
            </p>
          )}
        </div>

        {/* Right: Square Thumbnail */}
        <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-lg overflow-hidden bg-slate-200 dark:bg-[#2b2b2b] shrink-0 border border-slate-200 dark:border-neutral-700/70">
          {img ? (
            <img
              key={img}
              src={img}
              alt={product.name}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover"
              onLoad={(e) => {
                (e.currentTarget as HTMLElement).style.display = '';
              }}
              onError={(e) => {
                (e.currentTarget as HTMLElement).style.display = 'none';
              }}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-slate-400 dark:text-neutral-500">
              <Tag className="w-6 h-6 stroke-1" />
            </div>
          )}
        </div>
      </Card>
    );
  }
);

const FeaturedProductCard: React.FC<ProductCardSharedProps> = React.memo(
  ({
    product,
    primaryColor,
    hideDecimals,
    currencySymbol,
    showBadges,
    showPreviousPrice,
    showStockWarning,
    showShortDescription = true,
    isWholesaleEnabled,
    onOpenProductModal,
  }) => {
    const img = getProductPrimaryImage(product);
    const {
      displayBadges,
      price,
      prevPrice,
      isOutOfStock,
      isUnavailable,
      isConsultation,
      isPromo,
      isLowStock,
      stockQty,
      wholesaleMinQty,
      lowestWholesaleTier,
      firstWholesaleTier,
    } = useMemo(() => computeProductCardMetrics(product, isWholesaleEnabled), [product, isWholesaleEnabled]);

    const cleanDescription = useMemo(
      () => stripDescriptionLinks(product.description),
      [product.description]
    );

    return (
      <Card
        onClick={() => onOpenProductModal(product)}
        className={`w-full rounded-2xl overflow-hidden py-0 gap-0 shadow-xs hover:shadow-md active:scale-[0.985] transition-all duration-200 cursor-pointer flex flex-col justify-between group ring-0 ${
          isPromo
            ? 'bg-gradient-to-b from-amber-50/95 via-orange-50/40 to-amber-100/30 dark:from-amber-950/40 dark:via-orange-950/25 dark:to-[#242424] border-2 border-amber-400 dark:border-amber-500 ring-2 ring-amber-300/40 dark:ring-amber-500/20 shadow-md shadow-amber-500/10 hover:border-amber-500'
            : 'bg-white dark:bg-[#242424] border border-slate-200 dark:border-neutral-700/70 hover:border-slate-300 dark:hover:border-neutral-600'
        }`}
      >
        {/* Product Image */}
        <div className="p-2.5 pb-0">
          <div className="aspect-square w-full rounded-xl bg-slate-100 dark:bg-[#2b2b2b] overflow-hidden relative">
            {/* Product Badges */}
            {showBadges && displayBadges.length > 0 && (
              <div className="absolute top-2 left-2 z-10 flex flex-wrap gap-1 pointer-events-none max-w-[85%]">
                {displayBadges.map((badgeText, bIdx) => (
                  <ProductBadge key={bIdx} badge={badgeText} size="xs" />
                ))}
              </div>
            )}

            {img ? (
              <img
                key={img}
                src={img}
                alt={product.name}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105 pointer-events-none"
                onLoad={(e) => {
                  (e.currentTarget as HTMLElement).style.display = '';
                }}
                onError={(e) => {
                  (e.currentTarget as HTMLElement).style.display = 'none';
                }}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-slate-400 dark:text-neutral-500">
                <Tag className="w-8 h-8 stroke-1" />
              </div>
            )}
          </div>
        </div>

        {/* Product Title & Price */}
        <div className="p-3 pt-2.5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
            {product.name}
          </h3>
          {showShortDescription && cleanDescription && (
            <p className="text-[13px] text-slate-500 dark:text-neutral-400 mt-0.5 line-clamp-1 leading-snug">
              {cleanDescription}
            </p>
          )}
          <div className="mt-2 flex items-baseline justify-between">
            {isConsultation ? (
              <span className="font-extrabold text-sm sm:text-base text-sky-600 dark:text-sky-400">
                A consultar
              </span>
            ) : isUnavailable ? (
              <span className="font-bold text-xs text-slate-400 dark:text-neutral-500">
                No disponible
              </span>
            ) : isOutOfStock ? (
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-xs text-rose-500">Sin stock</span>
                <span className="text-xs text-slate-400 dark:text-neutral-500 line-through tabular-nums">
                  {formatMoney(price, hideDecimals, currencySymbol)}
                </span>
              </div>
            ) : (
              <div className="flex items-baseline gap-2">
                <p
                  className="font-extrabold text-sm sm:text-base tabular-nums"
                  style={{ color: primaryColor }}
                >
                  {formatMoney(price, hideDecimals, currencySymbol)}
                </p>
                {showPreviousPrice && prevPrice && prevPrice > price && (
                  <span className="text-xs text-slate-400 dark:text-neutral-500 line-through tabular-nums">
                    {formatMoney(prevPrice, hideDecimals, currencySymbol)}
                  </span>
                )}
              </div>
            )}
          </div>
          {!isConsultation && !isUnavailable && !isOutOfStock && (lowestWholesaleTier || wholesaleMinQty > 1) && (
            <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5 leading-snug truncate">
              {lowestWholesaleTier
                ? `Mayorista desde ${formatMoney(lowestWholesaleTier.unitPrice, hideDecimals, currencySymbol)} (${(firstWholesaleTier || lowestWholesaleTier).minQuantity}+ u.)`
                : `Mín. ${wholesaleMinQty} u.`}
            </p>
          )}
          {showStockWarning && isLowStock && (
            <p className="text-[12px] sm:text-[13px] font-medium text-orange-700 dark:text-amber-400 mt-0.5 leading-snug">
              {stockQty === 1 ? 'Última 1 disponible' : `Últimas ${stockQty} disponibles`}
            </p>
          )}
        </div>
      </Card>
    );
  }
);

interface ProductStripCarouselProps {
  title: string;
  badge?: {
    label: string;
    emoji: string;
    className?: string;
  };
  products: Product[];
  primaryColor: string;
  hideDecimals: boolean;
  currencySymbol: string;
  showBadges?: boolean;
  showPreviousPrice?: boolean;
  showStockWarning?: boolean;
  showShortDescription?: boolean;
  isWholesaleEnabled: boolean;
  onOpenProductModal: (product: Product) => void;
}

const ProductStripCarousel: React.FC<ProductStripCarouselProps> = React.memo(
  ({
    title,
    badge,
    products,
    primaryColor,
    hideDecimals,
    currencySymbol,
    showBadges = true,
    showPreviousPrice = true,
    showStockWarning = true,
    showShortDescription = true,
    isWholesaleEnabled,
    onOpenProductModal,
  }) => {
    const scrollRef = useRef<HTMLDivElement>(null);
    const [scrollProgress, setScrollProgress] = useState(0);
    const [thumbWidth, setThumbWidth] = useState(25);
    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(false);
    const [containerWidth, setContainerWidth] = useState<number>(() =>
      typeof window !== 'undefined' ? Math.min(1120, window.innerWidth - 32) : 960
    );
    const [viewportBucket, setViewportBucket] = useState<'mobile' | 'tablet' | 'desktop'>(() => {
      if (typeof window === 'undefined') return 'desktop';
      if (window.innerWidth >= 1024) return 'desktop';
      if (window.innerWidth >= 640) return 'tablet';
      return 'mobile';
    });
    const [measuredMaxHeight, setMeasuredMaxHeight] = useState<number>(0);

    const isDraggingStrip = useRef(false);
    const startXStrip = useRef(0);
    const scrollLeftStartStrip = useRef(0);
    const hasDragged = useRef(false);

    useEffect(() => {
      const el = scrollRef.current;
      if (!el) return;

      const updateDimensions = () => {
        const w = el.clientWidth;
        if (w > 0) setContainerWidth(w);
        const winW = window.innerWidth;
        const nextBucket: 'mobile' | 'tablet' | 'desktop' =
          winW >= 1024 ? 'desktop' : winW >= 640 ? 'tablet' : 'mobile';
        setViewportBucket((prev) => {
          if (prev !== nextBucket) setMeasuredMaxHeight(0);
          return nextBucket;
        });
      };

      updateDimensions();
      const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateDimensions) : null;
      ro?.observe(el);
      window.addEventListener('resize', updateDimensions);
      return () => {
        ro?.disconnect();
        window.removeEventListener('resize', updateDimensions);
      };
    }, []);

    const cols = viewportBucket === 'desktop' ? 4 : viewportBucket === 'tablet' ? 3 : 2;
    const gap = viewportBucket === 'mobile' ? 12 : 16;
    const cardWidth = Math.max(130, (containerWidth - gap * (cols - 1)) / cols);
    const estimatedCardHeight = Math.max(measuredMaxHeight, Math.round(cardWidth + 132));

    const colVirtualizer = useVirtualizer({
      horizontal: true,
      count: products.length,
      getScrollElement: () => scrollRef.current,
      estimateSize: () => cardWidth + gap,
      overscan: 3,
    });

    useEffect(() => {
      colVirtualizer.measure();
    }, [cardWidth, gap, colVirtualizer]);

    const handleCardMeasureRef = useCallback((node: HTMLDivElement | null) => {
      if (!node) return;
      const h = Math.ceil(node.getBoundingClientRect().height);
      if (h > 0) {
        setMeasuredMaxHeight((prev) => (h > prev ? h : prev));
      }
    }, []);

    const handleCarouselSelectProduct = useCallback(
      (prod: Product) => {
        if (hasDragged.current) return;
        onOpenProductModal(prod);
      },
      [onOpenProductModal]
    );

    const handleScroll = (direction: 'left' | 'right') => {
      if (scrollRef.current) {
        const { scrollLeft, clientWidth } = scrollRef.current;
        const scrollAmount = clientWidth * 0.8;
        scrollRef.current.scrollTo({
          left: direction === 'left' ? scrollLeft - scrollAmount : scrollLeft + scrollAmount,
          behavior: 'smooth',
        });
      }
    };

    const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
      if (!scrollRef.current) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const percentage = Math.max(0, Math.min(1, clickX / rect.width));
      const maxScroll = scrollRef.current.scrollWidth - scrollRef.current.clientWidth;
      scrollRef.current.scrollTo({
        left: percentage * maxScroll,
        behavior: 'smooth',
      });
    };

    const handleMouseDownStrip = (e: React.MouseEvent) => {
      if (!scrollRef.current) return;
      isDraggingStrip.current = true;
      hasDragged.current = false;
      startXStrip.current = e.pageX - scrollRef.current.offsetLeft;
      scrollLeftStartStrip.current = scrollRef.current.scrollLeft;
    };

    const handleMouseMoveStrip = (e: React.MouseEvent) => {
      if (!isDraggingStrip.current || !scrollRef.current) return;
      const x = e.pageX - scrollRef.current.offsetLeft;
      const walk = x - startXStrip.current;
      if (Math.abs(walk) > 5) {
        hasDragged.current = true;
        e.preventDefault();
        scrollRef.current.scrollLeft = scrollLeftStartStrip.current - walk * 1.3;
      }
    };

    const handleMouseUpStrip = () => {
      isDraggingStrip.current = false;
    };

    const totalStripWidth = Math.max(0, colVirtualizer.getTotalSize() - gap);

    useEffect(() => {
      const updateScrollState = () => {
        if (!scrollRef.current) return;
        const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
        const maxScroll = scrollWidth - clientWidth;
        if (maxScroll > 1) {
          setScrollProgress(Math.min(100, Math.max(0, (scrollLeft / maxScroll) * 100)));
          setCanScrollLeft(scrollLeft > 6);
          setCanScrollRight(scrollLeft < maxScroll - 6);
          const computedThumb = Math.max(15, Math.min(60, (clientWidth / scrollWidth) * 100));
          setThumbWidth(computedThumb);
        } else {
          setScrollProgress(0);
          setCanScrollLeft(false);
          setCanScrollRight(false);
          setThumbWidth(100);
        }
      };

      updateScrollState();
      const el = scrollRef.current;
      if (!el) return;
      el.addEventListener('scroll', updateScrollState, { passive: true });
      window.addEventListener('resize', updateScrollState);
      return () => {
        el.removeEventListener('scroll', updateScrollState);
        window.removeEventListener('resize', updateScrollState);
      };
    }, [products.length, totalStripWidth, containerWidth]);

    if (products.length === 0) return null;

    const virtualItems = colVirtualizer.getVirtualItems();

    return (
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-wide">
              {title}
            </h2>
            {badge && (
              <Badge
                variant="secondary"
                className={`h-auto gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold shadow-2xs select-none border-0 ${badge.className || 'bg-slate-100 text-slate-700 dark:bg-neutral-800 dark:text-neutral-300'}`}
              >
                <span>{badge.emoji}</span>
                <span>{badge.label}</span>
              </Badge>
            )}
          </div>
        </div>

        {/* Horizontal Scrolling Strip (Virtualized via TanStack Virtual) */}
        <div className="relative group/carousel">
          {/* Left Floating Arrow on Laptop/Desktop */}
          {canScrollLeft && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => handleScroll('left')}
              className="hidden sm:flex absolute -left-3.5 top-1/2 -translate-y-1/2 z-30 size-10 rounded-full bg-white/95 dark:bg-[#2a2a2a]/95 backdrop-blur-md shadow-lg border-slate-200 dark:border-neutral-700 text-slate-800 dark:text-white hover:scale-105 active:scale-95 transition-all hover:bg-white dark:hover:bg-[#353535]"
              title="Ver productos anteriores"
              aria-label="Ver productos anteriores"
            >
              <ChevronLeft className="w-5 h-5 stroke-[2.5]" />
            </Button>
          )}

          {/* Right Floating Arrow on Laptop/Desktop */}
          {canScrollRight && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => handleScroll('right')}
              className="hidden sm:flex absolute -right-3.5 top-1/2 -translate-y-1/2 z-30 size-10 rounded-full bg-white/95 dark:bg-[#2a2a2a]/95 backdrop-blur-md shadow-lg border-slate-200 dark:border-neutral-700 text-slate-800 dark:text-white hover:scale-105 active:scale-95 transition-all hover:bg-white dark:hover:bg-[#353535]"
              title="Ver más productos del otro lado"
              aria-label="Ver más productos"
            >
              <ChevronRight className="w-5 h-5 stroke-[2.5]" />
            </Button>
          )}

          <div
            ref={scrollRef}
            onMouseDown={handleMouseDownStrip}
            onMouseMove={handleMouseMoveStrip}
            onMouseUp={handleMouseUpStrip}
            onMouseLeave={handleMouseUpStrip}
            className="overflow-x-auto no-scrollbar pb-2 select-none cursor-grab active:cursor-grabbing"
          >
            <div
              className="relative"
              style={{
                width: `${totalStripWidth}px`,
                height: `${estimatedCardHeight}px`,
              }}
            >
              {virtualItems.map((virtualCol) => {
                const product = products[virtualCol.index];
                if (!product) return null;

                return (
                  <div
                    key={product.id}
                    ref={handleCardMeasureRef}
                    className="absolute top-0 left-0 flex"
                    style={{
                      width: `${cardWidth}px`,
                      minHeight: '100%',
                      transform: `translateX(${virtualCol.start}px)`,
                    }}
                  >
                    <FeaturedProductCard
                      product={product}
                      primaryColor={primaryColor}
                      hideDecimals={hideDecimals}
                      currencySymbol={currencySymbol}
                      showBadges={showBadges}
                      showPreviousPrice={showPreviousPrice}
                      showStockWarning={showStockWarning}
                      showShortDescription={showShortDescription}
                      isWholesaleEnabled={isWholesaleEnabled}
                      onOpenProductModal={handleCarouselSelectProduct}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Simple Thin Horizontal Scroll Bar */}
          <div
            onClick={handleTrackClick}
            className="mt-2 h-1 sm:h-1.5 w-full bg-slate-200/80 dark:bg-neutral-800 rounded-full relative overflow-hidden cursor-pointer group/track"
            title="Haz clic para desplazarte"
          >
            <div
              className="h-full rounded-full transition-all duration-150 absolute top-0 group-hover/track:brightness-110"
              style={{
                backgroundColor: primaryColor,
                width: `${thumbWidth}%`,
                left: `${(scrollProgress / 100) * (100 - thumbWidth)}%`,
              }}
            />
          </div>
        </div>
      </section>
    );
  }
);

interface CatalogViewProps {
  store: Store;
  products: Product[];
  categories: Category[];
  searchTerm: string;
  selectedCategory: string;
  layoutBlock: 'horizontal' | 'vertical';
  groupingMode: 'fluida' | 'colapsada';
  onOpenProductModal: (product: Product) => void;
}

export const CatalogView: React.FC<CatalogViewProps> = React.memo(({
  store,
  products,
  categories,
  searchTerm,
  selectedCategory,
  layoutBlock,
  groupingMode,
  onOpenProductModal,
}) => {
  const { primaryColor } = useTheme();
  const currencySymbol = getCurrencyInfo(store.currency, store.country).symbol;
  const hideDecimals = Boolean(store.hideDecimals);

  const storefrontFields = store.webBuilderPublished?.storefrontFields;
  const showBadges = storefrontFields?.showBadges !== false;
  const showDestacado = storefrontFields?.showDestacado !== false;
  const showPreviousPrice = storefrontFields?.showPreviousPrice !== false;
  const showStockWarning = storefrontFields?.showStockWarning !== false;
  const showShortDescription = storefrontFields?.showShortDescription !== false;
  const showCategoryThumb = storefrontFields?.showCategoryThumb !== false;
  const desktopColumns = storefrontFields?.desktopColumns;
  const isWholesaleEnabled = store.moduleMayoristas !== false;

  const effectiveGroupingMode = groupingMode || store.groupingMode || 'fluida';
  const effectiveLayoutBlock = layoutBlock || store.layoutBlock || 'horizontal';
  const isFluidGrouping = String(effectiveGroupingMode).trim().toLowerCase() === 'fluida';
  const isVerticalLayout = effectiveLayoutBlock === 'vertical';

  // Track accordion open states ('fluida' starts open by default, 'colapsada' starts closed)
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>({});

  const prevResetKeyRef = useRef<string>('');
  useEffect(() => {
    const resetKey = `${store.id}:${isFluidGrouping}`;
    const shouldResetAll = prevResetKeyRef.current !== resetKey;
    prevResetKeyRef.current = resetKey;

    setOpenCategories((prev) => {
      const next: Record<string, boolean> = {};
      categories.forEach((cat) => {
        next[cat.id] = shouldResetAll ? isFluidGrouping : prev[cat.id] ?? isFluidGrouping;
      });
      next['general_uncategorized'] = shouldResetAll
        ? isFluidGrouping
        : prev['general_uncategorized'] ?? isFluidGrouping;
      return next;
    });
  }, [store.id, isFluidGrouping, categories]);

  const openCategoryValues = useMemo(() => {
    const ids = new Set<string>();
    Object.entries(openCategories).forEach(([id, isOpen]) => {
      if (isOpen) ids.add(id);
    });
    if (searchTerm || selectedCategory !== 'all') {
      categories.forEach((c) => ids.add(c.id));
      ids.add('general_uncategorized');
    }
    return Array.from(ids);
  }, [openCategories, searchTerm, selectedCategory, categories]);

  const handleAccordionChange = (nextValues: string[]) => {
    if (searchTerm || selectedCategory !== 'all') return;
    const nextSet = new Set(nextValues);
    setOpenCategories((prev) => {
      const next: Record<string, boolean> = {};
      Object.keys(prev).forEach((id) => {
        next[id] = nextSet.has(id);
      });
      nextValues.forEach((id) => {
        next[id] = true;
      });
      return next;
    });
  };

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [categories]);

  // Base active products filtered by visibility and selected category
  const visibleCategoryProducts = useMemo(() => {
    return products.filter((prod) => {
      // Must not be archived or hidden (unavailable products are kept and rendered disabled)
      if (prod.isArchived || isProductHidden(prod.productType)) {
        return false;
      }
      if (selectedCategory !== 'all' && prod.categoryId !== selectedCategory) {
        return false;
      }
      return true;
    });
  }, [products, selectedCategory]);

  const normalizedQuery = useMemo(() => normalizeSearchText(searchTerm), [searchTerm]);
  const needsFuzzySearch = normalizedQuery.length >= 2;

  // Lazy Fuse.js index: ONLY built when the user types 2+ characters, never on initial page paint
  const fuseIndex = useMemo(() => {
    if (!needsFuzzySearch) return null;

    const searchableItems = visibleCategoryProducts.map((product) => {
      const catName =
        product.categoryName ||
        (product.categoryId ? categoryNameById.get(product.categoryId) || '' : '');
      return {
        product,
        name: normalizeSearchText(product.name || ''),
        categoryName: normalizeSearchText(catName),
        description: normalizeSearchText(product.description || ''),
      };
    });

    return new Fuse(searchableItems, {
      keys: [
        { name: 'name', weight: 0.6 },
        { name: 'categoryName', weight: 0.25 },
        { name: 'description', weight: 0.15 },
      ],
      threshold: 0.35,
      ignoreLocation: true,
      minMatchCharLength: 2,
      includeScore: true,
    });
  }, [needsFuzzySearch, visibleCategoryProducts, categoryNameById]);

  // 1. Filter products by Fuse.js fuzzy search (direct match for 1-character queries)
  const filteredProducts = useMemo(() => {
    if (!normalizedQuery) {
      return visibleCategoryProducts;
    }

    if (normalizedQuery.length === 1 || !fuseIndex) {
      return visibleCategoryProducts.filter((prod) => {
        const catName =
          prod.categoryName ||
          (prod.categoryId ? categoryNameById.get(prod.categoryId) || '' : '');
        return (
          normalizeSearchText(prod.name || '').includes(normalizedQuery) ||
          normalizeSearchText(catName).includes(normalizedQuery) ||
          normalizeSearchText(prod.description || '').includes(normalizedQuery)
        );
      });
    }

    return fuseIndex.search(normalizedQuery).map((res) => res.item.product);
  }, [visibleCategoryProducts, fuseIndex, normalizedQuery, categoryNameById]);

  // 3. Featured products (Destacado):
  // Consulta estricta de la base de datos: ÚNICAMENTE productos con isFeatured === true.
  // Si un producto no tiene activa la opción destacado (isFeatured === false), jamás se muestra en esta sección.
  const featuredProducts = useMemo(() => {
    return filteredProducts.filter((p) => {
      return (
        p.isFeatured === true ||
        (p.isFeatured as any) === 'true' ||
        (p.isFeatured as any) === 1
      );
    });
  }, [filteredProducts]);

  // Single-pass O(P + C) grouping of filtered products by category
  const { productsByCategoryId, uncategorizedProducts, firstRankByCategoryId } = useMemo(() => {
    const byCat = new Map<string, Product[]>();
    const uncat: Product[] = [];
    const firstRank = new Map<string, number>();

    for (let idx = 0; idx < filteredProducts.length; idx++) {
      const p = filteredProducts[idx];
      const catId = p.categoryId;
      if (catId && categoryNameById.has(catId)) {
        let arr = byCat.get(catId);
        if (!arr) {
          arr = [];
          byCat.set(catId, arr);
          firstRank.set(catId, idx);
        }
        arr.push(p);
      } else {
        if (!firstRank.has('general_uncategorized')) {
          firstRank.set('general_uncategorized', idx);
        }
        uncat.push(p);
      }
    }

    return {
      productsByCategoryId: byCat,
      uncategorizedProducts: uncat,
      firstRankByCategoryId: firstRank,
    };
  }, [filteredProducts, categoryNameById]);

  const regularCategoryGroups = useMemo(() => {
    const list: Array<{ category: Category; products: Product[] }> = [];
    for (const cat of categories) {
      const catProducts = productsByCategoryId.get(cat.id) || [];
      if (selectedCategory !== 'all') {
        if (cat.id === selectedCategory) {
          list.push({ category: cat, products: catProducts });
        }
      } else if (catProducts.length > 0) {
        list.push({ category: cat, products: catProducts });
      }
    }
    return list;
  }, [categories, productsByCategoryId, selectedCategory]);

  const categoryGroups = useMemo(() => {
    const list = [...regularCategoryGroups];
    if (
      uncategorizedProducts.length > 0 &&
      (selectedCategory === 'all' || selectedCategory === 'general')
    ) {
      list.push({
        category: {
          id: 'general_uncategorized',
          storeId: store.id,
          name: 'General',
          sortOrder: 9999,
        },
        products: uncategorizedProducts,
      });
    }

    if (searchTerm.trim()) {
      list.sort((a, b) => {
        const rankA = firstRankByCategoryId.get(a.category.id) ?? Number.MAX_SAFE_INTEGER;
        const rankB = firstRankByCategoryId.get(b.category.id) ?? Number.MAX_SAFE_INTEGER;
        return rankA - rankB;
      });
    }

    return list;
  }, [regularCategoryGroups, uncategorizedProducts, selectedCategory, store.id, searchTerm, firstRankByCategoryId]);

  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1024
  );

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const gridColumnCount = useMemo(() => {
    if (isVerticalLayout) {
      if (viewportWidth >= 768) return 4;
      if (viewportWidth >= 640) return 3;
      return 2;
    }
    if (viewportWidth < 768) return 1;
    if (desktopColumns === 1) return 1;
    if (desktopColumns === 3) return 3;
    return 2;
  }, [isVerticalLayout, viewportWidth, desktopColumns]);

  const openCategorySet = useMemo(() => new Set(openCategoryValues), [openCategoryValues]);

  const toggleCategory = useCallback(
    (categoryId: string) => {
      if (searchTerm || selectedCategory !== 'all') return;
      const nextSet = new Set(openCategoryValues);
      if (nextSet.has(categoryId)) {
        nextSet.delete(categoryId);
      } else {
        nextSet.add(categoryId);
      }
      handleAccordionChange(Array.from(nextSet));
    },
    [searchTerm, selectedCategory, openCategoryValues]
  );

  const horizontalGridColsClass =
    desktopColumns === 1
      ? 'grid-cols-1'
      : desktopColumns === 3
      ? 'grid-cols-1 md:grid-cols-3'
      : 'grid-cols-1 md:grid-cols-2';

  type CatalogVirtualRow =
    | {
        type: 'category-header';
        key: string;
        category: Category;
        count: number;
        isOpen: boolean;
        categoryBannerImg?: string;
      }
    | {
        type: 'product-row';
        key: string;
        categoryId: string;
        products: Product[];
        isFirstRow: boolean;
        isLastRow: boolean;
      };

  const virtualRows = useMemo<CatalogVirtualRow[]>(() => {
    const rows: CatalogVirtualRow[] = [];
    for (const { category, products: catProducts } of categoryGroups) {
      const isOpen = openCategorySet.has(category.id);
      let categoryBannerImg: string | undefined = category.imageUrl || undefined;
      if (!categoryBannerImg) {
        for (const p of catProducts) {
          const fallbackImg = getProductPrimaryImage(p);
          if (fallbackImg) {
            categoryBannerImg = fallbackImg;
            break;
          }
        }
      }

      rows.push({
        type: 'category-header',
        key: `cat-${category.id}`,
        category,
        count: catProducts.length,
        isOpen,
        categoryBannerImg,
      });

      if (isOpen && catProducts.length > 0) {
        const totalChunks = Math.ceil(catProducts.length / gridColumnCount);
        for (let i = 0; i < totalChunks; i++) {
          const slice = catProducts.slice(i * gridColumnCount, (i + 1) * gridColumnCount);
          rows.push({
            type: 'product-row',
            key: `row-${category.id}-${i}`,
            categoryId: category.id,
            products: slice,
            isFirstRow: i === 0,
            isLastRow: i === totalChunks - 1,
          });
        }
      }
    }
    return rows;
  }, [categoryGroups, openCategorySet, gridColumnCount]);

  const listContainerRef = useRef<HTMLDivElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);

  useLayoutEffect(() => {
    const updateScrollMargin = () => {
      if (!listContainerRef.current) return;
      const top = listContainerRef.current.getBoundingClientRect().top + window.scrollY;
      setScrollMargin((prev) => (Math.abs(prev - top) > 1 ? top : prev));
    };
    updateScrollMargin();
    window.addEventListener('resize', updateScrollMargin, { passive: true });
    return () => window.removeEventListener('resize', updateScrollMargin);
  }, [featuredProducts.length, searchTerm, selectedCategory, showDestacado, filteredProducts.length]);

  const rowVirtualizer = useWindowVirtualizer({
    count: virtualRows.length,
    estimateSize: (index) => {
      const row = virtualRows[index];
      if (!row || row.type === 'category-header') return 80;
      return isVerticalLayout ? 290 : 148;
    },
    overscan: 6,
    scrollMargin,
    getItemKey: (index) => virtualRows[index]?.key ?? index,
  });

  useEffect(() => {
    rowVirtualizer.measure();
  }, [gridColumnCount, isVerticalLayout, rowVirtualizer]);

  const virtualCatalogItems = rowVirtualizer.getVirtualItems();

  return (
    <div className="w-full max-w-[1152px] mx-auto px-4 py-6 space-y-7">
      {/* Destacado (Featured) Carousel */}
      {showDestacado && !searchTerm && selectedCategory === 'all' && featuredProducts.length > 0 && (
        <ProductStripCarousel
          title="Destacado"
          products={featuredProducts}
          primaryColor={primaryColor}
          hideDecimals={hideDecimals}
          currencySymbol={currencySymbol}
          showBadges={showBadges}
          showPreviousPrice={showPreviousPrice}
          showStockWarning={showStockWarning}
          showShortDescription={showShortDescription}
          isWholesaleEnabled={isWholesaleEnabled}
          onOpenProductModal={onOpenProductModal}
        />
      )}

      {/* 3. Virtualized Category Accordions + Product Rows */}
      {filteredProducts.length === 0 ? (
        <EmptyState
          icon={<Tag className="w-6 h-6 stroke-1" />}
          title="No se encontraron productos"
          description="Intenta con otro término de búsqueda o selecciona otra categoría."
          className="my-4 bg-white/60 dark:bg-[#242424]/60"
        />
      ) : (
        <div
          ref={listContainerRef}
          className="w-auto sm:w-full -mx-4 sm:mx-0 relative"
          style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
        >
          {virtualCatalogItems.map((virtualRow) => {
            const row = virtualRows[virtualRow.index];
            if (!row) return null;

            return (
              <div
                key={row.key}
                data-index={virtualRow.index}
                ref={rowVirtualizer.measureElement}
                className="absolute top-0 left-0 w-full"
                style={{
                  transform: `translateY(${virtualRow.start - rowVirtualizer.options.scrollMargin}px)`,
                }}
              >
                {row.type === 'category-header' ? (
                  <div className={row.isOpen ? '' : 'pb-3'}>
                    <div
                      className={`bg-white dark:bg-[#242424] rounded-none border-x-0 sm:border-x border-t border-slate-200 dark:border-neutral-700/70 overflow-hidden shadow-xs transition-colors ${
                        row.isOpen ? 'sm:rounded-t-xl' : 'sm:rounded-xl border-b'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleCategory(row.category.id)}
                        aria-expanded={row.isOpen}
                        className="w-full relative px-4 sm:px-5 py-5 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-neutral-700/40 transition-colors overflow-hidden group cursor-pointer select-none"
                      >
                        {/* Subtle Background Preview Image */}
                        {showCategoryThumb && row.categoryBannerImg && (
                          <div className="absolute inset-0 right-10 left-auto w-2/5 sm:w-1/3 overflow-hidden pointer-events-none opacity-10 dark:opacity-20">
                            <img
                              src={row.categoryBannerImg}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover object-right"
                            />
                            <div className="absolute inset-0 bg-gradient-to-r from-white dark:from-[#242424] via-white/80 dark:via-[#242424]/80 to-transparent" />
                          </div>
                        )}

                        {/* Left: Count Badge + Category Title */}
                        <div className="relative z-10 flex items-center gap-3 flex-1 min-w-0 pr-3">
                          <Badge
                            variant="secondary"
                            className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-neutral-800 text-slate-700 dark:text-neutral-300 text-xs font-bold flex items-center justify-center shrink-0 border border-slate-200 dark:border-neutral-700 tabular-nums"
                          >
                            {row.count}
                          </Badge>
                          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white uppercase tracking-wider truncate">
                            {row.category.name}
                          </h3>
                        </div>

                        <ChevronDown
                          className={`relative z-10 size-5 text-slate-400 dark:text-neutral-400 shrink-0 transition-transform duration-200 ${
                            row.isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className={row.isLastRow ? 'pb-3' : ''}>
                    <div
                      className={`bg-white dark:bg-[#242424] border-x-0 sm:border-x border-slate-200 dark:border-neutral-700/70 shadow-xs transition-colors sm:px-3 ${
                        row.isFirstRow
                          ? 'border-t border-t-slate-100 dark:border-t-neutral-700/70 pt-3'
                          : 'pt-2 sm:pt-3'
                      } ${row.isLastRow ? 'border-b sm:rounded-b-xl pb-3' : ''}`}
                    >
                      {isVerticalLayout ? (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 sm:gap-3 px-2 sm:px-0">
                          {row.products.map((prod) => (
                            <VerticalProductCard
                              key={prod.id}
                              product={prod}
                              primaryColor={primaryColor}
                              hideDecimals={hideDecimals}
                              currencySymbol={currencySymbol}
                              showBadges={showBadges}
                              showPreviousPrice={showPreviousPrice}
                              showStockWarning={showStockWarning}
                              isWholesaleEnabled={isWholesaleEnabled}
                              onOpenProductModal={onOpenProductModal}
                            />
                          ))}
                        </div>
                      ) : (
                        <div className={`grid ${horizontalGridColsClass} gap-3 px-3 sm:px-0`}>
                          {row.products.map((prod) => (
                            <HorizontalProductCard
                              key={prod.id}
                              product={prod}
                              primaryColor={primaryColor}
                              hideDecimals={hideDecimals}
                              currencySymbol={currencySymbol}
                              showBadges={showBadges}
                              showPreviousPrice={showPreviousPrice}
                              showStockWarning={showStockWarning}
                              showShortDescription={showShortDescription}
                              isWholesaleEnabled={isWholesaleEnabled}
                              onOpenProductModal={onOpenProductModal}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});

