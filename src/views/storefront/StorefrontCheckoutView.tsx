import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  HelpCircle,
  Lock,
  MapPin,
  MoreVertical,
  Package,
  QrCode,
  ShoppingBag,
  Store,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import {
  clearStorefrontCart,
  readStorefrontCart,
  subscribeStorefrontCart,
  updateStorefrontCartQuantity,
  type StorefrontCartItem,
} from '../../lib/storefrontCart';
import {
  createPublicStorefrontOrder,
  listCustomerAddresses,
  loginCustomerPassword,
  logoutCustomer,
  quoteStorefrontCheckout,
  refreshCustomerSession,
  registerCustomerPassword,
  type CheckoutQuoteResult,
  type CustomerAddressRecord,
  type PublicStoreOverview,
  type StorefrontCustomerProfile,
} from '../../services/storefrontCustomerService';
import {
  PERU_REGIONS,
  STOREFRONT_COUNTRIES,
  formatStorefrontMoney,
  getCountryByDialOrName,
  joinFullName,
  splitFullName,
} from './storefrontHelpers';
import { StorefrontTermsModal } from './StorefrontTermsModal';

interface StorefrontCheckoutViewProps {
  store: PublicStoreOverview;
  onGoToShop: () => void;
  onGoToAccount: (tab?: 'orders' | 'profile') => void;
}

interface ResolvedDeliveryOption {
  id: string;
  title: string;
  carrier: string;
  deliveryMethod: string;
  costMode: 'gratis' | 'fijo' | 'por_coordinar';
  fixedCost: number;
  freeShippingFrom: number | null;
  schedule: string;
  notes: string;
}

interface ResolvedPickupOption {
  id: string;
  name: string;
  address: string;
  readyTime: string;
  deliveryMethod: string;
  carrier: string;
}

interface ResolvedPaymentOption {
  id: string;
  kind: 'mercadopago' | 'manual';
  label: string;
  description: string;
  paymentMethodValue: string;
  qrImages: string[];
}

const TEMPLATE_LABELS: Record<string, string> = {
  delivery_propio: 'Delivery a domicilio',
  express: 'Envío Express',
  envio_agencias: 'Envío por agencia / courier',
  envio_nacional: 'Envío nacional',
  envio_gratis: 'Envío gratis',
  coordinado: 'Envío coordinado con tu asesor',
  personalizado: 'Envío personalizado',
};

export const StorefrontCheckoutView: React.FC<StorefrontCheckoutViewProps> = ({
  store,
  onGoToShop,
  onGoToAccount,
}) => {
  const slug = store.username;
  const currency = store.currency || 'PEN';

  // Cart & Customer Auth
  const [cartItems, setCartItems] = useState<StorefrontCartItem[]>(() => readStorefrontCart(slug));
  const [customer, setCustomer] = useState<StorefrontCustomerProfile | null>(null);
  const [savedAddresses, setSavedAddresses] = useState<CustomerAddressRecord[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  // Guest Auth Modal
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authIdentifier, setAuthIdentifier] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authFullName, setAuthFullName] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Contact & Marketing
  const [contactEmail, setContactEmail] = useState('');
  const [marketingOptIn, setMarketingOptIn] = useState(false);

  // Delivery Mode & Options
  const { deliveryOptions, pickupOptions } = useMemo(() => {
    const zones = Array.isArray(store.shippingZones) ? store.shippingZones : [];
    const deliveries: ResolvedDeliveryOption[] = [];
    const pickups: ResolvedPickupOption[] = [];

    for (const z of zones) {
      if (z.isActive === false) continue;
      for (const dt of z.deliveryTypes || []) {
        if (dt.isReady === false) continue;
        if (dt.template === 'recojo_tienda') {
          const computedReadyTime =
            dt.pickupPromiseText?.trim() ||
            (dt.pickupReadyValue
              ? `Normalmente está listo en ${dt.pickupReadyValue} ${dt.pickupReadyUnit || 'días'}`
              : dt.otherSchedulesNote?.trim() || 'Normalmente está listo en 2 a 4 días');
          pickups.push({
            id: dt.id || `pickup-${pickups.length}`,
            name: dt.pickupPointName || dt.customName || `Tiendas ${store.businessName}`,
            address: dt.pickupAddress || store.address || 'Sucursal principal',
            readyTime: computedReadyTime,
            deliveryMethod: 'Retiro en tienda',
            carrier: dt.pickupPointName || dt.customName || 'Retiro en tienda',
          });
        } else {
          const title =
            dt.customName?.trim() ||
            TEMPLATE_LABELS[dt.template] ||
            (z.name ? `Envío · ${z.name}` : 'Envío estándar');
          const firstSchedulePromise = Array.isArray(dt.deliverySchedules)
            ? dt.deliverySchedules.find((s) => s?.promise?.trim())?.promise?.trim() || ''
            : '';
          deliveries.push({
            id: dt.id || `deliv-${deliveries.length}`,
            title,
            carrier: dt.customName?.trim() || dt.template,
            deliveryMethod: title,
            costMode:
              dt.costMode === 'gratis'
                ? 'gratis'
                : dt.costMode === 'fijo'
                  ? 'fijo'
                  : 'por_coordinar',
            fixedCost: Math.max(0, Number(dt.fixedCost) || 0),
            freeShippingFrom:
              dt.freeShippingFrom != null && Number(dt.freeShippingFrom) > 0
                ? Number(dt.freeShippingFrom)
                : null,
            schedule: dt.otherSchedulesNote?.trim() || firstSchedulePromise,
            notes: dt.additionalRules?.trim() || '',
          });
        }
      }
    }

    if (pickups.length === 0 && store.address?.trim()) {
      pickups.push({
        id: 'pickup-store-main',
        name: `Tiendas ${store.businessName}`,
        address: store.address.trim(),
        readyTime: 'Coordina tu horario de retiro al confirmar el pedido',
        deliveryMethod: 'Retiro en tienda',
        carrier: `Tiendas ${store.businessName}`,
      });
    }

    if (deliveries.length === 0 && pickups.length === 0) {
      deliveries.push({
        id: 'delivery-coordinated-default',
        title: 'Envío coordinado con tu asesor',
        carrier: 'coordinado',
        deliveryMethod: 'Envío coordinado',
        costMode: 'por_coordinar',
        fixedCost: 0,
        freeShippingFrom: null,
        schedule: '',
        notes: '',
      });
    } else if (deliveries.length === 0) {
      deliveries.push({
        id: 'delivery-coordinated-default',
        title: 'Envío coordinado con tu asesor (flete aparte)',
        carrier: 'coordinado',
        deliveryMethod: 'Envío coordinado',
        costMode: 'por_coordinar',
        fixedCost: 0,
        freeShippingFrom: null,
        schedule: '',
        notes: '',
      });
    }

    return { deliveryOptions: deliveries, pickupOptions: pickups };
  }, [store]);

  const canSwitchDeliveryMode = deliveryOptions.length > 0 && pickupOptions.length > 0;
  const [fulfillmentMode, setFulfillmentMode] = useState<'envio' | 'retiro'>('envio');
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<string>(
    () => deliveryOptions[0]?.id || ''
  );
  const [selectedPickupId, setSelectedPickupId] = useState<string>(
    () => pickupOptions[0]?.id || ''
  );

  useEffect(() => {
    if (deliveryOptions.length > 0 && !deliveryOptions.some((d) => d.id === selectedDeliveryId)) {
      setSelectedDeliveryId(deliveryOptions[0].id);
    }
  }, [deliveryOptions, selectedDeliveryId]);

  useEffect(() => {
    if (pickupOptions.length > 0 && !pickupOptions.some((p) => p.id === selectedPickupId)) {
      setSelectedPickupId(pickupOptions[0].id);
    }
  }, [pickupOptions, selectedPickupId]);

  // Shipping Address Form
  const [shipCountry, setShipCountry] = useState(store.country || 'Perú');
  const [shipFirstName, setShipFirstName] = useState('');
  const [shipLastName, setShipLastName] = useState('');
  const [shipCompany, setShipCompany] = useState('');
  const [shipAddress, setShipAddress] = useState('');
  const [shipReference, setShipReference] = useState('');
  const [shipDistrict, setShipDistrict] = useState('');
  const [shipCity, setShipCity] = useState('');
  const [shipRegion, setShipRegion] = useState(
    (store.country || 'Perú') === 'Perú' ? 'Lima' : ''
  );
  const [shipPostalCode, setShipPostalCode] = useState('');
  const [shipPhone, setShipPhone] = useState('');
  const [showPhoneHint, setShowPhoneHint] = useState(false);

  // Payment Options
  const paymentOptions: ResolvedPaymentOption[] = useMemo(() => {
    const opts: ResolvedPaymentOption[] = [];
    const cfg = store.paymentConfig;
    if (cfg) {
      for (const m of cfg.manualMethods || []) {
        if (m.isActive === false) continue;
        opts.push({
          id: `manual-${m.id}`,
          kind: 'manual',
          label: m.name,
          description: m.instructions || '',
          paymentMethodValue: m.name,
          qrImages: Array.isArray(m.qrImages) ? m.qrImages : [],
        });
      }
      if (cfg.onlinePaymentEnabled && cfg.mercadoPagoConnected) {
        opts.push({
          id: 'mp-online',
          kind: 'mercadopago',
          label: 'Tarjeta de crédito o débito – link de pago',
          description:
            'Luego de hacer clic en "Finalizar el pedido", se generará tu enlace seguro de Mercado Pago para completar el pago.',
          paymentMethodValue: 'Mercado Pago',
          qrImages: [],
        });
      }
    }
    if (opts.length === 0) {
      opts.push({
        id: 'fallback-coord',
        kind: 'manual',
        label: 'Coordinar pago con la tienda',
        description:
          'Al confirmar tu pedido recibirás los detalles para coordinar el pago directamente con el negocio.',
        paymentMethodValue: 'Coordinar con la tienda',
        qrImages: [],
      });
    }
    return opts;
  }, [store.paymentConfig]);

  const [selectedPaymentId, setSelectedPaymentId] = useState<string>(
    () => paymentOptions[0]?.id || ''
  );

  useEffect(() => {
    if (paymentOptions.length > 0 && !paymentOptions.some((p) => p.id === selectedPaymentId)) {
      setSelectedPaymentId(paymentOptions[0].id);
    }
  }, [paymentOptions, selectedPaymentId]);

  // Billing Address
  const [billingMode, setBillingMode] = useState<'same' | 'different'>('same');
  const [billCountry, setBillCountry] = useState(store.country || 'Perú');
  const [billFirstName, setBillFirstName] = useState('');
  const [billLastName, setBillLastName] = useState('');
  const [billCompany, setBillCompany] = useState('');
  const [billAddress, setBillAddress] = useState('');
  const [billDistrict, setBillDistrict] = useState('');
  const [billCity, setBillCity] = useState('');
  const [billRegion, setBillRegion] = useState((store.country || 'Perú') === 'Perú' ? 'Lima' : '');

  // Additional Info (DNI / RUC / CE + optional notes)
  const [docNumber, setDocNumber] = useState('');

  // Promo code & Live Authoritative Quote
  const [promoInput, setPromoInput] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState('');
  const [quote, setQuote] = useState<CheckoutQuoteResult | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);

  // Mobile Summary Accordion & Modals
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);

  // Submission & Receipt
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<{
    order: any;
    checkoutUrl: string | null;
    selectedPayment: ResolvedPaymentOption | undefined;
  } | null>(null);

  useEffect(() => {
    setCartItems(readStorefrontCart(slug));
    return subscribeStorefrontCart(slug, setCartItems);
  }, [slug]);

  const applySavedAddressToForm = useCallback((addr: CustomerAddressRecord) => {
    setSelectedAddressId(addr.id);
    setShipCountry(addr.country || 'Perú');
    const { firstName, lastName } = splitFullName(addr.recipientName);
    if (firstName) setShipFirstName(firstName);
    if (lastName) setShipLastName(lastName);
    setShipCompany(addr.label && addr.label !== 'Casa' ? addr.label : '');
    setShipAddress(addr.addressLine || '');
    setShipReference(addr.reference || '');
    setShipDistrict(addr.district || '');
    setShipCity(addr.province || '');
    setShipRegion(addr.department || 'Lima');
    setShipPostalCode(addr.postalCode || '');
    if (addr.phone) setShipPhone(addr.phone);
  }, []);

  const hydrateCustomerContext = useCallback(
    async (prof: StorefrontCustomerProfile) => {
      setCustomer(prof);
      if (prof.email && !contactEmail) setContactEmail(prof.email);
      if (typeof prof.marketingEmailOptIn === 'boolean') {
        setMarketingOptIn(prof.marketingEmailOptIn);
      }
      if (prof.fullName && !shipFirstName) {
        const { firstName, lastName } = splitFullName(prof.fullName);
        setShipFirstName(firstName);
        setShipLastName(lastName);
      }
      if (prof.phone && !shipPhone) setShipPhone(prof.phone);
      if (prof.docNumber && !docNumber) setDocNumber(prof.docNumber);

      const addrRes = await listCustomerAddresses(slug);
      if (addrRes.success) {
        setSavedAddresses(addrRes.addresses);
        const def = addrRes.addresses.find((a) => a.isDefault) || addrRes.addresses[0];
        if (def && !shipAddress) {
          applySavedAddressToForm(def);
        }
      }
    },
    [applySavedAddressToForm, contactEmail, docNumber, shipAddress, shipFirstName, shipPhone, slug]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      const restored = await refreshCustomerSession(slug);
      if (!active || !restored) return;
      await hydrateCustomerContext(restored);
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const activeDeliveryOption = useMemo(
    () => deliveryOptions.find((d) => d.id === selectedDeliveryId) || deliveryOptions[0],
    [deliveryOptions, selectedDeliveryId]
  );
  const activePickupOption = useMemo(
    () => pickupOptions.find((p) => p.id === selectedPickupId) || pickupOptions[0],
    [pickupOptions, selectedPickupId]
  );
  const activePaymentOption = useMemo(
    () => paymentOptions.find((p) => p.id === selectedPaymentId) || paymentOptions[0],
    [paymentOptions, selectedPaymentId]
  );

  // Authoritative quote refresh whenever items, fulfillment mode, delivery method, or applied coupon changes
  const refreshQuote = useCallback(
    async (couponOverride?: string) => {
      if (cartItems.length === 0) {
        setQuote(null);
        return;
      }
      setQuoting(true);
      const codeToUse = couponOverride !== undefined ? couponOverride : appliedCouponCode;
      const res = await quoteStorefrontCheckout(slug, {
        items: cartItems.map((c) => ({
          productId: c.productId,
          quantity: c.quantity,
          variantOptionIds: c.variantOptionIds,
        })),
        couponCode: codeToUse || undefined,
        deliveryMethod:
          fulfillmentMode === 'retiro'
            ? 'Retiro en tienda'
            : activeDeliveryOption?.deliveryMethod || 'Envío',
        shippingCarrier:
          fulfillmentMode === 'retiro'
            ? activePickupOption?.carrier
            : activeDeliveryOption?.carrier,
        customerPhone: shipPhone.trim() || customer?.phone || undefined,
      });
      setQuoting(false);
      if (res.success && res.quote) {
        setQuote(res.quote);
        if (codeToUse && res.quote.couponError) {
          setCouponError(res.quote.couponError);
          setAppliedCouponCode('');
        } else {
          setCouponError(null);
        }
      }
    },
    [
      activeDeliveryOption,
      activePickupOption,
      appliedCouponCode,
      cartItems,
      customer?.phone,
      fulfillmentMode,
      shipPhone,
      slug,
    ]
  );

  useEffect(() => {
    void refreshQuote();
  }, [refreshQuote]);

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = promoInput.trim().toUpperCase();
    if (!clean) return;
    setCouponError(null);
    setAppliedCouponCode(clean);
    await refreshQuote(clean);
  };

  const handleRemoveCoupon = async () => {
    setPromoInput('');
    setAppliedCouponCode('');
    setCouponError(null);
    await refreshQuote('');
  };

  const handleCheckoutAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const res =
        authMode === 'login'
          ? await loginCustomerPassword(slug, {
              identifier: authIdentifier.trim(),
              password: authPassword,
            })
          : await registerCustomerPassword(slug, {
              identifier: authIdentifier.trim(),
              password: authPassword,
              fullName: authFullName.trim() || undefined,
            });
      if (!res.success || !res.customer) {
        setAuthError(res.error || 'No se pudo autenticar.');
        return;
      }
      setAuthModalOpen(false);
      await hydrateCustomerContext(res.customer);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    await logoutCustomer(slug);
    setCustomer(null);
    setSavedAddresses([]);
    setSelectedAddressId('');
  };

  const localSubtotal = useMemo(
    () => cartItems.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0),
    [cartItems]
  );

  const effectiveSubtotal = quote ? quote.subtotal : localSubtotal;
  const effectiveDiscount = quote ? quote.discountAmount : 0;
  const effectiveShipping = quote
    ? quote.shippingCost
    : fulfillmentMode === 'retiro' || !activeDeliveryOption || activeDeliveryOption.costMode !== 'fijo'
      ? 0
      : activeDeliveryOption.freeShippingFrom && localSubtotal >= activeDeliveryOption.freeShippingFrom
        ? 0
        : activeDeliveryOption.fixedCost;
  const effectiveTotal = quote
    ? quote.total
    : Math.max(0, effectiveSubtotal - effectiveDiscount + effectiveShipping);

  const totalUnits = useMemo(
    () => cartItems.reduce((sum, it) => sum + it.quantity, 0),
    [cartItems]
  );

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (cartItems.length === 0) {
      setSubmitError('Tu carrito está vacío.');
      return;
    }

    const buyerName =
      fulfillmentMode === 'retiro' && billingMode === 'different' && billFirstName.trim()
        ? joinFullName(billFirstName, billLastName)
        : joinFullName(shipFirstName, shipLastName) || customer?.fullName || '';

    if (!buyerName.trim()) {
      setSubmitError('Ingresa tu nombre y apellidos para registrar el pedido.');
      return;
    }

    const phoneClean = shipPhone.trim() || customer?.phone || '';
    if (!phoneClean) {
      setSubmitError('Ingresa tu número de teléfono para coordinar tu pedido.');
      return;
    }

    if (fulfillmentMode === 'envio' && !shipAddress.trim()) {
      setSubmitError('Ingresa la dirección de envío.');
      return;
    }

    const resolvedBillingDifferent =
      fulfillmentMode === 'retiro' || billingMode === 'different';
    const billingFullName = joinFullName(billFirstName, billLastName) || billCompany.trim() || buyerName;

    const cleanDoc = docNumber.trim();
    const detectedDocType =
      cleanDoc.length === 11 && /^\d+$/.test(cleanDoc)
        ? 'RUC'
        : cleanDoc.length === 8 && /^\d+$/.test(cleanDoc)
          ? 'DNI'
          : cleanDoc
            ? 'CE'
            : undefined;

    setSubmitting(true);
    try {
      const res = await createPublicStorefrontOrder(slug, {
        items: cartItems.map((c) => ({
          productId: c.productId,
          quantity: c.quantity,
          variantOptionIds: c.variantOptionIds,
        })),
        customerName: buyerName,
        customerPhone: phoneClean,
        customerEmail: contactEmail.trim() || customer?.email || undefined,
        customerDocType: detectedDocType,
        customerDocNumber: cleanDoc || undefined,
        paymentMethod: activePaymentOption?.paymentMethodValue || 'Por coordinar',
        deliveryMethod:
          fulfillmentMode === 'retiro'
            ? 'Retiro en tienda'
            : activeDeliveryOption?.deliveryMethod || 'Envío',
        shippingCarrier:
          fulfillmentMode === 'retiro'
            ? activePickupOption?.carrier
            : activeDeliveryOption?.carrier,
        shippingAddress:
          fulfillmentMode === 'retiro'
            ? activePickupOption?.address || store.address || 'Retiro en tienda'
            : shipAddress.trim(),
        shippingDistrict: fulfillmentMode === 'envio' ? shipDistrict.trim() || undefined : undefined,
        shippingCity: fulfillmentMode === 'envio' ? shipCity.trim() || undefined : undefined,
        shippingRegion: fulfillmentMode === 'envio' ? shipRegion.trim() || undefined : undefined,
        deliveryInstructions:
          fulfillmentMode === 'envio'
            ? [shipCompany.trim(), shipReference.trim(), shipPostalCode.trim()]
                .filter(Boolean)
                .join(' · ') || undefined
            : activePickupOption
              ? `Retiro en ${activePickupOption.name}`
              : undefined,
        billingType: detectedDocType === 'RUC' ? 'Factura' : 'Boleta',
        billingCountry: resolvedBillingDifferent ? billCountry : shipCountry,
        billingName: resolvedBillingDifferent ? billingFullName : buyerName,
        billingDocType: detectedDocType,
        billingDocNumber: cleanDoc || undefined,
        couponCode: appliedCouponCode || undefined,
        promotionId: quote?.promotionId || undefined,
        marketingEmailOptIn: marketingOptIn,
      });

      if (!res.success || !res.order) {
        setSubmitError(res.error || 'No se pudo procesar tu pedido.');
        return;
      }

      clearStorefrontCart(slug);
      setCompletedOrder({
        order: res.order,
        checkoutUrl: res.checkoutUrl || null,
        selectedPayment: activePaymentOption,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const renderSummaryContents = () => (
    <div className="space-y-4">
      {/* Items */}
      <div className="space-y-3.5">
        {cartItems.map((item) => {
          const quotedLine = quote?.items.find(
            (q) => q.productId === item.productId && q.quantity === item.quantity
          );
          const lineTotal = quotedLine ? quotedLine.lineTotal : item.unitPrice * item.quantity;
          return (
            <div key={item.key} className="flex items-center justify-between gap-3.5">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="relative w-16 h-16 rounded-xl border border-slate-200/90 bg-white flex items-center justify-center shrink-0">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain rounded-xl p-1"
                    />
                  ) : (
                    <Package className="w-6 h-6 text-slate-400" />
                  )}
                  <span className="absolute -top-2 -right-2 min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#666666] text-white text-[11px] font-bold flex items-center justify-center shadow-xs">
                    {item.quantity}
                  </span>
                </div>

                <div className="min-w-0">
                  <p className="text-[14px] font-medium text-slate-900 leading-snug line-clamp-2">
                    {item.name}
                  </p>
                  {(quotedLine?.variantLabels?.length || item.variantLabel) && (
                    <p className="text-[12px] text-slate-500 mt-0.5 truncate">
                      {quotedLine?.variantLabels?.length
                        ? quotedLine.variantLabels.join(' / ')
                        : item.variantLabel}
                    </p>
                  )}
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                    <button
                      type="button"
                      onClick={() => updateStorefrontCartQuantity(slug, item.key, item.quantity - 1)}
                      className="w-6 h-6 rounded border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center font-semibold"
                      aria-label="Disminuir cantidad"
                    >
                      -
                    </button>
                    <span className="tabular-nums">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateStorefrontCartQuantity(slug, item.key, item.quantity + 1)}
                      className="w-6 h-6 rounded border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center font-semibold"
                      aria-label="Aumentar cantidad"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <span className="text-[14px] font-medium text-slate-900 tabular-nums shrink-0">
                {formatStorefrontMoney(lineTotal, currency, store.hideDecimals)}
              </span>
            </div>
          );
        })}
      </div>

      {/* Promo Code */}
      <form onSubmit={handleApplyCoupon} className="pt-1">
        <div className="flex gap-2">
          <input
            type="text"
            value={promoInput}
            onChange={(e) => setPromoInput(e.target.value)}
            placeholder="Código promocional"
            className="flex-1 h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-[14px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005bd3]"
          />
          <button
            type="submit"
            disabled={!promoInput.trim() || quoting}
            className="px-4 h-11 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200/80 disabled:opacity-50 text-[13.5px] font-semibold text-slate-700 transition-colors"
          >
            Aplicar
          </button>
        </div>

        {couponError && <p className="mt-1.5 text-xs text-rose-600">{couponError}</p>}

        {appliedCouponCode && quote?.promotionName && (
          <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
            <Tag className="w-3.5 h-3.5" />
            <span>
              {appliedCouponCode} ({quote.promotionName})
            </span>
            <button
              type="button"
              onClick={() => void handleRemoveCoupon()}
              aria-label="Quitar código"
              className="ml-1 hover:text-emerald-950"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </form>

      {/* Subtotal / Discount / Shipping / Total */}
      <div className="pt-2 space-y-2 text-[14px]">
        <div className="flex items-center justify-between text-slate-700">
          <span>Subtotal</span>
          <span className="tabular-nums font-medium text-slate-900">
            {formatStorefrontMoney(effectiveSubtotal, currency, store.hideDecimals)}
          </span>
        </div>

        {effectiveDiscount > 0 && (
          <div className="flex items-center justify-between text-emerald-700">
            <span>Descuento</span>
            <span className="tabular-nums font-medium">
              -{formatStorefrontMoney(effectiveDiscount, currency, store.hideDecimals)}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between text-slate-700">
          <span className="inline-flex items-center gap-1.5">
            {fulfillmentMode === 'retiro' ? 'Retiro en tienda' : 'Envío'}
            <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
          </span>
          <span className="tabular-nums font-medium text-slate-900">
            {effectiveShipping <= 0
              ? 'GRATIS'
              : formatStorefrontMoney(effectiveShipping, currency, store.hideDecimals)}
          </span>
        </div>

        <div className="pt-2.5 border-t border-slate-200/80 flex items-baseline justify-between">
          <span className="text-[17px] font-bold text-slate-900">Total</span>
          <div className="flex items-baseline gap-2">
            <span className="text-[12px] font-medium text-slate-500 uppercase">
              {currency}
            </span>
            <span className="text-[20px] font-bold text-slate-900 tabular-nums">
              {formatStorefrontMoney(effectiveTotal, currency, store.hideDecimals)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  // Order Confirmation View
  if (completedOrder) {
    const { order, checkoutUrl, selectedPayment } = completedOrder;
    return (
      <div className="min-h-screen bg-white text-slate-900 flex flex-col">
        <header className="border-b border-slate-200">
          <div className="max-w-[1100px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
            <button
              type="button"
              onClick={onGoToShop}
              className="text-[20px] font-bold tracking-tight text-slate-900"
            >
              {store.businessName}
            </button>
            <button
              type="button"
              onClick={onGoToShop}
              aria-label="Volver a la tienda"
              className="text-[#005bd3]"
            >
              <ShoppingBag className="w-5 h-5" />
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-[680px] w-full mx-auto px-5 py-10">
          <div className="rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 bg-white">
            <div className="flex items-center gap-3.5">
              <span className="w-12 h-12 rounded-full bg-[#f0f7ff] text-[#005bd3] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-7 h-7" />
              </span>
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Pedido #{order.orderNumber || order.id?.slice(0, 8)}
                </p>
                <h1 className="text-xl font-bold text-slate-900">
                  ¡Gracias por tu compra{order.customerName ? `, ${order.customerName.split(' ')[0]}` : ''}!
                </h1>
              </div>
            </div>

            <p className="mt-4 text-sm text-slate-600">
              Tu pedido ha sido registrado correctamente por{' '}
              <span className="font-semibold text-slate-900 tabular-nums">
                {formatStorefrontMoney(order.amount, order.currency || currency, store.hideDecimals)}
              </span>
              .
            </p>

            {checkoutUrl && (
              <div className="mt-5 rounded-xl border border-[#1773b0]/30 bg-[#f0f7ff] p-4 space-y-3">
                <p className="text-sm font-semibold text-slate-900">
                  Completa tu pago en línea con Mercado Pago
                </p>
                <a
                  href={checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-11 rounded-xl bg-[#005bd3] hover:bg-[#004ab0] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  Ir a pagar ahora <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            )}

            {!checkoutUrl && selectedPayment && selectedPayment.kind === 'manual' && (
              <div className="mt-5 rounded-xl border border-slate-200 bg-[#f5f5f5] p-4 space-y-3">
                <p className="text-sm font-semibold text-slate-900">
                  Instrucciones de pago · {selectedPayment.label}
                </p>
                {selectedPayment.description && (
                  <p className="text-sm text-slate-600 whitespace-pre-line">
                    {selectedPayment.description}
                  </p>
                )}
                {selectedPayment.qrImages.length > 0 && (
                  <div className="flex flex-wrap gap-3 pt-1">
                    {selectedPayment.qrImages.map((qrUrl, idx) => (
                      <img
                        key={idx}
                        src={qrUrl}
                        alt={`QR de pago ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-36 h-36 rounded-xl border border-slate-200 bg-white object-contain p-1.5"
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              {customer ? (
                <button
                  type="button"
                  onClick={() => onGoToAccount('orders')}
                  className="flex-1 h-11 rounded-xl bg-[#005bd3] hover:bg-[#004ab0] text-white text-sm font-semibold transition-colors"
                >
                  Ver mis pedidos
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onGoToShop}
                  className="flex-1 h-11 rounded-xl bg-[#005bd3] hover:bg-[#004ab0] text-white text-sm font-semibold transition-colors"
                >
                  Seguir comprando
                </button>
              )}

              {store.whatsappNumber && (
                <a
                  href={`https://wa.me/${store.whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent(
                    `Hola ${store.businessName}, acabo de registrar el pedido #${order.orderNumber || order.id} por ${formatStorefrontMoney(
                      order.amount,
                      order.currency || currency,
                      store.hideDecimals
                    )}.`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 flex items-center justify-center gap-2 transition-colors"
                >
                  Confirmar por WhatsApp
                </a>
              )}
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Header matching screenshot */}
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-[1120px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onGoToShop}
            className="text-left text-[20px] sm:text-[22px] font-bold tracking-tight text-slate-900 hover:opacity-80 transition-opacity"
          >
            {store.businessName}
          </button>

          <button
            type="button"
            onClick={onGoToShop}
            aria-label="Volver al catálogo"
            title="Volver a la tienda"
            className="p-2 rounded-lg text-[#005bd3] hover:bg-[#f0f7ff] transition-colors"
          >
            <ShoppingBag className="w-5 h-5" />
          </button>
        </div>
      </header>

      {cartItems.length === 0 ? (
        <main className="flex-1 max-w-md mx-auto px-5 py-16 text-center flex flex-col items-center justify-center">
          <span className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
            <ShoppingBag className="w-8 h-8" />
          </span>
          <h1 className="text-lg font-bold text-slate-900">Tu carrito está vacío</h1>
          <p className="text-sm text-slate-500 mt-1">
            Agrega productos de {store.businessName} para continuar con tu compra.
          </p>
          <button
            type="button"
            onClick={onGoToShop}
            className="mt-6 px-6 py-2.5 rounded-xl bg-[#005bd3] hover:bg-[#004ab0] text-white text-sm font-semibold transition-colors inline-flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver a la tienda
          </button>
        </main>
      ) : (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1fr_minmax(380px,46%)]">
          {/* Left Column: Checkout Form */}
          <div className="bg-white lg:flex lg:justify-end">
            <form
              onSubmit={handleSubmitOrder}
              className="w-full max-w-[600px] mx-auto lg:mx-0 px-5 sm:px-8 py-6 sm:py-8 space-y-6"
            >
              {/* 1. Customer Bar / Contact */}
              <div className="space-y-3">
                {customer ? (
                  <div className="relative flex items-center justify-between gap-3 py-1">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 text-xs font-bold flex items-center justify-center shrink-0">
                        {(customer.fullName || customer.email || 'C').charAt(0).toUpperCase()}
                      </span>
                      <span className="text-[14px] text-slate-900 truncate">
                        {customer.email || customer.phone || customer.fullName}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setAccountMenuOpen((v) => !v)}
                      aria-label="Opciones de cuenta"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {accountMenuOpen && (
                      <div className="absolute right-0 top-10 z-20 w-48 rounded-xl border border-slate-200 bg-white shadow-lg py-1.5 text-sm">
                        <button
                          type="button"
                          onClick={() => {
                            setAccountMenuOpen(false);
                            onGoToAccount('orders');
                          }}
                          className="w-full text-left px-3.5 py-2 hover:bg-slate-50 text-slate-800"
                        >
                          Ver mis pedidos
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAccountMenuOpen(false);
                            onGoToAccount('profile');
                          }}
                          className="w-full text-left px-3.5 py-2 hover:bg-slate-50 text-slate-800"
                        >
                          Mi perfil y direcciones
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleLogout()}
                          className="w-full text-left px-3.5 py-2 hover:bg-rose-50 text-rose-600"
                        >
                          Cerrar sesión
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-[18px] font-bold text-slate-900">Contacto</h2>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthError(null);
                          setAuthModalOpen(true);
                        }}
                        className="text-[13.5px] font-medium text-[#005bd3] underline underline-offset-2"
                      >
                        Iniciar sesión
                      </button>
                    </div>
                    <input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="Correo electrónico"
                      className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0] focus:ring-2 focus:ring-[#1773b0]/15"
                    />
                  </div>
                )}

                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={marketingOptIn}
                    onChange={(e) => setMarketingOptIn(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#005bd3] focus:ring-[#005bd3]"
                  />
                  <span className="text-[14px] text-slate-800">
                    Enviarme novedades y ofertas por correo electrónico
                  </span>
                </label>
              </div>

              {/* 2. Delivery Segmented Toggle (Envío | Retiro) */}
              {canSwitchDeliveryMode && (
                <div className="rounded-xl bg-[#f5f5f5] p-1 grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setFulfillmentMode('envio')}
                    className={`h-11 rounded-lg text-[14px] font-semibold flex items-center justify-center gap-2 transition-all ${
                      fulfillmentMode === 'envio'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Truck className="w-4 h-4" />
                    Envío
                  </button>
                  <button
                    type="button"
                    onClick={() => setFulfillmentMode('retiro')}
                    className={`h-11 rounded-lg text-[14px] font-semibold flex items-center justify-center gap-2 transition-all ${
                      fulfillmentMode === 'retiro'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <MapPin className="w-4 h-4" />
                    Retiro
                  </button>
                </div>
              )}

              {/* 3A. Envío Mode: Saved address picker + Address fields + Métodos de envío */}
              {fulfillmentMode === 'envio' && (
                <>
                  {savedAddresses.length > 0 && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-600">
                        Direcciones guardadas
                      </label>
                      <select
                        value={selectedAddressId}
                        onChange={(e) => {
                          const found = savedAddresses.find((a) => a.id === e.target.value);
                          if (found) applySavedAddressToForm(found);
                          else setSelectedAddressId('');
                        }}
                        className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#1773b0]"
                      >
                        <option value="">Usar una nueva dirección</option>
                        {savedAddresses.map((addr) => (
                          <option key={addr.id} value={addr.id}>
                            {addr.recipientName ? `${addr.recipientName} — ` : ''}
                            {addr.addressLine}
                            {addr.district ? `, ${addr.district}` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="space-y-3">
                    {/* País / Región */}
                    <div className="relative rounded-xl border border-slate-300 px-3.5 pt-2 pb-1.5 focus-within:border-[#1773b0] focus-within:ring-2 focus-within:ring-[#1773b0]/15">
                      <label className="block text-[11px] font-medium text-slate-500 leading-none mb-0.5">
                        País / Región
                      </label>
                      <div className="relative flex items-center">
                        <select
                          value={shipCountry}
                          onChange={(e) => setShipCountry(e.target.value)}
                          className="w-full appearance-none bg-transparent text-[14.5px] text-slate-900 pr-6 focus:outline-none"
                        >
                          {STOREFRONT_COUNTRIES.map((c) => (
                            <option key={c.code} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-0" />
                      </div>
                    </div>

                    {/* Nombre | Apellidos */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        value={shipFirstName}
                        onChange={(e) => setShipFirstName(e.target.value)}
                        placeholder="Nombre"
                        className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0] focus:ring-2 focus:ring-[#1773b0]/15"
                      />
                      <input
                        type="text"
                        value={shipLastName}
                        onChange={(e) => setShipLastName(e.target.value)}
                        placeholder="Apellidos"
                        className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0] focus:ring-2 focus:ring-[#1773b0]/15"
                      />
                    </div>

                    {/* Empresa (opcional) */}
                    <input
                      type="text"
                      value={shipCompany}
                      onChange={(e) => setShipCompany(e.target.value)}
                      placeholder="Empresa (opcional)"
                      className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0] focus:ring-2 focus:ring-[#1773b0]/15"
                    />

                    {/* Dirección */}
                    <input
                      type="text"
                      required
                      value={shipAddress}
                      onChange={(e) => setShipAddress(e.target.value)}
                      placeholder="Dirección"
                      className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0] focus:ring-2 focus:ring-[#1773b0]/15"
                    />

                    {/* Casa, apartamento, etc. (opcional) | Distrito */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={shipReference}
                        onChange={(e) => setShipReference(e.target.value)}
                        placeholder="Casa, apartamento, etc. (opcional)"
                        className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0] focus:ring-2 focus:ring-[#1773b0]/15"
                      />
                      <input
                        type="text"
                        value={shipDistrict}
                        onChange={(e) => setShipDistrict(e.target.value)}
                        placeholder="Distrito"
                        className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0] focus:ring-2 focus:ring-[#1773b0]/15"
                      />
                    </div>

                    {/* Ciudad | Región | Código postal (opcional) */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        value={shipCity}
                        onChange={(e) => setShipCity(e.target.value)}
                        placeholder="Ciudad"
                        className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0] focus:ring-2 focus:ring-[#1773b0]/15"
                      />

                      {shipCountry === 'Perú' ? (
                        <div className="relative rounded-xl border border-slate-300 px-3.5 pt-2 pb-1.5 focus-within:border-[#1773b0]">
                          <label className="block text-[11px] font-medium text-slate-500 leading-none mb-0.5">
                            Región
                          </label>
                          <div className="relative flex items-center">
                            <select
                              value={shipRegion}
                              onChange={(e) => setShipRegion(e.target.value)}
                              className="w-full appearance-none bg-transparent text-[14.5px] text-slate-900 pr-5 focus:outline-none"
                            >
                              {PERU_REGIONS.map((reg) => (
                                <option key={reg} value={reg}>
                                  {reg}
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-0" />
                          </div>
                        </div>
                      ) : (
                        <input
                          type="text"
                          value={shipRegion}
                          onChange={(e) => setShipRegion(e.target.value)}
                          placeholder="Región / Estado"
                          className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0] focus:ring-2 focus:ring-[#1773b0]/15"
                        />
                      )}

                      <input
                        type="text"
                        value={shipPostalCode}
                        onChange={(e) => setShipPostalCode(e.target.value)}
                        placeholder="Código postal (opcional)"
                        className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0] focus:ring-2 focus:ring-[#1773b0]/15"
                      />
                    </div>

                    {/* Teléfono */}
                    <div className="relative flex items-center rounded-xl border border-slate-300 px-3.5 h-12 focus-within:border-[#1773b0] focus-within:ring-2 focus-within:ring-[#1773b0]/15">
                      <input
                        type="tel"
                        required
                        value={shipPhone}
                        onChange={(e) => setShipPhone(e.target.value)}
                        placeholder="Teléfono"
                        className="w-full bg-transparent text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none pr-8"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPhoneHint((v) => !v)}
                        aria-label="Información sobre teléfono"
                        className="text-slate-400 hover:text-slate-600 shrink-0"
                      >
                        <HelpCircle className="w-4 h-4" />
                      </button>
                    </div>
                    {showPhoneHint && (
                      <p className="text-xs text-slate-500 px-1">
                        En caso de que debamos comunicarnos contigo sobre tu pedido o la entrega.
                      </p>
                    )}
                  </div>

                  {/* Métodos de envío */}
                  <div className="space-y-2.5 pt-1">
                    <h2 className="text-[16px] font-bold text-slate-900">Métodos de envío</h2>
                    <div className="space-y-2">
                      {deliveryOptions.map((opt) => {
                        const isSelected = activeDeliveryOption?.id === opt.id;
                        const isFree =
                          opt.costMode === 'gratis' ||
                          opt.costMode === 'por_coordinar' ||
                          (opt.freeShippingFrom != null && effectiveSubtotal >= opt.freeShippingFrom);
                        const costText = isFree
                          ? 'GRATIS'
                          : formatStorefrontMoney(opt.fixedCost, currency, store.hideDecimals);

                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setSelectedDeliveryId(opt.id)}
                            className={`w-full text-left rounded-xl px-4 py-3.5 border transition-colors flex items-center justify-between gap-3 ${
                              isSelected
                                ? 'border-[#1773b0] bg-[#f0f7ff]'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-[14px] font-medium text-slate-900">
                                {opt.title}
                              </p>
                              {(opt.schedule || opt.notes) && (
                                <p className="text-xs text-slate-500 mt-0.5">
                                  {opt.schedule || opt.notes}
                                </p>
                              )}
                            </div>
                            <span className="text-[14px] font-semibold text-slate-900 tabular-nums shrink-0">
                              {costText}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {/* 3B. Retiro Mode (matching image_c0391fa3.png) */}
              {fulfillmentMode === 'retiro' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-[13.5px]">
                    <span className="text-slate-600">
                      Hay {pickupOptions.length}{' '}
                      {pickupOptions.length === 1 ? 'sucursal con tus artículos' : 'sucursales disponibles'}
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-[#005bd3]">
                      <MapPin className="w-3.5 h-3.5" />
                      {shipCountry}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {pickupOptions.map((loc) => {
                      const isSelected = activePickupOption?.id === loc.id;
                      return (
                        <button
                          key={loc.id}
                          type="button"
                          onClick={() => setSelectedPickupId(loc.id)}
                          className={`w-full text-left rounded-xl p-4 border transition-colors ${
                            isSelected
                              ? 'border-[#1773b0] bg-[#f0f7ff]'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <span className="text-[14.5px] font-semibold text-slate-900">
                              {loc.name}
                            </span>
                            <span className="text-[14px] font-semibold text-slate-900 shrink-0">
                              GRATIS
                            </span>
                          </div>
                          <p className="text-[13px] text-slate-600 mt-1">{loc.address}</p>
                          <p className="text-[12.5px] text-slate-500 mt-1.5 flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>{loc.readyTime}</span>
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {/* Contact phone & name for pickup */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <input
                      type="text"
                      required
                      value={shipFirstName}
                      onChange={(e) => setShipFirstName(e.target.value)}
                      placeholder="Nombre de quien retira"
                      className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0]"
                    />
                    <input
                      type="tel"
                      required
                      value={shipPhone}
                      onChange={(e) => setShipPhone(e.target.value)}
                      placeholder="Teléfono de contacto"
                      className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0]"
                    />
                  </div>
                </div>
              )}

              {/* 4. Pago Accordion (matching image_8bd37012.png & image_dc6cd3bc.png) */}
              <div className="space-y-2.5 pt-1">
                <div>
                  <h2 className="text-[18px] font-bold text-slate-900">Pago</h2>
                  <p className="text-[13px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-slate-400" />
                    Todas las transacciones son seguras y están encriptadas.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 overflow-hidden divide-y divide-slate-200">
                  {paymentOptions.map((opt) => {
                    const isSelected = activePaymentOption?.id === opt.id;
                    return (
                      <div key={opt.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedPaymentId(opt.id)}
                          className={`w-full px-4 py-3.5 flex items-center gap-3 text-left transition-colors ${
                            isSelected ? 'bg-[#f0f7ff]' : 'bg-white hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`w-[18px] h-[18px] rounded-full border flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'border-[#005bd3] bg-[#005bd3]'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </span>
                          <span className="text-[14px] font-medium text-slate-900">
                            {opt.label}
                          </span>
                        </button>

                        {isSelected && (opt.description || opt.qrImages.length > 0) && (
                          <div className="bg-[#f5f5f5] px-4 py-3.5 text-[13.5px] text-slate-600 border-t border-slate-200 space-y-2.5">
                            {opt.description && (
                              <p className="whitespace-pre-line leading-relaxed">{opt.description}</p>
                            )}
                            {opt.qrImages.length > 0 && (
                              <div className="flex items-center gap-2 text-xs text-slate-500">
                                <QrCode className="w-4 h-4 text-[#005bd3]" />
                                <span>Código QR disponible al confirmar el pedido</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 5. Dirección de facturación */}
              <div className="space-y-2.5 pt-1">
                <h2 className="text-[16px] font-bold text-slate-900">
                  Dirección de facturación
                </h2>

                {fulfillmentMode === 'envio' ? (
                  <div className="rounded-xl border border-slate-200 overflow-hidden divide-y divide-slate-200">
                    <button
                      type="button"
                      onClick={() => setBillingMode('same')}
                      className={`w-full px-4 py-3.5 flex items-center gap-3 text-left transition-colors ${
                        billingMode === 'same' ? 'bg-[#f0f7ff]' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`w-[18px] h-[18px] rounded-full border flex items-center justify-center shrink-0 ${
                          billingMode === 'same'
                            ? 'border-[#005bd3] bg-[#005bd3]'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {billingMode === 'same' && (
                          <span className="w-1.5 h-1.5 rounded-full bg-white" />
                        )}
                      </span>
                      <span className="text-[14px] font-medium text-slate-900">
                        La misma dirección de envío
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setBillingMode('different')}
                      className={`w-full px-4 py-3.5 flex items-center gap-3 text-left transition-colors ${
                        billingMode === 'different' ? 'bg-[#f0f7ff]' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`w-[18px] h-[18px] rounded-full border flex items-center justify-center shrink-0 ${
                          billingMode === 'different'
                            ? 'border-[#005bd3] bg-[#005bd3]'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {billingMode === 'different' && (
                          <span className="w-1.5 h-1.5 rounded-full bg-white" />
                        )}
                      </span>
                      <span className="text-[14px] font-medium text-slate-900">
                        Usar una dirección de facturación distinta
                      </span>
                    </button>

                    {billingMode === 'different' && (
                      <div className="bg-[#f5f5f5] p-4 space-y-3 border-t border-slate-200">
                        <div className="relative rounded-xl border border-slate-300 bg-white px-3.5 pt-2 pb-1.5">
                          <label className="block text-[11px] font-medium text-slate-500 leading-none mb-0.5">
                            País / Región
                          </label>
                          <select
                            value={billCountry}
                            onChange={(e) => setBillCountry(e.target.value)}
                            className="w-full bg-transparent text-[14.5px] text-slate-900 focus:outline-none"
                          >
                            {STOREFRONT_COUNTRIES.map((c) => (
                              <option key={c.code} value={c.name}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            value={billFirstName}
                            onChange={(e) => setBillFirstName(e.target.value)}
                            placeholder="Nombre"
                            className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#1773b0]"
                          />
                          <input
                            type="text"
                            value={billLastName}
                            onChange={(e) => setBillLastName(e.target.value)}
                            placeholder="Apellidos"
                            className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#1773b0]"
                          />
                        </div>
                        <input
                          type="text"
                          value={billCompany}
                          onChange={(e) => setBillCompany(e.target.value)}
                          placeholder="Empresa / Razón social (opcional)"
                          className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#1773b0]"
                        />
                        <input
                          type="text"
                          value={billAddress}
                          onChange={(e) => setBillAddress(e.target.value)}
                          placeholder="Dirección fiscal"
                          className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#1773b0]"
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  /* In Retiro mode, show direct billing address fields matching image_c0391fa3.png */
                  <div className="space-y-3">
                    <div className="relative rounded-xl border border-slate-300 px-3.5 pt-2 pb-1.5">
                      <label className="block text-[11px] font-medium text-slate-500 leading-none mb-0.5">
                        País / Región
                      </label>
                      <div className="relative flex items-center">
                        <select
                          value={billCountry}
                          onChange={(e) => setBillCountry(e.target.value)}
                          className="w-full appearance-none bg-transparent text-[14.5px] text-slate-900 pr-6 focus:outline-none"
                        >
                          {STOREFRONT_COUNTRIES.map((c) => (
                            <option key={c.code} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-0" />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={billFirstName}
                        onChange={(e) => setBillFirstName(e.target.value)}
                        placeholder="Nombre"
                        className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0]"
                      />
                      <input
                        type="text"
                        value={billLastName}
                        onChange={(e) => setBillLastName(e.target.value)}
                        placeholder="Apellidos"
                        className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0]"
                      />
                    </div>

                    <input
                      type="text"
                      value={billCompany}
                      onChange={(e) => setBillCompany(e.target.value)}
                      placeholder="Empresa (opcional)"
                      className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0]"
                    />

                    <input
                      type="text"
                      value={billAddress}
                      onChange={(e) => setBillAddress(e.target.value)}
                      placeholder="Dirección"
                      className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0]"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        value={billDistrict}
                        onChange={(e) => setBillDistrict(e.target.value)}
                        placeholder="Distrito"
                        className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0]"
                      />
                      <input
                        type="text"
                        value={billCity}
                        onChange={(e) => setBillCity(e.target.value)}
                        placeholder="Ciudad"
                        className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0]"
                      />
                      {billCountry === 'Perú' ? (
                        <select
                          value={billRegion}
                          onChange={(e) => setBillRegion(e.target.value)}
                          className="w-full h-12 px-3.5 rounded-xl border border-slate-300 bg-white text-[14.5px] text-slate-900 focus:outline-none focus:border-[#1773b0]"
                        >
                          {PERU_REGIONS.map((reg) => (
                            <option key={reg} value={reg}>
                              {reg}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={billRegion}
                          onChange={(e) => setBillRegion(e.target.value)}
                          placeholder="Región"
                          className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 focus:outline-none focus:border-[#1773b0]"
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 6. Información adicional */}
              <div className="space-y-2.5 pt-1">
                <h2 className="text-[16px] font-bold text-slate-900">Información adicional</h2>
                <input
                  type="text"
                  value={docNumber}
                  onChange={(e) => setDocNumber(e.target.value)}
                  placeholder="DNI/RUC/CE"
                  className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1773b0] focus:ring-2 focus:ring-[#1773b0]/15"
                />
              </div>

              {/* Mobile Collapsible Total Summary above CTA (matching image_18e0a891.png) */}
              <div className="lg:hidden pt-1 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setMobileSummaryOpen((v) => !v)}
                  className="w-full py-3.5 flex items-center justify-between gap-3 text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0 overflow-hidden">
                      {cartItems[0]?.imageUrl ? (
                        <img
                          src={cartItems[0].imageUrl}
                          alt={cartItems[0].name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <Package className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                    <div>
                      <p className="text-[15px] font-bold text-slate-900">Total</p>
                      <p className="text-xs text-slate-500">
                        {totalUnits} {totalUnits === 1 ? 'artículo' : 'artículos'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 uppercase">
                      {currency}
                    </span>
                    <span className="text-[17px] font-bold text-slate-900 tabular-nums">
                      {formatStorefrontMoney(effectiveTotal, currency, store.hideDecimals)}
                    </span>
                    {mobileSummaryOpen ? (
                      <ChevronUp className="w-4 h-4 text-slate-500" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500" />
                    )}
                  </div>
                </button>

                {mobileSummaryOpen && (
                  <div className="rounded-xl bg-[#f5f5f5] p-4 mb-3">
                    {renderSummaryContents()}
                  </div>
                )}
              </div>

              {submitError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm font-medium text-rose-700">
                  {submitError}
                </div>
              )}

              {/* Primary CTA Button */}
              <button
                type="submit"
                disabled={submitting}
                className="w-full h-[52px] rounded-xl bg-[#005bd3] hover:bg-[#004ab0] disabled:opacity-60 text-white text-[15px] font-semibold transition-colors shadow-xs"
              >
                {submitting ? 'Procesando pedido...' : 'Finalizar el pedido'}
              </button>

              {/* Footer link */}
              <div className="pt-2 pb-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setTermsOpen(true)}
                  className="text-[13px] text-[#005bd3] underline underline-offset-2"
                >
                  Términos y políticas
                </button>
              </div>
            </form>
          </div>

          {/* Right Column: Sticky Order Summary (Desktop, matching image_f5b95866.png) */}
          <aside className="hidden lg:block bg-[#f5f5f5] border-l border-slate-200/80">
            <div className="sticky top-0 max-w-[440px] px-8 py-8">
              {renderSummaryContents()}
            </div>
          </aside>
        </div>
      )}

      {/* Quick Auth Modal inside Checkout */}
      {authModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setAuthModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="text-lg font-bold text-slate-900">
                {authMode === 'login' ? 'Inicia sesión para continuar' : 'Crear cuenta'}
              </h2>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {authError && (
              <div className="mb-3 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                {authError}
              </div>
            )}

            <form onSubmit={handleCheckoutAuth} className="space-y-3">
              {authMode === 'register' && (
                <input
                  type="text"
                  value={authFullName}
                  onChange={(e) => setAuthFullName(e.target.value)}
                  placeholder="Nombre y apellido"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#005bd3]"
                />
              )}
              <input
                type="text"
                required
                value={authIdentifier}
                onChange={(e) => setAuthIdentifier(e.target.value)}
                placeholder="Correo electrónico o WhatsApp"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#005bd3]"
              />
              <input
                type="password"
                required
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="Contraseña"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#005bd3]"
              />
              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full h-11 rounded-xl bg-[#005bd3] hover:bg-[#004ab0] text-white text-sm font-semibold"
              >
                {authSubmitting
                  ? 'Ingresando...'
                  : authMode === 'login'
                    ? 'Iniciar sesión'
                    : 'Crear cuenta'}
              </button>
            </form>

            <div className="mt-4 text-center text-xs text-slate-500">
              {authMode === 'login' ? (
                <button
                  type="button"
                  onClick={() => setAuthMode('register')}
                  className="text-[#005bd3] font-semibold hover:underline"
                >
                  ¿No tienes cuenta? Regístrate
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthMode('login')}
                  className="text-[#005bd3] font-semibold hover:underline"
                >
                  ¿Ya tienes cuenta? Inicia sesión
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <StorefrontTermsModal open={termsOpen} onClose={() => setTermsOpen(false)} store={store} />
    </div>
  );
};
