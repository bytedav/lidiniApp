import React, { useEffect, useMemo, useState } from 'react';
import {
  Order,
  OrderPaymentCondition,
  Product,
  Promotion,
  StoreSettings,
} from '../../types';
import { fetchPromotions } from '../../services/promotionService';
import {
  computeItemsSubtotal,
  computePromotionDiscount,
  formatMoney,
  getMergedPaymentOptions,
  getMergedShippingOptions,
  getShippingOptionDefaultCost,
  SALES_CHANNELS,
} from './orderHelpers';
import {
  IoAddOutline,
  IoChevronDownOutline,
  IoChevronUpOutline,
  IoCloseOutline,
  IoCubeOutline,
  IoFlaskOutline,
  IoPricetagOutline,
  IoSearchOutline,
  IoTrashOutline,
} from '../../components/Icons';
import { notifyAction } from '../../components/ActionToast';

interface ManualOrderModalProps {
  open: boolean;
  initialPreset?: 'manual' | 'caja';
  settings: StoreSettings;
  products: Product[];
  onClose: () => void;
  onCreateOrder: (
    order: Order
  ) => Promise<{ success: boolean; order?: Order; error?: string }>;
}

interface CartDraftItem {
  key: string;
  productId?: string;
  variantOptionIds?: string[];
  name: string;
  price: number;
  quantity: number;
  imageUrl?: string | null;
}

export const ManualOrderModal: React.FC<ManualOrderModalProps> = ({
  open,
  initialPreset = 'manual',
  settings,
  products,
  onClose,
  onCreateOrder,
}) => {
  const [salesChannel, setSalesChannel] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');

  const [shippingOpen, setShippingOpen] = useState(false);
  const [shippingCarrier, setShippingCarrier] = useState('');
  const [customCarrier, setCustomCarrier] = useState('');
  const [docType, setDocType] = useState<'DNI' | 'CE' | 'RUC'>('DNI');
  const [docNumber, setDocNumber] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [shippingDistrict, setShippingDistrict] = useState('');
  const [shippingCostStr, setShippingCostStr] = useState('');
  const [notes, setNotes] = useState('');

  const [productSearch, setProductSearch] = useState('');
  const [cartItems, setCartItems] = useState<CartDraftItem[]>([]);
  const [variantPickerProduct, setVariantPickerProduct] = useState<Product | null>(null);
  const [showCustomItem, setShowCustomItem] = useState(false);
  const [customItemName, setCustomItemName] = useState('');
  const [customItemPrice, setCustomItemPrice] = useState('');

  const [paymentMethod, setPaymentMethod] = useState('');
  const [paymentCondition, setPaymentCondition] = useState<OrderPaymentCondition>('pendiente');
  const [paidAmountStr, setPaidAmountStr] = useState('');

  const [showBilling, setShowBilling] = useState(false);
  const [billingType, setBillingType] = useState<'Boleta' | 'Factura' | 'Nota de venta'>('Boleta');
  const [billingCountry, setBillingCountry] = useState(settings.country || 'Perú');
  const [billingName, setBillingName] = useState('');
  const [billingDocType, setBillingDocType] = useState<'DNI' | 'RUC' | 'CE'>('DNI');
  const [billingDocNumber, setBillingDocNumber] = useState('');

  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [selectedPromotionId, setSelectedPromotionId] = useState<string>('');
  const [manualDiscountStr, setManualDiscountStr] = useState<string>('');
  const [showPromoSection, setShowPromoSection] = useState(false);

  const [isTestOrder, setIsTestOrder] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [additionalFieldValues, setAdditionalFieldValues] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    if (initialPreset === 'caja') {
      setSalesChannel('Tienda física');
      setPaymentCondition('completo');
      setPaymentMethod(paymentOptions[0] || '');
      setShippingCarrier(shippingOptions[0] || '');
    } else {
      setSalesChannel('');
      setPaymentCondition('pendiente');
      setPaymentMethod('');
      setShippingCarrier('');
    }
    setCustomerPhone('');
    setCustomerName('');
    setShippingOpen(false);
    setCustomCarrier('');
    setDocType('DNI');
    setDocNumber('');
    setShippingAddress('');
    setShippingDistrict('');
    setShippingCostStr('');
    setNotes('');
    setProductSearch('');
    setCartItems([]);
    setVariantPickerProduct(null);
    setShowCustomItem(false);
    setCustomItemName('');
    setCustomItemPrice('');
    setPaidAmountStr('');
    setShowBilling(false);
    setBillingType('Boleta');
    setBillingCountry(settings.country || 'Perú');
    setBillingName('');
    setBillingDocType('DNI');
    setBillingDocNumber('');
    setSelectedPromotionId('');
    setManualDiscountStr('');
    setShowPromoSection(false);
    setIsTestOrder(false);
    setIsSubmitting(false);
    setAdditionalFieldValues({});

    if (settings.username) {
      fetchPromotions(settings.username)
        .then(({ promotions: list }) => setPromotions((list || []).filter((p) => p.isActive)))
        .catch(() => setPromotions([]));
    }
  }, [open, initialPreset, settings.username, settings.country]);

  const catalogProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products
      .filter((p) => p.isAvailable !== false && !p.isArchived)
      .filter((p) => (!q ? true : p.name.toLowerCase().includes(q) || (p.category || '').toLowerCase().includes(q)));
  }, [products, productSearch]);

  const selectedPromo = useMemo(
    () => promotions.find((p) => p.id === selectedPromotionId) || null,
    [promotions, selectedPromotionId]
  );

  const shippingOptions = useMemo(() => getMergedShippingOptions(settings), [settings]);
  const paymentOptions = useMemo(() => getMergedPaymentOptions(settings), [settings]);
  const configuredAdditionalFields = useMemo(() => {
    const fields =
      settings.webBuilderPublished?.checkout?.additionalFields ??
      settings.webBuilderDraft?.checkout?.additionalFields ??
      [];
    return fields.filter((f) => f.isActive);
  }, [settings.webBuilderPublished, settings.webBuilderDraft]);

  const itemsSubtotal = useMemo(() => computeItemsSubtotal(cartItems), [cartItems]);
  const shippingCost = Math.max(0, Number(shippingCostStr) || 0);
  const promoDiscount = useMemo(() => {
    if (selectedPromo) {
      return computePromotionDiscount(cartItems, selectedPromo, products);
    }
    return Math.max(0, Number(manualDiscountStr) || 0);
  }, [cartItems, selectedPromo, manualDiscountStr, products]);

  const finalTotal = Math.max(0, +(itemsSubtotal + shippingCost - promoDiscount).toFixed(2));

  if (!open) return null;

  const addCatalogProduct = (product: Product, optionIds?: string[], optionLabels?: string[], extraPrice = 0) => {
    const displayName = optionLabels && optionLabels.length > 0 ? `${product.name} (${optionLabels.join(', ')})` : product.name;
    const key = `${product.id}_${(optionIds || []).join('-')}`;
    const price = +(Number(product.price || 0) + extraPrice).toFixed(2);
    const img = product.imageUrl || product.images?.[0] || null;

    setCartItems((prev) => {
      const idx = prev.findIndex((x) => x.key === key);
      if (idx >= 0) {
        return prev.map((x, i) => (i === idx ? { ...x, quantity: x.quantity + 1 } : x));
      }
      return [
        ...prev,
        {
          key,
          productId: product.id,
          variantOptionIds: optionIds || [],
          name: displayName,
          price,
          quantity: 1,
          imageUrl: img,
        },
      ];
    });
  };

  const handleProductAddClick = (product: Product) => {
    if (product.variants && product.variants.length > 0) {
      const firstGroup = product.variants[0];
      if (firstGroup?.options?.length > 1) {
        setVariantPickerProduct(product);
        return;
      }
      const opt = firstGroup?.options?.[0];
      if (opt) {
        addCatalogProduct(product, [opt.id], [opt.name], Number(opt.price || 0));
        return;
      }
    }
    addCatalogProduct(product);
  };

  const handleAddCustomItem = () => {
    const cleanName = customItemName.trim();
    const price = Number(customItemPrice);
    if (!cleanName || !Number.isFinite(price) || price < 0) {
      notifyAction('Ingresa un nombre y precio válido para el producto personalizado', 'error');
      return;
    }
    setCartItems((prev) => [
      ...prev,
      {
        key: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        price: +price.toFixed(2),
        quantity: 1,
      },
    ]);
    setCustomItemName('');
    setCustomItemPrice('');
    setShowCustomItem(false);
  };

  const updateCartQty = (key: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((it) => (it.key === key ? { ...it, quantity: Math.max(0, it.quantity + delta) } : it))
        .filter((it) => it.quantity > 0)
    );
  };

  const removeCartItem = (key: string) => {
    setCartItems((prev) => prev.filter((it) => it.key !== key));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!salesChannel) {
      notifyAction('Selecciona un canal de venta', 'error');
      return;
    }
    if (cartItems.length === 0) {
      notifyAction('Agrega al menos un producto al pedido', 'error');
      return;
    }

    for (const field of configuredAdditionalFields) {
      if (field.required && !(additionalFieldValues[field.label] || '').trim()) {
        notifyAction(`Completa el campo requerido: ${field.label}`, 'error');
        return;
      }
    }

    const cleanedAdditionalValues: Record<string, string> = {};
    let emailFromField: string | undefined;
    let docFromField: string | undefined;

    for (const field of configuredAdditionalFields) {
      const rawVal = (additionalFieldValues[field.label] || '').trim();
      if (!rawVal) continue;
      cleanedAdditionalValues[field.label] = rawVal;
      if (field.systemKey === 'correo' && !emailFromField) {
        emailFromField = rawVal;
      } else if (field.systemKey === 'dni' && !docFromField) {
        docFromField = rawVal;
      }
    }

    setIsSubmitting(true);
    try {
      const effectiveCarrier =
        shippingCarrier === 'Otro' ? customCarrier.trim() || 'Otro' : shippingCarrier;

      let paidAmt: number | null = null;
      let pendingAmt: number | null = finalTotal;
      if (paymentCondition === 'completo') {
        paidAmt = finalTotal;
        pendingAmt = 0;
      } else if (paymentCondition === 'parcial') {
        const parsedPaid = Math.min(finalTotal, Math.max(0, Number(paidAmountStr) || 0));
        paidAmt = parsedPaid;
        pendingAmt = +(finalTotal - parsedPaid).toFixed(2);
      } else if (paymentCondition === 'contra_entrega') {
        paidAmt = 0;
        pendingAmt = finalTotal;
      }

      const isCaja = initialPreset === 'caja' || salesChannel === 'Tienda física';
      const now = new Date();

      const draftOrder: Order = {
        id: `ORD-${Date.now().toString().slice(-6)}`,
        dateStr: `${String(now.getDate()).padStart(2, '0')} ${['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'][now.getMonth()]} - ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}hs`,
        createdAt: now.toISOString(),
        amount: finalTotal,
        currency: settings.currency || 'PEN',
        status: isCaja && paymentCondition === 'completo' ? 'Confirmado' : 'Pendiente',
        workflowStage: isCaja && paymentCondition === 'completo' ? 'en_preparacion' : 'en_validacion',
        paymentCondition,
        paidAmount: paidAmt,
        pendingPaymentAmount: pendingAmt,
        salesChannel,
        orderOrigin: initialPreset === 'caja' ? 'Caja' : 'Manual',
        isTestOrder,
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
        customerEmail: emailFromField || undefined,
        customerDocType: docNumber.trim() ? docType : docFromField ? 'DNI' : undefined,
        customerDocNumber: docNumber.trim() || docFromField || undefined,
        paymentMethod: paymentMethod || undefined,
        deliveryMethod: effectiveCarrier || undefined,
        shippingCarrier: effectiveCarrier || undefined,
        shippingCost,
        shippingAddress: shippingAddress.trim() || undefined,
        shippingDistrict: shippingDistrict.trim() || undefined,
        billingType: showBilling ? billingType : undefined,
        billingCountry: showBilling ? billingCountry : undefined,
        billingName: showBilling ? billingName.trim() || undefined : undefined,
        billingDocType: showBilling ? billingDocType : undefined,
        billingDocNumber: showBilling ? billingDocNumber.trim() || undefined : undefined,
        promotionId: selectedPromo?.id || undefined,
        promotionName: selectedPromo?.name || (promoDiscount > 0 ? 'Descuento manual' : undefined),
        discountAmount: promoDiscount,
        notes: notes.trim() || undefined,
        additionalFieldValues:
          Object.keys(cleanedAdditionalValues).length > 0 ? cleanedAdditionalValues : undefined,
        items: cartItems.map((it, idx) => ({
          id: `OI-${Date.now()}-${idx}`,
          name: it.name,
          price: it.price,
          quantity: it.quantity,
          imageUrl: it.imageUrl || null,
          productId: it.productId || null,
          variantOptionIds: it.variantOptionIds || [],
        })),
      };

      const res = await onCreateOrder(draftOrder);
      if (res.success) {
        onClose();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[115] bg-black/45 backdrop-blur-[1px] flex items-end md:items-center justify-center p-0 md:p-4 animate-fade-in">
      <div
        className="w-full md:max-w-4xl bg-white rounded-t-3xl md:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[94dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />

        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-bold text-slate-900">
              {initialPreset === 'caja' ? 'Nuevo pedido en Caja' : 'Nuevo pedido'}
            </h2>
            {isTestOrder && (
              <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                De prueba
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form */}
        <form onSubmit={handleCreate} className="flex flex-col min-h-0 flex-1">
          <div className="overflow-y-auto px-5 sm:px-6 py-5 space-y-6 flex-1">
            {/* Cliente */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Cliente</h3>
                <button
                  type="button"
                  onClick={() => setIsTestOrder((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    isTestOrder
                      ? 'border-amber-300 bg-amber-50 text-amber-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <IoFlaskOutline className="w-3.5 h-3.5" />
                  <span>Pedido de prueba</span>
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Canal de venta
                </label>
                <div className="relative">
                  <select
                    value={salesChannel}
                    onChange={(e) => setSalesChannel(e.target.value)}
                    className={`w-full h-11 px-3.5 pr-9 rounded-xl border text-sm bg-white appearance-none focus:outline-none cursor-pointer ${
                      salesChannel
                        ? 'border-slate-200 text-slate-900 focus:border-[#164e43]'
                        : 'border-[#164e43]/60 text-slate-500 focus:border-[#164e43]'
                    }`}
                  >
                    <option value="">Selecciona canal</option>
                    {SALES_CHANNELS.map((ch) => (
                      <option key={ch} value={ch}>
                        {ch}
                      </option>
                    ))}
                  </select>
                  <IoChevronDownOutline className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Teléfono
                  </label>
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Ej: +51 987 654 321"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#164e43] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Cliente <span className="text-slate-400 font-normal">opcional</span>
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Cliente"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#164e43]"
                  />
                </div>
              </div>
            </section>

            {/* Envío y dirección (collapsible) */}
            <section className="border border-slate-200 rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShippingOpen((v) => !v)}
                className="w-full px-4 py-3 bg-slate-50/60 hover:bg-slate-50 flex items-center justify-between text-left cursor-pointer transition-colors"
              >
                <div className="text-sm font-bold text-slate-900">
                  Envío y dirección{' '}
                  <span className="text-xs font-normal text-slate-400 ml-1">opcional</span>
                </div>
                {shippingOpen ? (
                  <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
                ) : (
                  <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
                )}
              </button>

              {shippingOpen && (
                <div className="p-4 space-y-3 border-t border-slate-200 bg-white">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Tipo de envío
                      </label>
                      <select
                        value={shippingCarrier}
                        onChange={(e) => {
                          const nextCarrier = e.target.value;
                          const prevDefault = getShippingOptionDefaultCost(settings, shippingCarrier);
                          const nextDefault = getShippingOptionDefaultCost(settings, nextCarrier);
                          setShippingCarrier(nextCarrier);
                          if (
                            nextDefault !== undefined &&
                            (shippingCostStr === '' ||
                              (prevDefault !== undefined && Number(shippingCostStr) === prevDefault))
                          ) {
                            setShippingCostStr(String(nextDefault));
                          }
                        }}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#164e43]"
                      >
                        <option value="">
                          {shippingOptions.length === 0 ? 'Sin envíos configurados' : 'Selecciona envío'}
                        </option>
                        {shippingOptions.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                      {shippingOptions.length === 0 && (
                        <p className="mt-1 text-[11px] text-amber-700">
                          Configura tus zonas y modalidades en Ajustes → Envíos y plazos.
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Costo de envío (S/)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.10"
                        value={shippingCostStr}
                        onChange={(e) => setShippingCostStr(e.target.value)}
                        placeholder="0.00"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#164e43] tabular-nums"
                      />
                    </div>
                  </div>

                  {shippingCarrier === 'Otro' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Especificar courier o modalidad
                      </label>
                      <input
                        type="text"
                        value={customCarrier}
                        onChange={(e) => setCustomCarrier(e.target.value)}
                        placeholder="Ej: Marvisur, Rappi, InDrive"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#164e43]"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Documento
                      </label>
                      <select
                        value={docType}
                        onChange={(e) => setDocType(e.target.value as 'DNI' | 'CE' | 'RUC')}
                        className="w-full h-10 px-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#164e43]"
                      >
                        <option value="DNI">DNI</option>
                        <option value="CE">CE</option>
                        <option value="RUC">RUC</option>
                      </select>
                    </div>
                    <div className="col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Número de documento
                      </label>
                      <input
                        type="text"
                        value={docNumber}
                        onChange={(e) => setDocNumber(e.target.value)}
                        placeholder="Ej: 74561234"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#164e43] tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Dirección o agencia destino
                      </label>
                      <input
                        type="text"
                        value={shippingAddress}
                        onChange={(e) => setShippingAddress(e.target.value)}
                        placeholder="Av. / Jr. / Agencia..."
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#164e43]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Distrito / Ciudad
                      </label>
                      <input
                        type="text"
                        value={shippingDistrict}
                        onChange={(e) => setShippingDistrict(e.target.value)}
                        placeholder="Ej: Miraflores, Lima"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#164e43]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Notas del pedido
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Instrucciones especiales de empaque o entrega..."
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#164e43]"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Campos adicionales (configurados en Mi Web -> Ajustes -> Pago) */}
            {configuredAdditionalFields.length > 0 && (
              <section className="border border-slate-200 rounded-2xl p-4 space-y-3 bg-white">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">Campos adicionales</h3>
                  <span className="text-[11px] font-medium text-slate-400">
                    Configurados en Mi Web
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {configuredAdditionalFields.map((field) => {
                    const val = additionalFieldValues[field.label] || '';
                    const isTextarea = field.type === 'textarea';
                    return (
                      <div key={field.id} className={isTextarea ? 'md:col-span-2' : undefined}>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          {field.label}{' '}
                          <span
                            className={`font-normal ${
                              field.required ? 'text-rose-600' : 'text-slate-400'
                            }`}
                          >
                            {field.required ? '*obligatorio' : 'opcional'}
                          </span>
                        </label>
                        {isTextarea ? (
                          <textarea
                            rows={2}
                            value={val}
                            onChange={(e) =>
                              setAdditionalFieldValues((prev) => ({
                                ...prev,
                                [field.label]: e.target.value,
                              }))
                            }
                            placeholder={field.placeholder || ''}
                            className="w-full p-3 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#164e43] resize-none"
                          />
                        ) : field.type === 'select' ? (
                          <div className="relative">
                            <select
                              value={val}
                              onChange={(e) =>
                                setAdditionalFieldValues((prev) => ({
                                  ...prev,
                                  [field.label]: e.target.value,
                                }))
                              }
                              className="w-full h-11 px-3.5 pr-9 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 appearance-none focus:outline-none focus:border-[#164e43] cursor-pointer"
                            >
                              <option value="">
                                {field.placeholder || 'Selecciona una opción'}
                              </option>
                              {(field.options || []).map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                            <IoChevronDownOutline className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          </div>
                        ) : (
                          <input
                            type={field.systemKey === 'correo' ? 'email' : 'text'}
                            value={val}
                            onChange={(e) =>
                              setAdditionalFieldValues((prev) => ({
                                ...prev,
                                [field.label]: e.target.value,
                              }))
                            }
                            placeholder={field.placeholder || ''}
                            className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#164e43]"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Productos */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">Productos</h3>
                <button
                  type="button"
                  onClick={() => setShowCustomItem((v) => !v)}
                  className="text-xs font-semibold text-[#164e43] hover:underline cursor-pointer"
                >
                  + Agregar producto personalizado
                </button>
              </div>

              {showCustomItem && (
                <div className="p-3.5 rounded-xl border border-emerald-200 bg-[#ecfdf5]/40 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-6">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Nombre del producto
                    </label>
                    <input
                      type="text"
                      value={customItemName}
                      onChange={(e) => setCustomItemName(e.target.value)}
                      placeholder="Ej: Servicio express / Ítem especial"
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Precio (S/)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.10"
                      value={customItemPrice}
                      onChange={(e) => setCustomItemPrice(e.target.value)}
                      placeholder="0.00"
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <button
                      type="button"
                      onClick={handleAddCustomItem}
                      className="w-full h-9 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-bold cursor-pointer"
                    >
                      Añadir
                    </button>
                  </div>
                </div>
              )}

              {/* Search catalog */}
              <div className="relative">
                <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Buscar producto..."
                  className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#164e43]"
                />
              </div>

              {/* Product List */}
              <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {catalogProducts.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    No se encontraron productos en tu catálogo.
                  </div>
                ) : (
                  catalogProducts.map((product) => {
                    const thumb = product.imageUrl || product.images?.[0];
                    return (
                      <div key={product.id} className="p-3.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={product.name}
                              className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                              <IoCubeOutline className="w-5 h-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-bold uppercase tracking-wide text-slate-900 truncate">
                              {product.name}
                            </div>
                            <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                              {product.variants && product.variants.length > 0 ? 'Con variantes · ' : 'Producto único · '}
                              {formatMoney(product.price)}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleProductAddClick(product)}
                          className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[#18181b] hover:bg-zinc-800 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
                        >
                          <IoAddOutline className="w-4 h-4" />
                          <span>Agregar</span>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Variant Picker Inline */}
              {variantPickerProduct && (
                <div className="p-3.5 rounded-2xl border border-[#164e43]/30 bg-[#ecfdf5]/50 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-slate-900">
                      Elige variante para {variantPickerProduct.name}
                    </div>
                    <button
                      type="button"
                      onClick={() => setVariantPickerProduct(null)}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Cerrar
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(variantPickerProduct.variants?.[0]?.options || []).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          addCatalogProduct(
                            variantPickerProduct,
                            [opt.id],
                            [opt.name],
                            Number(opt.price || 0)
                          );
                          setVariantPickerProduct(null);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#164e43] text-xs font-semibold text-slate-800 cursor-pointer tabular-nums"
                      >
                        {opt.name} · {formatMoney(Number(variantPickerProduct.price || 0) + Number(opt.price || 0))}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Selected Cart Items */}
              {cartItems.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-700">
                    Seleccionados ({cartItems.reduce((a, b) => a + b.quantity, 0)} uds.)
                  </div>
                  <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 bg-slate-50/40">
                    {cartItems.map((it) => (
                      <div key={it.key} className="p-3 flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-slate-900 truncate">{it.name}</div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            {formatMoney(it.price)} c/u
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="inline-flex items-center border border-slate-200 bg-white rounded-xl overflow-hidden">
                            <button
                              type="button"
                              onClick={() => updateCartQty(it.key, -1)}
                              className="w-8 h-8 flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer font-bold"
                            >
                              −
                            </button>
                            <span className="w-8 text-center text-xs font-bold text-slate-900 tabular-nums">
                              {it.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(it.key, 1)}
                              className="w-8 h-8 flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer font-bold"
                            >
                              +
                            </button>
                          </div>
                          <div className="w-20 text-right text-sm font-bold text-slate-900 tabular-nums">
                            {formatMoney(it.price * it.quantity)}
                          </div>
                          <button
                            type="button"
                            onClick={() => removeCartItem(it.key)}
                            aria-label="Eliminar producto"
                            className="w-8 h-8 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                          >
                            <IoTrashOutline className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Pago */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Método de pago
                </label>
                <div className="relative">
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full h-11 px-3.5 pr-9 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 appearance-none focus:outline-none focus:border-[#164e43] cursor-pointer"
                  >
                    <option value="">
                      {paymentOptions.length === 0 ? 'Sin métodos configurados' : 'Selecciona método'}
                    </option>
                    {paymentOptions.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                  <IoChevronDownOutline className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                {paymentOptions.length === 0 && (
                  <p className="mt-1 text-[11px] text-amber-700">
                    Activa tus métodos de pago en Ajustes → Métodos de pago.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Condición de pago
                </label>
                <div className="relative">
                  <select
                    value={paymentCondition}
                    onChange={(e) => setPaymentCondition(e.target.value as OrderPaymentCondition)}
                    className="w-full h-11 px-3.5 pr-9 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 appearance-none focus:outline-none focus:border-[#164e43] cursor-pointer"
                  >
                    <option value="pendiente">Pendiente</option>
                    <option value="parcial">Pago parcial</option>
                    <option value="completo">Pago completado</option>
                    <option value="contra_entrega">Pago contra entrega</option>
                  </select>
                  <IoChevronDownOutline className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              {paymentCondition === 'parcial' && (
                <div className="md:col-span-2 p-3.5 rounded-xl border border-sky-200 bg-sky-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-900">Monto pagado / adelantado</div>
                    <div className="text-[11px] text-slate-600 tabular-nums">
                      Saldo por cobrar: {formatMoney(Math.max(0, finalTotal - (Number(paidAmountStr) || 0)))}
                    </div>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max={finalTotal}
                    step="0.10"
                    value={paidAmountStr}
                    onChange={(e) => setPaidAmountStr(e.target.value)}
                    placeholder="0.00"
                    className="w-full sm:w-40 h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-900 tabular-nums"
                  />
                </div>
              )}
            </section>

            {/* Promoción / Descuento */}
            <section className="border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <IoPricetagOutline className="w-4 h-4 text-[#164e43]" />
                  <span>Promoción o descuento</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPromoSection((v) => !v)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  {showPromoSection ? 'Ocultar' : 'Aplicar promoción'}
                </button>
              </div>

              {showPromoSection && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Promoción activa
                    </label>
                    <select
                      value={selectedPromotionId}
                      onChange={(e) => {
                        setSelectedPromotionId(e.target.value);
                        if (e.target.value) setManualDiscountStr('');
                      }}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900"
                    >
                      <option value="">Sin promoción</option>
                      {promotions.map((pr) => (
                        <option key={pr.id} value={pr.id}>
                          {pr.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Descuento manual (S/)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.10"
                      disabled={Boolean(selectedPromotionId)}
                      value={manualDiscountStr}
                      onChange={(e) => setManualDiscountStr(e.target.value)}
                      placeholder="0.00"
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white disabled:bg-slate-50 text-xs text-slate-900 tabular-nums"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Facturación */}
            <section className="border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-slate-900">Facturación</h3>
                <button
                  type="button"
                  onClick={() => setShowBilling((v) => !v)}
                  className="px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  {showBilling ? 'Quitar facturación' : 'Agregar datos de facturación'}
                </button>
              </div>

              {showBilling && (
                <div className="space-y-3 pt-1">
                  <div className="grid grid-cols-3 gap-2">
                    {(['Boleta', 'Factura', 'Nota de venta'] as const).map((bt) => (
                      <button
                        key={bt}
                        type="button"
                        onClick={() => {
                          setBillingType(bt);
                          if (bt === 'Factura') setBillingDocType('RUC');
                        }}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                          billingType === bt
                            ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {bt}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        País
                      </label>
                      <input
                        type="text"
                        value={billingCountry}
                        onChange={(e) => setBillingCountry(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Tipo doc.
                      </label>
                      <select
                        value={billingDocType}
                        onChange={(e) => setBillingDocType(e.target.value as 'DNI' | 'RUC' | 'CE')}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900"
                      >
                        <option value="DNI">DNI</option>
                        <option value="RUC">RUC</option>
                        <option value="CE">CE</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Número doc.
                      </label>
                      <input
                        type="text"
                        value={billingDocNumber}
                        onChange={(e) => setBillingDocNumber(e.target.value)}
                        placeholder={billingDocType === 'RUC' ? '20...' : 'Número'}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs text-slate-900 tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {billingType === 'Factura' ? 'Razón social' : 'Nombre completo'}
                    </label>
                    <input
                      type="text"
                      value={billingName}
                      onChange={(e) => setBillingName(e.target.value)}
                      placeholder="Nombre o razón social para el comprobante"
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs text-slate-900"
                    />
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Sticky Footer */}
          <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-white flex items-center justify-between gap-4 shrink-0">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                TOTAL
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-xl font-extrabold text-[#164e43] tabular-nums">
                  {formatMoney(finalTotal)}
                </span>
                {(promoDiscount > 0 || shippingCost > 0) && (
                  <span className="text-[11px] text-slate-500 tabular-nums hidden sm:inline">
                    (Prod: {formatMoney(itemsSubtotal)}
                    {shippingCost > 0 ? ` + Envío: ${formatMoney(shippingCost)}` : ''}
                    {promoDiscount > 0 ? ` - Desc: ${formatMoney(promoDiscount)}` : ''})
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmitting || cartItems.length === 0 || !salesChannel}
                className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
              >
                {isSubmitting ? 'Creando...' : 'Crear pedido'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
