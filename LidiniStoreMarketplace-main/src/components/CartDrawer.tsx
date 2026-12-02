import React, { useState, useEffect, useMemo } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Tag, ShoppingBag, AlertCircle, Clock, Gift, Truck } from 'lucide-react';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { EdgeCloseButton } from '@/components/ui/edge-nav-button';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Separator } from '@/components/ui/separator';
import { EmptyState } from '@/components/ui/empty-state';
import { QuantityButton } from '@/components/ui/quantity-button';
import { SpinningNumber } from '@/components/motion/spinning-number';
import { Store } from '../types/store';
import {
  formatMoney,
  getCurrencyInfo,
  getWholesaleMinQuantity,
  getEffectiveProductBasePrice,
  getProductPrimaryImage,
} from '../utils/formatters';
import { useTheme } from '../context/ThemeContext';
import { useCart } from '../context/CartContext';
import { useLenisModalLock } from '@/lib/use-lenis-lock';

interface CartDrawerProps {
  store: Store;
}

export const CartDrawer: React.FC<CartDrawerProps> = React.memo(({ store }) => {
  const { primaryColor } = useTheme();
  const currency = getCurrencyInfo(store.currency, store.country).symbol;
  const {
    items,
    updateQuantity,
    subtotal,
    selectedDeliveryType,
    deliveryCostLabel,
    freeShippingProgress,
    discountAmount,
    appliedAutoPromotions,
    earnedGifts,
    autoDiscountAmount,
    totalAmount,
    itemCount,
    isCartOpen,
    setIsCartOpen,
    setIsCheckoutOpen,
    canOpenCheckout,
    minOrderWarning,
    isStoreClosed,
    closedNotice,
    promotion,
    applyPromotionCode,
    removePromotion,
  } = useCart();

  const allowCouponsInCart =
    store.webBuilderPublished?.storefrontFields?.allowCouponsInCart !== false;
  const isWholesaleEnabled = store.moduleMayoristas !== false;
  const hasCodePromotions = (store.promotions || []).some(
    (p) => p.isActive && Boolean(p.code?.trim())
  );

  const [promoCode, setPromoCode] = useState('');
  const [isValidatingPromo, setIsValidatingPromo] = useState(false);
  const [promoFeedback, setPromoFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [itemsScrollEl, setItemsScrollEl] = useState<HTMLDivElement | null>(null);

  useLenisModalLock(isCartOpen);

  useEffect(() => {
    if (isCartOpen && items.length === 0) {
      setIsCartOpen(false);
    }
  }, [isCartOpen, items.length, setIsCartOpen]);

  const productQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of items) {
      map.set(it.productId, (map.get(it.productId) || 0) + it.quantity);
    }
    return map;
  }, [items]);

  const cartVirtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => itemsScrollEl,
    estimateSize: () => 84,
    overscan: 5,
    getItemKey: (index) => items[index]?.id ?? index,
  });

  const handleApplyPromotion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoCode.trim() || isValidatingPromo) return;
    setIsValidatingPromo(true);
    try {
      const res = await applyPromotionCode(promoCode);
      setPromoFeedback(res);
      if (res.success) {
        setPromoCode('');
      }
    } finally {
      setIsValidatingPromo(false);
    }
  };

  const handleProceedToCheckout = () => {
    if (!canOpenCheckout) return;
    setIsCartOpen(false);
    setIsCheckoutOpen(true);
  };

  return (
    <Sheet open={isCartOpen} onOpenChange={setIsCartOpen}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-full sm:max-w-md lg:max-w-lg p-0 gap-0 bg-white dark:bg-[#212121] text-slate-900 dark:text-white flex flex-col shadow-2xl border-l-0 sm:border-l border-slate-200 dark:border-neutral-700/70 h-full overflow-hidden overscroll-y-contain"
      >
        {/* Top Bar with flush-right Close tab and Title below */}
        <SheetHeader className="pt-3 px-0 pb-2 gap-0 text-left shrink-0 relative z-20">
          <div className="flex items-center justify-end">
            <SheetClose asChild>
              <EdgeCloseButton
                onClick={(e) => {
                  e.stopPropagation();
                  setIsCartOpen(false);
                }}
                aria-label="Cerrar carrito"
              />
            </SheetClose>
          </div>

          <SheetTitle className="px-6 text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight mt-3">
            Tu pedido {itemCount > 0 ? `(${itemCount})` : ''}
          </SheetTitle>
          <SheetDescription className="sr-only">
            Revisa tus productos, aplica cupones o inicia la compra.
          </SheetDescription>
        </SheetHeader>

        {/* Scrollable Items List (Virtualized via TanStack Virtual) */}
        <div ref={setItemsScrollEl} data-lenis-prevent="" className="flex-1 min-h-0 overflow-y-auto px-6 py-4">
          {items.length === 0 ? (
            <EmptyState
              icon={<ShoppingBag className="w-5 h-5 stroke-1" />}
              title="Tu pedido está vacío"
              className="h-64 border-0"
              actions={
                <Button
                  type="button"
                  onClick={() => setIsCartOpen(false)}
                  style={{ backgroundColor: primaryColor }}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white shadow-sm border-0"
                >
                  Ver Catálogo
                </Button>
              }
            />
          ) : (
            <div
              className="relative w-full"
              style={{ height: `${cartVirtualizer.getTotalSize()}px` }}
            >
              {cartVirtualizer.getVirtualItems().map((virtualRow) => {
                const item = items[virtualRow.index];
                if (!item) return null;
                const optionImg = item.selectedOptions?.find((o) => o.imageUrl)?.imageUrl || null;
                const img = optionImg || getProductPrimaryImage(item.product);
                const effectiveProductQty =
                  item.product.wholesaleSumVariants !== false
                    ? productQtyMap.get(item.productId) ?? item.quantity
                    : item.quantity;
                const { basePrice, retailPrice, activeTier } = getEffectiveProductBasePrice(
                  item.product,
                  effectiveProductQty,
                  isWholesaleEnabled
                );
                const hasWholesaleDiscount = Boolean(activeTier && basePrice < retailPrice);
                const lineMinQty =
                  item.product.wholesaleSumVariants === false
                    ? getWholesaleMinQuantity(item.product, isWholesaleEnabled)
                    : 1;

                return (
                  <div
                    key={item.id}
                    data-index={virtualRow.index}
                    ref={cartVirtualizer.measureElement}
                    className="absolute top-0 left-0 w-full pb-2"
                    style={{
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                  >
                    <div className="py-3 border-b border-slate-100 dark:border-neutral-700/70 flex items-center justify-between gap-3.5">
                      {/* Left: Product Thumbnail & Details */}
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {img ? (
                          <img
                            src={img}
                            alt={item.product.name}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-10 h-12 object-cover rounded-md shrink-0 bg-slate-100 dark:bg-[#2b2b2b] border border-slate-200/60 dark:border-neutral-700"
                          />
                        ) : (
                          <div className="w-10 h-12 rounded-md bg-slate-100 dark:bg-[#2b2b2b] border border-slate-200/60 dark:border-neutral-700 flex items-center justify-center shrink-0 text-slate-400 dark:text-neutral-400">
                            <ShoppingBag className="w-4 h-4 stroke-1" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-white leading-tight truncate">
                            {item.product.name}
                          </h3>

                          {item.selectedOptions.length > 0 && (
                            <p className="text-[13px] text-slate-500 dark:text-neutral-400 mt-0.5 line-clamp-1">
                              {item.selectedOptions.map((o) => o.optionName).join(', ')}
                            </p>
                          )}

                          {item.notes && (
                            <p className="text-[13px] text-slate-500 dark:text-neutral-400 italic mt-0.5">
                              &ldquo;{item.notes}&rdquo;
                            </p>
                          )}

                          <div className="flex flex-wrap items-baseline gap-x-2 mt-1">
                            <p className="text-sm text-slate-800 dark:text-neutral-200 tabular-nums font-medium whitespace-nowrap">
                              {formatMoney(item.totalPrice, store.hideDecimals, currency)}
                            </p>
                            {hasWholesaleDiscount && (
                              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                                Mayorista ({formatMoney(item.unitPrice, store.hideDecimals, currency)} c/u)
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right: Accessible QuantityButton from @mischief */}
                      <QuantityButton
                        label={item.product.name}
                        value={item.quantity}
                        min={lineMinQty}
                        onValueChange={(nextQty) => updateQuantity(item.id, nextQty - item.quantity)}
                        style={{ backgroundColor: primaryColor }}
                        className="shrink-0 h-9 w-[6.5rem] text-white shadow-xs"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Summary & Iniciar Compra CTA */}
        {items.length > 0 && (
          <div className="p-6 bg-white dark:bg-[#212121] border-t border-slate-100 dark:border-neutral-700/70 space-y-3.5">
            {/* Promotion Code Form / Badge */}
            {allowCouponsInCart && (promotion || hasCodePromotions) && (
              <div className="space-y-1.5 pb-2 border-b border-slate-100 dark:border-neutral-700/70">
                {promotion ? (
                  <div className="flex items-center justify-between p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5 text-emerald-800 dark:text-emerald-300 font-semibold min-w-0">
                      <Tag className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Promoción: <strong>{promotion.code || promotion.name}</strong>
                        {promotion.code && promotion.name && promotion.name !== promotion.code
                          ? ` (${promotion.name})`
                          : ''}
                      </span>
                      <span className="text-[13px] opacity-80">
                        {discountAmount > 0
                          ? `(-${formatMoney(discountAmount, store.hideDecimals, currency)})`
                          : promotion.minPurchase
                          ? `(Mín. ${formatMoney(
                              Number(promotion.minPurchase),
                              store.hideDecimals,
                              currency
                            )})`
                          : ''}
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        removePromotion();
                        setPromoFeedback(null);
                      }}
                      className="text-xs text-rose-500 hover:text-rose-700 font-semibold shrink-0 ml-2"
                    >
                      Quitar
                    </Button>
                  </div>
                ) : (
                  <form onSubmit={handleApplyPromotion} className="flex gap-2">
                    <Input
                      type="text"
                      value={promoCode}
                      onChange={(e) => {
                        setPromoCode(e.target.value);
                        setPromoFeedback(null);
                      }}
                      placeholder="¿Tienes un código promocional?"
                      className="flex-1 h-auto px-3 py-1.5 text-xs bg-slate-50 dark:bg-[#2a2a2a] border-slate-200 dark:border-neutral-700 rounded-lg uppercase font-mono placeholder:text-slate-400 dark:placeholder:text-neutral-500"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={!promoCode.trim() || isValidatingPromo}
                      className="px-3 py-1.5 h-auto text-xs font-bold rounded-lg text-white disabled:opacity-40 transition-colors shadow-xs border-0"
                      style={{ backgroundColor: primaryColor }}
                    >
                      {isValidatingPromo ? '...' : 'Aplicar'}
                    </Button>
                  </form>
                )}

                {promoFeedback && (
                  <p className={`text-[13px] ${promoFeedback.success ? 'text-emerald-600' : 'text-rose-500'}`}>
                    {promoFeedback.message}
                  </p>
                )}
              </div>
            )}

            {/* Automatic promotions & earned gifts */}
            {(appliedAutoPromotions.length > 0 || earnedGifts.length > 0) && (
              <div className="space-y-1.5">
                {appliedAutoPromotions.map((ap) => (
                  <Badge
                    key={ap.id}
                    variant="outline"
                    className="w-full justify-start h-auto gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-xs font-semibold text-emerald-800 dark:text-emerald-300"
                  >
                    <Tag className="w-3.5 h-3.5 shrink-0" />
                    <span>Promo aplicada: {ap.name}</span>
                  </Badge>
                ))}
                {earnedGifts.map((gf) => (
                  <Badge
                    key={gf.id}
                    variant="outline"
                    className="w-full justify-start h-auto gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/60 text-xs font-semibold text-sky-800 dark:text-sky-300"
                  >
                    <Gift className="w-3.5 h-3.5 shrink-0" />
                    <span>Regalo incluido: {gf.giftDescription}</span>
                  </Badge>
                ))}
              </div>
            )}

            {/* Free shipping threshold progress */}
            {freeShippingProgress && (
              <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-neutral-300">
                <Truck className="w-3.5 h-3.5 shrink-0" style={{ color: primaryColor }} />
                {freeShippingProgress.reached ? (
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    ¡Calificas para envío sin cargo!
                  </span>
                ) : (
                  <span>
                    Te faltan{' '}
                    <strong className="tabular-nums">
                      {formatMoney(freeShippingProgress.remaining, store.hideDecimals, currency)}
                    </strong>{' '}
                    para envío gratis
                  </span>
                )}
              </div>
            )}

            {/* Delivery & Discount rows */}
            {(selectedDeliveryType || discountAmount > 0) && (
              <div className="space-y-1 text-xs text-slate-500 dark:text-neutral-400">
                {selectedDeliveryType && deliveryCostLabel && (
                  <div className="flex justify-between items-center">
                    <span>Costo de envío</span>
                    <span className="font-semibold text-slate-800 dark:text-neutral-200 tabular-nums">
                      {deliveryCostLabel}
                    </span>
                  </div>
                )}
                {discountAmount > 0 && (
                  <div className="flex justify-between items-center text-emerald-600 dark:text-emerald-400">
                    <span>
                      Descuento
                      {autoDiscountAmount > 0 && !promotion && appliedAutoPromotions[0]
                        ? ` (${appliedAutoPromotions[0].name})`
                        : ''}
                    </span>
                    <span className="font-semibold tabular-nums">
                      -{formatMoney(discountAmount, store.hideDecimals, currency)}
                    </span>
                  </div>
                )}
              </div>
            )}

            <Separator className="bg-slate-100 dark:bg-neutral-700/70" />

            {/* Total Estimated */}
            <div className="flex justify-between items-center text-slate-900 dark:text-white pt-0.5">
              <span className="text-base font-medium">Total estimado</span>
              <SpinningNumber
                value={formatMoney(totalAmount, store.hideDecimals, currency)}
                className="text-base font-bold"
              />
            </div>

            {/* Closed Store Blocking Warning */}
            {isStoreClosed && (
              <Alert
                variant="destructive"
                className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200"
              >
                <Clock className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <AlertDescription className="text-xs text-rose-800 dark:text-rose-200">
                  {closedNotice} No se pueden realizar pedidos mientras la tienda está cerrada.
                </AlertDescription>
              </Alert>
            )}

            {/* Minimum Order Amount Warning */}
            {minOrderWarning && (
              <Alert className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <AlertDescription className="text-xs text-amber-800 dark:text-amber-200">
                  {minOrderWarning}
                </AlertDescription>
              </Alert>
            )}

            <Button
              type="button"
              onClick={handleProceedToCheckout}
              disabled={!canOpenCheckout}
              style={{ backgroundColor: primaryColor }}
              className="w-full h-auto text-white py-3.5 rounded-lg font-bold text-base transition-all shadow-md hover:brightness-105 active:scale-[0.98] disabled:opacity-40 border-0"
            >
              Iniciar compra
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
});

