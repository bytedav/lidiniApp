import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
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
  IoCubeOutline,
  IoSearchOutline,
  IoTrashOutline,
} from '../../components/Icons';
import { notifyAction } from '../../components/ActionToast';
import { formatPriceNumber } from '../../utils/formatMoney';
import { resolveProductCoverImage } from '../../../lib/variantImages';
import { hasActiveSkuMatrix, validateHybridVariantSelection } from '../../../lib/variantCombinations';
import {
  HybridVariantPicker,
  HybridVariantPickerSelection,
} from '../../components/HybridVariantPicker';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/src/components/ui/sheet';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { Label } from '@/src/components/ui/label';
import { Card } from '@/src/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/src/components/ui/select';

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
  skuId?: string | null;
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

  const catalogProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products
      .filter((p) => p.isAvailable !== false && !p.isArchived)
      .filter((p) => {
        if (!q) return true;
        if (
          p.name.toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q)
        ) {
          return true;
        }
        return (p.skus || []).some(
          (s) =>
            s.visible !== false &&
            ((s.sku || '').toLowerCase().includes(q) ||
              (s.barcode || '').toLowerCase().includes(q) ||
              (s.label || '').toLowerCase().includes(q))
        );
      });
  }, [products, productSearch]);

  const shippingOptions = useMemo(() => getMergedShippingOptions(settings), [settings]);
  const paymentOptions = useMemo(() => getMergedPaymentOptions(settings), [settings]);

  const itemsSubtotal = useMemo(() => computeItemsSubtotal(cartItems), [cartItems]);
  const shippingCost = Math.max(0, Number(shippingCostStr) || 0);
  const finalTotal = Math.max(0, +(itemsSubtotal + shippingCost).toFixed(2));

  const catalogScrollRef = useRef<HTMLDivElement | null>(null);
  const isCatalogOpen = Boolean(isOpen && conversation);
  const catalogVirtualizer = useVirtualizer({
    count: isCatalogOpen ? catalogProducts.length : 0,
    getScrollElement: () => catalogScrollRef.current,
    estimateSize: () => 56,
    gap: 6,
    overscan: 6,
    getItemKey: (idx) => catalogProducts[idx]?.id ?? idx,
  });
  const catalogVirtualItems = isCatalogOpen ? catalogVirtualizer.getVirtualItems() : [];

  useEffect(() => {
    if (!isCatalogOpen) return;
    const raf = window.requestAnimationFrame(() => catalogVirtualizer.measure());
    return () => window.cancelAnimationFrame(raf);
  }, [isCatalogOpen, catalogProducts.length, catalogVirtualizer]);

  if (!conversation) return null;

  const addCatalogProduct = (
    product: Product,
    selection?: HybridVariantPickerSelection
  ) => {
    const optionIds = selection?.optionIds || [];
    const optionLabels = selection?.optionLabels || [];
    const matchedSkuId = selection?.matchedSku?.id || null;
    const displayName =
      optionLabels.length > 0
        ? `${product.name} (${optionLabels.join(', ')})`
        : product.name;
    const key = `${product.id}_${matchedSkuId ? `sku:${matchedSkuId}_` : ''}${optionIds.slice().sort().join('-')}`;
    const price = selection ? selection.unitPrice : Number(product.price || 0);
    const img = selection?.coverImage || resolveProductCoverImage(product);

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
          variantOptionIds: optionIds,
          skuId: matchedSkuId,
          name: displayName,
          price,
          quantity: 1,
          imageUrl: img,
        },
      ];
    });
  };

  const handleProductAddClick = (product: Product) => {
    const hasVariants = Boolean(product.variants && product.variants.length > 0);
    if (hasVariants || hasActiveSkuMatrix(product)) {
      const singleGroup =
        product.variants.length === 1 && !product.variants[0].isCombinable
          ? product.variants[0]
          : null;
      const visibleSingleOpts = singleGroup
        ? (singleGroup.options || []).filter((o) => o.visible !== false)
        : [];
      if (singleGroup && visibleSingleOpts.length === 1 && singleGroup.selectionType === 'una') {
        const opt = visibleSingleOpts[0];
        const val = validateHybridVariantSelection(product, [opt.id]);
        if (val.ok) {
          addCatalogProduct(product, {
            optionIds: [opt.id],
            optionLabels: [opt.name],
            matchedSku: null,
            unitPrice: Number(opt.price || 0) > 0 ? Number(opt.price) : Number(product.price || 0),
            coverImage: opt.images?.[0] || opt.imageUrl || resolveProductCoverImage(product),
            quantity: 1,
          });
          return;
        }
      }
      setVariantPickerProduct(product);
      return;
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
          skuId: it.skuId || null,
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

  return (
    <>
      <Sheet open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-[30rem] p-0 gap-0 flex flex-col overflow-hidden"
        >
          <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <SheetHeader className="px-4 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5 pr-12 border-b border-slate-100 shrink-0">
              <SheetTitle className="text-base sm:text-lg">Nuevo pedido</SheetTitle>
            </SheetHeader>

            {/* Scrollable Form */}
            <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3.5">
              {/* Cliente */}
              <div>
                <p className="text-xs sm:text-sm font-bold text-slate-900 mb-2.5">Cliente</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-500 font-normal">Cliente</Label>
                    <Input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Nombre del cliente"
                      className="h-11 md:h-10"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-500 font-normal">Teléfono</Label>
                    <Input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="51999999999"
                      className="h-11 md:h-10 tabular-nums"
                    />
                  </div>
                </div>
              </div>

              {/* Envío y dirección opcional */}
              <div>
                <button
                  type="button"
                  onClick={() => setShippingOpen((v) => !v)}
                  className="w-full min-h-11 flex items-center justify-between text-left py-1 cursor-pointer group select-none"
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
                    <Select
                      value={shippingCarrier || undefined}
                      onValueChange={(nextCarrier) => {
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
                    >
                      <SelectTrigger className="h-11 md:h-10 font-normal text-slate-700">
                        <SelectValue
                          placeholder={
                            shippingOptions.length === 0 ? 'Sin envíos configurados' : 'Tipo de envío'
                          }
                        />
                      </SelectTrigger>
                      <SelectContent className="z-[160]">
                        {shippingOptions.map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Documento</Label>
                      <div className="flex items-center gap-2">
                        <Select
                          value={docType}
                          onValueChange={(val) => setDocType(val as 'DNI' | 'CE' | 'RUC')}
                        >
                          <SelectTrigger className="w-24 h-11 md:h-10 shrink-0">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="z-[160]">
                            <SelectItem value="DNI">DNI</SelectItem>
                            <SelectItem value="CE">CE</SelectItem>
                            <SelectItem value="RUC">RUC</SelectItem>
                          </SelectContent>
                        </Select>
                        <Input
                          type="text"
                          value={docNumber}
                          onChange={(e) => setDocNumber(e.target.value)}
                          placeholder="Número"
                          className="flex-1 min-w-0 h-11 md:h-10"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Dirección o agencia destino
                      </Label>
                      <Input
                        type="text"
                        value={shippingAddress}
                        onChange={(e) => setShippingAddress(e.target.value)}
                        placeholder="Dirección de entrega o agencia"
                        className="h-11 md:h-10"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Costo de envío</Label>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={shippingCostStr}
                        onChange={(e) => setShippingCostStr(e.target.value)}
                        placeholder="0.00"
                        className="h-11 md:h-10 tabular-nums"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Productos */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-900">Productos</p>
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    onClick={() => setShowCustomItem((v) => !v)}
                    className="px-0 h-auto text-[#164e43]"
                  >
                    + Producto libre
                  </Button>
                </div>

                {showCustomItem && (
                  <Card className="rounded-xl border-emerald-200 bg-[#f0fdf4]/70 p-2.5 space-y-2 shadow-none">
                    <div className="grid grid-cols-3 gap-2">
                      <Input
                        type="text"
                        value={customItemName}
                        onChange={(e) => setCustomItemName(e.target.value)}
                        placeholder="Nombre producto"
                        className="col-span-2 h-11 md:h-9 text-base md:text-xs"
                      />
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={customItemPrice}
                        onChange={(e) => setCustomItemPrice(e.target.value)}
                        placeholder="Precio"
                        className="h-11 md:h-9 text-base md:text-xs"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => setShowCustomItem(false)}
                      >
                        Cancelar
                      </Button>
                      <Button type="button" size="xs" onClick={handleAddCustomItem}>
                        Agregar
                      </Button>
                    </div>
                  </Card>
                )}

                <div className="relative flex items-center">
                  <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none z-10" />
                  <Input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Buscar producto..."
                    className="h-11 md:h-10 pl-9"
                  />
                </div>

                <Card className="p-2.5 space-y-2 shadow-none">
                  {settings.businessName && (
                    <p className="text-xs md:text-[0.6875rem] font-bold text-slate-500 uppercase tracking-wide px-1">
                      {settings.businessName}
                    </p>
                  )}
                  <div ref={catalogScrollRef} className="max-h-[11.25rem] overflow-y-auto space-y-2">
                    {catalogProducts.length === 0 ? (
                      <div className="py-5 text-center text-xs text-slate-400">
                        No se encontraron productos disponibles.
                      </div>
                    ) : catalogVirtualItems.length > 0 ? (
                      <div
                        style={{
                          height: `${catalogVirtualizer.getTotalSize()}px`,
                          width: '100%',
                          position: 'relative',
                        }}
                      >
                        {catalogVirtualItems.map((vi) => {
                          const prod = catalogProducts[vi.index];
                          if (!prod) return null;
                          const thumb = resolveProductCoverImage(prod);
                          return (
                            <div
                              key={prod.id}
                              data-index={vi.index}
                              ref={catalogVirtualizer.measureElement}
                              style={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                width: '100%',
                                transform: `translateY(${vi.start}px)`,
                              }}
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
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => handleProductAddClick(prod)}
                                className="rounded-full bg-slate-900 hover:bg-[#164e43] shrink-0"
                              >
                                <IoAddOutline className="w-3.5 h-3.5" />
                                <span>Agregar</span>
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      catalogProducts.slice(0, 15).map((prod) => {
                        const thumb = resolveProductCoverImage(prod);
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
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => handleProductAddClick(prod)}
                              className="rounded-full bg-slate-900 hover:bg-[#164e43] shrink-0"
                            >
                              <IoAddOutline className="w-3.5 h-3.5" />
                              <span>Agregar</span>
                            </Button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </Card>

                {cartItems.length > 0 && (
                  <Card className="border-emerald-200/80 bg-[#f0fdf4]/60 p-3 space-y-2 shadow-none">
                    {cartItems.map((it) => (
                      <div key={it.key} className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-800 truncate flex-1">{it.name}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon-xs"
                            className="w-10 h-10 md:w-6 md:h-6 font-bold"
                            onClick={() =>
                              setCartItems((prev) =>
                                prev
                                  .map((x) =>
                                    x.key === it.key ? { ...x, quantity: x.quantity - 1 } : x
                                  )
                                  .filter((x) => x.quantity > 0)
                              )
                            }
                          >
                            -
                          </Button>
                          <span className="w-5 text-center font-bold tabular-nums">{it.quantity}</span>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon-xs"
                            className="w-10 h-10 md:w-6 md:h-6 font-bold"
                            onClick={() =>
                              setCartItems((prev) =>
                                prev.map((x) =>
                                  x.key === it.key ? { ...x, quantity: x.quantity + 1 } : x
                                )
                              )
                            }
                          >
                            +
                          </Button>
                          <span className="w-16 text-right font-bold text-slate-900 tabular-nums">
                            {formatMoney(it.price * it.quantity, 'PEN')}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() =>
                              setCartItems((prev) => prev.filter((x) => x.key !== it.key))
                            }
                            aria-label="Quitar producto"
                            className="text-slate-400 hover:text-rose-600"
                          >
                            <IoTrashOutline className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </Card>
                )}
              </div>

              {/* Pago */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-900">Método de pago</Label>
                  <Select
                    value={paymentMethod || undefined}
                    onValueChange={(val) => setPaymentMethod(val)}
                  >
                    <SelectTrigger className="h-11 md:h-10 font-normal text-slate-700">
                      <SelectValue
                        placeholder={
                          paymentOptions.length === 0
                            ? 'Sin métodos configurados'
                            : 'Selecciona método'
                        }
                      />
                    </SelectTrigger>
                    <SelectContent className="z-[160]">
                      {paymentOptions.map((m) => (
                        <SelectItem key={m} value={m}>
                          {m}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-900">Condición de pago</Label>
                  <Select
                    value={paymentCondition}
                    onValueChange={(val) => setPaymentCondition(val as OrderPaymentCondition)}
                  >
                    <SelectTrigger className="h-11 md:h-10 font-normal text-slate-800">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="z-[160]">
                      <SelectItem value="pendiente">Pendiente</SelectItem>
                      <SelectItem value="completo">Completo</SelectItem>
                      <SelectItem value="parcial">Parcial</SelectItem>
                      <SelectItem value="contra_entrega">Contra entrega</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {paymentCondition === 'parcial' && (
                <div className="space-y-1">
                  <Label className="text-xs text-slate-500 font-normal">Monto adelantado</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={paidAmountStr}
                    onChange={(e) => setPaidAmountStr(e.target.value)}
                    placeholder="0.00"
                    className="h-11 md:h-10"
                  />
                </div>
              )}

              {/* Facturación */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-sm font-bold text-slate-900">Facturación</span>
                <Button
                  type="button"
                  variant={showBilling ? 'soft' : 'outline'}
                  size="sm"
                  onClick={() => setShowBilling((v) => !v)}
                  className="rounded-full"
                >
                  {showBilling ? 'Ocultar facturación' : 'Agregar datos de facturación'}
                </Button>
              </div>

              {showBilling && (
                <Card className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded-xl p-3 bg-slate-50/50 shadow-none">
                  <Select
                    value={billingType}
                    onValueChange={(val) => setBillingType(val as 'Boleta' | 'Factura')}
                  >
                    <SelectTrigger className="h-11 md:h-9 text-base md:text-xs font-normal">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="z-[160]">
                      <SelectItem value="Boleta">Boleta</SelectItem>
                      <SelectItem value="Factura">Factura</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    type="text"
                    value={billingDocNumber}
                    onChange={(e) => setBillingDocNumber(e.target.value)}
                    placeholder="DNI / RUC"
                    className="h-11 md:h-9 text-base md:text-xs"
                  />
                  <Input
                    type="text"
                    value={billingName}
                    onChange={(e) => setBillingName(e.target.value)}
                    placeholder="Razón social / Nombre"
                    className="h-11 md:h-9 text-base md:text-xs"
                  />
                </Card>
              )}
            </div>

            {/* Sticky Footer */}
            <div className="px-4 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-slate-100 bg-white flex items-center justify-between gap-2.5 shrink-0">
              <div>
                <p className="text-xs md:text-[0.65625rem] font-bold uppercase tracking-wider text-slate-400">
                  TOTAL
                </p>
                <p className="text-lg font-extrabold text-slate-950 tabular-nums">
                  <span className="text-xs font-bold text-[#164e43] mr-1">S/</span>
                  {formatPriceNumber(finalTotal)}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={cartItems.length === 0 || submitting}>
                  {submitting ? 'Creando...' : 'Crear pedido'}
                </Button>
              </div>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      {/* Variant Picker Submodal */}
      <Dialog
        open={Boolean(variantPickerProduct)}
        onOpenChange={(open) => {
          if (!open) setVariantPickerProduct(null);
        }}
      >
        <DialogContent className="sm:max-w-md max-h-[85dvh] flex flex-col overflow-hidden p-4 gap-3 z-[165]">
          <DialogHeader className="pr-8">
            <DialogTitle className="text-sm truncate">
              {variantPickerProduct?.name}
            </DialogTitle>
          </DialogHeader>
          {variantPickerProduct && (
            <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
              <HybridVariantPicker
                product={variantPickerProduct}
                currency={settings.currency || 'PEN'}
                confirmLabel="Agregar"
                onCancel={() => setVariantPickerProduct(null)}
                onConfirm={(sel) => {
                  addCatalogProduct(variantPickerProduct, sel);
                  setVariantPickerProduct(null);
                }}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};
