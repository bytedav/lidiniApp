import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronRight,
  Lock,
  Minus,
  MoreHorizontal,
  Plus,
  ShoppingBag,
  Store as StoreIcon,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useMarketplace } from '../../context/MarketplaceContext';
import { createStoreOrder } from '../../services/api';
import { formatMarketplaceMoney } from '../../services/marketplaceData';
import type { MarketplaceCartItem, MarketplaceProduct } from '../../types/marketplace';
import { LidiniMarketplaceEmblem } from './MarketplaceShell';
import { MarketplaceImage, MarketplaceProductCard } from './MarketplaceCards';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

export const ExpressCheckoutModal: React.FC = () => {
  const {
    catalog,
    cartItems,
    checkoutStoreSlug,
    closeStoreCheckout,
    clearStoreCart,
    profile,
    addPlacedOrder,
    navigate,
  } = useMarketplace();

  const [customerName, setCustomerName] = useState(
    `${profile.firstName} ${profile.lastName}`.trim() || 'Comprador Lidini'
  );
  const [customerEmail, setCustomerEmail] = useState(profile.email || '');
  const [customerPhone, setCustomerPhone] = useState(profile.phone || '');
  const [shippingAddress, setShippingAddress] = useState('Av. Larco 450, Miraflores');
  const [shippingDistrict, setShippingDistrict] = useState('Miraflores');
  const [shippingCity, setShippingCity] = useState('Lima');
  const [promoCode, setPromoCode] = useState('');
  const [appliedDiscountRate, setAppliedDiscountRate] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const store = useMemo(
    () => catalog.stores.find((s) => s.slug === checkoutStoreSlug),
    [catalog.stores, checkoutStoreSlug]
  );

  const storeItems = useMemo(
    () => cartItems.filter((it) => it.storeSlug === checkoutStoreSlug),
    [cartItems, checkoutStoreSlug]
  );

  const subtotal = useMemo(
    () => storeItems.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0),
    [storeItems]
  );
  const discountAmount = Number((subtotal * appliedDiscountRate).toFixed(2));
  const shippingCost = subtotal >= 180 || storeItems.length === 0 ? 0 : 12;
  const total = Math.max(0, subtotal - discountAmount + shippingCost);
  const currencyCode = storeItems[0]?.currencyCode || 'PEN';
  const currencySymbol = storeItems[0]?.currencySymbol || 'PEN';

  const handleApplyPromo = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = promoCode.trim().toUpperCase();
    if (!clean) return;
    if (clean === 'LIDINI10' || clean === 'SHOP10' || clean === 'FIESTAS') {
      setAppliedDiscountRate(0.1);
      toast.success(`Código ${clean} aplicado (10% de descuento)`);
    } else {
      setAppliedDiscountRate(0.05);
      toast.success(`Cupón ${clean} aplicado (5% de descuento)`);
    }
  };

  const handleConfirmOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!store || storeItems.length === 0) return;
    setSubmitting(true);

    const orderId = `ord_mp_${Date.now().toString(36)}`;
    const trackingCode = `LD-${Math.floor(100000 + Math.random() * 900000)}`;

    try {
      if (store.liveStore) {
        const res = await createStoreOrder({
          order: {
            id: orderId,
            storeId: store.liveStore.id,
            storeSlug: store.slug,
            amount: total,
            currency: currencyCode,
            status: 'Pendiente',
            workflowStage: 'en_validacion',
            paymentCondition: 'pendiente',
            pendingPaymentAmount: total,
            paidAmount: 0,
            salesChannel: 'Lidini Marketplace',
            orderOrigin: 'Marketplace Express',
            customerName: customerName.trim() || null,
            customerPhone: customerPhone.trim() || null,
            customerEmail: customerEmail.trim() || null,
            paymentMethod: 'Pago Express Lidini',
            deliveryMethod: 'Envío a domicilio',
            shippingCost,
            shippingAddress: shippingAddress.trim() || null,
            shippingDistrict: shippingDistrict.trim() || null,
            shippingCity: shippingCity.trim() || null,
            shippingRegion: shippingCity.trim() || null,
            discountAmount,
            promotionName: promoCode.trim() || null,
          },
          items: storeItems.map((it) => ({
            productId: it.productId,
            name: it.variantName ? `${it.name} (${it.variantName})` : it.name,
            price: it.unitPrice,
            quantity: it.quantity,
            imageUrl: it.imageUrl || null,
            variantOptionIds: it.variantId ? [it.variantId] : [],
          })),
          requiresOnlinePayment: false,
        } as any);

        if (!res.success && res.error) {
          toast.error(res.error);
          setSubmitting(false);
          return;
        }
      }

      addPlacedOrder({
        id: orderId,
        orderNumber: trackingCode,
        trackingNumber: trackingCode,
        packageName:
          storeItems.length === 1
            ? storeItems[0].name
            : `${storeItems[0].name} + ${storeItems.length - 1} más`,
        carrier: 'Lidini Express',
        storeSlug: store.slug,
        storeName: store.name,
        status: 'En preparación',
        statusDetail: `Confirmado en ${store.name} · ${shippingAddress}`,
        totalAmount: total,
        currencySymbol,
        createdAt: new Date().toISOString(),
        archived: false,
        estimatedDelivery: 'Entrega estimada en 2 a 3 días hábiles',
        destinationLabel: `${shippingDistrict}, ${shippingCity}`,
        items: storeItems.map((it) => ({
          productId: it.productId,
          name: it.name,
          variantName: it.variantName,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          imageUrl: it.imageUrl,
        })),
      });

      clearStoreCart(store.slug);
      closeStoreCheckout();
      toast.success(`Pedido ${trackingCode} confirmado con éxito`);
      navigate('/orders');
    } catch {
      toast.error('No se pudo completar el pedido. Intenta nuevamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={Boolean(checkoutStoreSlug && store && storeItems.length > 0)}
      onOpenChange={(open) => {
        if (!open) closeStoreCheckout();
      }}
    >
      <DialogContent className="sm:max-w-[820px] rounded-[28px] p-0 overflow-hidden border-0 shadow-2xl bg-white text-neutral-950 [&>button]:hidden">
        <DialogTitle className="sr-only">Pago Express Lidini</DialogTitle>
        {store && (
          <div className="grid grid-cols-1 md:grid-cols-12">
            {/* Left Checkout Form */}
            <form
              onSubmit={handleConfirmOrder}
              className="md:col-span-7 p-6 sm:p-7 space-y-5 border-b md:border-b-0 md:border-r border-neutral-100"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <LidiniMarketplaceEmblem className="w-7 h-7" />
                  <div>
                    <p className="text-[12px] font-bold text-[#1e5144] uppercase tracking-wider">
                      Pago Express
                    </p>
                    <h2 className="text-[18px] font-extrabold leading-tight">
                      {store.name}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeStoreCheckout}
                  className="w-8 h-8 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Account Pill */}
              <div className="rounded-2xl bg-[#F7F7F8] p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-9 h-9 rounded-full text-white text-[13px] font-bold flex items-center justify-center shrink-0"
                    style={{
                      background: 'linear-gradient(135deg, #34D399 0%, #1e5144 100%)',
                    }}
                  >
                    {(customerName[0] || 'B').toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold text-neutral-950 truncate">
                      {customerName}
                    </p>
                    <p className="text-[12px] text-neutral-500 truncate">
                      {customerEmail || 'comprador@lidini.com'}
                    </p>
                  </div>
                </div>
                <Lock className="w-4 h-4 text-neutral-400 shrink-0" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[12px] font-semibold text-neutral-600">
                    Nombre completo
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 text-[13px] outline-none focus:border-[#1e5144]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[12px] font-semibold text-neutral-600">
                    Teléfono
                  </label>
                  <input
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+51 999 000 111"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 text-[13px] outline-none focus:border-[#1e5144]"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[12px] font-semibold text-neutral-600">
                    Dirección de entrega
                  </label>
                  <input
                    type="text"
                    required
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 text-[13px] outline-none focus:border-[#1e5144]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[12px] font-semibold text-neutral-600">
                    Distrito
                  </label>
                  <input
                    type="text"
                    value={shippingDistrict}
                    onChange={(e) => setShippingDistrict(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 text-[13px] outline-none focus:border-[#1e5144]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[12px] font-semibold text-neutral-600">
                    Ciudad
                  </label>
                  <input
                    type="text"
                    value={shippingCity}
                    onChange={(e) => setShippingCity(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 text-[13px] outline-none focus:border-[#1e5144]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[14px] font-bold shadow-md transition-colors disabled:opacity-60"
              >
                {submitting
                  ? 'Procesando pedido...'
                  : `Continuar · ${formatMarketplaceMoney(total, currencyCode, currencySymbol)}`}
              </button>
            </form>

            {/* Right Order Summary */}
            <div className="md:col-span-5 bg-[#FAFAFA] p-6 sm:p-7 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <h3 className="text-[15px] font-bold text-neutral-950">
                  Resumen del pedido ({storeItems.reduce((s, i) => s + i.quantity, 0)})
                </h3>

                <div className="space-y-3 max-h-[220px] overflow-y-auto pr-1">
                  {storeItems.map((it) => (
                    <div key={it.id} className="flex items-center gap-3">
                      <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-white border border-neutral-200 shrink-0">
                        <MarketplaceImage src={it.imageUrl} alt={it.name} />
                        <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-neutral-900 text-white text-[10px] font-bold flex items-center justify-center">
                          {it.quantity}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-semibold text-neutral-950 truncate">
                          {it.name}
                        </p>
                        {it.variantName && (
                          <p className="text-[11px] text-neutral-500">{it.variantName}</p>
                        )}
                      </div>
                      <span className="text-[13px] font-bold tabular-nums shrink-0">
                        {formatMarketplaceMoney(
                          it.unitPrice * it.quantity,
                          it.currencyCode,
                          it.currencySymbol
                        )}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Promo Input */}
                <form onSubmit={handleApplyPromo} className="flex gap-2 pt-2">
                  <input
                    type="text"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value)}
                    placeholder="Código de descuento o tarjeta de regalo"
                    className="flex-1 px-3 py-2 rounded-xl border border-neutral-200 bg-white text-[12px] outline-none focus:border-[#1e5144]"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-neutral-900 text-white text-[12px] font-bold"
                  >
                    Aplicar
                  </button>
                </form>
              </div>

              <div className="space-y-2 border-t border-neutral-200 pt-4 text-[13px]">
                <div className="flex justify-between text-neutral-600">
                  <span>Subtotal</span>
                  <span className="tabular-nums">
                    {formatMarketplaceMoney(subtotal, currencyCode, currencySymbol)}
                  </span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Descuento</span>
                    <span className="tabular-nums">
                      -{formatMarketplaceMoney(discountAmount, currencyCode, currencySymbol)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-neutral-600">
                  <span>Envío</span>
                  <span className="tabular-nums">
                    {shippingCost === 0
                      ? 'Gratis'
                      : formatMarketplaceMoney(shippingCost, currencyCode, currencySymbol)}
                  </span>
                </div>
                <div className="flex justify-between text-[16px] font-extrabold text-neutral-950 pt-2 border-t border-neutral-200">
                  <span>Total</span>
                  <span className="tabular-nums">
                    {formatMarketplaceMoney(total, currencyCode, currencySymbol)}
                  </span>
                </div>
                <p className="text-[11px] text-neutral-500 pt-1">
                  Garantizamos que la entrega no acarreará cargos adicionales.
                </p>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export const MarketplaceCartView: React.FC = () => {
  const {
    catalog,
    cartItems,
    addToCart,
    updateCartItemQty,
    removeCartItem,
    clearStoreCart,
    saveCartItemForLater,
    saveStoreCartForLater,
    recentlyViewedIds,
    navigate,
    openStoreCheckout,
  } = useMarketplace();

  const [openMenuSlug, setOpenMenuSlug] = useState<string | null>(null);
  const [recentlyAddedUpsell, setRecentlyAddedUpsell] = useState<Record<string, boolean>>(
    {}
  );

  const groupedByStore = useMemo(() => {
    const groups = new Map<
      string,
      { storeSlug: string; storeName: string; items: MarketplaceCartItem[] }
    >();
    for (const item of cartItems) {
      const existing = groups.get(item.storeSlug);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(item.storeSlug, {
          storeSlug: item.storeSlug,
          storeName: item.storeName,
          items: [item],
        });
      }
    }
    return Array.from(groups.values());
  }, [cartItems]);

  const upsellProducts = useMemo(() => {
    const inCartIds = new Set(cartItems.map((i) => i.productId));
    return catalog.products.filter((p) => !inCartIds.has(p.id) && p.inStock).slice(0, 6);
  }, [catalog.products, cartItems]);

  const recentViewedProducts = useMemo(() => {
    const byId = new Map<string, MarketplaceProduct>();
    for (const p of catalog.products) byId.set(p.id, p);
    return recentlyViewedIds
      .map((id) => byId.get(id))
      .filter((p): p is MarketplaceProduct => Boolean(p))
      .slice(0, 6);
  }, [catalog.products, recentlyViewedIds]);

  if (cartItems.length === 0) {
    return (
      <div className="max-w-[1160px] mx-auto px-4 sm:px-6 pt-8 sm:pt-12 space-y-12">
        <div className="py-10 sm:py-16 px-4 sm:px-6 text-center space-y-5 max-w-[460px] mx-auto">
          {/* Shopping Cart Illustration with Lidini Green Trim */}
          <svg
            viewBox="0 0 140 120"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-32 h-28 mx-auto"
            aria-hidden="true"
          >
            <rect
              x="38"
              y="32"
              width="70"
              height="44"
              rx="10"
              fill="#ECFDF5"
              fillOpacity="0.7"
            />
            <path
              d="M16 24H31C33.5 24 35.6 25.7 36.2 28.1L44 69.5C44.5 72.1 46.8 74 49.4 74H96C98.5 74 100.7 72.3 101.4 69.9L110 38H39"
              stroke="#1e5144"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M44 50H104M46 62H99"
              stroke="#A7F3D0"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d="M60 38V74M79 38V74"
              stroke="#D1FAE5"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx="52" cy="90" r="7" fill="#1e5144" />
            <circle cx="52" cy="90" r="2.5" fill="#FFFFFF" />
            <circle cx="91" cy="90" r="7" fill="#1e5144" />
            <circle cx="91" cy="90" r="2.5" fill="#FFFFFF" />
            <circle cx="108" cy="24" r="11" fill="#1e5144" />
            <path
              d="M108 19.5V28.5M103.5 24H112.5"
              stroke="#FFFFFF"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>

          <div className="space-y-1.5">
            <h1 className="text-[22px] font-extrabold text-neutral-950">
              Tu carrito está vacío
            </h1>
            <p className="text-[14px] text-neutral-500 leading-relaxed">
              Agrega productos mientras compras para que estén listos para el pago más tarde.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/marketplace')}
            className="w-full sm:w-auto px-8 py-3.5 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[14px] font-bold shadow-[0_8px_24px_rgba(30,81,68,0.28)] transition-all"
          >
            Empezar a comprar
          </button>
        </div>

        {recentViewedProducts.length > 0 && (
          <section className="space-y-3.5">
            <button
              type="button"
              onClick={() => navigate('/marketplace')}
              className="inline-flex items-center gap-1 text-[18px] font-bold text-neutral-950 hover:opacity-80"
            >
              <span>Visto recientemente</span>
              <ChevronRight className="w-4 h-4 text-neutral-500" />
            </button>
            <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-1 sm:grid sm:grid-cols-3 lg:grid-cols-4 sm:overflow-visible">
              {recentViewedProducts.map((prod) => (
                <div key={prod.id} className="w-[165px] shrink-0 sm:w-auto">
                  <MarketplaceProductCard product={prod} compact />
                </div>
              ))}
            </div>
          </section>
        )}

        {upsellProducts.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-[18px] font-bold text-neutral-950">
              También te podría gustar
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {upsellProducts.slice(0, 3).map((prod) => (
                <div
                  key={prod.id}
                  onClick={() => navigate(`/products/${encodeURIComponent(prod.id)}`)}
                  className="rounded-3xl bg-[#F7F7F8] p-4 flex items-center gap-3.5 cursor-pointer hover:bg-neutral-100 transition-colors"
                >
                  <div className="w-16 h-16 rounded-2xl overflow-hidden bg-white shrink-0">
                    <MarketplaceImage src={prod.images[0]} alt={prod.name} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-bold text-neutral-950 truncate">
                      {prod.name}
                    </p>
                    <p className="text-[12px] text-neutral-500">{prod.storeName}</p>
                    <p className="text-[13px] font-extrabold mt-0.5 tabular-nums">
                      {formatMarketplaceMoney(
                        prod.price,
                        prod.currencyCode,
                        prod.currencySymbol
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      addToCart(prod);
                      toast.success('Agregado al carrito');
                    }}
                    className="w-9 h-9 rounded-full bg-white shadow-xs flex items-center justify-center text-neutral-900 hover:bg-[#1e5144] hover:text-white transition-colors shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-[1220px] mx-auto px-4 sm:px-6 pt-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Store-Grouped Cart Cards */}
        <div className="lg:col-span-7 space-y-5">
          <h1 className="text-[24px] font-extrabold tracking-tight text-neutral-950 text-center lg:text-left">
            Tu carrito
          </h1>

          {groupedByStore.map((group) => {
            const storeMeta = catalog.stores.find((s) => s.slug === group.storeSlug);
            const subtotal = group.items.reduce(
              (sum, it) => sum + it.unitPrice * it.quantity,
              0
            );
            const totalUnits = group.items.reduce((sum, it) => sum + it.quantity, 0);
            const currencyCode = group.items[0]?.currencyCode || 'PEN';
            const currencySymbol = group.items[0]?.currencySymbol || 'PEN';

            return (
              <div
                key={group.storeSlug}
                className="rounded-[28px] bg-white border border-neutral-200/70 p-5 sm:p-6 shadow-[0_8px_36px_rgba(0,0,0,0.05)] space-y-5"
              >
                {/* Store Card Header */}
                <div className="flex items-center justify-between gap-3 relative">
                  <button
                    type="button"
                    onClick={() => navigate(`/m/${encodeURIComponent(group.storeSlug)}`)}
                    className="flex items-center gap-3 text-left group"
                  >
                    <div className="w-9 h-9 rounded-full overflow-hidden bg-neutral-950 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                      {storeMeta?.logoUrl ? (
                        <MarketplaceImage src={storeMeta.logoUrl} alt={group.storeName} />
                      ) : (
                        group.storeName.slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <div>
                      <h2 className="text-[15px] font-bold text-neutral-950 group-hover:underline">
                        {group.storeName}
                      </h2>
                      {storeMeta && (
                        <p className="text-[12px] text-neutral-500">
                          {storeMeta.rating.toFixed(1)} ★ ({storeMeta.reviewCountLabel})
                        </p>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setOpenMenuSlug((prev) =>
                        prev === group.storeSlug ? null : group.storeSlug
                      )
                    }
                    className="w-9 h-9 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-600"
                  >
                    <MoreHorizontal className="w-5 h-5" />
                  </button>

                  {openMenuSlug === group.storeSlug && (
                    <div className="absolute right-0 top-10 z-20 w-56 rounded-2xl bg-white shadow-xl border border-black/5 p-2">
                      <button
                        type="button"
                        onClick={() => {
                          saveStoreCartForLater(group.storeSlug);
                          setOpenMenuSlug(null);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-semibold text-neutral-800 hover:bg-neutral-100"
                      >
                        <Bookmark className="w-4 h-4" />
                        <span>Guardar para más tarde</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigate(`/m/${encodeURIComponent(group.storeSlug)}`);
                          setOpenMenuSlug(null);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-semibold text-neutral-800 hover:bg-neutral-100"
                      >
                        <StoreIcon className="w-4 h-4" />
                        <span>Visitar tienda</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          clearStoreCart(group.storeSlug);
                          setOpenMenuSlug(null);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-semibold text-[#DC2626] hover:bg-red-50"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>Eliminar todo</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Items */}
                <div className="space-y-4">
                  {group.items.map((item) => (
                    <div key={item.id} className="flex gap-4">
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`/products/${encodeURIComponent(item.productId)}`)
                        }
                        className="w-20 h-20 rounded-2xl overflow-hidden bg-[#F4F4F6] shrink-0"
                      >
                        <MarketplaceImage src={item.imageUrl} alt={item.name} />
                      </button>

                      <div className="flex-1 min-w-0 flex flex-col justify-between">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() =>
                                navigate(`/products/${encodeURIComponent(item.productId)}`)
                              }
                              className="text-[14px] font-bold text-neutral-950 hover:underline text-left line-clamp-1"
                            >
                              {item.name}
                            </button>
                            {item.variantName && (
                              <p className="text-[12px] text-neutral-500">
                                {item.variantName}
                              </p>
                            )}
                            {item.monthlyPurchasesLabel && (
                              <p className="text-[11px] font-semibold text-neutral-500 mt-0.5">
                                {item.monthlyPurchasesLabel}
                              </p>
                            )}
                          </div>

                          <div className="text-right tabular-nums shrink-0">
                            <p className="text-[14px] font-bold text-neutral-950">
                              {formatMarketplaceMoney(
                                item.unitPrice * item.quantity,
                                item.currencyCode,
                                item.currencySymbol
                              )}
                            </p>
                            {item.previousPrice && item.previousPrice > item.unitPrice && (
                              <p className="text-[12px] text-neutral-400 line-through">
                                {formatMarketplaceMoney(
                                  item.previousPrice * item.quantity,
                                  item.currencyCode,
                                  item.currencySymbol
                                )}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 mt-2.5">
                          <div className="inline-flex items-center gap-2 rounded-full bg-neutral-100 px-2 py-1">
                            <button
                              type="button"
                              aria-label={
                                item.quantity <= 1 ? 'Eliminar producto' : 'Reducir cantidad'
                              }
                              onClick={() =>
                                item.quantity <= 1
                                  ? removeCartItem(item.id)
                                  : updateCartItemQty(item.id, -1)
                              }
                              className="w-6 h-6 rounded-full hover:bg-white flex items-center justify-center text-neutral-800"
                            >
                              {item.quantity <= 1 ? (
                                <Trash2 className="w-3.5 h-3.5" />
                              ) : (
                                <Minus className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <span className="text-[13px] font-bold tabular-nums min-w-[16px] text-center">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label="Aumentar cantidad"
                              onClick={() => updateCartItemQty(item.id, 1)}
                              className="w-6 h-6 rounded-full hover:bg-white flex items-center justify-center text-neutral-800"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => saveCartItemForLater(item.id)}
                            className="px-3.5 py-1.5 rounded-full bg-neutral-100 hover:bg-neutral-200 text-[12px] font-semibold text-neutral-800 whitespace-nowrap shrink-0 transition-colors"
                          >
                            Guardar para más tarde
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Subtotal + Continuar al pago */}
                <div className="pt-4 border-t border-neutral-100 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[14px] font-semibold text-neutral-600">
                      Subtotal ({totalUnits}{' '}
                      {totalUnits === 1 ? 'artículo' : 'artículos'})
                    </span>
                    <span className="text-[16px] font-extrabold text-neutral-950 tabular-nums">
                      {formatMarketplaceMoney(subtotal, currencyCode, currencySymbol)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openStoreCheckout(group.storeSlug)}
                    className="w-full py-3.5 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[14px] font-bold shadow-[0_8px_24px_rgba(30,81,68,0.25)] transition-colors"
                  >
                    Continuar al pago
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: También te podría gustar Upsell Column inside White Shadow Card */}
        <div className="lg:col-span-5">
          <div className="rounded-[28px] bg-white border border-neutral-200/70 shadow-[0_8px_36px_rgba(0,0,0,0.05)] p-5 sm:p-6 space-y-4">
            <h2 className="text-[17px] font-bold text-neutral-950">
              También te podría gustar
            </h2>
            <div className="divide-y divide-neutral-100">
              {upsellProducts.map((prod) => {
                const added = Boolean(recentlyAddedUpsell[prod.id]);
                return (
                  <div
                    key={prod.id}
                    onClick={() => navigate(`/products/${encodeURIComponent(prod.id)}`)}
                    className="py-3 first:pt-1 last:pb-1 flex items-center gap-3.5 cursor-pointer group"
                  >
                    <div className="w-16 h-16 rounded-2xl overflow-hidden bg-[#F4F4F6] shrink-0">
                      <MarketplaceImage src={prod.images[0]} alt={prod.name} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-semibold text-neutral-500">
                        {prod.storeName}
                      </p>
                      <p className="text-[13px] font-bold text-neutral-950 truncate group-hover:underline">
                        {prod.name}
                      </p>
                      <p className="text-[13px] font-extrabold text-neutral-950 mt-0.5 tabular-nums">
                        {formatMarketplaceMoney(
                          prod.price,
                          prod.currencyCode,
                          prod.currencySymbol
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        addToCart(prod);
                        setRecentlyAddedUpsell((prev) => ({ ...prev, [prod.id]: true }));
                        toast.success('Agregado al carrito');
                      }}
                      className={`px-3.5 py-2 rounded-full text-[12px] font-bold shrink-0 inline-flex items-center gap-1 transition-colors ${
                        added
                          ? 'bg-[#1e5144] text-white'
                          : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-950'
                      }`}
                    >
                      {added ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Agregado</span>
                        </>
                      ) : (
                        <span>Agregar al carrito</span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
