import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  Order,
  OrderPaymentCondition,
  Product,
  Promotion,
  StoreSettings,
} from '../../types';
import { fetchPromotions } from '../../services/promotionService';
import { resolveProductCoverImage } from '../../../lib/variantImages';
import { hasActiveSkuMatrix, validateHybridVariantSelection } from '../../../lib/variantCombinations';
import {
  HybridVariantPicker,
  HybridVariantPickerSelection,
} from '../../components/HybridVariantPicker';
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
  IoCubeOutline,
  IoFlaskOutline,
  IoPricetagOutline,
  IoSearchOutline,
  IoTrashOutline,
} from '../../components/Icons';
import { notifyAction } from '../../components/ActionToast';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';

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
  skuId?: string | null;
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

  const shippingOptions = useMemo(() => getMergedShippingOptions(settings), [settings]);
  const paymentOptions = useMemo(() => getMergedPaymentOptions(settings), [settings]);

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

  const selectedPromo = useMemo(
    () => promotions.find((p) => p.id === selectedPromotionId) || null,
    [promotions, selectedPromotionId]
  );

  const itemsSubtotal = useMemo(() => computeItemsSubtotal(cartItems), [cartItems]);
  const shippingCost = Math.max(0, Number(shippingCostStr) || 0);
  const promoDiscount = useMemo(() => {
    if (selectedPromo) {
      return computePromotionDiscount(cartItems, selectedPromo, products);
    }
    return Math.max(0, Number(manualDiscountStr) || 0);
  }, [cartItems, selectedPromo, manualDiscountStr, products]);

  const finalTotal = Math.max(0, +(itemsSubtotal + shippingCost - promoDiscount).toFixed(2));

  const catalogScrollRef = useRef<HTMLDivElement | null>(null);
  const catalogVirtualizer = useVirtualizer({
    count: open ? catalogProducts.length : 0,
    getScrollElement: () => catalogScrollRef.current,
    estimateSize: () => 60,
    overscan: 6,
    getItemKey: (idx) => catalogProducts[idx]?.id ?? idx,
  });
  const catalogVirtualItems = open ? catalogVirtualizer.getVirtualItems() : [];

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => catalogVirtualizer.measure());
    return () => window.cancelAnimationFrame(raf);
  }, [open, catalogProducts.length, catalogVirtualizer]);

  if (!open) return null;

  const addCatalogProduct = (
    product: Product,
    selection?: HybridVariantPickerSelection
  ) => {
    const optionIds = selection?.optionIds || [];
    const optionLabels = selection?.optionLabels || [];
    const matchedSkuId = selection?.matchedSku?.id || null;
    const displayName =
      optionLabels.length > 0 ? `${product.name} (${optionLabels.join(', ')})` : product.name;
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

    setIsSubmitting(true);
    try {
      const effectiveCarrier = shippingCarrier;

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
        customerDocType: docNumber.trim() ? docType : undefined,
        customerDocNumber: docNumber.trim() || undefined,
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
        onClose();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !isSubmitting) onClose();
      }}
    >
      <DialogContent className="w-full h-dvh max-w-none rounded-none sm:h-auto sm:w-[calc(100%-2rem)] sm:max-w-4xl p-0 gap-0 overflow-hidden sm:max-h-[94dvh] sm:rounded-3xl flex flex-col">
        {/* Header */}
        <DialogHeader className="px-4 sm:px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5 sm:py-2.5 pr-12 border-b border-slate-100 text-left space-y-0 shrink-0">
          <div className="flex items-center gap-2.5">
            <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
              {initialPreset === 'caja' ? 'Nuevo pedido en Caja' : 'Nuevo pedido'}
            </DialogTitle>
            {isTestOrder && (
              <Badge variant="warning" size="xs" className="font-bold">
                De prueba
              </Badge>
            )}
          </div>
          <DialogDescription className="sr-only">
            Completa los datos del cliente, productos y pago para crear el pedido
          </DialogDescription>
        </DialogHeader>

        {/* Scrollable Form */}
        <form onSubmit={handleCreate} className="flex flex-col min-h-0 flex-1">
          <div className="overflow-y-auto px-4 sm:px-5 py-3 space-y-3.5 flex-1">
            {/* Cliente */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Cliente</h3>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => setIsTestOrder((v) => !v)}
                  className={`h-11 sm:h-7 px-3 sm:px-2.5 rounded-lg gap-1.5 font-semibold select-none active:scale-[0.98] ${
                    isTestOrder
                      ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 hover:text-amber-900'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  <IoFlaskOutline className="w-3.5 h-3.5" />
                  <span>Pedido de prueba</span>
                </Button>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Canal de venta
                </Label>
                <Select value={salesChannel || undefined} onValueChange={setSalesChannel}>
                  <SelectTrigger
                    className={`w-full h-11 sm:h-10 rounded-xl text-base sm:text-sm bg-white ${
                      salesChannel ? 'border-slate-200 text-slate-900' : 'border-[#164e43]/60 text-slate-500'
                    }`}
                  >
                    <SelectValue placeholder="Selecciona canal" />
                  </SelectTrigger>
                  <SelectContent>
                    {SALES_CHANNELS.map((ch) => (
                      <SelectItem key={ch} value={ch}>
                        {ch}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="manual-order-phone" className="text-xs font-semibold text-slate-700">
                    Teléfono
                  </Label>
                  <Input
                    id="manual-order-phone"
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Ej: +51 987 654 321"
                    className="h-11 sm:h-10 text-base sm:text-sm rounded-xl border-slate-200 tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="manual-order-name" className="text-xs font-semibold text-slate-700">
                    Cliente <span className="text-slate-400 font-normal">opcional</span>
                  </Label>
                  <Input
                    id="manual-order-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Cliente"
                    className="h-11 sm:h-10 text-base sm:text-sm rounded-xl border-slate-200"
                  />
                </div>
              </div>
            </section>

            {/* Envío y dirección (collapsible) */}
            <section className="border border-slate-200 rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShippingOpen((v) => !v)}
                className="w-full min-h-11 px-3.5 py-2.5 bg-slate-50/60 hover:bg-slate-50 flex items-center justify-between text-left cursor-pointer transition-colors"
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
                <div className="p-3 space-y-2.5 border-t border-slate-200 bg-white">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-slate-700">
                        Tipo de envío
                      </Label>
                      <Select
                        value={shippingCarrier || '__none__'}
                        onValueChange={(val) => {
                          const nextCarrier = val === '__none__' ? '' : val;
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
                        <SelectTrigger className="w-full h-11 sm:h-10 rounded-xl border-slate-200 bg-white text-base sm:text-sm">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">
                            {shippingOptions.length === 0 ? 'Sin envíos configurados' : 'Selecciona envío'}
                          </SelectItem>
                          {shippingOptions.map((opt) => (
                            <SelectItem key={opt} value={opt}>
                              {opt}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {shippingOptions.length === 0 && (
                        <p className="text-xs sm:text-[0.6875rem] text-amber-700">
                          Configura tus zonas y modalidades en Ajustes → Envíos y plazos.
                        </p>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="manual-order-shipping-cost" className="text-xs font-semibold text-slate-700">
                        Costo de envío (S/)
                      </Label>
                      <Input
                        id="manual-order-shipping-cost"
                        type="number"
                        min="0"
                        step="0.10"
                        value={shippingCostStr}
                        onChange={(e) => setShippingCostStr(e.target.value)}
                        placeholder="0.00"
                        className="h-11 sm:h-10 text-base sm:text-sm rounded-xl border-slate-200 tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-slate-700">
                        Documento
                      </Label>
                      <Select value={docType} onValueChange={(v) => setDocType(v as 'DNI' | 'CE' | 'RUC')}>
                        <SelectTrigger className="w-full h-11 sm:h-10 rounded-xl border-slate-200 bg-white text-base sm:text-sm">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="DNI">DNI</SelectItem>
                          <SelectItem value="CE">CE</SelectItem>
                          <SelectItem value="RUC">RUC</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-2 space-y-1.5">
                      <Label htmlFor="manual-order-doc-number" className="text-xs font-semibold text-slate-700">
                        Número de documento
                      </Label>
                      <Input
                        id="manual-order-doc-number"
                        type="text"
                        value={docNumber}
                        onChange={(e) => setDocNumber(e.target.value)}
                        placeholder="Ej: 74561234"
                        className="h-11 sm:h-10 text-base sm:text-sm rounded-xl border-slate-200 tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="manual-order-address" className="text-xs font-semibold text-slate-700">
                        Dirección o agencia destino
                      </Label>
                      <Input
                        id="manual-order-address"
                        type="text"
                        value={shippingAddress}
                        onChange={(e) => setShippingAddress(e.target.value)}
                        placeholder="Av. / Jr. / Agencia..."
                        className="h-11 sm:h-10 text-base sm:text-sm rounded-xl border-slate-200"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="manual-order-district" className="text-xs font-semibold text-slate-700">
                        Distrito / Ciudad
                      </Label>
                      <Input
                        id="manual-order-district"
                        type="text"
                        value={shippingDistrict}
                        onChange={(e) => setShippingDistrict(e.target.value)}
                        placeholder="Ej: Miraflores, Lima"
                        className="h-11 sm:h-10 text-base sm:text-sm rounded-xl border-slate-200"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="manual-order-notes" className="text-xs font-semibold text-slate-700">
                      Notas del pedido
                    </Label>
                    <Input
                      id="manual-order-notes"
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Instrucciones especiales de empaque o entrega..."
                      className="h-11 sm:h-10 text-base sm:text-sm rounded-xl border-slate-200"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Productos */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">Productos</h3>
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  onClick={() => setShowCustomItem((v) => !v)}
                  className="min-h-11 sm:min-h-0 h-auto p-0 text-xs font-semibold text-[#164e43]"
                >
                  + Agregar producto personalizado
                </Button>
              </div>

              {showCustomItem && (
                <div className="p-3.5 rounded-xl border border-emerald-200 bg-[#ecfdf5]/40 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-6 space-y-1">
                    <Label htmlFor="custom-item-name" className="text-xs sm:text-[0.6875rem] font-semibold text-slate-700">
                      Nombre del producto
                    </Label>
                    <Input
                      id="custom-item-name"
                      type="text"
                      value={customItemName}
                      onChange={(e) => setCustomItemName(e.target.value)}
                      placeholder="Ej: Servicio express / Ítem especial"
                      className="h-11 sm:h-9 rounded-lg border-slate-200 bg-white text-base sm:text-xs"
                    />
                  </div>
                  <div className="sm:col-span-3 space-y-1">
                    <Label htmlFor="custom-item-price" className="text-xs sm:text-[0.6875rem] font-semibold text-slate-700">
                      Precio (S/)
                    </Label>
                    <Input
                      id="custom-item-price"
                      type="number"
                      min="0"
                      step="0.10"
                      value={customItemPrice}
                      onChange={(e) => setCustomItemPrice(e.target.value)}
                      placeholder="0.00"
                      className="h-11 sm:h-9 rounded-lg border-slate-200 bg-white text-base sm:text-xs tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleAddCustomItem}
                      className="w-full h-11 sm:h-9 rounded-lg text-xs font-bold"
                    >
                      Añadir
                    </Button>
                  </div>
                </div>
              )}

              {/* Search catalog */}
              <div className="relative">
                <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Buscar producto..."
                  className="h-11 sm:h-10 text-base sm:text-sm pl-10 rounded-xl border-slate-200"
                />
              </div>

              {/* Product List */}
              <div ref={catalogScrollRef} className="border border-slate-200 rounded-2xl max-h-56 overflow-y-auto">
                {catalogProducts.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    No se encontraron productos en tu catálogo.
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
                      const product = catalogProducts[vi.index];
                      if (!product) return null;
                      const thumb = resolveProductCoverImage(product);
                      return (
                        <div
                          key={product.id}
                          data-index={vi.index}
                          ref={catalogVirtualizer.measureElement}
                          style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: '100%',
                            transform: `translateY(${vi.start}px)`,
                          }}
                          className="p-2.5 flex items-center justify-between gap-2.5 border-b border-slate-100"
                        >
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
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleProductAddClick(product)}
                            className="h-11 sm:h-8 rounded-xl bg-[#18181b] hover:bg-zinc-800 text-white text-xs font-bold shrink-0 gap-1 select-none active:scale-[0.98]"
                          >
                            <IoAddOutline className="w-4 h-4" />
                            <span>Agregar</span>
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {catalogProducts.slice(0, 15).map((product) => {
                      const thumb = resolveProductCoverImage(product);
                      return (
                        <div key={product.id} className="p-2.5 flex items-center justify-between gap-2.5">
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
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleProductAddClick(product)}
                            className="h-11 sm:h-8 rounded-xl bg-[#18181b] hover:bg-zinc-800 text-white text-xs font-bold shrink-0 gap-1 select-none active:scale-[0.98]"
                          >
                            <IoAddOutline className="w-4 h-4" />
                            <span>Agregar</span>
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Variant Picker Inline */}
              {variantPickerProduct && (
                <div className="p-3.5 rounded-2xl border border-[#164e43]/30 bg-[#ecfdf5]/50 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-slate-900">
                      Configurar {variantPickerProduct.name}
                    </div>
                  </div>
                  <HybridVariantPicker
                    product={variantPickerProduct}
                    currency={settings.currency || 'PEN'}
                    confirmLabel="Agregar al pedido"
                    onCancel={() => setVariantPickerProduct(null)}
                    onConfirm={(sel) => {
                      addCatalogProduct(variantPickerProduct, sel);
                      setVariantPickerProduct(null);
                    }}
                  />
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
                      <div key={it.key} className="p-3 flex items-center justify-between gap-2.5 flex-wrap">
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
                              className="w-11 h-11 sm:w-8 sm:h-8 flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer font-bold select-none active:scale-[0.98]"
                            >
                              −
                            </button>
                            <span className="w-8 text-center text-xs font-bold text-slate-900 tabular-nums">
                              {it.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(it.key, 1)}
                              className="w-11 h-11 sm:w-8 sm:h-8 flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer font-bold select-none active:scale-[0.98]"
                            >
                              +
                            </button>
                          </div>
                          <div className="w-20 text-right text-sm font-bold text-slate-900 tabular-nums">
                            {formatMoney(it.price * it.quantity)}
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => removeCartItem(it.key)}
                            aria-label="Eliminar producto"
                            className="h-11 w-11 sm:h-8 sm:w-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          >
                            <IoTrashOutline className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Pago */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Método de pago
                </Label>
                <Select
                  value={paymentMethod || '__none__'}
                  onValueChange={(val) => setPaymentMethod(val === '__none__' ? '' : val)}
                >
                  <SelectTrigger className="w-full h-11 sm:h-10 rounded-xl border-slate-200 bg-white text-base sm:text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">
                      {paymentOptions.length === 0 ? 'Sin métodos configurados' : 'Selecciona método'}
                    </SelectItem>
                    {paymentOptions.map((pm) => (
                      <SelectItem key={pm} value={pm}>
                        {pm}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {paymentOptions.length === 0 && (
                  <p className="text-xs sm:text-[0.6875rem] text-amber-700">
                    Activa tus métodos de pago en Ajustes → Métodos de pago.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Condición de pago
                </Label>
                <Select
                  value={paymentCondition}
                  onValueChange={(v) => setPaymentCondition(v as OrderPaymentCondition)}
                >
                  <SelectTrigger className="w-full h-11 sm:h-10 rounded-xl border-slate-200 bg-white text-base sm:text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pendiente">Pendiente</SelectItem>
                    <SelectItem value="parcial">Pago parcial</SelectItem>
                    <SelectItem value="completo">Pago completado</SelectItem>
                    <SelectItem value="contra_entrega">Pago contra entrega</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {paymentCondition === 'parcial' && (
                <div className="md:col-span-2 p-3.5 rounded-xl border border-sky-200 bg-sky-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-900">Monto pagado / adelantado</div>
                    <div className="text-xs sm:text-[0.6875rem] text-slate-600 tabular-nums">
                      Saldo por cobrar: {formatMoney(Math.max(0, finalTotal - (Number(paidAmountStr) || 0)))}
                    </div>
                  </div>
                  <Input
                    type="number"
                    min="0"
                    max={finalTotal}
                    step="0.10"
                    value={paidAmountStr}
                    onChange={(e) => setPaidAmountStr(e.target.value)}
                    placeholder="0.00"
                    className="w-full sm:w-40 h-11 sm:h-9 text-base sm:text-sm rounded-lg border-slate-200 bg-white font-semibold tabular-nums"
                  />
                </div>
              )}
            </section>

            {/* Promoción / Descuento */}
            <section className="border border-slate-200 rounded-2xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <IoPricetagOutline className="w-4 h-4 text-[#164e43]" />
                  <span>Promoción o descuento</span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => setShowPromoSection((v) => !v)}
                  className="h-11 sm:h-7 px-3 sm:px-2.5 rounded-xl text-xs font-semibold"
                >
                  {showPromoSection ? 'Ocultar' : 'Aplicar promoción'}
                </Button>
              </div>

              {showPromoSection && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Promoción activa
                    </Label>
                    <Select
                      value={selectedPromotionId || '__none__'}
                      onValueChange={(val) => {
                        const next = val === '__none__' ? '' : val;
                        setSelectedPromotionId(next);
                        if (next) setManualDiscountStr('');
                      }}
                    >
                      <SelectTrigger className="w-full h-11 sm:h-9 rounded-xl border-slate-200 bg-white text-base sm:text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">Sin promoción</SelectItem>
                        {promotions.map((pr) => (
                          <SelectItem key={pr.id} value={pr.id}>
                            {pr.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="manual-order-discount" className="text-xs font-semibold text-slate-700">
                      Descuento manual (S/)
                    </Label>
                    <Input
                      id="manual-order-discount"
                      type="number"
                      min="0"
                      step="0.10"
                      disabled={Boolean(selectedPromotionId)}
                      value={manualDiscountStr}
                      onChange={(e) => setManualDiscountStr(e.target.value)}
                      placeholder="0.00"
                      className="h-11 sm:h-9 rounded-xl border-slate-200 bg-white disabled:bg-slate-50 text-base sm:text-xs tabular-nums"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Facturación */}
            <section className="border border-slate-200 rounded-2xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-slate-900">Facturación</h3>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => setShowBilling((v) => !v)}
                  className="h-11 sm:h-7 px-3 sm:px-2.5 rounded-xl text-xs font-semibold"
                >
                  {showBilling ? 'Quitar facturación' : 'Agregar datos de facturación'}
                </Button>
              </div>

              {showBilling && (
                <div className="space-y-2.5 pt-1">
                  <div className="grid grid-cols-3 gap-2">
                    {(['Boleta', 'Factura', 'Nota de venta'] as const).map((bt) => (
                      <Button
                        key={bt}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setBillingType(bt);
                          if (bt === 'Factura') setBillingDocType('RUC');
                        }}
                        className={`h-11 sm:h-8 rounded-xl text-xs font-bold ${
                          billingType === bt
                            ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43] hover:bg-[#ecfdf5] hover:text-[#164e43]'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {bt}
                      </Button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="billing-country" className="text-xs font-semibold text-slate-700">
                        País
                      </Label>
                      <Input
                        id="billing-country"
                        type="text"
                        value={billingCountry}
                        onChange={(e) => setBillingCountry(e.target.value)}
                        className="h-11 sm:h-10 rounded-xl border-slate-200 text-base sm:text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Tipo doc.
                      </Label>
                      <Select
                        value={billingDocType}
                        onValueChange={(v) => setBillingDocType(v as 'DNI' | 'RUC' | 'CE')}
                      >
                        <SelectTrigger className="w-full h-11 sm:h-10 rounded-xl border-slate-200 bg-white text-base sm:text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="DNI">DNI</SelectItem>
                          <SelectItem value="RUC">RUC</SelectItem>
                          <SelectItem value="CE">CE</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="billing-doc-number" className="text-xs font-semibold text-slate-700">
                        Número doc.
                      </Label>
                      <Input
                        id="billing-doc-number"
                        type="text"
                        value={billingDocNumber}
                        onChange={(e) => setBillingDocNumber(e.target.value)}
                        placeholder={billingDocType === 'RUC' ? '20...' : 'Número'}
                        className="h-11 sm:h-10 rounded-xl border-slate-200 text-base sm:text-xs tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="billing-name" className="text-xs font-semibold text-slate-700">
                      {billingType === 'Factura' ? 'Razón social' : 'Nombre completo'}
                    </Label>
                    <Input
                      id="billing-name"
                      type="text"
                      value={billingName}
                      onChange={(e) => setBillingName(e.target.value)}
                      placeholder="Nombre o razón social para el comprobante"
                      className="h-11 sm:h-10 rounded-xl border-slate-200 text-base sm:text-xs"
                    />
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Sticky Footer */}
          <DialogFooter className="px-4 sm:px-5 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:py-2.5 border-t border-slate-200 bg-white flex-col sm:flex-row items-stretch sm:items-center justify-between sm:justify-between gap-2.5 sm:gap-3 shrink-0">
            <div className="flex items-baseline justify-between sm:block">
              <div className="text-xs sm:text-[0.6875rem] font-bold uppercase tracking-wider text-slate-500">
                TOTAL
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-xl font-extrabold text-[#164e43] tabular-nums">
                  {formatMoney(finalTotal)}
                </span>
                {(promoDiscount > 0 || shippingCost > 0) && (
                  <span className="text-[0.6875rem] text-slate-500 tabular-nums hidden sm:inline">
                    (Prod: {formatMoney(itemsSubtotal)}
                    {shippingCost > 0 ? ` + Envío: ${formatMoney(shippingCost)}` : ''}
                    {promoDiscount > 0 ? ` - Desc: ${formatMoney(promoDiscount)}` : ''})
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isSubmitting}
                className="flex-1 sm:flex-none h-11 sm:h-9 rounded-xl text-sm font-semibold select-none active:scale-[0.98]"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting || cartItems.length === 0 || !salesChannel}
                className="flex-1 sm:flex-none h-11 sm:h-9 rounded-xl text-sm font-bold select-none active:scale-[0.98]"
              >
                {isSubmitting ? 'Creando...' : 'Crear pedido'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
