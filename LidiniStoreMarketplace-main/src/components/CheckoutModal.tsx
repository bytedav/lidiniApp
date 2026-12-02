import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { AnimatePresence, motion } from 'motion/react';
import {
  Loader2,
  AlertCircle,
  Banknote,
  Smartphone,
  Building2,
  CreditCard,
  MapPin,
  ExternalLink,
  MessageCircle,
  Clock,
  Truck,
  Gift,
  Tag,
  CheckCircle2,
  ShoppingBag,
  RefreshCw,
  QrCode,
} from 'lucide-react';
import {
  Store,
  CartItem,
  ShippingDeliveryType,
  ShippingZone,
  OrderPaymentCondition,
  OnlinePaymentStatus,
} from '../types/store';
import {
  formatMoney,
  buildWhatsAppTicket,
  buildWhatsAppUrl,
  generateOrderId,
  checkBusinessHours,
  getCurrencyInfo,
  getDeliveryTypeLabel,
  getShippingCostDisplay,
  getProductPrimaryImage,
} from '../utils/formatters';
import {
  createStoreOrder,
  trackStoreOrder,
} from '../services/api';
import { useTheme } from '../context/ThemeContext';
import { useCart, SelectedPaymentOption } from '../context/CartContext';
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { EdgeBackButton, EdgeCloseButton } from '@/components/ui/edge-nav-button';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Separator } from '@/components/ui/separator';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { CopyButton } from '@/components/ui/copy-button';
import { SpinningNumber } from '@/components/motion/spinning-number';
import { Confetti } from '@/components/motion/confetti';
import { useLenisModalLock } from '@/lib/use-lenis-lock';

const CHECKOUT_STEP_SPRING = {
  type: 'spring' as const,
  damping: 25,
  stiffness: 300,
};

interface CheckoutOrderItemsListProps {
  items: CartItem[];
  hideDecimals?: boolean;
  currencySymbol: string;
}

const CheckoutOrderItemsList: React.FC<CheckoutOrderItemsListProps> = React.memo(({
  items,
  hideDecimals,
  currencySymbol,
}) => {
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const shouldVirtualize = items.length > 15;

  const rowVirtualizer = useVirtualizer({
    count: shouldVirtualize ? items.length : 0,
    getScrollElement: () => scrollEl,
    estimateSize: () => 68,
    overscan: 5,
    getItemKey: (index) => items[index]?.id ?? index,
  });

  const renderItem = (item: CartItem) => (
    <div
      key={item.id}
      className="flex items-start justify-between gap-3 py-3.5 border-b border-slate-100 dark:border-neutral-700/70"
    >
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <div className="w-6 h-6 rounded bg-slate-100 dark:bg-[#2b2b2b] font-bold text-xs flex items-center justify-center text-slate-800 dark:text-neutral-200 shrink-0 border border-slate-200/80 dark:border-neutral-700">
          {item.quantity}
        </div>

        <div className="min-w-0">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white uppercase leading-snug">
            {item.product.name}
          </h4>

          {(item.selectedOptions?.length > 0 || item.product.categoryName) && (
            <p className="text-[12px] font-semibold text-slate-400 dark:text-neutral-400 uppercase tracking-wider mt-0.5">
              {item.selectedOptions && item.selectedOptions.length > 0
                ? item.selectedOptions
                    .map((o) => `${o.variantTitle}: ${o.optionName}`)
                    .join(' + ')
                : item.product.categoryName}
            </p>
          )}

          {item.notes && (
            <p className="text-xs text-slate-500 dark:text-neutral-400 italic mt-0.5">
              Nota: {item.notes}
            </p>
          )}
        </div>
      </div>

      <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums shrink-0">
        {formatMoney(item.totalPrice, hideDecimals, currencySymbol)}
      </span>
    </div>
  );

  if (!shouldVirtualize) {
    return <div className="space-y-0">{items.map(renderItem)}</div>;
  }

  return (
    <div ref={setScrollEl} data-lenis-prevent="" className="max-h-80 overflow-y-auto pr-1">
      <div className="relative w-full" style={{ height: `${rowVirtualizer.getTotalSize()}px` }}>
        {rowVirtualizer.getVirtualItems().map((virtualRow) => {
          const item = items[virtualRow.index];
          if (!item) return null;
          return (
            <div
              key={item.id}
              data-index={virtualRow.index}
              ref={rowVirtualizer.measureElement}
              className="absolute top-0 left-0 w-full"
              style={{ transform: `translateY(${virtualRow.start}px)` }}
            >
              {renderItem(item)}
            </div>
          );
        })}
      </div>
    </div>
  );
});

interface CheckoutModalProps {
  store: Store;
}

type FieldRole =
  | 'nombre'
  | 'telefono'
  | 'email'
  | 'dni'
  | 'direccion'
  | 'distrito'
  | 'ciudad'
  | 'region'
  | 'instrucciones'
  | 'custom';

function normalizeFieldToken(val: string): string {
  return (val || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function formatRequiredFieldLabel(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const norm = normalizeFieldToken(trimmed);
  if (norm === 'dni') return 'DNI';
  if (norm === 'ruc') return 'RUC';
  if (trimmed === trimmed.toLowerCase()) {
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  }
  return trimmed;
}

function detectFieldRole(label: string, systemKey?: string | null): FieldRole {
  const keyNorm = normalizeFieldToken(systemKey || '');
  if (keyNorm === 'dni' || keyNorm === 'documento') return 'dni';
  if (keyNorm === 'correo' || keyNorm === 'email') return 'email';
  if (keyNorm === 'nombre') return 'nombre';
  if (keyNorm === 'telefono' || keyNorm === 'celular') return 'telefono';
  if (keyNorm === 'direccion') return 'direccion';
  if (keyNorm === 'distrito') return 'distrito';
  if (keyNorm === 'ciudad') return 'ciudad';
  if (keyNorm === 'region') return 'region';

  const lower = normalizeFieldToken(label);

  if (lower.includes('nombre') || lower === 'cliente') return 'nombre';
  if (
    lower.includes('telefono') ||
    lower.includes('celular') ||
    lower.includes('whatsapp') ||
    lower.includes('movil') ||
    lower.includes('phone')
  ) {
    return 'telefono';
  }
  if (lower.includes('correo') || lower.includes('email') || lower.includes('e-mail')) {
    return 'email';
  }
  if (
    lower === 'dni' ||
    lower.includes('dni') ||
    lower.includes('documento de identidad') ||
    lower.includes('cedula') ||
    lower === 'ruc'
  ) {
    return 'dni';
  }
  if (lower.includes('distrito')) return 'distrito';
  if (lower.includes('ciudad') || lower.includes('provincia')) return 'ciudad';
  if (lower.includes('region') || lower.includes('departamento')) return 'region';
  if (
    lower.includes('direccion') ||
    lower.includes('domicilio') ||
    lower.includes('calle') ||
    lower.includes('ubicacion')
  ) {
    return 'direccion';
  }
  if (
    lower.includes('referencia') ||
    lower.includes('instruccion') ||
    lower.includes('aclaracion') ||
    lower.includes('indicacion') ||
    lower.includes('nota')
  ) {
    return 'instrucciones';
  }
  return 'custom';
}

interface DynamicDeliveryField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'number' | string;
  placeholder?: string | null;
  options?: string[];
  required: boolean;
  role: FieldRole;
  systemKey?: string | null;
}

function isSafeExternalHttpUrl(rawUrl?: string | null): rawUrl is string {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export const CheckoutModal: React.FC<CheckoutModalProps> = React.memo(({ store }) => {
  const { primaryColor } = useTheme();
  const { code: currencyCode, symbol: currencySymbol } = getCurrencyInfo(store.currency, store.country);
  const {
    items,
    shippingZones,
    selectedZoneId,
    setSelectedZoneId,
    selectedZone,
    selectedDeliveryTypeId,
    setSelectedDeliveryTypeId,
    selectedDeliveryType,
    paymentOptions,
    selectedPaymentOption,
    setSelectedPaymentOption,
    promotion,
    appliedAutoPromotions,
    earnedGifts,
    autoDiscountAmount,
    subtotal,
    discountAmount,
    deliveryCost,
    deliveryCostLabel,
    totalAmount,
    clearCart,
    isCheckoutOpen,
    setIsCheckoutOpen,
    setIsCartOpen,
    minPickup,
    minDelivery,
    isStoreClosed,
    closedNotice,
    canCheckout,
    minOrderWarning,
  } = useCart();

  useLenisModalLock(isCheckoutOpen);

  // Build dynamic checkout fields strictly from DB:
  // merges selectedDeliveryType.requiredFields + customGuideField + store.additionalCheckoutFields
  const dynamicFields = useMemo<DynamicDeliveryField[]>(() => {
    const fields: DynamicDeliveryField[] = [];
    const seenLabels = new Set<string>();
    const matchedStoreFieldIds = new Set<string>();
    const storeAdditional = (store.additionalCheckoutFields || []).filter(
      (f) => f && f.isActive !== false && f.label?.trim()
    );

    const findMatchingStoreField = (rawToken: string) => {
      const norm = normalizeFieldToken(rawToken);
      return storeAdditional.find(
        (cf) =>
          (cf.systemKey && normalizeFieldToken(cf.systemKey) === norm) ||
          normalizeFieldToken(cf.label) === norm
      );
    };

    if (selectedDeliveryType) {
      (selectedDeliveryType.requiredFields || []).forEach((rawReq) => {
        const trimmed = (rawReq || '').trim();
        if (!trimmed) return;
        const matched = findMatchingStoreField(trimmed);
        if (matched) {
          if (matchedStoreFieldIds.has(matched.id)) return;
          matchedStoreFieldIds.add(matched.id);
          const normLabel = normalizeFieldToken(matched.label);
          seenLabels.add(normLabel);
          fields.push({
            key: matched.id,
            label: matched.label,
            type: matched.type || 'text',
            placeholder: matched.placeholder || null,
            options: matched.options,
            required: true,
            role: detectFieldRole(matched.label, matched.systemKey),
            systemKey: matched.systemKey || null,
          });
          return;
        }

        const displayLabel = formatRequiredFieldLabel(trimmed);
        const norm = normalizeFieldToken(displayLabel);
        if (seenLabels.has(norm)) return;
        seenLabels.add(norm);
        fields.push({
          key: `req_${norm}`,
          label: displayLabel,
          type: 'text',
          placeholder: null,
          required: true,
          role: detectFieldRole(displayLabel),
        });
      });

      const guide = (selectedDeliveryType.customGuideField || '').trim();
      if (guide) {
        const normGuide = normalizeFieldToken(guide);
        if (!seenLabels.has(normGuide)) {
          seenLabels.add(normGuide);
          fields.push({
            key: `guide_${normGuide}`,
            label: guide,
            type: 'text',
            placeholder: null,
            required: false,
            role: detectFieldRole(guide),
          });
        }
      }
    }

    storeAdditional.forEach((cf) => {
      if (matchedStoreFieldIds.has(cf.id)) return;
      const normLabel = normalizeFieldToken(cf.label);
      if (seenLabels.has(normLabel)) return;
      seenLabels.add(normLabel);
      fields.push({
        key: cf.id,
        label: cf.label,
        type: cf.type || 'text',
        placeholder: cf.placeholder || null,
        options: cf.options,
        required: Boolean(cf.required),
        role: detectFieldRole(cf.label, cf.systemKey),
        systemKey: cf.systemKey || null,
      });
    });

    return fields;
  }, [selectedDeliveryType, store.additionalCheckoutFields]);

  // Show Step 1 ("Completa tu pedido") whenever DB has shipping zones, payment methods, or additional checkout fields
  const hasStep1Content =
    shippingZones.length > 0 || paymentOptions.length > 0 || dynamicFields.length > 0;

  const [step, setStep] = useState<'form' | 'detail' | 'success'>(() =>
    hasStep1Content ? 'form' : 'detail'
  );
  const [selectedRegion, setSelectedRegion] = useState<string>('');
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [focusedFieldKey, setFocusedFieldKey] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittingText, setSubmittingText] = useState('Procesando...');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [currentOrderId, setCurrentOrderId] = useState<string>(() => generateOrderId());
  const [completedOrder, setCompletedOrder] = useState<{
    orderId: string;
    orderNumber?: string | null;
    total: number;
    whatsappUrl: string;
    trackingUrl: string;
    checkoutUrl?: string | null;
    paymentCondition?: OrderPaymentCondition;
    onlinePaymentStatus?: OnlinePaymentStatus | null;
    isOnlinePayment?: boolean;
    popupBlocked: boolean;
    warning?: string | null;
  } | null>(null);
  const [isRefreshingPaymentLink, setIsRefreshingPaymentLink] = useState(false);
  const [qrModalData, setQrModalData] = useState<{
    methodName: string;
    instructions?: string;
    images: string[];
  } | null>(null);
  const submittedOrderIdsRef = useRef<Set<string>>(new Set());
  const wasCheckoutOpenRef = useRef<boolean>(false);

  const businessStatus = useMemo(() => {
    return checkBusinessHours(
      store.schedules,
      store.hasBusinessHours,
      store.businessHoursTimezone
    );
  }, [store.schedules, store.hasBusinessHours, store.businessHoursTimezone]);

  // Sync step & generate a fresh order ID every time checkout opens
  useEffect(() => {
    if (!isCheckoutOpen) {
      wasCheckoutOpenRef.current = false;
      setStep(hasStep1Content ? 'form' : 'detail');
      setErrorMessage(null);
      setFieldErrors({});
      setFocusedFieldKey(null);
      setCompletedOrder(null);
      setIsRefreshingPaymentLink(false);
      setQrModalData(null);
      return;
    }

    if (!wasCheckoutOpenRef.current) {
      wasCheckoutOpenRef.current = true;
      setCompletedOrder(null);
      setIsRefreshingPaymentLink(false);
      setQrModalData(null);
      setErrorMessage(null);
      setFieldErrors({});
      setSelectedRegion('');
      if (shippingZones.length > 1) setSelectedZoneId('');
      setStep(hasStep1Content ? 'form' : 'detail');
      setCurrentOrderId(() => {
        let nextId = generateOrderId();
        while (submittedOrderIdsRef.current.has(nextId)) {
          nextId = generateOrderId();
        }
        return nextId;
      });
    }
  }, [isCheckoutOpen, hasStep1Content]);

  useEffect(() => {
    if (!selectedZone || !selectedZone.regions || selectedZone.regions.length === 0) {
      if (selectedRegion) setSelectedRegion('');
      return;
    }
    // Con una sola región se asigna sola; con varias, el cliente debe elegirla.
    if (selectedZone.regions.length === 1) {
      if (selectedRegion !== selectedZone.regions[0]) setSelectedRegion(selectedZone.regions[0]);
      return;
    }
    if (selectedRegion && !selectedZone.regions.includes(selectedRegion)) {
      setSelectedRegion('');
    }
  }, [selectedZone, selectedRegion]);

  // El cliente debe elegir primero la región/distrito; hasta entonces no se muestra lo demás.
  const needsZoneSelection = shippingZones.length > 1 && !selectedZone;
  const needsRegionSelection =
    needsZoneSelection ||
    Boolean(
      selectedZone && selectedZone.regions && selectedZone.regions.length > 1 && !selectedRegion
    );
  const REGION_REQUIRED_MESSAGE = needsZoneSelection
    ? 'Selecciona tu zona de cobertura para continuar.'
    : 'Selecciona tu región / distrito para continuar.';
  const displayedTotal = needsRegionSelection
    ? Math.max(0, subtotal - discountAmount)
    : totalAmount;

  // Pre-fill previously entered customer details from localStorage strictly for matching DB fields
  useEffect(() => {
    if (!isCheckoutOpen || dynamicFields.length === 0) return;

    setFieldValues((prev) => {
      const next = { ...prev };
      let changed = false;
      dynamicFields.forEach((f) => {
        if (next[f.key] !== undefined) return;
        let initial = '';
        if (f.role === 'nombre') initial = localStorage.getItem('lidini_cust_name') || '';
        else if (f.role === 'telefono') initial = localStorage.getItem('lidini_cust_phone') || '';
        else if (f.role === 'email') initial = localStorage.getItem('lidini_cust_email') || '';
        else if (f.role === 'direccion') initial = localStorage.getItem('lidini_cust_address') || '';
        next[f.key] = initial;
        changed = true;
      });
      return changed ? next : prev;
    });
  }, [isCheckoutOpen, dynamicFields]);

  const handleFieldChange = (field: DynamicDeliveryField, val: string) => {
    setFieldValues((prev) => ({ ...prev, [field.key]: val }));
    setErrorMessage(null);
    setFieldErrors((prev) => {
      if (!prev[field.key]) return prev;
      const next = { ...prev };
      delete next[field.key];
      return next;
    });

    if (field.role === 'nombre') localStorage.setItem('lidini_cust_name', val);
    else if (field.role === 'telefono') localStorage.setItem('lidini_cust_phone', val);
    else if (field.role === 'email') localStorage.setItem('lidini_cust_email', val);
    else if (field.role === 'direccion') localStorage.setItem('lidini_cust_address', val);
  };

  const handleBack = () => {
    if (step === 'detail' && hasStep1Content) {
      setStep('form');
    } else {
      setIsCheckoutOpen(false);
      setIsCartOpen(true);
    }
  };

  const handleClose = () => {
    setIsCheckoutOpen(false);
    setIsCartOpen(false);
    setCompletedOrder(null);
    setIsRefreshingPaymentLink(false);
    setQrModalData(null);
    setStep(hasStep1Content ? 'form' : 'detail');
  };

  const handleRetryOnlinePaymentLink = async () => {
    if (!completedOrder?.orderId || isRefreshingPaymentLink) return;
    setIsRefreshingPaymentLink(true);
    try {
      const tracked = await trackStoreOrder(completedOrder.orderId);
      if (tracked) {
        const nextUrl = tracked.checkoutUrl || null;
        setCompletedOrder((prev) =>
          prev
            ? {
                ...prev,
                trackingUrl: tracked.trackingUrl || prev.trackingUrl,
                checkoutUrl: nextUrl,
                paymentCondition: tracked.paymentCondition || prev.paymentCondition,
                onlinePaymentStatus: tracked.onlinePaymentStatus ?? prev.onlinePaymentStatus,
              }
            : prev
        );
        if (isSafeExternalHttpUrl(nextUrl)) {
          if (!isRunningInIframe()) {
            window.location.assign(nextUrl);
          } else {
            try {
              const opened = window.open(nextUrl, '_blank');
              if (opened) {
                opened.opener = null;
              }
            } catch {
              // User can still click the updated primary "Pagar con Mercado Pago" button
            }
          }
        }
      }
    } finally {
      setIsRefreshingPaymentLink(false);
    }
  };

  const getPaymentOptionIcon = (opt: SelectedPaymentOption) => {
    const cat = (opt.category || '').toLowerCase();
    const name = (opt.name || '').toLowerCase();
    if (opt.isOnline) {
      return <CreditCard className="w-4 h-4 text-sky-500 shrink-0" />;
    }
    if (cat.includes('efectivo') || name.includes('efectivo') || name.includes('contra')) {
      return <Banknote className="w-4 h-4 text-emerald-500 shrink-0" />;
    }
    if (cat.includes('billetera') || name.includes('yape') || name.includes('plin')) {
      return <Smartphone className="w-4 h-4 text-purple-500 shrink-0" />;
    }
    if (cat.includes('transfer') || cat.includes('banco') || name.includes('bcp') || name.includes('bbva') || name.includes('interbank')) {
      return <Building2 className="w-4 h-4 text-blue-500 shrink-0" />;
    }
    return <CreditCard className="w-4 h-4 text-slate-400 shrink-0" />;
  };

  const handleProceedToDetail = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMessage(null);

    if (isStoreClosed) {
      setErrorMessage(closedNotice || 'La tienda está cerrada en este momento.');
      return;
    }

    if (needsRegionSelection) {
      setErrorMessage(REGION_REQUIRED_MESSAGE);
      return;
    }

    if (minOrderWarning) {
      setErrorMessage(minOrderWarning);
      return;
    }

    const nextErrors: Record<string, string> = {};
    for (const field of dynamicFields) {
      if (field.required) {
        const val = (fieldValues[field.key] || '').trim();
        if (!val) {
          nextErrors[field.key] = 'Este campo es requerido';
        }
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      const firstInvalidKey = dynamicFields.find((f) => nextErrors[f.key])?.key;
      if (firstInvalidKey) {
        document.getElementById(`checkout-field-${firstInvalidKey}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }
      return;
    }

    setFieldErrors({});
    setStep('detail');
  };

  const handleExecuteOrderAndWhatsApp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMessage(null);

    if (isStoreClosed) {
      setErrorMessage(closedNotice || 'La tienda está cerrada en este momento.');
      return;
    }

    if (needsRegionSelection) {
      setErrorMessage(REGION_REQUIRED_MESSAGE);
      setStep('form');
      return;
    }

    const nextErrors: Record<string, string> = {};
    for (const field of dynamicFields) {
      if (field.required) {
        const val = (fieldValues[field.key] || '').trim();
        if (!val) {
          nextErrors[field.key] = 'Este campo es requerido';
        }
      }
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setStep('form');
      return;
    }

    if (minOrderWarning) {
      setErrorMessage(minOrderWarning);
      return;
    }

    let resolvedName = '';
    let resolvedPhone = '';
    let resolvedEmail = '';
    let resolvedDocType = '';
    let resolvedDocNumber = '';
    let resolvedAddress = '';
    let resolvedDistrict = '';
    let resolvedCity = '';
    let resolvedRegion = selectedRegion || '';
    const deliveryInstructionsParts: string[] = [];
    const itemNotesParts: string[] = [];
    const customFieldsMap: Record<string, string> = {};
    const additionalFieldValues: Record<string, string> = {};

    dynamicFields.forEach((field) => {
      const val = (fieldValues[field.key] || '').trim();
      if (!val) return;
      if (field.role === 'nombre') resolvedName = val;
      else if (field.role === 'telefono') resolvedPhone = val;
      else if (field.role === 'email') resolvedEmail = val;
      else if (field.role === 'dni') {
        resolvedDocNumber = val;
        if (normalizeFieldToken(field.label).includes('dni')) {
          resolvedDocType = 'DNI';
        }
        customFieldsMap[field.label] = val;
        additionalFieldValues[field.label] = val;
      } else if (field.role === 'direccion') resolvedAddress = val;
      else if (field.role === 'distrito') resolvedDistrict = val;
      else if (field.role === 'ciudad') resolvedCity = val;
      else if (field.role === 'region') resolvedRegion = val;
      else if (field.role === 'instrucciones') deliveryInstructionsParts.push(val);
      else {
        customFieldsMap[field.label] = val;
        additionalFieldValues[field.label] = val;
      }
    });

    items.forEach((it) => {
      if (it.notes && it.notes.trim()) {
        itemNotesParts.push(`${it.product.name}: ${it.notes.trim()}`);
      }
    });

    const verifiedItems = items;
    const verifiedSubtotal = subtotal;
    const verifiedDeliveryCost = deliveryCost;
    const verifiedDeliveryCostLabel = deliveryCostLabel;
    const verifiedDiscount = discountAmount;
    const verifiedTotal = totalAmount;
    const verifiedZone: ShippingZone | null = selectedZone;
    const verifiedDeliveryType: ShippingDeliveryType | null = selectedDeliveryType;
    const verifiedPayment: SelectedPaymentOption | null = selectedPaymentOption;
    const verifiedPromotion = promotion;
    const verifiedGifts = earnedGifts;
    const verifiedAutoPromos = appliedAutoPromotions;

    const liveIsShippingToCoordinate = Boolean(
      verifiedDeliveryType &&
        (verifiedDeliveryType.costMode === 'rango' ||
          verifiedDeliveryType.costMode === 'transportista')
    );
    const livePaymentTiming = store.paymentConfig?.paymentTiming || 'al_confirmar';
    const liveShouldPayOnlineNow = Boolean(
      verifiedPayment?.isOnline &&
        livePaymentTiming === 'al_confirmar' &&
        !liveIsShippingToCoordinate
    );

    const inIframe = isRunningInIframe();
    let preOpenedTab: Window | null = null;
    if (inIframe) {
      try {
        preOpenedTab = window.open('about:blank', '_blank');
        if (preOpenedTab) {
          preOpenedTab.opener = null;
          preOpenedTab.document.title = 'Redirigiendo...';
          const msg = preOpenedTab.document.createElement('p');
          msg.style.cssText = 'font-family:sans-serif;text-align:center;margin-top:40vh;color:#334155;';
          msg.textContent = 'Redirigiendo a tu pedido...';
          preOpenedTab.document.body.appendChild(msg);
        }
      } catch {
        preOpenedTab = null;
      }
    }

    setIsSubmitting(true);
    setSubmittingText(
      liveShouldPayOnlineNow ? 'Generando enlace de pago...' : 'Registrando pedido...'
    );

    try {

      const resolvedDeliveryLabel = verifiedDeliveryType
        ? getDeliveryTypeLabel(verifiedDeliveryType)
        : '';
      const resolvedZoneName = verifiedZone?.name || '';
      const resolvedPaymentName = verifiedPayment?.isOnline
        ? 'Mercado Pago'
        : verifiedPayment?.name || '';
      const resolvedCurrency = currencyCode || 'PEN';
      const resolvedDeliveryInstructions = deliveryInstructionsParts.join(' | ');
      const resolvedNotes = itemNotesParts.join(' | ');

      let orderId = currentOrderId;
      if (!orderId || submittedOrderIdsRef.current.has(orderId)) {
        do {
          orderId = generateOrderId();
        } while (submittedOrderIdsRef.current.has(orderId));
        setCurrentOrderId(orderId);
      }

      if (resolvedName) localStorage.setItem('lidini_cust_name', resolvedName);
      if (resolvedPhone) localStorage.setItem('lidini_cust_phone', resolvedPhone);
      if (resolvedEmail) localStorage.setItem('lidini_cust_email', resolvedEmail);
      if (resolvedAddress) localStorage.setItem('lidini_cust_address', resolvedAddress);

      const resolvedPromoId =
        verifiedPromotion?.id || verifiedAutoPromos[0]?.id || verifiedGifts[0]?.id || null;
      const resolvedPromoName =
        verifiedPromotion
          ? verifiedPromotion.code || verifiedPromotion.name
          : verifiedAutoPromos[0]?.name || verifiedGifts[0]?.name || null;

      const isCashMethod =
        (verifiedPayment?.category || '').toLowerCase().includes('efectivo') ||
        (verifiedPayment?.name || '').toLowerCase().includes('efectivo') ||
        (verifiedPayment?.name || '').toLowerCase().includes('contra');
      const resolvedPaymentCondition: OrderPaymentCondition =
        verifiedPayment?.isOnline
          ? 'pendiente'
          : isCashMethod ||
            (verifiedDeliveryType?.paymentOnDelivery && !verifiedDeliveryType?.paymentAhead) ||
            store.paymentConfig?.paymentTiming === 'contraentrega'
          ? 'contra_entrega'
          : 'pendiente';

      const buildPayloadForOrderId = (targetOrderId: string) => {
        const targetTrackingUrl = `https://orders.lidini.com/?id=${targetOrderId}`;
        const itemsPayload = verifiedItems.map((item) => {
          const variantLabel =
            item.selectedOptions && item.selectedOptions.length > 0
              ? ` (${item.selectedOptions.map((o) => `${o.variantTitle}: ${o.optionName}`).join(', ')})`
              : '';
          return {
            orderId: targetOrderId,
            productId: item.productId,
            name: `${item.product.name}${variantLabel}`,
            price: item.unitPrice,
            quantity: item.quantity,
            imageUrl:
              item.selectedOptions?.find((o) => o.imageUrl)?.imageUrl ||
              getProductPrimaryImage(item.product),
            variantOptionIds: (item.selectedOptions || []).map((o) => o.optionId),
          };
        });
        return {
          trackingUrl: targetTrackingUrl,
          payload: {
            order: {
              id: targetOrderId,
              storeId: store.id,
              storeSlug: store.username,
              amount: verifiedTotal,
              currency: resolvedCurrency,
              status: 'Pendiente' as const,
              workflowStage: 'en_validacion' as const,
              paymentCondition: resolvedPaymentCondition,
              pendingPaymentAmount: verifiedTotal,
              paidAmount: 0,
              salesChannel: 'Página web',
              orderOrigin: 'Catálogo web',
              customerName: resolvedName || null,
              customerPhone: resolvedPhone || null,
              customerEmail: resolvedEmail || null,
              customerDocType: resolvedDocType || null,
              customerDocNumber: resolvedDocNumber || null,
              deliveryMethod: resolvedDeliveryLabel || null,
              shippingCarrier: verifiedDeliveryType?.carrierReference || null,
              shippingCost: verifiedDeliveryCost,
              shippingAddress: resolvedAddress || null,
              shippingDistrict: resolvedDistrict || null,
              shippingCity: resolvedCity || null,
              shippingRegion: resolvedRegion || null,
              deliveryInstructions: resolvedDeliveryInstructions || null,
              paymentMethod: resolvedPaymentName || null,
              promotionId: resolvedPromoId,
              promotionName: resolvedPromoName,
              discountAmount: verifiedDiscount,
              trackingUrl: targetTrackingUrl,
              notes: resolvedNotes || null,
              additionalFieldValues:
                Object.keys(additionalFieldValues).length > 0 ? additionalFieldValues : null,
            },
            items: itemsPayload,
            requiresOnlinePayment: liveShouldPayOnlineNow,
          },
        };
      };

      let built = buildPayloadForOrderId(orderId);
      let saveResult = await createStoreOrder(built.payload);

      // Retry once with a fresh ID if a primary-key collision occurred on orders_pkey
      if (
        !saveResult.success &&
        saveResult.errorCode === '23505' &&
        (saveResult.error || '').toLowerCase().includes('orders_pkey')
      ) {
        submittedOrderIdsRef.current.add(orderId);
        do {
          orderId = generateOrderId();
        } while (submittedOrderIdsRef.current.has(orderId));
        setCurrentOrderId(orderId);
        built = buildPayloadForOrderId(orderId);
        saveResult = await createStoreOrder(built.payload);
      }

      if (!saveResult.success) {
        const isRlsError = saveResult.errorCode === '42501';
        const isOrderNumberCollision =
          saveResult.errorCode === '23505' &&
          (saveResult.error || '').toLowerCase().includes('ordernumber');
        const friendlyReason = isOrderNumberCollision
          ? 'La plataforma reportó un conflicto al numerar el pedido (orderNumber duplicado). Intenta nuevamente en unos segundos.'
          : isRlsError
          ? 'La plataforma rechazó el registro del pedido por permisos de seguridad (RLS).'
          : saveResult.error || 'No se pudo registrar el pedido en la plataforma.';
        throw new Error(friendlyReason);
      }

      const finalOrderId = saveResult.orderData?.id || orderId;
      const finalOrderNumber = saveResult.orderData?.orderNumber || null;
      let finalTrackingUrl =
        saveResult.orderData?.trackingUrl ||
        built.trackingUrl ||
        `https://orders.lidini.com/?id=${finalOrderId}`;

      submittedOrderIdsRef.current.add(finalOrderId);
      submittedOrderIdsRef.current.add(orderId);
      const nextOrderId = (() => {
        let candidate = generateOrderId();
        while (submittedOrderIdsRef.current.has(candidate)) {
          candidate = generateOrderId();
        }
        return candidate;
      })();
      setCurrentOrderId(nextOrderId);

      // Extract Mercado Pago onlinePayments & paymentCondition returned strictly by backend API
      let checkoutUrl: string | null = saveResult.checkoutUrl || null;
      let apiPaymentCondition: OrderPaymentCondition =
        saveResult.paymentCondition ||
        saveResult.orderData?.paymentCondition ||
        resolvedPaymentCondition;
      let onlinePaymentStatus: OnlinePaymentStatus | null =
        saveResult.onlinePaymentStatus ?? null;
      let isApprovedOnlinePayment =
        apiPaymentCondition === 'completo' ||
        onlinePaymentStatus === 'approved' ||
        Boolean(saveResult.onlinePayments?.some((p) => p?.status === 'approved'));

      // Fallback: if POST /api/orders did not immediately return checkoutUrl, query GET /api/orders/track/:orderId
      // only when immediate Mercado Pago checkout is required.
      if (liveShouldPayOnlineNow && !checkoutUrl && !isApprovedOnlinePayment) {
        setSubmittingText('Obteniendo enlace de pago...');
        const tracked = await trackStoreOrder(finalOrderId);
        if (tracked) {
          checkoutUrl = tracked.checkoutUrl;
          apiPaymentCondition = tracked.paymentCondition || apiPaymentCondition;
          onlinePaymentStatus = tracked.onlinePaymentStatus ?? onlinePaymentStatus;
          if (tracked.trackingUrl) {
            finalTrackingUrl = tracked.trackingUrl;
          }
          isApprovedOnlinePayment =
            apiPaymentCondition === 'completo' ||
            onlinePaymentStatus === 'approved' ||
            tracked.onlinePayments.some((p) => p?.status === 'approved');
        }
      }

      const orderRecord = {
        id: finalOrderId,
        orderNumber: finalOrderNumber,
        storeId: store.id,
        storeSlug: store.username,
        storeName: store.businessName,
        customerName: resolvedName || null,
        customerPhone: resolvedPhone || null,
        customerEmail: resolvedEmail || null,
        customerDocType: resolvedDocType || null,
        customerDocNumber: resolvedDocNumber || null,
        deliveryMethod: resolvedDeliveryLabel || null,
        shippingCarrier: verifiedDeliveryType?.carrierReference || null,
        shippingCost: verifiedDeliveryCost,
        shippingAddress: resolvedAddress || null,
        shippingDistrict: resolvedDistrict || null,
        shippingCity: resolvedCity || null,
        shippingRegion: resolvedRegion || null,
        deliveryInstructions: resolvedDeliveryInstructions || null,
        paymentMethod: resolvedPaymentName || null,
        promotionId: resolvedPromoId,
        promotionName: resolvedPromoName,
        discountAmount: verifiedDiscount,
        amount: verifiedTotal,
        currency: resolvedCurrency,
        status: saveResult.orderData?.status || 'Pendiente',
        paymentCondition: apiPaymentCondition,
        trackingUrl: finalTrackingUrl,
        notes: resolvedNotes || null,
        createdAt: saveResult.orderData?.createdAt || new Date().toISOString(),
        items: verifiedItems.map((item) => ({
          name: item.product.name,
          quantity: item.quantity,
          price: item.totalPrice,
          categoryName: item.product.categoryName || '',
          options: item.selectedOptions.map((o) => `${o.variantTitle}: ${o.optionName}`),
          notes: item.notes || '',
        })),
        fieldValues: additionalFieldValues,
      };

      try {
        const storageKey = `lidini_orders_${store.username}`;
        const existing = JSON.parse(localStorage.getItem(storageKey) || '[]');
        localStorage.setItem(storageKey, JSON.stringify([orderRecord, ...existing.slice(0, 49)]));
        localStorage.setItem('lidini_last_order', JSON.stringify(orderRecord));
      } catch (saveErr) {
        console.warn('Could not save order to localStorage:', saveErr);
      }

      const giftDescriptions = verifiedGifts
        .map((g) => g.giftDescription || '')
        .filter(Boolean);

      const ticketMessage = buildWhatsAppTicket({
        store,
        orderId: finalOrderId,
        customerName: resolvedName || null,
        customerPhone: resolvedPhone || null,
        customerEmail: resolvedEmail || null,
        deliveryMethod: resolvedDeliveryLabel || null,
        shippingZoneName: resolvedZoneName || null,
        shippingAddress:
          [resolvedAddress, resolvedDistrict, resolvedCity, resolvedRegion]
            .filter(Boolean)
            .join(', ') || null,
        paymentMethod: resolvedPaymentName || null,
        notes: [resolvedDeliveryInstructions, resolvedNotes].filter(Boolean).join(' | ') || null,
        items: verifiedItems,
        subtotal: verifiedSubtotal,
        deliveryCost: verifiedDeliveryCost,
        deliveryCostLabel: verifiedDeliveryCostLabel || null,
        discount: verifiedDiscount,
        promotionName: resolvedPromoName,
        gifts: giftDescriptions,
        total: verifiedTotal,
        customFields: customFieldsMap,
        trackingUrl: finalTrackingUrl,
      });

      const whatsappUrl = buildWhatsAppUrl(store.whatsappNumber, ticketMessage);

      clearCart();

      const targetRedirectUrl: string | null = verifiedPayment?.isOnline
        ? liveShouldPayOnlineNow
          ? checkoutUrl && !isApprovedOnlinePayment
            ? checkoutUrl
            : null
          : whatsappUrl
        : whatsappUrl;

      let popupBlocked = false;

      if (isSafeExternalHttpUrl(targetRedirectUrl)) {
        if (!inIframe) {
          popupBlocked = false;
        } else if (preOpenedTab && !preOpenedTab.closed) {
          try {
            preOpenedTab.opener = null;
            preOpenedTab.location.replace(targetRedirectUrl);
            popupBlocked = false;
          } catch {
            popupBlocked = true;
          }
        } else {
          try {
            const opened = window.open(targetRedirectUrl, '_blank');
            if (opened) {
              opened.opener = null;
              popupBlocked = false;
            } else {
              popupBlocked = true;
            }
          } catch {
            popupBlocked = true;
          }
        }
      } else if (preOpenedTab && !preOpenedTab.closed) {
        try {
          preOpenedTab.close();
        } catch {
          // ignore
        }
      }

      setCompletedOrder({
        orderId: finalOrderId,
        orderNumber: finalOrderNumber,
        total: verifiedTotal,
        whatsappUrl,
        trackingUrl: finalTrackingUrl,
        checkoutUrl,
        paymentCondition: apiPaymentCondition,
        onlinePaymentStatus,
        isOnlinePayment: Boolean(verifiedPayment?.isOnline),
        popupBlocked,
        warning:
          saveResult.itemsSaved === false
            ? 'El pedido se registró, pero algunos ítems no pudieron guardarse en el detalle.'
            : null,
      });
      setStep('success');

      if (!inIframe && isSafeExternalHttpUrl(targetRedirectUrl)) {
        window.location.assign(targetRedirectUrl);
      }
    } catch (err: any) {
      if (preOpenedTab && !preOpenedTab.closed) {
        try {
          preOpenedTab.close();
        } catch {
          // ignore
        }
      }
      console.error('Checkout error:', err);
      setErrorMessage(err?.message || 'Error al procesar el pedido.');
    } finally {
      setIsSubmitting(false);
      setSubmittingText('Procesando...');
    }
  };

  const renderDeliveryTypeDetails = (dt: ShippingDeliveryType) => {
    const isPickup = dt.template === 'recojo_tienda';
    const freeFrom =
      dt.costMode === 'fijo' && dt.freeShippingFrom
        ? parseFloat(String(dt.freeShippingFrom))
        : NaN;
    const hasFreeFrom = !isNaN(freeFrom) && freeFrom > 0;
    const minForThisMode = isPickup ? minPickup : minDelivery;

    const paymentConditions: string[] = [];
    if (dt.paymentAhead && !dt.paymentOnDelivery) {
      paymentConditions.push('Pago por adelantado');
    } else if (!dt.paymentAhead && dt.paymentOnDelivery) {
      paymentConditions.push('Pago contra entrega');
    } else if (dt.paymentAhead && dt.paymentOnDelivery) {
      paymentConditions.push('Pago adelantado o contra entrega');
    }
    if (dt.paymentAhead && dt.allowPartialPayments && dt.partialPaymentMin) {
      paymentConditions.push(
        `Adelanto mín. ${dt.partialPaymentMin}${dt.partialPaymentUnit || '%'}`
      );
    }

    const pickupPrepLabel =
      isPickup && !dt.pickupPromiseText && dt.pickupReadyValue
        ? `Listo en ${dt.pickupReadyValue} ${dt.pickupReadyUnit || ''}${
            dt.pickupCutoffTime ? ` · Corte ${dt.pickupCutoffTime}` : ''
          }`.trim()
        : '';

    const showCarrierNote =
      dt.costMode !== 'transportista' && Boolean(dt.carrierReference?.trim());

    const visibleSchedules =
      !isPickup && dt.deliverySchedules && dt.deliverySchedules.length > 0
        ? dt.deliverySchedules
        : [];
    const visibleOtherSchedulesNote = !isPickup ? dt.otherSchedulesNote : '';

    // Group open pickupHours with identical time slots so 7 days don't bloat the card
    const groupedPickupHours: Array<{ dayRange: string; hoursText: string }> = [];
    if (isPickup && Array.isArray(dt.pickupHours) && dt.pickupHours.length > 0) {
      const shortDay = (raw: string) => {
        const clean = (raw || '').trim();
        const norm = clean.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (norm.startsWith('lun')) return 'Lun';
        if (norm.startsWith('mar')) return 'Mar';
        if (norm.startsWith('mie')) return 'Mié';
        if (norm.startsWith('jue')) return 'Jue';
        if (norm.startsWith('vie')) return 'Vie';
        if (norm.startsWith('sab')) return 'Sáb';
        if (norm.startsWith('dom')) return 'Dom';
        return clean.slice(0, 3);
      };

      const sortedDays = [...dt.pickupHours].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      let currentGroup: { firstDay: string; lastDay: string; hoursText: string } | null = null;

      for (const ph of sortedDays) {
        const validSlots = (ph.slots || []).filter((s) => s.open && s.close);
        if (!ph.isOpen || validSlots.length === 0) {
          if (currentGroup) {
            groupedPickupHours.push({
              dayRange:
                currentGroup.firstDay === currentGroup.lastDay
                  ? currentGroup.firstDay
                  : `${currentGroup.firstDay} - ${currentGroup.lastDay}`,
              hoursText: currentGroup.hoursText,
            });
            currentGroup = null;
          }
          continue;
        }

        const hoursText = validSlots.map((s) => `${s.open} - ${s.close}`).join(', ');
        const dayLabel = shortDay(ph.day);
        if (currentGroup && currentGroup.hoursText === hoursText) {
          currentGroup.lastDay = dayLabel;
        } else {
          if (currentGroup) {
            groupedPickupHours.push({
              dayRange:
                currentGroup.firstDay === currentGroup.lastDay
                  ? currentGroup.firstDay
                  : `${currentGroup.firstDay} - ${currentGroup.lastDay}`,
              hoursText: currentGroup.hoursText,
            });
          }
          currentGroup = { firstDay: dayLabel, lastDay: dayLabel, hoursText };
        }
      }

      if (currentGroup) {
        groupedPickupHours.push({
          dayRange:
            currentGroup.firstDay === currentGroup.lastDay
              ? currentGroup.firstDay
              : `${currentGroup.firstDay} - ${currentGroup.lastDay}`,
          hoursText: currentGroup.hoursText,
        });
      }
    }

    const hasDetails =
      (isPickup &&
        (Boolean(dt.pickupPointName) ||
          Boolean(dt.pickupAddress) ||
          Boolean(dt.pickupMapsUrl))) ||
      Boolean(dt.pickupPromiseText) ||
      Boolean(pickupPrepLabel) ||
      Boolean(dt.deliveryDaysMode?.trim()) ||
      groupedPickupHours.length > 0 ||
      hasFreeFrom ||
      minForThisMode > 0 ||
      showCarrierNote ||
      paymentConditions.length > 0 ||
      Boolean(visibleOtherSchedulesNote) ||
      Boolean(dt.additionalRules) ||
      visibleSchedules.length > 0;

    if (!hasDetails) return null;

    return (
      <div className="mt-2 pl-8 text-xs text-slate-600 dark:text-neutral-400 space-y-1.5">
        {isPickup && (dt.pickupPointName || dt.pickupAddress || dt.pickupMapsUrl) && (
          <div className="space-y-0.5">
            {dt.pickupPointName && (
              <p className="font-semibold text-slate-800 dark:text-neutral-200">
                {dt.pickupPointName}
              </p>
            )}
            {dt.pickupAddress && (
              <p className="text-slate-600 dark:text-neutral-400">{dt.pickupAddress}</p>
            )}
            {dt.pickupMapsUrl && (
              <a
                href={dt.pickupMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 font-semibold hover:underline"
                style={{ color: primaryColor }}
              >
                <span>Ver ubicación en mapa</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}

        {(dt.deliveryDaysMode?.trim() || groupedPickupHours.length > 0) && (
          <div className="space-y-0.5">
            {dt.deliveryDaysMode?.trim() && (
              <p className="flex items-center gap-1.5 text-slate-700 dark:text-neutral-300 font-medium">
                <Clock className="w-3.5 h-3.5 shrink-0 text-slate-400 dark:text-neutral-500" />
                <span>
                  {dt.deliveryDaysMode.trim()}
                  {groupedPickupHours.length === 1 ? ` · ${groupedPickupHours[0].hoursText}` : ''}
                </span>
              </p>
            )}
            {(groupedPickupHours.length > 1 ||
              (groupedPickupHours.length === 1 && !dt.deliveryDaysMode?.trim())) && (
              <div className={dt.deliveryDaysMode?.trim() ? 'pl-5 space-y-0.5' : 'space-y-0.5'}>
                {groupedPickupHours.map((gh, idx) => (
                  <p key={`${gh.dayRange}-${idx}`} className="text-slate-600 dark:text-neutral-400">
                    <span className="font-semibold text-slate-700 dark:text-neutral-300">
                      {gh.dayRange}:
                    </span>{' '}
                    {gh.hoursText}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {hasFreeFrom && (
          <p className="text-emerald-700 dark:text-emerald-400 font-medium">
            {subtotal >= freeFrom
              ? '¡Envío sin cargo aplicado!'
              : `Envío gratis desde ${formatMoney(freeFrom, store.hideDecimals, currencySymbol)}`}
          </p>
        )}

        {minForThisMode > 0 && (
          <p className="text-slate-600 dark:text-neutral-300">
            Pedido mínimo:{' '}
            <span className="font-semibold">
              {formatMoney(minForThisMode, store.hideDecimals, currencySymbol)}
            </span>
          </p>
        )}

        {showCarrierNote && (
          <p className="text-slate-600 dark:text-neutral-300">{dt.carrierReference}</p>
        )}

        {paymentConditions.length > 0 && (
          <p className="text-slate-500 dark:text-neutral-400">{paymentConditions.join(' · ')}</p>
        )}

        {(dt.pickupPromiseText || pickupPrepLabel) && (
          <p className="text-slate-600 dark:text-neutral-300">
            {dt.pickupPromiseText || pickupPrepLabel}
          </p>
        )}

        {visibleSchedules.length > 0 && (
          <div className="space-y-0.5">
            {visibleSchedules.map((sch) => (
              <p key={sch.id} className="text-slate-600 dark:text-neutral-400">
                <span className="font-semibold text-slate-700 dark:text-neutral-300">
                  {sch.from} - {sch.to}:
                </span>{' '}
                {sch.promise}
              </p>
            ))}
          </div>
        )}

        {visibleOtherSchedulesNote && (
          <p className="text-slate-500 dark:text-neutral-400">{visibleOtherSchedulesNote}</p>
        )}

        {dt.additionalRules && (
          <p className="text-slate-500 dark:text-neutral-400 italic">{dt.additionalRules}</p>
        )}
      </div>
    );
  };

  return (
    <Sheet open={isCheckoutOpen} onOpenChange={(open) => !open && handleClose()}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-full sm:max-w-md lg:max-w-lg p-0 gap-0 bg-white dark:bg-[#1e1e1e] text-slate-900 dark:text-white flex flex-col shadow-2xl border-l-0 sm:border-l border-slate-200 dark:border-neutral-700/70 overflow-hidden overscroll-y-contain h-full"
      >
        <SheetTitle className="sr-only">
          {step === 'form'
            ? 'Completa tu pedido'
            : step === 'detail'
            ? 'Detalle de tu compra'
            : 'Confirmación del pedido'}
        </SheetTitle>
        <SheetDescription className="sr-only">
          Proceso de compra de {store.businessName}
        </SheetDescription>

        <Confetti fire={step === 'success' && Boolean(completedOrder)} />

        <AnimatePresence mode="wait" initial={false}>
          {/* STEP 1: COMPLETA TU PEDIDO (Strictly DB-configured shipping zones, delivery fields, and payment methods) */}
          {step === 'form' && hasStep1Content && (
            <motion.div
              key="checkout-step-form"
              initial={{ opacity: 0, scale: 0.98, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 12 }}
              transition={CHECKOUT_STEP_SPRING}
              className="flex-1 flex flex-col min-h-0"
            >
              {/* Header with Back and Close buttons */}
              <div className="pt-3 px-0 pb-2 shrink-0 relative z-20">
                <div className="flex items-center justify-between">
                  <EdgeBackButton
                    onClick={handleBack}
                    aria-label="Volver a Tu Pedido"
                  />
                  <EdgeCloseButton
                    onClick={handleClose}
                    aria-label="Cerrar"
                  />
                </div>

                <h2 className="px-6 text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight mt-3">
                  Completa tu pedido
                </h2>
              </div>

              {/* Form Body */}
              <form
                data-lenis-prevent=""
                onSubmit={handleProceedToDetail}
                className="flex-1 overflow-y-auto px-6 py-3 space-y-5"
              >
                {/* 1. Shipping Zone selector (only if multiple active zones in DB) */}
                {shippingZones.length > 1 && (
                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-bold text-slate-800 dark:text-neutral-200">
                      Zona de cobertura
                    </Label>
                    <Select
                      value={selectedZone?.id || ''}
                      onValueChange={(val) => {
                        setSelectedZoneId(val);
                        setSelectedRegion('');
                        setErrorMessage(null);
                      }}
                    >
                      <SelectTrigger className="w-full h-10 bg-white dark:bg-[#242424] border-slate-300 dark:border-neutral-600 text-sm sm:text-base text-slate-900 dark:text-white">
                        <SelectValue placeholder="Selecciona tu zona de cobertura" />
                      </SelectTrigger>
                      <SelectContent title="Zona de cobertura">
                        {shippingZones.map((zone) => (
                          <SelectItem key={zone.id} value={zone.id}>
                            {zone.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {/* Region selector if the selected DB zone specifies multiple regions */}
                {selectedZone && selectedZone.regions && selectedZone.regions.length > 1 && (
                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-bold text-slate-800 dark:text-neutral-200">
                      Región / Distrito ({selectedZone.name})
                    </Label>
                    <Select
                      value={selectedRegion}
                      onValueChange={(val) => {
                        setSelectedRegion(val);
                        setErrorMessage(null);
                      }}
                    >
                      <SelectTrigger className="w-full h-10 bg-white dark:bg-[#242424] border-slate-300 dark:border-neutral-600 text-sm sm:text-base text-slate-900 dark:text-white">
                        <SelectValue placeholder="Selecciona tu región / distrito" />
                      </SelectTrigger>
                      <SelectContent title={`Región / Distrito (${selectedZone.name})`}>
                        {selectedZone.regions.filter(Boolean).map((region) => (
                          <SelectItem key={region} value={region}>
                            {region}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {/* 2. Delivery Types from DB (shipping_delivery_types) */}
                {!needsRegionSelection && selectedZone && selectedZone.deliveryTypes.length > 0 && (
                  <div className="space-y-1">
                    <Label className="text-[13px] font-bold text-slate-800 dark:text-neutral-200">
                      Método de entrega
                    </Label>
                    <RadioGroup
                      value={selectedDeliveryType?.id || ''}
                      onValueChange={(val) => setSelectedDeliveryTypeId(val)}
                      className="gap-0 mt-0.5"
                    >
                      {selectedZone.deliveryTypes.map((dt) => {
                        const isSelected = selectedDeliveryType?.id === dt.id;
                        const label = getDeliveryTypeLabel(dt);
                        const costDisplay = getShippingCostDisplay(
                          dt,
                          subtotal,
                          store.hideDecimals,
                          currencySymbol
                        );
                        const radioId = `delivery-type-${dt.id}`;

                        return (
                          <div
                            key={dt.id}
                            onClick={() => setSelectedDeliveryTypeId(dt.id)}
                            className="py-2.5 border-b border-slate-100 dark:border-neutral-700/70 flex flex-col cursor-pointer group"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3.5 min-w-0">
                                <RadioGroupItem
                                  id={radioId}
                                  value={dt.id}
                                  onClick={(e) => e.stopPropagation()}
                                  className="size-5 border-2 border-slate-300 dark:border-neutral-600"
                                  style={
                                    isSelected
                                      ? { borderColor: primaryColor, backgroundColor: primaryColor }
                                      : undefined
                                  }
                                />

                                <Label
                                  htmlFor={radioId}
                                  onClick={(e) => e.stopPropagation()}
                                  className="flex items-center gap-2 min-w-0 cursor-pointer"
                                >
                                  {dt.template === 'recojo_tienda' ? (
                                    <MapPin className="w-4 h-4 text-slate-500 dark:text-neutral-400 shrink-0" />
                                  ) : (
                                    <Truck className="w-4 h-4 text-slate-500 dark:text-neutral-400 shrink-0" />
                                  )}
                                  <span className="text-sm font-semibold text-slate-900 dark:text-neutral-100 truncate">
                                    {label}
                                  </span>
                                </Label>
                              </div>

                              {costDisplay.label && (
                                <span className="text-xs font-bold text-slate-700 dark:text-neutral-300 shrink-0 tabular-nums">
                                  {costDisplay.label}
                                </span>
                              )}
                            </div>

                            {isSelected && renderDeliveryTypeDetails(dt)}
                          </div>
                        );
                      })}
                    </RadioGroup>
                  </div>
                )}

                {/* 3. Required, Guide & Additional Checkout Fields from DB */}
                {!needsRegionSelection && dynamicFields.map((field) => {
                  const val = fieldValues[field.key] || '';
                  const fieldError = fieldErrors[field.key];
                  const isFocused = focusedFieldKey === field.key;
                  const inputType =
                    field.role === 'telefono'
                      ? 'tel'
                      : field.role === 'email'
                      ? 'email'
                      : field.type === 'number'
                      ? 'number'
                      : 'text';
                  const selectOptions = (field.options || []).filter(Boolean);

                  return (
                    <div key={field.key} id={`checkout-field-${field.key}`} className="space-y-1.5">
                      <Label
                        htmlFor={`checkout-input-${field.key}`}
                        className="flex items-center gap-1.5 text-[13px] font-bold text-slate-800 dark:text-neutral-200"
                      >
                        <span>{field.label}</span>
                        {field.required && (
                          <Badge
                            variant="secondary"
                            className="w-4 h-4 p-0 justify-center rounded-[3px] text-[12px] font-bold leading-none shrink-0 border-0"
                            style={{
                              backgroundColor: `${primaryColor || '#10b981'}1a`,
                              color: primaryColor || '#047857',
                            }}
                            aria-label="Obligatorio"
                          >
                            *
                          </Badge>
                        )}
                      </Label>

                      <div className="relative">
                        {field.type === 'textarea' ? (
                          <Textarea
                            id={`checkout-input-${field.key}`}
                            rows={2}
                            value={val}
                            placeholder={field.placeholder || undefined}
                            onFocus={() => setFocusedFieldKey(field.key)}
                            onBlur={() => setFocusedFieldKey(null)}
                            onChange={(e) => handleFieldChange(field, e.target.value)}
                            maxLength={300}
                            aria-invalid={Boolean(fieldError)}
                            style={
                              isFocused ? { borderColor: primaryColor || '#10b981' } : undefined
                            }
                            className="bg-white dark:bg-[#242424] border-slate-300 dark:border-neutral-600 text-sm sm:text-base text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 resize-none"
                          />
                        ) : field.type === 'select' && selectOptions.length > 0 ? (
                          <Select
                            value={val}
                            onValueChange={(nextVal) => handleFieldChange(field, nextVal)}
                          >
                            <SelectTrigger
                              id={`checkout-input-${field.key}`}
                              aria-invalid={Boolean(fieldError)}
                              className="w-full h-10 bg-white dark:bg-[#242424] border-slate-300 dark:border-neutral-600 text-sm sm:text-base text-slate-900 dark:text-white"
                            >
                              <SelectValue placeholder={field.placeholder || 'Seleccionar...'} />
                            </SelectTrigger>
                            <SelectContent title={field.label}>
                              {selectOptions.map((optVal) => (
                                <SelectItem key={optVal} value={optVal}>
                                  {optVal}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input
                            id={`checkout-input-${field.key}`}
                            type={inputType}
                            value={val}
                            placeholder={field.placeholder || undefined}
                            onFocus={() => setFocusedFieldKey(field.key)}
                            onBlur={() => setFocusedFieldKey(null)}
                            onChange={(e) => handleFieldChange(field, e.target.value)}
                            maxLength={150}
                            aria-invalid={Boolean(fieldError)}
                            style={
                              isFocused ? { borderColor: primaryColor || '#10b981' } : undefined
                            }
                            className="h-10 bg-white dark:bg-[#242424] border-slate-300 dark:border-neutral-600 text-sm sm:text-base text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500"
                          />
                        )}
                        {fieldError && (
                          <div className="flex items-center gap-1.5 text-[#e53935] dark:text-red-400 text-[12px] sm:text-[13px] font-medium mt-1.5">
                            <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#e53935] dark:bg-red-500 text-white text-[10px] font-black leading-none shrink-0">
                              !
                            </span>
                            <span>{fieldError}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* 4. Payment Methods strictly from DB (store_manual_payment_methods & store_payment_configs) */}
                {!needsRegionSelection && paymentOptions.length > 0 && (
                  <div className="space-y-1">
                    <Label className="text-[13px] font-bold text-slate-800 dark:text-neutral-200">
                      Forma de pago
                    </Label>

                    <RadioGroup
                      value={selectedPaymentOption?.id || ''}
                      onValueChange={(id) => {
                        const found = paymentOptions.find((p) => p.id === id);
                        if (found) setSelectedPaymentOption(found);
                      }}
                      className="gap-0 mt-0.5"
                    >
                      {paymentOptions.map((opt) => {
                        const isSelected = selectedPaymentOption?.id === opt.id;
                        const isCashOpt =
                          (opt.category || '').toLowerCase().includes('efectivo') ||
                          (opt.name || '').toLowerCase().includes('efectivo') ||
                          (opt.name || '').toLowerCase().includes('contra');
                        const methodQrImages =
                          !opt.isOnline &&
                          opt.manualMethod?.qrAttachmentEnabled !== false &&
                          Array.isArray(opt.manualMethod?.qrImages) &&
                          opt.manualMethod.qrImages.length > 0
                            ? opt.manualMethod.qrImages
                            : [];
                        const configQrImages =
                          !opt.isOnline &&
                          !isCashOpt &&
                          opt.manualMethod?.qrAttachmentEnabled !== false &&
                          store.paymentConfig?.qrAttachmentEnabled &&
                          Array.isArray(store.paymentConfig.qrImages)
                            ? store.paymentConfig.qrImages
                            : [];
                        const qrImages = methodQrImages.length > 0 ? methodQrImages : configQrImages;
                        const onlineInstruction = opt.isOnline
                          ? 'Tarjeta Crédito/Débito Yape o PagoEfectivo'
                          : '';
                        const displayInstructions = opt.instructions || onlineInstruction;
                        const paymentRadioId = `payment-opt-${opt.id}`;

                        return (
                          <div
                            key={opt.id}
                            onClick={() => setSelectedPaymentOption(opt)}
                            className="py-2.5 border-b border-slate-100 dark:border-neutral-700/70 flex flex-col cursor-pointer group"
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-3.5">
                                <RadioGroupItem
                                  id={paymentRadioId}
                                  value={opt.id}
                                  onClick={(e) => e.stopPropagation()}
                                  className="size-5 border-2 border-slate-300 dark:border-neutral-600"
                                  style={
                                    isSelected
                                      ? { borderColor: primaryColor, backgroundColor: primaryColor }
                                      : undefined
                                  }
                                />

                                <Label
                                  htmlFor={paymentRadioId}
                                  onClick={(e) => e.stopPropagation()}
                                  className="flex items-center gap-2 cursor-pointer"
                                >
                                  {getPaymentOptionIcon(opt)}
                                  <span className="text-sm font-semibold text-slate-900 dark:text-neutral-100">
                                    {opt.name}
                                  </span>
                                </Label>
                              </div>
                            </div>

                            {isSelected && (displayInstructions || qrImages.length > 0) && (
                              <div className="mt-3 pl-8 text-xs text-slate-600 dark:text-neutral-400 space-y-2.5">
                                {displayInstructions && (
                                  <p className="font-medium text-slate-700 dark:text-neutral-300 whitespace-pre-line">
                                    {displayInstructions}
                                  </p>
                                )}
                                {qrImages.length > 0 && (
                                  <div className="pt-0.5">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="xs"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setQrModalData({
                                          methodName: opt.name,
                                          instructions: displayInstructions || undefined,
                                          images: qrImages,
                                        });
                                      }}
                                      style={{
                                        borderColor: `${primaryColor || '#10b981'}45`,
                                        color: primaryColor || '#047857',
                                      }}
                                      className="bg-transparent font-semibold text-[11px] hover:bg-slate-50 dark:hover:bg-neutral-800/60"
                                    >
                                      {qrImages.length > 1 ? `ver qr o imagen (${qrImages.length})` : 'ver qr o imagen'}
                                    </Button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </RadioGroup>
                  </div>
                )}

                {/* Closed Store Blocking Warning */}
                {isStoreClosed && (
                  <Alert
                    variant="destructive"
                    className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200 text-xs"
                  >
                    <Clock className="size-4 text-rose-600 dark:text-rose-400" />
                    <AlertDescription className="text-xs text-rose-800 dark:text-rose-200">
                      {closedNotice ||
                        `La tienda está cerrada (${businessStatus.todayScheduleText || 'fuera de horario'}).`}{' '}
                      No es posible enviar pedidos mientras está cerrada.
                    </AlertDescription>
                  </Alert>
                )}

                {/* Minimum Order Warning */}
                {!needsRegionSelection && minOrderWarning && (
                  <Alert className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-xs">
                    <AlertCircle className="size-4 text-amber-600 dark:text-amber-400" />
                    <AlertDescription className="text-xs text-amber-800 dark:text-amber-200">
                      {minOrderWarning}
                    </AlertDescription>
                  </Alert>
                )}

                {/* Error Banner */}
                {errorMessage && (
                  <Alert
                    variant="destructive"
                    className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs"
                  >
                    <AlertCircle className="size-4" />
                    <AlertDescription className="text-xs text-rose-700 dark:text-rose-300">
                      {errorMessage}
                    </AlertDescription>
                  </Alert>
                )}
              </form>

              {/* Bottom Action Area */}
              <div className="p-6 bg-white dark:bg-[#1e1e1e] border-t border-slate-100 dark:border-neutral-700/70 space-y-4">
                {!needsRegionSelection && selectedDeliveryType && deliveryCostLabel && (
                  <div className="space-y-1 text-xs text-slate-500 dark:text-neutral-400">
                    <div className="flex justify-between">
                      <span>Costo de envío</span>
                      <span className="font-semibold text-slate-800 dark:text-neutral-200">
                        {deliveryCostLabel}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex justify-between items-center text-slate-900 dark:text-white">
                  <span className="text-base font-medium">Total estimado</span>
                  <SpinningNumber
                    value={formatMoney(displayedTotal, store.hideDecimals, currencySymbol)}
                    className="text-base font-bold"
                  />
                </div>

                <Button
                  type="button"
                  onClick={handleProceedToDetail}
                  disabled={!canCheckout || needsRegionSelection}
                  style={{ backgroundColor: primaryColor || '#00a4bd' }}
                  className="w-full h-12 text-white rounded-xl font-bold text-base shadow-md hover:brightness-105"
                >
                  Realizar compra
                </Button>
              </div>
            </motion.div>
          )}

          {/* STEP 2: DETALLE DE TU COMPRA */}
          {step === 'detail' && (
            <motion.div
              key="checkout-step-detail"
              initial={{ opacity: 0, scale: 0.98, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 12 }}
              transition={CHECKOUT_STEP_SPRING}
              className="flex-1 flex flex-col min-h-0"
            >
              {/* Header with Back and Close card buttons */}
              <div className="pt-3 px-0 pb-2 shrink-0 relative z-20">
                <div className="flex items-center justify-between">
                  <EdgeBackButton
                    onClick={handleBack}
                    aria-label={hasStep1Content ? 'Volver a Completa tu pedido' : 'Volver a Tu Pedido'}
                  />

                  <EdgeCloseButton
                    onClick={handleClose}
                    aria-label="Cerrar"
                  />
                </div>

                <h2 className="px-6 text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight mt-3">
                  Detalle de tu compra
                </h2>
              </div>

              {/* Detail Content */}
              <div data-lenis-prevent="" className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
                <div className="flex items-center justify-between py-3 border-b border-slate-100 dark:border-neutral-700/70">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    Estado del pago:
                  </span>
                  <Badge className="bg-[#86efac] dark:bg-emerald-950/80 text-[#14532d] dark:text-emerald-300 text-xs font-bold px-3.5 py-1 rounded border-0 h-auto">
                    Pendiente
                  </Badge>
                </div>

                <CheckoutOrderItemsList
                  items={items}
                  hideDecimals={store.hideDecimals}
                  currencySymbol={currencySymbol}
                />

                {/* Subtotal, Delivery, Promotions & Gifts Breakdown */}
                {(appliedAutoPromotions.length > 0 || earnedGifts.length > 0) && (
                  <div className="space-y-1.5">
                    {appliedAutoPromotions.map((ap) => (
                      <Badge
                        key={ap.id}
                        variant="outline"
                        className="w-full justify-start gap-1.5 px-2.5 py-2 rounded-lg h-auto whitespace-normal bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-xs font-semibold text-emerald-800 dark:text-emerald-300"
                      >
                        <Tag className="size-3.5 shrink-0" />
                        <span>Promo aplicada: {ap.name}</span>
                      </Badge>
                    ))}
                    {earnedGifts.map((gf) => (
                      <Badge
                        key={gf.id}
                        variant="outline"
                        className="w-full justify-start gap-1.5 px-2.5 py-2 rounded-lg h-auto whitespace-normal bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/60 text-xs font-semibold text-sky-800 dark:text-sky-300"
                      >
                        <Gift className="size-3.5 shrink-0" />
                        <span>Regalo incluido: {gf.giftDescription}</span>
                      </Badge>
                    ))}
                  </div>
                )}

                <Separator className="bg-slate-100 dark:bg-neutral-700/70" />

                <div className="space-y-2 text-xs text-slate-600 dark:text-neutral-400">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                      {formatMoney(subtotal, store.hideDecimals, currencySymbol)}
                    </span>
                  </div>
                  {selectedDeliveryType && deliveryCostLabel && (
                    <div className="flex justify-between">
                      <span>Costo de envío ({getDeliveryTypeLabel(selectedDeliveryType)})</span>
                      <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                        {deliveryCostLabel}
                      </span>
                    </div>
                  )}
                  {discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                      <span>
                        Descuento
                        {promotion
                          ? ` (${promotion.code || promotion.name})`
                          : autoDiscountAmount > 0 && appliedAutoPromotions[0]
                          ? ` (${appliedAutoPromotions[0].name})`
                          : ''}
                      </span>
                      <span className="font-semibold tabular-nums">
                        -{formatMoney(discountAmount, store.hideDecimals, currencySymbol)}
                      </span>
                    </div>
                  )}
                </div>

                {isStoreClosed && (
                  <Alert
                    variant="destructive"
                    className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200 text-xs"
                  >
                    <Clock className="size-4 text-rose-600 dark:text-rose-400" />
                    <AlertDescription className="text-xs text-rose-800 dark:text-rose-200">
                      {closedNotice ||
                        `La tienda está cerrada (${businessStatus.todayScheduleText || 'fuera de horario'}).`}{' '}
                      No es posible enviar pedidos mientras está cerrada.
                    </AlertDescription>
                  </Alert>
                )}

                {minOrderWarning && (
                  <Alert className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-xs">
                    <AlertCircle className="size-4 text-amber-600 dark:text-amber-400" />
                    <AlertDescription className="text-xs text-amber-800 dark:text-amber-200">
                      {minOrderWarning}
                    </AlertDescription>
                  </Alert>
                )}

                {errorMessage && (
                  <Alert
                    variant="destructive"
                    className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs"
                  >
                    <AlertCircle className="size-4" />
                    <AlertDescription className="text-xs text-rose-700 dark:text-rose-300">
                      {errorMessage}
                    </AlertDescription>
                  </Alert>
                )}
              </div>

              {/* Action Footer */}
              <div className="p-6 bg-white dark:bg-[#1e1e1e] border-t border-slate-100 dark:border-neutral-700/70 space-y-4">
                <div className="flex justify-between items-center text-slate-900 dark:text-white">
                  <span className="text-base font-medium">Total estimado</span>
                  <SpinningNumber
                    value={formatMoney(totalAmount, store.hideDecimals, currencySymbol)}
                    className="text-base font-bold"
                  />
                </div>

                <Button
                  type="button"
                  onClick={handleExecuteOrderAndWhatsApp}
                  disabled={!canCheckout || isSubmitting}
                  style={{ backgroundColor: primaryColor || '#00a4bd' }}
                  className="w-full h-12 text-white rounded-xl font-bold text-base shadow-md hover:brightness-105 gap-2.5"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="size-5 animate-spin" />
                      <span>{submittingText}</span>
                    </>
                  ) : selectedPaymentOption?.isOnline &&
                    store.paymentConfig?.onlinePaymentEnabled &&
                    store.paymentConfig?.mercadoPagoConnected &&
                    (store.paymentConfig?.paymentTiming || 'al_confirmar') === 'al_confirmar' &&
                    !(
                      selectedDeliveryType &&
                      (selectedDeliveryType.costMode === 'rango' ||
                        selectedDeliveryType.costMode === 'transportista')
                    ) ? (
                    <>
                      <CreditCard className="size-5" />
                      <span>Pagar con Mercado Pago</span>
                    </>
                  ) : (
                    <>
                      <MessageCircle className="size-5 fill-current" />
                      <span>Completar pedido</span>
                    </>
                  )}
                </Button>
              </div>
            </motion.div>
          )}

          {/* STEP 3: CONFIRMACIÓN DEL PEDIDO */}
          {step === 'success' && completedOrder && (
            <motion.div
              key="checkout-step-success"
              initial={{ opacity: 0, scale: 0.98, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 12 }}
              transition={CHECKOUT_STEP_SPRING}
              className="flex-1 flex flex-col min-h-0"
            >
              <div className="pt-3 px-0 pb-2 shrink-0 relative z-20 flex items-center justify-end">
                <EdgeCloseButton
                  onClick={handleClose}
                  aria-label="Cerrar"
                />
              </div>

              <div data-lenis-prevent="" className="flex-1 overflow-y-auto px-6 py-6 flex flex-col items-center justify-center text-center space-y-5">
                <div
                  className="w-16 h-16 rounded-full flex items-center justify-center shadow-sm"
                  style={{
                    backgroundColor: `${primaryColor || '#10b981'}1a`,
                    color: primaryColor || '#10b981',
                  }}
                >
                  <CheckCircle2 className="w-9 h-9" />
                </div>

                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5">
                    <Badge
                      variant="outline"
                      className="px-3 py-1 rounded-md text-xs font-mono font-bold bg-slate-100 dark:bg-neutral-800 text-slate-700 dark:text-neutral-200 border-slate-200 dark:border-neutral-700 h-auto"
                    >
                      #{completedOrder.orderId}
                    </Badge>
                    <CopyButton
                      value={completedOrder.orderId}
                      label="Copiar código de pedido"
                      copiedLabel="Copiado"
                      className="h-7 px-2 border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-800"
                    />
                  </div>
                  <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight pt-1">
                    ¡Pedido registrado!
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-neutral-400">
                    Total:{' '}
                    <strong className="text-slate-900 dark:text-white tabular-nums">
                      {formatMoney(completedOrder.total, store.hideDecimals, currencySymbol)}
                    </strong>
                  </p>
                  {completedOrder.isOnlinePayment && (
                    <div className="pt-1">
                      <Badge
                        className={`px-2.5 py-0.5 rounded text-xs font-semibold border-0 h-auto ${
                          completedOrder.paymentCondition === 'completo' ||
                          completedOrder.onlinePaymentStatus === 'approved'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {completedOrder.paymentCondition === 'completo' ||
                        completedOrder.onlinePaymentStatus === 'approved'
                          ? 'Pago confirmado'
                          : 'Pago pendiente'}
                      </Badge>
                    </div>
                  )}
                  {!completedOrder.popupBlocked &&
                    !completedOrder.checkoutUrl &&
                    !completedOrder.isOnlinePayment && (
                      <p className="text-xs text-slate-500 dark:text-neutral-400 pt-0.5 max-w-xs mx-auto">
                        Tu pedido quedó registrado y listo. Revisa su estado en tiempo real desde el seguimiento.
                      </p>
                    )}
                </div>

                {completedOrder.isOnlinePayment &&
                  !completedOrder.checkoutUrl &&
                  completedOrder.paymentCondition !== 'completo' &&
                  completedOrder.onlinePaymentStatus !== 'approved' && (
                    <Alert className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-xs text-center justify-center">
                      <AlertDescription className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                        El enlace de pago en línea aún no está disponible. Puedes consultarlo nuevamente o revisarlo desde tu seguimiento en vivo.
                      </AlertDescription>
                    </Alert>
                  )}

                {completedOrder.popupBlocked && (
                  <p className="text-xs text-slate-600 dark:text-neutral-300 leading-relaxed max-w-xs mx-auto">
                    {completedOrder.checkoutUrl
                      ? 'Tu pedido quedó registrado. Toca el botón de abajo para completar tu pago en Mercado Pago.'
                      : 'Tu pedido quedó registrado. Toca el botón de abajo para enviarlo por WhatsApp.'}
                  </p>
                )}

                {completedOrder.warning && (
                  <Alert className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-xs text-center justify-center">
                    <AlertDescription className="text-xs text-amber-800 dark:text-amber-200">
                      {completedOrder.warning}
                    </AlertDescription>
                  </Alert>
                )}

                <div className="w-full space-y-2.5 pt-2">
                  {completedOrder.checkoutUrl ? (
                    <>
                      <Button
                        asChild
                        style={{ backgroundColor: primaryColor || '#00a4bd' }}
                        className="w-full h-12 text-white rounded-xl font-bold text-sm sm:text-base shadow-md hover:brightness-105 gap-2"
                      >
                        <a
                          href={completedOrder.checkoutUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <CreditCard className="size-5" />
                          <span>Pagar con Mercado Pago</span>
                        </a>
                      </Button>

                      <Button
                        asChild
                        variant="outline"
                        className="w-full h-11 rounded-xl font-semibold text-sm border-slate-200 dark:border-neutral-700 text-slate-700 dark:text-neutral-200 hover:bg-slate-50 dark:hover:bg-neutral-800 gap-2"
                      >
                        <a
                          href={completedOrder.trackingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink className="size-4" />
                          <span>Ver seguimiento en vivo</span>
                        </a>
                      </Button>

                      <Button
                        asChild
                        variant="ghost"
                        className="w-full h-10 rounded-xl font-semibold text-xs text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-neutral-800/60 gap-2"
                      >
                        <a
                          href={completedOrder.whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <MessageCircle className="size-4" />
                          <span>Enviar detalle por WhatsApp</span>
                        </a>
                      </Button>
                    </>
                  ) : completedOrder.isOnlinePayment &&
                    completedOrder.paymentCondition !== 'completo' &&
                    completedOrder.onlinePaymentStatus !== 'approved' ? (
                    <>
                      <Button
                        type="button"
                        onClick={handleRetryOnlinePaymentLink}
                        disabled={isRefreshingPaymentLink}
                        style={{ backgroundColor: primaryColor || '#00a4bd' }}
                        className="w-full h-12 text-white rounded-xl font-bold text-sm sm:text-base shadow-md hover:brightness-105 gap-2"
                      >
                        {isRefreshingPaymentLink ? (
                          <>
                            <Loader2 className="size-5 animate-spin" />
                            <span>Consultando enlace...</span>
                          </>
                        ) : (
                          <>
                            <RefreshCw className="size-4" />
                            <span>Consultar enlace de pago</span>
                          </>
                        )}
                      </Button>

                      <Button
                        asChild
                        variant="outline"
                        className="w-full h-11 rounded-xl font-semibold text-sm border-slate-200 dark:border-neutral-700 text-slate-700 dark:text-neutral-200 hover:bg-slate-50 dark:hover:bg-neutral-800 gap-2"
                      >
                        <a
                          href={completedOrder.trackingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink className="size-4" />
                          <span>Ver seguimiento en vivo</span>
                        </a>
                      </Button>

                      <Button
                        asChild
                        variant="ghost"
                        className="w-full h-10 rounded-xl font-semibold text-xs text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-neutral-800/60 gap-2"
                      >
                        <a
                          href={completedOrder.whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <MessageCircle className="size-4" />
                          <span>Enviar detalle por WhatsApp</span>
                        </a>
                      </Button>
                    </>
                  ) : completedOrder.popupBlocked ? (
                    <>
                      <Button
                        asChild
                        style={{ backgroundColor: primaryColor || '#00a4bd' }}
                        className="w-full h-12 text-white rounded-xl font-bold text-sm sm:text-base shadow-md hover:brightness-105 gap-2"
                      >
                        <a
                          href={completedOrder.whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <MessageCircle className="size-5 fill-current" />
                          <span>Enviar pedido en WhatsApp</span>
                        </a>
                      </Button>

                      <Button
                        asChild
                        variant="outline"
                        className="w-full h-11 rounded-xl font-semibold text-sm border-slate-200 dark:border-neutral-700 text-slate-700 dark:text-neutral-200 hover:bg-slate-50 dark:hover:bg-neutral-800 gap-2"
                      >
                        <a
                          href={completedOrder.trackingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink className="size-4" />
                          <span>Ver seguimiento en vivo</span>
                        </a>
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        asChild
                        style={{ backgroundColor: primaryColor || '#00a4bd' }}
                        className="w-full h-12 text-white rounded-xl font-bold text-sm sm:text-base shadow-md hover:brightness-105 gap-2"
                      >
                        <a
                          href={completedOrder.trackingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink className="size-5" />
                          <span>Ver seguimiento en vivo</span>
                        </a>
                      </Button>

                      <Button
                        asChild
                        variant="outline"
                        className="w-full h-11 rounded-xl font-semibold text-sm border-slate-200 dark:border-neutral-700 text-slate-700 dark:text-neutral-200 hover:bg-slate-50 dark:hover:bg-neutral-800 gap-2"
                      >
                        <a
                          href={completedOrder.whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <MessageCircle className="size-4" />
                          <span>Reabrir WhatsApp</span>
                        </a>
                      </Button>
                    </>
                  )}

                  <Button
                    type="button"
                    variant="ghost"
                    onClick={handleClose}
                    className="w-full h-11 rounded-xl font-semibold text-sm text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-neutral-800/60 gap-2"
                  >
                    <ShoppingBag className="size-4" />
                    <span>Seguir comprando</span>
                  </Button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Mobile QR / Payment Image Preview Modal */}
        <Dialog open={Boolean(qrModalData)} onOpenChange={(open) => !open && setQrModalData(null)}>
          <DialogContent
            showCloseButton={true}
            className="max-w-sm bg-white dark:bg-[#222222] text-slate-900 dark:text-white rounded-2xl shadow-2xl border border-slate-200 dark:border-neutral-700 p-5 gap-4"
          >
            {qrModalData && (
              <>
                <DialogHeader className="text-left">
                  <DialogTitle className="flex items-center gap-2 text-base font-bold pr-14">
                    <QrCode className="size-4 shrink-0" style={{ color: primaryColor || '#10b981' }} />
                    <span className="truncate">{qrModalData.methodName}</span>
                  </DialogTitle>
                  <DialogDescription className="sr-only">
                    Imagen o código QR para {qrModalData.methodName}
                  </DialogDescription>
                </DialogHeader>

                <div data-lenis-prevent="" className="space-y-3 max-h-[60vh] overflow-y-auto">
                  {qrModalData.images.map((qrUrl, qIdx) => (
                    <a
                      key={`${qrUrl}-modal-${qIdx}`}
                      href={qrUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block rounded-xl overflow-hidden border border-slate-200 dark:border-neutral-700 bg-white p-2"
                      title="Abrir imagen en tamaño completo"
                    >
                      <img
                        src={qrUrl}
                        alt={`Código QR ${qrModalData.methodName}`}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full max-h-72 object-contain mx-auto rounded-lg"
                      />
                    </a>
                  ))}
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>
      </SheetContent>
    </Sheet>
  );
});

