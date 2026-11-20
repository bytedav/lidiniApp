import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChatbotConversationDTO } from '../../services/chatbotService';
import {
  Order,
  OrderPaymentCondition,
  Product,
  StoreSettings,
} from '../../types';
import {
  computeItemsSubtotal,
  formatMoney,
  getMergedPaymentOptions,
  getMergedShippingOptions,
  getShippingOptionDefaultCost,
} from '../orders/orderHelpers';
import {
  IoAddOutline,
  IoChevronDownOutline,
  IoCloseOutline,
  IoCubeOutline,
  IoSearchOutline,
  IoTrashOutline,
} from '../../components/Icons';
import { notifyAction } from '../../components/ActionToast';

interface ConversationOrderDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  conversation: ChatbotConversationDTO | null;
  settings: StoreSettings;
  products: Product[];
  onCreateOrder?: (
    order: Order,
    opts?: { silentToast?: boolean }
  ) => Promise<{ success: boolean; order?: Order; error?: string }>;
  onOrderCreatedSuccess?: (order: Order) => Promise<void> | void;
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

function cleanPhoneForOrder(conv: ChatbotConversationDTO | null): string {
  if (!conv) return '';
  if (conv.realPhone) return conv.realPhone.replace(/\D/g, '');
  return String(conv.customerPhone || '').split('@')[0].split(':')[0].replace(/\D/g, '');
}

export const ConversationOrderDrawer: React.FC<ConversationOrderDrawerProps> = ({
  isOpen,
  onClose,
  conversation,
  settings,
  products,
  onCreateOrder,
  onOrderCreatedSuccess,
}) => {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');

  const [shippingOpen, setShippingOpen] = useState(false);
  const [shippingCarrier, setShippingCarrier] = useState('');
  const [docType, setDocType] = useState<'DNI' | 'CE' | 'RUC'>('DNI');
  const [docNumber, setDocNumber] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [shippingCostStr, setShippingCostStr] = useState('');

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
  const [billingType, setBillingType] = useState<'Boleta' | 'Factura'>('Boleta');
  const [billingName, setBillingName] = useState('');
  const [billingDocNumber, setBillingDocNumber] = useState('');

  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen || !conversation) return;
    setCustomerName(conversation.customerName || '');
    setCustomerPhone(cleanPhoneForOrder(conversation));
    setShippingOpen(false);
    setShippingCarrier('');
    setDocType('DNI');
    setDocNumber('');
    setShippingAddress('');
    setShippingCostStr('');
    setProductSearch('');
    setCartItems([]);
    setVariantPickerProduct(null);
    setShowCustomItem(false);
    setCustomItemName('');
    setCustomItemPrice('');
    setPaymentMethod('');
    setPaymentCondition('pendiente');
    setPaidAmountStr('');
    setShowBilling(false);
    setBillingType('Boleta');
    setBillingName(conversation.customerName || '');
    setBillingDocNumber('');
    setSubmitting(false);
  }, [isOpen, conversation?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (variantPickerProduct) setVariantPickerProduct(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, variantPickerProduct]);

  const catalogProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products
      .filter((p) => p.isAvailable !== false && !p.isArchived)
      .filter((p) =>
        !q ? true : p.name.toLowerCase().includes(q) || (p.category || '').toLowerCase().includes(q)
      );
  }, [products, productSearch]);

  const shippingOptions = useMemo(() => getMergedShippingOptions(settings), [settings]);
  const paymentOptions = useMemo(() => getMergedPaymentOptions(settings), [settings]);

  const itemsSubtotal = useMemo(() => computeItemsSubtotal(cartItems), [cartItems]);
  const shippingCost = Math.max(0, Number(shippingCostStr) || 0);
  const finalTotal = Math.max(0, +(itemsSubtotal + shippingCost).toFixed(2));

  if (!isOpen || !conversation || typeof document === 'undefined') return null;

  const addCatalogProduct = (
    product: Product,
    optionIds?: string[],
    optionLabels?: string[],
    extraPrice = 0
  ) => {
    const displayName =
      optionLabels && optionLabels.length > 0
        ? `${product.name} (${optionLabels.join(', ')})`
        : product.name;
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
      notifyAction('Ingresa nombre y precio válido', 'error');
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cartItems.length === 0 || submitting) {
      if (cartItems.length === 0) notifyAction('Agrega al menos un producto', 'error');
      return;
    }
    if (!onCreateOrder) {
      notifyAction('No se pudo conectar con la creación de pedidos', 'error');
      return;
    }

    setSubmitting(true);
    try {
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

      const now = new Date();
      const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];

      const draftOrder: Order = {
        id: `ORD-${Date.now().toString().slice(-6)}`,
        dateStr: `${String(now.getDate()).padStart(2, '0')} ${months[now.getMonth()]} - ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}hs`,
        createdAt: now.toISOString(),
        amount: finalTotal,
        currency: settings.currency || 'PEN',
        status: 'Pendiente',
        workflowStage: 'en_validacion',
        paymentCondition,
        paidAmount: paidAmt,
        pendingPaymentAmount: pendingAmt,
        salesChannel: 'WhatsApp',
        orderOrigin: 'Manual',
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
        customerDocType: docNumber.trim() ? docType : undefined,
        customerDocNumber: docNumber.trim() || undefined,
        paymentMethod: paymentMethod || undefined,
        deliveryMethod: shippingCarrier || undefined,
        shippingCarrier: shippingCarrier || undefined,
        shippingCost,
        shippingAddress: shippingAddress.trim() || undefined,
        billingType: showBilling ? billingType : undefined,
        billingCountry: showBilling ? settings.country || 'Perú' : undefined,
        billingName: showBilling ? billingName.trim() || undefined : undefined,
        billingDocType: showBilling ? (billingType === 'Factura' ? 'RUC' : docType) : undefined,
        billingDocNumber: showBilling ? billingDocNumber.trim() || undefined : undefined,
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
        const created = res.order || draftOrder;
        await onOrderCreatedSuccess?.(created);
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="conv-order-drawer-title"
      onClick={onClose}
      className="fixed inset-0 z-[115] bg-black/40 backdrop-blur-[1px] flex items-end md:items-stretch md:justify-end animate-fade-in"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-[445px] bg-white rounded-t-3xl md:rounded-none md:rounded-l-2xl shadow-2xl flex flex-col max-h-[92dvh] md:max-h-none md:h-full overflow-hidden relative"
      >
        <div className="md:hidden w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />

        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <h2 id="conv-order-drawer-title" className="text-base sm:text-lg font-bold text-slate-900">
            Nuevo pedido
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 -mr-1 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-5">
          {/* Cliente */}
          <div>
            <p className="text-xs sm:text-sm font-bold text-slate-900 mb-2.5">Cliente</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Cliente</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Nombre del cliente"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-900 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Teléfono</label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="51999999999"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-900 tabular-nums outline-none"
                />
              </div>
            </div>
          </div>

          {/* Envío y dirección opcional */}
          <div>
            <button
              type="button"
              onClick={() => setShippingOpen((v) => !v)}
              className="w-full flex items-center justify-between text-left py-1 cursor-pointer group"
            >
              <span className="text-sm font-bold text-slate-900">
                Envío y dirección <span className="font-normal text-xs text-slate-400">opcional</span>
              </span>
              <IoChevronDownOutline
                className={`w-4 h-4 text-slate-500 transition-transform ${shippingOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {shippingOpen && (
              <div className="mt-2.5 space-y-3">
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
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-700 bg-white outline-none"
                >
                  <option value="">
                    {shippingOptions.length === 0 ? 'Sin envíos configurados' : 'Tipo de envío'}
                  </option>
                  {shippingOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Documento</label>
                  <div className="flex items-center gap-2">
                    <select
                      value={docType}
                      onChange={(e) => setDocType(e.target.value as 'DNI' | 'CE' | 'RUC')}
                      className="w-24 h-10 px-2.5 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-800 bg-white outline-none"
                    >
                      <option value="DNI">DNI</option>
                      <option value="CE">CE</option>
                      <option value="RUC">RUC</option>
                    </select>
                    <input
                      type="text"
                      value={docNumber}
                      onChange={(e) => setDocNumber(e.target.value)}
                      placeholder="Número"
                      className="flex-1 min-w-0 h-10 px-3 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-900 placeholder-slate-400 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Dirección o agencia destino
                  </label>
                  <input
                    type="text"
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    placeholder="Dirección de entrega o agencia"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-900 placeholder-slate-400 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Costo de envío
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={shippingCostStr}
                    onChange={(e) => setShippingCostStr(e.target.value)}
                    placeholder="0.00"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-900 placeholder-slate-400 outline-none tabular-nums"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Productos */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-slate-900">Productos</p>
              <button
                type="button"
                onClick={() => setShowCustomItem((v) => !v)}
                className="text-xs font-semibold text-[#164e43] hover:underline cursor-pointer"
              >
                + Producto libre
              </button>
            </div>

            {showCustomItem && (
              <div className="rounded-xl border border-emerald-200 bg-[#f0fdf4]/70 p-2.5 space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={customItemName}
                    onChange={(e) => setCustomItemName(e.target.value)}
                    placeholder="Nombre producto"
                    className="col-span-2 h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 outline-none"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={customItemPrice}
                    onChange={(e) => setCustomItemPrice(e.target.value)}
                    placeholder="Precio"
                    className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 outline-none"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCustomItem(false)}
                    className="px-2.5 py-1 text-xs text-slate-600 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleAddCustomItem}
                    className="px-3 py-1 rounded-lg bg-[#164e43] text-white text-xs font-semibold cursor-pointer"
                  >
                    Agregar
                  </button>
                </div>
              </div>
            )}

            <div className="relative flex items-center">
              <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Buscar producto..."
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-900 placeholder-slate-400 outline-none"
              />
            </div>

            <div className="rounded-2xl border border-slate-200/80 p-2.5 max-h-[210px] overflow-y-auto space-y-2 bg-white">
              {settings.businessName && (
                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide px-1">
                  {settings.businessName}
                </p>
              )}
              {catalogProducts.length === 0 ? (
                <div className="py-5 text-center text-xs text-slate-400">
                  No se encontraron productos disponibles.
                </div>
              ) : (
                catalogProducts.map((prod) => {
                  const thumb = prod.imageUrl || prod.images?.[0];
                  return (
                    <div
                      key={prod.id}
                      className="flex items-center justify-between gap-2.5 px-1.5 py-1.5 rounded-xl hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={prod.name}
                            className="w-10 h-10 rounded-lg object-cover border border-slate-100 shrink-0"
                          />
                        ) : (
                          <span className="w-10 h-10 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center shrink-0">
                            <IoCubeOutline className="w-5 h-5" />
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-medium text-slate-800 truncate">
                            {prod.name}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {formatMoney(prod.price, 'PEN')}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleProductAddClick(prod)}
                        className="h-8 px-3 rounded-full bg-slate-900 hover:bg-[#164e43] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                      >
                        <IoAddOutline className="w-3.5 h-3.5" />
                        <span>Agregar</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {cartItems.length > 0 && (
              <div className="rounded-2xl border border-emerald-200/80 bg-[#f0fdf4]/60 p-3 space-y-2">
                {cartItems.map((it) => (
                  <div key={it.key} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800 truncate flex-1">{it.name}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setCartItems((prev) =>
                            prev
                              .map((x) =>
                                x.key === it.key ? { ...x, quantity: x.quantity - 1 } : x
                              )
                              .filter((x) => x.quantity > 0)
                          )
                        }
                        className="w-6 h-6 rounded-md border border-slate-200 bg-white font-bold cursor-pointer"
                      >
                        -
                      </button>
                      <span className="w-5 text-center font-bold tabular-nums">{it.quantity}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setCartItems((prev) =>
                            prev.map((x) =>
                              x.key === it.key ? { ...x, quantity: x.quantity + 1 } : x
                            )
                          )
                        }
                        className="w-6 h-6 rounded-md border border-slate-200 bg-white font-bold cursor-pointer"
                      >
                        +
                      </button>
                      <span className="w-16 text-right font-bold text-slate-900 tabular-nums">
                        {formatMoney(it.price * it.quantity, 'PEN')}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCartItems((prev) => prev.filter((x) => x.key !== it.key))
                        }
                        aria-label="Quitar producto"
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <IoTrashOutline className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pago */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1.5">
                Método de pago
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-700 bg-white outline-none"
              >
                <option value="">
                  {paymentOptions.length === 0 ? 'Sin métodos configurados' : 'Selecciona método'}
                </option>
                {paymentOptions.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1.5">
                Condición de pago
              </label>
              <select
                value={paymentCondition}
                onChange={(e) => setPaymentCondition(e.target.value as OrderPaymentCondition)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-800 bg-white outline-none"
              >
                <option value="pendiente">Pendiente</option>
                <option value="completo">Completo</option>
                <option value="parcial">Parcial</option>
                <option value="contra_entrega">Contra entrega</option>
              </select>
            </div>
          </div>

          {paymentCondition === 'parcial' && (
            <div>
              <label className="block text-xs text-slate-500 mb-1">Monto adelantado</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={paidAmountStr}
                onChange={(e) => setPaidAmountStr(e.target.value)}
                placeholder="0.00"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-900 outline-none"
              />
            </div>
          )}

          {/* Facturación */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-sm font-bold text-slate-900">Facturación</span>
            <button
              type="button"
              onClick={() => setShowBilling((v) => !v)}
              className={`px-3.5 py-2 rounded-full border text-xs font-semibold cursor-pointer transition-colors ${
                showBilling
                  ? 'bg-[#ecfdf5] border-emerald-300 text-[#164e43]'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {showBilling ? 'Ocultar facturación' : 'Agregar datos de facturación'}
            </button>
          </div>

          {showBilling && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded-xl border border-slate-200 p-3 bg-slate-50/50">
              <select
                value={billingType}
                onChange={(e) => setBillingType(e.target.value as 'Boleta' | 'Factura')}
                className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 outline-none"
              >
                <option value="Boleta">Boleta</option>
                <option value="Factura">Factura</option>
              </select>
              <input
                type="text"
                value={billingDocNumber}
                onChange={(e) => setBillingDocNumber(e.target.value)}
                placeholder="DNI / RUC"
                className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 outline-none"
              />
              <input
                type="text"
                value={billingName}
                onChange={(e) => setBillingName(e.target.value)}
                placeholder="Razón social / Nombre"
                className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 outline-none"
              />
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 bg-white flex items-center justify-between gap-3 shrink-0">
          <div>
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
              TOTAL
            </p>
            <p className="text-lg font-extrabold text-slate-950 tabular-nums">
              <span className="text-xs font-bold text-[#164e43] mr-1">S/</span>
              {finalTotal.toFixed(2)}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 cursor-pointer transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={cartItems.length === 0 || submitting}
              className="px-4 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold cursor-pointer transition-colors shadow-2xs"
            >
              {submitting ? 'Creando...' : 'Crear pedido'}
            </button>
          </div>
        </div>

        {/* Variant Picker Submodal */}
        {variantPickerProduct && (
          <div
            onClick={() => setVariantPickerProduct(null)}
            className="absolute inset-0 bg-black/40 z-30 flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm max-h-[85dvh] flex flex-col overflow-hidden bg-white rounded-2xl border border-slate-200 p-4 shadow-2xl space-y-3"
            >
              <div className="flex items-center justify-between shrink-0">
                <p className="text-sm font-bold text-slate-900 truncate pr-2">
                  {variantPickerProduct.name}
                </p>
                <button
                  type="button"
                  onClick={() => setVariantPickerProduct(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-1.5 flex-1 min-h-0 overflow-y-auto">
                {(variantPickerProduct.variants[0]?.options || []).map((opt) => (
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
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 hover:border-emerald-300 hover:bg-[#f0fdf4] flex items-center justify-between text-xs font-semibold text-slate-800 cursor-pointer transition-colors"
                  >
                    <span>{opt.name}</span>
                    <span className="text-[#164e43] tabular-nums">
                      {formatMoney(
                        Number(variantPickerProduct.price || 0) + Number(opt.price || 0),
                        'PEN'
                      )}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </form>
    </div>,
    document.body
  );
};
