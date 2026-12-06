import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Order,
  OrderItem,
  OrderOnlinePaymentSummary,
  OrderPaymentCondition,
  OrderWorkflowStage,
  Product,
  Promotion,
  StoreSettings,
} from '../../types';
import type { OrderRouteSection } from '../../routing/dashboardRoutes';
import { fetchPromotions } from '../../services/promotionService';
import { resolveProductCoverImage } from '../../../lib/variantImages';
import { hasActiveSkuMatrix } from '../../../lib/variantCombinations';
import {
  HybridVariantPicker,
  HybridVariantPickerSelection,
} from '../../components/HybridVariantPicker';
import {
  downloadComandaA4,
  downloadComandaTicket,
  downloadOrderPdf,
  downloadOrdersDispatchPdf,
} from '../../utils/orderPdfGenerator';
import {
  ACTIVE_PROGRESS_STAGES,
  computeItemsSubtotal,
  computePromotionDiscount,
  formatMoney,
  getCurrencySymbol,
  getEffectiveCarrier,
  getEffectiveChannel,
  getEffectiveOrigin,
  getEffectivePaymentCondition,
  getEffectiveWorkflowStage,
  getItemImage,
  getMergedPaymentOptions,
  getMergedShippingOptions,
  getNextWorkflowAction,
  getOrderDisplayNumber,
  getOrderUnitsCount,
  isMercadoPagoPaymentMethod,
  PAYMENT_CONDITION_META,
  STAGE_META,
} from './orderHelpers';
import { StageIcon, StageStatusMenu } from './StageStatusMenu';
import { Spinner } from '../../components/ui/spinner';
import {
  IoAddOutline,
  IoArrowBackOutline,
  IoCheckmarkCircle,
  IoCheckmarkOutline,
  IoChevronDownOutline,
  IoChevronUpOutline,
  IoCloseOutline,
  IoCreateOutline,
  IoCubeOutline,
  IoFlaskOutline,
  IoInformationCircleOutline,
  IoLocationOutline,
  IoLockClosedOutline,
  IoPencilOutline,
  IoPersonOutline,
  IoPricetagOutline,
  IoPrintOutline,
  IoReceiptOutline,
  IoSearchOutline,
  IoTimeOutline,
  IoTrashOutline,
} from '../../components/Icons';
import { notifyAction } from '../../components/ActionToast';
import { MercadoPagoPaymentLinkPanel } from '../../components/MercadoPagoPaymentLinkPanel';
import { resolveStorePermissions } from '../../utils/rolePermissions';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '../../components/ui/sheet';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../../components/ui/popover';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { RadioGroup, RadioGroupItem } from '../../components/ui/radio-group';
import { Textarea } from '../../components/ui/textarea';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '../../components/ui/accordion';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';

interface OrderDetailModalProps {
  order: Order | null;
  settings: StoreSettings;
  products: Product[];
  onClose: () => void;
  onUpdateStatus: (
    orderId: string,
    payload: {
      workflowStage: OrderWorkflowStage;
      status?: Order['status'];
    }
  ) => Promise<{ success: boolean; order?: Order }>;
  onPatchOrder: (
    orderId: string,
    payload: Record<string, any>
  ) => Promise<{ success: boolean; order?: Order; error?: string }>;
  onRequestReject: (order: Order) => void;
  onRequestDelete: (order: Order) => void;
  onOnlinePaymentGenerated?: (orderId: string, payment: OrderOnlinePaymentSummary) => void;
  routeOrderStage?: OrderWorkflowStage | null;
  routeOrderSection?: OrderRouteSection | null;
  onOrderSectionChange?: (section: OrderRouteSection | null) => void;
  onOrderStageRouteSync?: (stage: OrderWorkflowStage) => void;
}

export const OrderDetailModal: React.FC<OrderDetailModalProps> = ({
  order,
  settings,
  products,
  onClose,
  onUpdateStatus,
  onPatchOrder,
  onRequestReject,
  onRequestDelete,
  onOnlinePaymentGenerated,
  routeOrderStage,
  routeOrderSection,
  onOrderSectionChange,
  onOrderStageRouteSync,
}) => {
  const canDeleteOrders = resolveStorePermissions(settings).canDeleteOrders;
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [printMenuOpen, setPrintMenuOpen] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [productsExpanded, setProductsExpanded] = useState(true);
  const [shippingAccordionValue, setShippingAccordionValue] = useState<string>('shipping');
  const productsSectionRef = useRef<HTMLElement | null>(null);
  const shippingSectionRef = useRef<HTMLElement | null>(null);
  const paymentSectionRef = useRef<HTMLElement | null>(null);

  // Payment validation / editing
  const [paymentDraftCond, setPaymentDraftCond] = useState<OrderPaymentCondition>('pendiente');
  const [paymentDraftPendingStr, setPaymentDraftPendingStr] = useState('');
  const [paymentDraftMethod, setPaymentDraftMethod] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);

  // Shipping editing
  const [carrierDraft, setCarrierDraft] = useState('');
  const [trackingDraft, setTrackingDraft] = useState('');

  // Full inline Edit Mode (items, promo, shippingCost, client & billing)
  const [editMode, setEditMode] = useState(false);
  const [editItems, setEditItems] = useState<OrderItem[]>([]);
  const [editShippingCostStr, setEditShippingCostStr] = useState('0');
  const [editPromoOpen, setEditPromoOpen] = useState(false);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [editPromoId, setEditPromoId] = useState('');
  const [editManualDiscountStr, setEditManualDiscountStr] = useState('');
  const [reviewChangesStep, setReviewChangesStep] = useState(false);
  const [isSavingItems, setIsSavingItems] = useState(false);

  // Add/swap product picker modal
  const [pickerMode, setPickerMode] = useState<'none' | { kind: 'add' } | { kind: 'swap'; itemId: string }>('none');
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerVariantProduct, setPickerVariantProduct] = useState<Product | null>(null);

  // Client & Delivery inline editor
  const [editingCustomer, setEditingCustomer] = useState(false);
  const [custNameDraft, setCustNameDraft] = useState('');
  const [custPhoneDraft, setCustPhoneDraft] = useState('');
  const [custDocTypeDraft, setCustDocTypeDraft] = useState<'DNI' | 'CE' | 'RUC'>('DNI');
  const [custDocNumDraft, setCustDocNumDraft] = useState('');
  const [addrDraft, setAddrDraft] = useState('');
  const [districtDraft, setDistrictDraft] = useState('');
  const [instructionsDraft, setInstructionsDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');

  // Billing editor
  const [editingBilling, setEditingBilling] = useState(false);
  const [billingTypeDraft, setBillingTypeDraft] = useState<'Boleta' | 'Factura' | 'Nota de venta'>('Boleta');
  const [billingCountryDraft, setBillingCountryDraft] = useState('Perú');
  const [billingNameDraft, setBillingNameDraft] = useState('');
  const [billingDocTypeDraft, setBillingDocTypeDraft] = useState<'DNI' | 'RUC' | 'CE'>('DNI');
  const [billingDocNumberDraft, setBillingDocNumberDraft] = useState('');

  useEffect(() => {
    if (!order?.id) return;
    setStatusMenuOpen(false);
    setPrintMenuOpen(false);
    setProductsExpanded(true);
    const currentStage = getEffectiveWorkflowStage(order);
    const readOnlyOrder = currentStage === 'finalizado' || currentStage === 'cancelado';
    const shouldStartEdit = routeOrderSection === 'editar' && !readOnlyOrder;
    setEditMode(shouldStartEdit);
    if (shouldStartEdit) {
      setEditItems(order.items || []);
      setEditShippingCostStr(String(order.shippingCost ?? 0));
      setEditPromoId(order.promotionId || '');
      setEditManualDiscountStr(
        order.discountAmount && !order.promotionId ? String(order.discountAmount) : ''
      );
    }
    setShippingAccordionValue(
      routeOrderSection === 'envio' || order.trackingCode || !getEffectiveCarrier(order)
        ? 'shipping'
        : ''
    );
    setReviewChangesStep(false);
    setEditPromoOpen(false);
    setPickerMode('none');
    setPickerSearch('');
    setPickerVariantProduct(null);
    setEditingCustomer(false);
    setEditingBilling(false);

    if (settings.username) {
      fetchPromotions(settings.username)
        .then(({ promotions: list }) => setPromotions((list || []).filter((p) => p.isActive)))
        .catch(() => setPromotions([]));
    }
  }, [order?.id, settings.username]);

  useEffect(() => {
    if (!order?.id || !routeOrderSection) return;
    const currentStage = getEffectiveWorkflowStage(order);
    const readOnlyOrder = currentStage === 'finalizado' || currentStage === 'cancelado';
    if (routeOrderSection === 'editar' && !readOnlyOrder) {
      setEditItems(order.items || []);
      setEditShippingCostStr(String(order.shippingCost ?? 0));
      setEditPromoId(order.promotionId || '');
      setEditManualDiscountStr(
        order.discountAmount && !order.promotionId ? String(order.discountAmount) : ''
      );
      setReviewChangesStep(false);
      setEditMode(true);
      setProductsExpanded(true);
    } else if (routeOrderSection === 'envio') {
      setShippingAccordionValue('shipping');
    }
    const timer = window.setTimeout(() => {
      const targetEl =
        routeOrderSection === 'pago'
          ? paymentSectionRef.current
          : routeOrderSection === 'envio'
            ? shippingSectionRef.current
            : routeOrderSection === 'editar'
              ? productsSectionRef.current
              : null;
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [order?.id, routeOrderSection]);

  useEffect(() => {
    if (!order) return;
    setStatusMenuOpen(false);
    setPaymentDraftCond(getEffectivePaymentCondition(order));
    setPaymentDraftPendingStr(
      order.pendingPaymentAmount != null && Number(order.pendingPaymentAmount) > 0
        ? String(Number(order.pendingPaymentAmount))
        : ''
    );
    setPaymentDraftMethod(order.paymentMethod || '');
    setCarrierDraft(getEffectiveCarrier(order));
    setTrackingDraft(order.trackingCode || '');

    if (!editMode) {
      setEditItems(order.items || []);
      setEditShippingCostStr(String(order.shippingCost ?? 0));
      setEditPromoId(order.promotionId || '');
      setEditManualDiscountStr(order.discountAmount && !order.promotionId ? String(order.discountAmount) : '');
    }

    if (!editingCustomer) {
      setCustNameDraft(order.customerName || '');
      setCustPhoneDraft(order.customerPhone || '');
      setCustDocTypeDraft((order.customerDocType as any) || 'DNI');
      setCustDocNumDraft(order.customerDocNumber || '');
      setAddrDraft(order.shippingAddress || '');
      setDistrictDraft(order.shippingDistrict || '');
      setInstructionsDraft(order.deliveryInstructions || '');
      setNotesDraft(order.notes || '');
    }

    if (!editingBilling) {
      setBillingTypeDraft((order.billingType as any) || 'Boleta');
      setBillingCountryDraft(order.billingCountry || settings.country || 'Perú');
      setBillingNameDraft(order.billingName || '');
      setBillingDocTypeDraft((order.billingDocType as any) || 'DNI');
      setBillingDocNumberDraft(order.billingDocNumber || '');
    }
  }, [
    order?.id,
    order?.workflowStage,
    order?.status,
    order?.updatedAt,
    order?.amount,
    order?.paymentCondition,
    order?.pendingPaymentAmount,
    order?.paymentMethod,
    order?.shippingCarrier,
    order?.deliveryMethod,
    order?.trackingCode,
  ]);

  const activePromo = useMemo(
    () => promotions.find((p) => p.id === editPromoId) || null,
    [promotions, editPromoId]
  );

  const editSubtotal = useMemo(() => computeItemsSubtotal(editItems), [editItems]);
  const editShippingCost = Math.max(0, Number(editShippingCostStr) || 0);
  const editDiscount = useMemo(() => {
    if (activePromo) return computePromotionDiscount(editItems, activePromo, products);
    return Math.max(0, Number(editManualDiscountStr) || 0);
  }, [editItems, activePromo, editManualDiscountStr, products]);
  const editEstimatedTotal = Math.max(0, +(editSubtotal + editShippingCost - editDiscount).toFixed(2));

  const pickerProducts = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return products
      .filter((p) => p.isAvailable !== false && !p.isArchived)
      .filter((p) => {
        if (!q) return true;
        if (
          p.name.toLowerCase().includes(q) ||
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
  }, [products, pickerSearch]);

  const shippingOptions = useMemo(() => {
    const base = getMergedShippingOptions(settings);
    if (carrierDraft && !base.some((opt) => opt.toLowerCase() === carrierDraft.trim().toLowerCase())) {
      return [carrierDraft, ...base];
    }
    return base;
  }, [settings, carrierDraft]);

  const paymentOptions = useMemo(() => {
    const base = getMergedPaymentOptions(settings);
    if (paymentDraftMethod && !base.some((m) => m.toLowerCase() === paymentDraftMethod.trim().toLowerCase())) {
      return [paymentDraftMethod, ...base];
    }
    return base;
  }, [settings, paymentDraftMethod]);

  const isMercadoPagoSelected = isMercadoPagoPaymentMethod(paymentDraftMethod);

  if (!order) return null;

  const stage = getEffectiveWorkflowStage(order);
  const stageMeta = STAGE_META[stage];
  const payCondition = getEffectivePaymentCondition(order);
  const payMeta = PAYMENT_CONDITION_META[payCondition];
  const nextAction = getNextWorkflowAction(stage);
  const displayNumber = getOrderDisplayNumber(order);
  const progressStepIndex = ACTIVE_PROGRESS_STAGES.indexOf(
    stage === 'finalizado' ? 'entregado' : stage
  );
  const isTerminal = stage === 'rechazado' || stage === 'cancelado' || stage === 'finalizado';
  const isFinalized = stage === 'finalizado';
  const isCancelled = stage === 'cancelado';
  const isReadOnly = isFinalized || isCancelled;
  const readOnlyLabel = isCancelled
    ? 'Pedido cancelado (solo lectura)'
    : 'Pedido finalizado (solo vista)';

  const handleStageSelect = async (newStage: OrderWorkflowStage) => {
    setStatusMenuOpen(false);
    if (isReadOnly) return;
    if (newStage === 'rechazado') {
      onRequestReject(order);
      return;
    }
    const res = await onUpdateStatus(order.id, {
      workflowStage: newStage,
      status: STAGE_META[newStage].legacyStatus,
    });
    if (res.success) {
      notifyAction(`Estado actualizado a ${STAGE_META[newStage].label}`);
      onOrderStageRouteSync?.(newStage);
    }
  };

  const handleSavePaymentCondition = async (condOverride?: OrderPaymentCondition) => {
    if (isReadOnly) return;
    const targetCond = condOverride ?? paymentDraftCond;
    setSavingPayment(true);
    try {
      const total = Number(order.amount || 0);
      let paidAmount: number | null = order.paidAmount ?? null;
      let pendingPaymentAmount: number | null = order.pendingPaymentAmount ?? null;

      if (targetCond === 'completo') {
        paidAmount = total;
        pendingPaymentAmount = 0;
      } else if (targetCond === 'pendiente' || targetCond === 'contra_entrega' || targetCond === 'por_validar') {
        paidAmount = 0;
        pendingPaymentAmount = total;
      } else if (targetCond === 'parcial') {
        const parsedPending = Math.min(total, Math.max(0, Number(paymentDraftPendingStr) || 0));
        pendingPaymentAmount = +parsedPending.toFixed(2);
        paidAmount = Math.max(0, +(total - pendingPaymentAmount).toFixed(2));
      }

      const res = await onPatchOrder(order.id, {
        paymentCondition: targetCond,
        paidAmount,
        pendingPaymentAmount,
        paymentMethod: paymentDraftMethod || null,
      });
      if (res.success) {
        notifyAction('Condición de pago actualizada');
      }
    } finally {
      setSavingPayment(false);
    }
  };

  const handleBeforeGenerateOnlinePayment = async (): Promise<boolean> => {
    if (isReadOnly || !isMercadoPagoSelected) return false;
    const savedMethod = (order.paymentMethod || '').trim();
    if (!isMercadoPagoPaymentMethod(savedMethod)) {
      const res = await onPatchOrder(order.id, {
        paymentMethod: paymentDraftMethod.trim() || 'Mercado Pago',
      });
      return res.success;
    }
    return true;
  };

  const handleOnlinePaymentGenerated = (orderId: string, payment: OrderOnlinePaymentSummary) => {
    onOnlinePaymentGenerated?.(orderId, payment);
    const savedMethod = (order.paymentMethod || '').trim();
    if (!isMercadoPagoPaymentMethod(savedMethod) && isMercadoPagoSelected && !isReadOnly) {
      void onPatchOrder(orderId, {
        paymentMethod: paymentDraftMethod.trim() || 'Mercado Pago',
      });
    }
  };

  const handleSaveCarrierAndTracking = async (nextCarrier?: string) => {
    if (isReadOnly) return;
    const c = (nextCarrier ?? carrierDraft).trim();
    const res = await onPatchOrder(order.id, {
      shippingCarrier: c || null,
      deliveryMethod: c || null,
      trackingCode: trackingDraft.trim() || null,
    });
    if (res.success) {
      notifyAction('Información de envío guardada');
    }
  };

  const handleSaveCustomerInfo = async () => {
    if (isReadOnly) return;
    const res = await onPatchOrder(order.id, {
      customerName: custNameDraft.trim() || null,
      customerPhone: custPhoneDraft.trim() || null,
      customerDocType: custDocNumDraft.trim() ? custDocTypeDraft : null,
      customerDocNumber: custDocNumDraft.trim() || null,
      shippingAddress: addrDraft.trim() || null,
      shippingDistrict: districtDraft.trim() || null,
      deliveryInstructions: instructionsDraft.trim() || null,
      notes: notesDraft.trim() || null,
    });
    if (res.success) {
      setEditingCustomer(false);
      notifyAction('Datos de cliente y entrega guardados');
    }
  };

  const handleSaveBillingInfo = async () => {
    if (isReadOnly) return;
    const res = await onPatchOrder(order.id, {
      billingType: billingTypeDraft,
      billingCountry: billingCountryDraft.trim() || 'Perú',
      billingName: billingNameDraft.trim() || null,
      billingDocType: billingDocTypeDraft,
      billingDocNumber: billingDocNumberDraft.trim() || null,
    });
    if (res.success) {
      setEditingBilling(false);
      notifyAction('Datos de facturación actualizados');
    }
  };

  const handleSaveItemsAndTotals = async () => {
    if (isReadOnly || editItems.length === 0) return;
    setIsSavingItems(true);
    try {
      const res = await onPatchOrder(order.id, {
        items: editItems.map((it) => ({
          id: it.id,
          productId: it.productId || null,
          variantOptionIds: it.variantOptionIds || [],
          skuId: it.skuId || null,
          name: it.name,
          price: Number(it.price || 0),
          quantity: Math.max(1, Number(it.quantity) || 1),
          imageUrl: it.imageUrl || null,
        })),
        shippingCost: editShippingCost,
        promotionId: activePromo ? activePromo.id : null,
        promotionName: activePromo
          ? activePromo.name
          : editDiscount > 0
            ? 'Descuento manual'
            : null,
        discountAmount: editDiscount,
      });
      if (res.success) {
        setEditMode(false);
        setReviewChangesStep(false);
        onOrderSectionChange?.(null);
        notifyAction('Productos y totales actualizados');
      }
    } finally {
      setIsSavingItems(false);
    }
  };

  const handlePickProduct = (
    product: Product,
    selection?: HybridVariantPickerSelection
  ) => {
    const optionIds = selection?.optionIds || [];
    const optionLabels = selection?.optionLabels || [];
    const matchedSkuId = selection?.matchedSku?.id || null;
    const finalName =
      optionLabels.length > 0 ? `${product.name} (${optionLabels.join(', ')})` : product.name;
    const finalPrice = selection ? selection.unitPrice : Number(product.price || 0);
    const img = selection?.coverImage || resolveProductCoverImage(product);

    if (pickerMode !== 'none' && pickerMode.kind === 'swap') {
      const swapId = pickerMode.itemId;
      setEditItems((prev) =>
        prev.map((it) =>
          it.id === swapId
            ? {
                ...it,
                productId: product.id,
                variantOptionIds: optionIds,
                skuId: matchedSkuId,
                name: finalName,
                price: finalPrice,
                imageUrl: img,
              }
            : it
        )
      );
    } else {
      setEditItems((prev) => [
        ...prev,
        {
          id: `OI-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          productId: product.id,
          variantOptionIds: optionIds,
          skuId: matchedSkuId,
          name: finalName,
          price: finalPrice,
          quantity: 1,
          imageUrl: img,
        },
      ]);
    }
    setPickerVariantProduct(null);
    setPickerMode('none');
    setPickerSearch('');
  };

  return (
    <Sheet open={Boolean(order)} onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-full sm:max-w-[35rem] lg:max-w-[38.75rem] h-dvh p-0 gap-0 flex flex-col overflow-hidden"
      >
        <SheetTitle className="sr-only">Pedido #{displayNumber}</SheetTitle>
        <SheetDescription className="sr-only">
          Detalles, estado, pagos y edición del pedido #{displayNumber}
        </SheetDescription>

        {/* Top Bar */}
        <div className="px-3.5 sm:px-4 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5 sm:py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-white shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="gap-1.5 h-11 sm:h-8 text-sm sm:text-sm font-semibold text-slate-700 hover:text-slate-900 px-2 select-none active:scale-[0.98]"
            >
              <IoArrowBackOutline className="w-4 h-4" />
              <span>Cerrar</span>
            </Button>
            <span className="text-base font-extrabold text-slate-900 tabular-nums truncate">
              #{displayNumber}
            </span>
            <Badge variant="secondary" size="xs" className="hidden sm:inline-flex font-semibold">
              {getEffectiveChannel(order)}
            </Badge>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={isReadOnly}
              onClick={async () => {
                if (isReadOnly) return;
                const nextVal = !order.isTestOrder;
                const res = await onPatchOrder(order.id, { isTestOrder: nextVal });
                if (res.success) {
                  notifyAction(nextVal ? 'Marcado como pedido de prueba' : 'Marcado como pedido real');
                }
              }}
              title={
                isReadOnly
                  ? readOnlyLabel
                  : order.isTestOrder
                    ? 'Quitar marca de prueba'
                    : 'Marcar como prueba'
              }
              className={`h-11 min-w-11 sm:h-7 sm:min-w-0 gap-1 text-xs sm:text-[0.6875rem] font-semibold select-none active:scale-[0.98] ${
                order.isTestOrder
                  ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 hover:text-amber-900'
                  : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              <IoFlaskOutline className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{order.isTestOrder ? 'Prueba' : 'Real'}</span>
            </Button>

            <DropdownMenu open={printMenuOpen} onOpenChange={setPrintMenuOpen}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size={isGeneratingPdf ? 'xs' : 'icon-sm'}
                  disabled={isGeneratingPdf}
                  aria-label={isGeneratingPdf ? 'Imprimiendo comprobante' : 'Imprimir'}
                  title={isGeneratingPdf ? 'Imprimiendo...' : 'Imprimir o descargar PDF'}
                  className={
                    isGeneratingPdf
                      ? 'h-11 sm:h-7 border-[#164e43]/30 bg-[#f0fdf4] text-[#164e43] cursor-wait gap-1.5 select-none'
                      : 'h-11 w-11 sm:h-8 sm:w-8 border-slate-200 bg-white text-slate-700 select-none active:scale-[0.98]'
                  }
                >
                  {isGeneratingPdf ? (
                    <>
                      <Spinner className="size-3.5 text-[#164e43] shrink-0" />
                      <span className="hidden sm:inline text-[0.6875rem] font-semibold">Imprimiendo...</span>
                    </>
                  ) : (
                    <IoPrintOutline className="w-4 h-4" />
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem
                  disabled={isGeneratingPdf}
                  onSelect={async () => {
                    setPrintMenuOpen(false);
                    setIsGeneratingPdf(true);
                    try {
                      await downloadComandaTicket(order, settings);
                    } finally {
                      setIsGeneratingPdf(false);
                    }
                  }}
                >
                  Ticket térmico 80mm
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={isGeneratingPdf}
                  onSelect={async () => {
                    setPrintMenuOpen(false);
                    setIsGeneratingPdf(true);
                    try {
                      await downloadComandaA4(order, settings);
                    } finally {
                      setIsGeneratingPdf(false);
                    }
                  }}
                >
                  Comanda A4
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={isGeneratingPdf}
                  onSelect={async () => {
                    setPrintMenuOpen(false);
                    setIsGeneratingPdf(true);
                    try {
                      await downloadOrderPdf(order, settings);
                    } finally {
                      setIsGeneratingPdf(false);
                    }
                  }}
                >
                  Comprobante PDF
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={isGeneratingPdf}
                  onSelect={async () => {
                    setPrintMenuOpen(false);
                    setIsGeneratingPdf(true);
                    try {
                      await downloadOrdersDispatchPdf([order], settings);
                    } finally {
                      setIsGeneratingPdf(false);
                    }
                  }}
                >
                  Guía para despachar PDF
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {canDeleteOrders && (
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={isReadOnly}
                onClick={() => {
                  if (!isReadOnly) onRequestDelete(order);
                }}
                aria-label="Eliminar pedido"
                title={isReadOnly ? readOnlyLabel : 'Eliminar pedido'}
                className={
                  isReadOnly
                    ? 'h-11 w-11 sm:h-8 sm:w-8 text-slate-300 opacity-50'
                    : 'h-11 w-11 sm:h-8 sm:w-8 hover:bg-rose-50 hover:border-rose-200 text-slate-500 hover:text-rose-600 select-none active:scale-[0.98]'
                }
              >
                <IoTrashOutline className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-3.5 sm:px-4 py-3 space-y-3.5">
          {/* Workflow Header + 5-Step Progress */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <div className="text-xs text-slate-500 tabular-nums">
                  {getEffectiveOrigin(order)} · {getOrderUnitsCount(order)}{' '}
                  {getOrderUnitsCount(order) === 1 ? 'unidad' : 'unidades'}
                </div>
                <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                  {formatMoney(order.amount, order.currency)}
                </div>
              </div>

              <div className="relative">
                {isReadOnly ? (
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold cursor-default ${stageMeta.badgeClass}`}
                    title={readOnlyLabel}
                  >
                    <StageIcon stage={stage} className="w-3.5 h-3.5" />
                    <span>{stageMeta.label}</span>
                    <IoLockClosedOutline className="w-3 h-3 opacity-75" />
                  </span>
                ) : (
                  <Popover open={statusMenuOpen} onOpenChange={setStatusMenuOpen}>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        className={`inline-flex items-center gap-1.5 min-h-11 sm:min-h-0 px-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer select-none active:scale-[0.98] ${stageMeta.badgeClass}`}
                      >
                        <StageIcon stage={stage} className="w-3.5 h-3.5" />
                        <span>{stageMeta.label}</span>
                        <IoChevronDownOutline className="w-3.5 h-3.5 opacity-75" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="end"
                      className="w-auto p-0 border-0 bg-transparent shadow-none"
                    >
                      <StageStatusMenu
                        currentStage={stage}
                        onSelectStage={(stKey) => {
                          void handleStageSelect(stKey);
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                )}
              </div>
            </div>

            {/* 5-step progress track */}
            <div className="grid grid-cols-5 gap-1.5 pt-1">
              {ACTIVE_PROGRESS_STAGES.map((stKey, idx) => {
                const reached = progressStepIndex >= 0 && idx <= progressStepIndex;
                const isRouteTarget = routeOrderStage === stKey && stKey !== stage;
                return (
                  <button
                    key={stKey}
                    type="button"
                    disabled={isReadOnly}
                    onClick={() => {
                      if (!isReadOnly) void handleStageSelect(stKey);
                    }}
                    title={isReadOnly ? undefined : `Cambiar a ${STAGE_META[stKey].label}`}
                    className={`text-left group min-h-11 sm:min-h-0 py-2 sm:py-0 flex flex-col justify-center ${
                      isRouteTarget ? 'ring-1 ring-[#164e43]/40 rounded-md px-0.5' : ''
                    } ${isReadOnly ? 'cursor-default' : 'cursor-pointer'}`}
                  >
                    <div
                      className={`h-1.5 w-full rounded-full transition-colors ${
                        reached
                          ? 'bg-[#164e43]'
                          : isRouteTarget
                            ? 'bg-emerald-400'
                            : isReadOnly
                              ? 'bg-slate-200'
                              : 'bg-slate-200 group-hover:bg-slate-300'
                      }`}
                    />
                    <div
                      className={`text-xs sm:text-[0.625rem] mt-1 font-semibold truncate w-full ${
                        reached ? 'text-[#164e43]' : 'text-slate-400'
                      }`}
                    >
                      {STAGE_META[stKey].shortLabel}
                    </div>
                  </button>
                );
              })}
            </div>

            {order.rejectionReason && (stage === 'rechazado' || stage === 'cancelado') && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-0.5">
                <div className="font-bold">Motivo: {order.rejectionReason}</div>
                {order.rejectionComment && <div>{order.rejectionComment}</div>}
              </div>
            )}
          </section>

          {/* Productos (+ Inline Edit Mode) */}
          <section ref={productsSectionRef} className="space-y-2.5 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setProductsExpanded((v) => !v)}
                className="inline-flex items-center gap-2 min-h-11 sm:min-h-0 text-sm font-bold text-slate-900 cursor-pointer"
              >
                <span>Productos</span>
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  ({editMode ? editItems.length : (order.items || []).length})
                </span>
                {productsExpanded ? (
                  <IoChevronUpOutline className="w-4 h-4 text-slate-400" />
                ) : (
                  <IoChevronDownOutline className="w-4 h-4 text-slate-400" />
                )}
              </button>

              {!editMode && (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={isReadOnly}
                  onClick={() => {
                    if (isReadOnly) return;
                    setEditItems(order.items || []);
                    setEditShippingCostStr(String(order.shippingCost ?? 0));
                    setEditPromoId(order.promotionId || '');
                    setEditManualDiscountStr(
                      order.discountAmount && !order.promotionId ? String(order.discountAmount) : ''
                    );
                    setReviewChangesStep(false);
                    setEditMode(true);
                    setProductsExpanded(true);
                    onOrderSectionChange?.('editar');
                  }}
                  className="h-11 sm:h-7 px-3 sm:px-2.5 gap-1.5 rounded-xl text-xs font-semibold select-none active:scale-[0.98]"
                >
                  <IoPencilOutline className="w-3.5 h-3.5" />
                  <span>Editar</span>
                </Button>
              )}
            </div>

            {productsExpanded && (!editMode || isReadOnly) && (
              <div className="space-y-2">
                <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                  {(order.items || []).map((item) => {
                    const img = getItemImage(item, products);
                    return (
                      <div key={item.id} className="p-2.5 flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-3 min-w-0">
                          {img ? (
                            <img
                              src={img}
                              alt={item.name}
                              className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                              <IoCubeOutline className="w-5 h-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 truncate">
                              {item.name}
                            </div>
                            <div className="text-xs text-slate-500 tabular-nums">
                              {item.quantity} × {formatMoney(item.price, order.currency)}
                            </div>
                          </div>
                        </div>
                        <div className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                          {formatMoney((item.price || 0) * (item.quantity || 1), order.currency)}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Breakdown summary */}
                <div className="px-1 space-y-1 text-xs text-slate-600 tabular-nums">
                  {Number(order.shippingCost || 0) > 0 && (
                    <div className="flex justify-between">
                      <span>Costo de envío</span>
                      <span className="font-semibold text-slate-900">
                        {formatMoney(order.shippingCost, order.currency)}
                      </span>
                    </div>
                  )}
                  {Number(order.discountAmount || 0) > 0 && (
                    <div className="flex justify-between text-[#164e43]">
                      <span>Descuento {order.promotionName ? `(${order.promotionName})` : ''}</span>
                      <span className="font-bold">− {formatMoney(order.discountAmount, order.currency)}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {productsExpanded && editMode && !isReadOnly && (
              <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 p-3">
                {reviewChangesStep ? (
                  <div className="space-y-2.5 bg-white rounded-xl border border-slate-200 p-3">
                    <div className="text-sm font-bold text-slate-900">Revisar cambios del pedido</div>
                    <div className="text-xs text-slate-600 space-y-1 tabular-nums">
                      <div className="flex justify-between">
                        <span>Subtotal productos ({editItems.reduce((a, b) => a + b.quantity, 0)} uds.)</span>
                        <span className="font-semibold text-slate-900">{formatMoney(editSubtotal)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Costo de envío</span>
                        <span className="font-semibold text-slate-900">{formatMoney(editShippingCost)}</span>
                      </div>
                      {editDiscount > 0 && (
                        <div className="flex justify-between text-[#164e43]">
                          <span>Descuento {activePromo ? `(${activePromo.name})` : ''}</span>
                          <span className="font-bold">− {formatMoney(editDiscount)}</span>
                        </div>
                      )}
                      <div className="flex justify-between pt-2 border-t border-slate-100 text-sm font-extrabold text-slate-900">
                        <span>Nuevo total</span>
                        <span className="text-[#164e43]">{formatMoney(editEstimatedTotal)}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setReviewChangesStep(false)}
                        disabled={isSavingItems}
                        className="h-11 sm:h-8 rounded-xl text-xs font-semibold"
                      >
                        Volver a editar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleSaveItemsAndTotals}
                        disabled={isSavingItems}
                        className="h-11 sm:h-8 rounded-xl text-xs font-bold"
                      >
                        {isSavingItems ? 'Guardando...' : 'Guardar cambios'}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Quick toggles inside edit mode */}
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => setEditingCustomer((v) => !v)}
                        className="h-11 sm:h-7 px-3 sm:px-2.5 rounded-xl gap-1.5 text-xs font-semibold"
                      >
                        <IoCreateOutline className="w-3.5 h-3.5" />
                        <span>Editar cliente y entrega</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => setEditPromoOpen((v) => !v)}
                        className="h-11 sm:h-7 px-3 sm:px-2.5 rounded-xl gap-1.5 text-xs font-semibold"
                      >
                        <IoPricetagOutline className="w-3.5 h-3.5 text-[#164e43]" />
                        <span>Agregar o cambiar promoción</span>
                      </Button>
                    </div>

                    {editPromoOpen && (
                      <div className="p-3 rounded-xl border border-emerald-200 bg-white space-y-2.5">
                        <div className="text-xs font-bold text-slate-900">Promoción aplicable</div>
                        <Select
                          value={editPromoId || '__none__'}
                          onValueChange={(val) => {
                            const next = val === '__none__' ? '' : val;
                            setEditPromoId(next);
                            if (next) setEditManualDiscountStr('');
                          }}
                        >
                          <SelectTrigger className="w-full h-11 sm:h-9 rounded-lg border-slate-200 bg-white text-base sm:text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none__">Sin promoción automática</SelectItem>
                            {promotions.map((pr) => (
                              <SelectItem key={pr.id} value={pr.id}>
                                {pr.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {!editPromoId && (
                          <div className="space-y-1">
                            <Label className="text-xs sm:text-[0.6875rem] font-semibold text-slate-600">
                              O ingresa descuento manual (S/)
                            </Label>
                            <Input
                              type="number"
                              min="0"
                              step="0.10"
                              value={editManualDiscountStr}
                              onChange={(e) => setEditManualDiscountStr(e.target.value)}
                              className="h-11 sm:h-9 rounded-lg border-slate-200 text-base sm:text-xs tabular-nums"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Editable items */}
                    <div className="space-y-2">
                      {editItems.map((it) => {
                        const img = getItemImage(it, products);
                        return (
                          <div
                            key={it.id}
                            className="p-2.5 rounded-xl border border-slate-200 bg-white space-y-2"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {img ? (
                                  <img
                                    src={img}
                                    alt={it.name}
                                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                                  />
                                ) : (
                                  <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                                    <IoCubeOutline className="w-4 h-4" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="text-sm font-bold text-slate-900 truncate">
                                    {it.name}
                                  </div>
                                  <div className="text-xs text-slate-500 tabular-nums">
                                    {it.quantity} × {formatMoney(it.price)}
                                  </div>
                                </div>
                              </div>
                              <div className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                                {formatMoney(it.price * it.quantity)}
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-1">
                              <div className="inline-flex items-center border border-slate-200 rounded-lg overflow-hidden">
                                <button
                                  type="button"
                                  disabled={it.quantity <= 1}
                                  onClick={() =>
                                    setEditItems((prev) =>
                                      prev.map((x) =>
                                        x.id === it.id ? { ...x, quantity: Math.max(1, x.quantity - 1) } : x
                                      )
                                    )
                                  }
                                  className="w-11 h-11 sm:w-7 sm:h-7 flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer font-bold select-none active:scale-[0.98]"
                                >
                                  −
                                </button>
                                <span className="w-8 text-center text-xs font-bold text-slate-900 tabular-nums">
                                  {it.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditItems((prev) =>
                                      prev.map((x) =>
                                        x.id === it.id ? { ...x, quantity: x.quantity + 1 } : x
                                      )
                                    )
                                  }
                                  className="w-11 h-11 sm:w-7 sm:h-7 flex items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer font-bold select-none active:scale-[0.98]"
                                >
                                  +
                                </button>
                              </div>

                              <div className="flex items-center gap-2">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => setPickerMode({ kind: 'swap', itemId: it.id })}
                                  className="h-11 sm:h-7 text-xs font-semibold text-slate-700 hover:text-[#164e43]"
                                >
                                  Cambiar producto
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  disabled={editItems.length <= 1}
                                  onClick={() =>
                                    setEditItems((prev) => prev.filter((x) => x.id !== it.id))
                                  }
                                  title={
                                    editItems.length <= 1
                                      ? 'Un pedido necesita al menos un producto'
                                      : 'Quitar producto'
                                  }
                                  className="w-11 h-11 sm:w-7 sm:h-7 text-slate-400 hover:text-rose-600"
                                >
                                  <IoTrashOutline className="w-4 h-4" />
                                </Button>
                              </div>
                            </div>

                            {editItems.length <= 1 && (
                              <p className="hidden md:block text-[0.6875rem] text-slate-500 leading-snug pt-1 border-t border-slate-100">
                                Un pedido necesita al menos un producto. Si el cliente ya no quiere nada, rechaza el pedido.
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <Button
                      type="button"
                      onClick={() => setPickerMode({ kind: 'add' })}
                      className="w-full h-11 sm:h-10 rounded-xl bg-[#18181b] hover:bg-zinc-800 text-white text-xs font-bold gap-1.5 select-none active:scale-[0.98]"
                    >
                      <IoAddOutline className="w-4 h-4" />
                      <span>Agregar producto</span>
                    </Button>

                    <div className="pt-1 space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Costo de envío
                      </Label>
                      <Input
                        type="number"
                        min="0"
                        step="0.10"
                        value={editShippingCostStr}
                        onChange={(e) => setEditShippingCostStr(e.target.value)}
                        className="h-11 sm:h-10 text-base sm:text-sm rounded-xl border-slate-200 bg-white tabular-nums"
                      />
                      <p className="hidden md:block text-[0.6875rem] text-slate-500 leading-snug">
                        Importe cobrado en este pedido. Cambiarlo no vuelve a cotizar ni modifica una etiqueta de envío.
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-bold text-slate-900">Total estimado</div>
                        <div className="hidden md:block text-[0.6875rem] text-slate-500">
                          Vista previa. El total definitivo lo calcula el servidor al guardar.
                        </div>
                      </div>
                      <div className="text-base font-extrabold text-slate-900 tabular-nums shrink-0">
                        {formatMoney(editEstimatedTotal, order.currency)}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEditMode(false);
                          setReviewChangesStep(false);
                          onOrderSectionChange?.(null);
                        }}
                        className="h-11 sm:h-8 rounded-xl text-xs font-semibold"
                      >
                        Cancelar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setReviewChangesStep(true)}
                        className="h-11 sm:h-8 rounded-xl text-xs font-bold"
                      >
                        Revisar cambios
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}
          </section>

          {/* Información de envío (desplegable limpio) */}
          <section ref={shippingSectionRef} className="border-t border-slate-100 pt-2">
            <Accordion
              type="single"
              collapsible
              value={shippingAccordionValue}
              onValueChange={(val) => setShippingAccordionValue(val)}
            >
              <AccordionItem value="shipping" className="border-0">
                <AccordionTrigger className="min-h-11 sm:min-h-0 py-2.5 hover:no-underline cursor-pointer">
                  <div className="flex items-center justify-between gap-2 flex-1 pr-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <IoCubeOutline className="w-4 h-4 text-slate-500" />
                      <span>Información de envío</span>
                    </div>
                    <Badge variant="secondary" size="xs" className="font-semibold">
                      {getEffectiveCarrier(order) || 'Sin envío'}
                    </Badge>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="pb-2.5 pt-1">
                  {/* Manual Courier & Tracking */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs sm:text-[0.6875rem] font-semibold text-slate-600">
                        Courier / Método de envío
                      </Label>
                      <Select
                        value={carrierDraft || '__none__'}
                        disabled={isReadOnly}
                        onValueChange={(val) => {
                          if (isReadOnly) return;
                          const next = val === '__none__' ? '' : val;
                          setCarrierDraft(next);
                          void handleSaveCarrierAndTracking(next);
                        }}
                      >
                        <SelectTrigger className="w-full h-11 sm:h-9 rounded-xl border-slate-200 bg-white text-base sm:text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">
                            {shippingOptions.length === 0 ? 'Sin envíos configurados' : 'Elegir envío'}
                          </SelectItem>
                          {shippingOptions.map((opt) => (
                            <SelectItem key={opt} value={opt}>
                              {opt}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs sm:text-[0.6875rem] font-semibold text-slate-600">
                        Código de rastreo / Guía
                      </Label>
                      <div className="flex gap-1.5">
                        <Input
                          type="text"
                          value={trackingDraft}
                          disabled={isReadOnly}
                          onChange={(e) => setTrackingDraft(e.target.value)}
                          placeholder={isReadOnly ? 'Sin código registrado' : 'Ej: SHL-004821'}
                          className="flex-1 h-11 sm:h-9 rounded-xl border-slate-200 text-base sm:text-xs tabular-nums"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isReadOnly}
                          onClick={() => void handleSaveCarrierAndTracking()}
                          className="h-11 sm:h-9 px-4 sm:px-3 rounded-xl text-xs font-bold"
                        >
                          OK
                        </Button>
                      </div>
                    </div>
                  </div>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </section>

          {/* Informaciones de pago / Confirmar condición de pago */}
          <section ref={paymentSectionRef} className="space-y-2.5 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Informaciones de pago</h3>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-xs font-semibold ${payMeta.badgeClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${payMeta.dotClass}`} />
                {payMeta.label}
              </span>
            </div>

            {isMercadoPagoSelected && (
              <MercadoPagoPaymentLinkPanel
                order={order}
                settings={settings}
                selectedPaymentMethod={paymentDraftMethod}
                disabled={isReadOnly}
                onBeforeGenerate={handleBeforeGenerateOnlinePayment}
                onOnlinePaymentGenerated={handleOnlinePaymentGenerated}
              />
            )}

            <div className="p-3 rounded-2xl border border-slate-200 bg-white space-y-2.5">
              <div className="text-xs font-bold text-slate-800">Confirmar condición de pago</div>

              <RadioGroup
                value={paymentDraftCond}
                disabled={isReadOnly}
                onValueChange={(val) => {
                  if (isReadOnly) return;
                  setPaymentDraftCond(val as OrderPaymentCondition);
                }}
                className="gap-1.5"
              >
                {(
                  [
                    { key: 'completo', label: 'Pago completado' },
                    { key: 'parcial', label: 'Pago parcial' },
                    { key: 'contra_entrega', label: 'Pago contra entrega' },
                  ] as const
                ).map((opt) => {
                  const selected = paymentDraftCond === opt.key;
                  const radioId = `detail-payment-cond-${opt.key}`;
                  return (
                    <Label
                      key={opt.key}
                      htmlFor={radioId}
                      className={`flex items-center justify-between gap-2.5 min-h-11 px-3 py-2.5 sm:py-2 rounded-xl border text-xs sm:text-sm transition-colors font-normal ${
                        isReadOnly
                          ? 'cursor-not-allowed opacity-70'
                          : 'cursor-pointer'
                      } ${
                        selected
                          ? 'border-[#164e43] bg-[#ecfdf5]/60 text-slate-900 font-semibold'
                          : isReadOnly
                            ? 'border-slate-200 bg-slate-50/70 text-slate-500'
                            : 'border-slate-200 hover:border-slate-300 text-slate-700'
                      }`}
                    >
                      <span>{opt.label}</span>
                      <RadioGroupItem id={radioId} value={opt.key} disabled={isReadOnly} />
                    </Label>
                  );
                })}
              </RadioGroup>

              {paymentDraftCond === 'parcial' && (
                <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      Pago pendiente ({getCurrencySymbol(order.currency)})
                    </span>
                    <span className="text-slate-600 tabular-nums">
                      Pagado: {formatMoney(Math.max(0, Number(order.amount || 0) - (Number(paymentDraftPendingStr) || 0)), order.currency)}
                    </span>
                  </div>
                  <Input
                    type="number"
                    min="0"
                    max={Number(order.amount || 0)}
                    step="0.01"
                    disabled={isReadOnly}
                    value={paymentDraftPendingStr}
                    onChange={(e) => setPaymentDraftPendingStr(e.target.value)}
                    placeholder="0.00"
                    className="h-11 sm:h-9 rounded-lg border-slate-200 bg-white text-base sm:text-xs tabular-nums"
                  />
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                <Select
                  value={paymentDraftMethod || '__none__'}
                  disabled={isReadOnly}
                  onValueChange={(v) => setPaymentDraftMethod(v === '__none__' ? '' : v)}
                >
                  <SelectTrigger className="h-11 sm:h-9 rounded-xl border-slate-200 bg-white text-base sm:text-xs w-full sm:w-56">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">
                      {paymentOptions.length === 0 ? 'Sin métodos configurados' : 'Método: Sin especificar'}
                    </SelectItem>
                    {paymentOptions.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleSavePaymentCondition()}
                  disabled={isReadOnly || savingPayment}
                  className="h-11 sm:h-9 rounded-xl bg-[#18181b] hover:bg-zinc-800 text-white text-xs font-bold select-none active:scale-[0.98]"
                >
                  {savingPayment ? 'Guardando...' : 'Guardar cambios'}
                </Button>
              </div>
            </div>
          </section>

          {/* Informaciones del cliente + Facturación */}
          <section className="space-y-2.5 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <IoPersonOutline className="w-4 h-4 text-slate-500" />
                <span>Informaciones del cliente</span>
              </div>
              <Button
                type="button"
                variant="link"
                size="xs"
                disabled={isReadOnly}
                onClick={() => {
                  if (!isReadOnly) setEditingCustomer((v) => !v);
                }}
                className="min-h-11 sm:min-h-0 h-auto px-2 sm:p-0 text-xs font-semibold text-[#164e43]"
              >
                {editingCustomer && !isReadOnly ? 'Cancelar' : 'Editar'}
              </Button>
            </div>

            {editingCustomer && !isReadOnly ? (
              <div className="p-3 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <Input
                    type="text"
                    value={custNameDraft}
                    onChange={(e) => setCustNameDraft(e.target.value)}
                    placeholder="Nombre del cliente"
                    className="h-11 sm:h-9 rounded-xl border-slate-200 bg-white text-base sm:text-xs"
                  />
                  <Input
                    type="tel"
                    value={custPhoneDraft}
                    onChange={(e) => setCustPhoneDraft(e.target.value)}
                    placeholder="Teléfono"
                    className="h-11 sm:h-9 rounded-xl border-slate-200 bg-white text-base sm:text-xs tabular-nums"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <Select
                    value={custDocTypeDraft}
                    onValueChange={(v) => setCustDocTypeDraft(v as any)}
                  >
                    <SelectTrigger className="h-11 sm:h-9 rounded-xl border-slate-200 bg-white text-base sm:text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="DNI">DNI</SelectItem>
                      <SelectItem value="CE">CE</SelectItem>
                      <SelectItem value="RUC">RUC</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    type="text"
                    value={custDocNumDraft}
                    onChange={(e) => setCustDocNumDraft(e.target.value)}
                    placeholder="Documento"
                    className="col-span-2 h-11 sm:h-9 rounded-xl border-slate-200 bg-white text-base sm:text-xs tabular-nums"
                  />
                </div>
                <Input
                  type="text"
                  value={addrDraft}
                  onChange={(e) => setAddrDraft(e.target.value)}
                  placeholder="Dirección completa o agencia"
                  className="h-11 sm:h-9 rounded-xl border-slate-200 bg-white text-base sm:text-xs"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <Input
                    type="text"
                    value={districtDraft}
                    onChange={(e) => setDistrictDraft(e.target.value)}
                    placeholder="Distrito / Ciudad"
                    className="h-11 sm:h-9 rounded-xl border-slate-200 bg-white text-base sm:text-xs"
                  />
                  <Input
                    type="text"
                    value={instructionsDraft}
                    onChange={(e) => setInstructionsDraft(e.target.value)}
                    placeholder="Referencia de entrega"
                    className="h-11 sm:h-9 rounded-xl border-slate-200 bg-white text-base sm:text-xs"
                  />
                </div>
                <Textarea
                  rows={2}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Notas del pedido"
                  className="rounded-xl border-slate-200 bg-white text-base sm:text-xs resize-none"
                />
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveCustomerInfo}
                    className="h-11 sm:h-8 rounded-xl text-xs font-bold"
                  >
                    Guardar datos
                  </Button>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-2xl border border-slate-200 bg-white text-xs space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Nombre</span>
                  <span className="font-semibold text-slate-900">{order.customerName || 'Sin nombre'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Teléfono</span>
                  <span className="font-semibold text-slate-900 tabular-nums">{order.customerPhone || '-'}</span>
                </div>
                {order.customerDocNumber && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Documento</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {order.customerDocType || 'DOC'} {order.customerDocNumber}
                    </span>
                  </div>
                )}
                {order.customerEmail && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Correo</span>
                    <span className="font-medium text-slate-800 text-right break-all">
                      {order.customerEmail}
                    </span>
                  </div>
                )}
                {order.shippingAddress && (
                  <div className="flex justify-between gap-2 pt-1 border-t border-slate-100">
                    <span className="text-slate-500 inline-flex items-center gap-1 shrink-0">
                      <IoLocationOutline className="w-3.5 h-3.5" /> Dirección
                    </span>
                    <span className="font-medium text-slate-800 text-right">
                      {[order.shippingAddress, order.shippingDistrict, order.shippingCity].filter(Boolean).join(', ')}
                    </span>
                  </div>
                )}
                {order.notes && (
                  <div className="flex justify-between gap-2 pt-1 border-t border-slate-100">
                    <span className="text-slate-500 shrink-0">Notas</span>
                    <span className="text-slate-700 text-right">{order.notes}</span>
                  </div>
                )}
                {order.additionalFieldValues &&
                  Object.entries(order.additionalFieldValues).some(([, v]) =>
                    Boolean(v && String(v).trim())
                  ) && (
                    <div className="pt-1.5 border-t border-slate-100 space-y-1">
                      <div className="text-xs sm:text-[0.6875rem] font-bold text-slate-500 uppercase tracking-wide">
                        Campos adicionales
                      </div>
                      {Object.entries(order.additionalFieldValues).map(([label, val]) => {
                        const cleanVal = String(val ?? '').trim();
                        if (!cleanVal) return null;
                        return (
                          <div key={label} className="flex justify-between gap-3">
                            <span className="text-slate-500 shrink-0">{label}</span>
                            <span className="font-medium text-slate-800 text-right break-words">
                              {cleanVal}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
              </div>
            )}

            {/* Facturación & Historial (acordeón compacto para mantener el detalle limpio) */}
            <Accordion
              type="multiple"
              defaultValue={order.billingType || editingBilling ? ['billing'] : []}
              className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100"
            >
              <AccordionItem value="billing" className="border-0 px-3">
                <AccordionTrigger className="min-h-11 sm:min-h-0 py-2.5 hover:no-underline cursor-pointer">
                  <div className="flex items-center justify-between gap-2 flex-1 pr-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <IoReceiptOutline className="w-4 h-4 text-slate-500" />
                      <span>Datos de facturación</span>
                    </div>
                    <span className="text-xs sm:text-[0.6875rem] font-medium text-slate-500">
                      {order.billingType || 'Sin registrar'}
                    </span>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="pb-2.5 pt-0 space-y-2">
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="link"
                      size="xs"
                      disabled={isReadOnly}
                      onClick={() => {
                        if (!isReadOnly) setEditingBilling((v) => !v);
                      }}
                      className="min-h-11 sm:min-h-0 h-auto px-2 sm:p-0 text-xs font-semibold text-[#164e43]"
                    >
                      {editingBilling && !isReadOnly ? 'Cancelar' : order.billingType ? 'Editar' : 'Agregar'}
                    </Button>
                  </div>

                  {editingBilling && !isReadOnly ? (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['Boleta', 'Factura', 'Nota de venta'] as const).map((bt) => (
                          <Button
                            key={bt}
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => setBillingTypeDraft(bt)}
                            className={`h-11 sm:h-7 rounded-lg text-xs font-bold ${
                              billingTypeDraft === bt
                                ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43] hover:bg-[#ecfdf5] hover:text-[#164e43]'
                                : 'border-slate-200 text-slate-700'
                            }`}
                          >
                            {bt}
                          </Button>
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <Select
                          value={billingDocTypeDraft}
                          onValueChange={(v) => setBillingDocTypeDraft(v as any)}
                        >
                          <SelectTrigger className="h-11 sm:h-9 rounded-xl border-slate-200 bg-white text-base sm:text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="DNI">DNI</SelectItem>
                            <SelectItem value="RUC">RUC</SelectItem>
                            <SelectItem value="CE">CE</SelectItem>
                          </SelectContent>
                        </Select>
                        <Input
                          type="text"
                          value={billingDocNumberDraft}
                          onChange={(e) => setBillingDocNumberDraft(e.target.value)}
                          placeholder="N° documento"
                          className="col-span-2 h-11 sm:h-9 rounded-xl border-slate-200 text-base sm:text-xs tabular-nums"
                        />
                      </div>
                      <Input
                        type="text"
                        value={billingNameDraft}
                        onChange={(e) => setBillingNameDraft(e.target.value)}
                        placeholder="Nombre o razón social"
                        className="h-11 sm:h-9 rounded-xl border-slate-200 text-base sm:text-xs"
                      />
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          size="xs"
                          onClick={handleSaveBillingInfo}
                          className="h-11 sm:h-8 px-4 sm:px-3 rounded-xl text-xs font-bold"
                        >
                          Guardar facturación
                        </Button>
                      </div>
                    </div>
                  ) : order.billingType ? (
                    <div className="text-xs text-slate-700 space-y-1">
                      <div className="font-semibold text-slate-900">{order.billingType}</div>
                      {order.billingName && <div>{order.billingName}</div>}
                      {order.billingDocNumber && (
                        <div className="tabular-nums text-slate-500">
                          {order.billingDocType || 'DOC'} {order.billingDocNumber}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">Sin datos de facturación registrados.</p>
                  )}
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="history" className="border-0 px-3">
                <AccordionTrigger className="min-h-11 sm:min-h-0 py-2.5 hover:no-underline cursor-pointer">
                  <div className="flex items-center justify-between gap-2 flex-1 pr-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <IoTimeOutline className="w-4 h-4 text-slate-500" />
                      <span>Historial del pedido</span>
                    </div>
                    <span className="text-xs sm:text-[0.6875rem] font-medium text-slate-500 tabular-nums">
                      {order.history?.length || 0} eventos
                    </span>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="pb-2.5 pt-0">
                  {order.history && order.history.length > 0 ? (
                    <div className="space-y-2.5">
                      {order.history.map((entry) => (
                        <div key={entry.id} className="flex items-start gap-2.5 text-xs">
                          <span className="w-2 h-2 rounded-full bg-[#164e43] mt-1.5 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-slate-900">{entry.title}</div>
                            {entry.details && (
                              <div className="text-slate-600 mt-0.5">{entry.details}</div>
                            )}
                            <div className="text-xs sm:text-[0.6875rem] text-slate-400 tabular-nums mt-0.5">
                              {entry.actor || 'Sistema'} · {new Date(entry.createdAt).toLocaleString('es-PE')}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <IoInformationCircleOutline className="w-4 h-4 text-slate-400" />
                      <span>No hay eventos registrados aún.</span>
                    </div>
                  )}
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </section>
        </div>

        {/* Sticky Footer */}
        <div className="px-3.5 sm:px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:py-2.5 border-t border-slate-200 bg-white flex items-center gap-2.5 shrink-0">
          {!isTerminal && (
            <Button
              type="button"
              variant="outline"
              onClick={() => onRequestReject(order)}
              className="flex-1 sm:flex-none h-11 sm:h-9 px-4 rounded-xl border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-rose-600 hover:text-rose-700 text-sm font-bold select-none active:scale-[0.98]"
            >
              Rechazar
            </Button>
          )}
          {nextAction ? (
            <Button
              type="button"
              onClick={() => handleStageSelect(nextAction.nextStage)}
              className="flex-1 h-11 sm:h-9 rounded-xl text-sm font-bold gap-1.5 select-none active:scale-[0.98]"
            >
              <IoCheckmarkOutline className="w-4 h-4" />
              <span>{nextAction.buttonLabel}</span>
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              className="flex-1 h-11 sm:h-9 rounded-xl text-sm font-bold select-none active:scale-[0.98]"
            >
              Cerrar
            </Button>
          )}
        </div>
      </SheetContent>

      {/* Sub-modal: Agregar / Cambiar producto */}
      <Dialog
        open={pickerMode !== 'none' && !isReadOnly}
        onOpenChange={(next) => {
          if (!next) {
            setPickerVariantProduct(null);
            setPickerMode('none');
          }
        }}
      >
        <DialogContent className="w-full h-dvh max-w-none rounded-none sm:h-auto sm:w-[calc(100%-2rem)] sm:max-w-lg sm:max-h-[85dvh] sm:rounded-3xl p-0 gap-0 overflow-hidden flex flex-col">
          <DialogHeader className="px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5 sm:py-2.5 pr-12 border-b border-slate-100 text-left space-y-0 shrink-0">
            <DialogTitle className="text-base font-bold text-slate-900">
              {pickerVariantProduct
                ? `Configurar ${pickerVariantProduct.name}`
                : pickerMode !== 'none' && pickerMode.kind === 'swap'
                  ? 'Cambiar producto'
                  : 'Agregar producto'}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Selecciona un producto del catálogo para agregarlo o reemplazarlo
            </DialogDescription>
          </DialogHeader>

          {pickerVariantProduct ? (
            <div className="p-4 flex-1 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">
              <HybridVariantPicker
                product={pickerVariantProduct}
                currency={order.currency || settings.currency || 'PEN'}
                confirmLabel={
                  pickerMode !== 'none' && pickerMode.kind === 'swap'
                    ? 'Cambiar producto'
                    : 'Agregar producto'
                }
                cancelLabel="Volver a la lista"
                onCancel={() => setPickerVariantProduct(null)}
                onConfirm={(sel) => handlePickProduct(pickerVariantProduct, sel)}
              />
            </div>
          ) : (
            <>
              <div className="p-3 border-b border-slate-100 shrink-0">
                <div className="relative">
                  <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    type="text"
                    value={pickerSearch}
                    onChange={(e) => setPickerSearch(e.target.value)}
                    placeholder="Buscar producto..."
                    className="h-11 sm:h-9 pl-9 rounded-xl border-slate-200 text-base sm:text-sm"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-0">
                {pickerProducts.map((product) => {
                  const thumb = resolveProductCoverImage(product);
                  const hasVariantsOrMatrix =
                    (product.variants && product.variants.length > 0) ||
                    hasActiveSkuMatrix(product);
                  return (
                    <div key={product.id} className="p-3 flex items-center justify-between gap-3">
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
                          <div className="text-sm font-bold text-slate-900 truncate">{product.name}</div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            {hasVariantsOrMatrix ? 'Con variantes · ' : ''}
                            {formatMoney(product.price, order.currency)}
                          </div>
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="xs"
                        onClick={() => {
                          if (hasVariantsOrMatrix) {
                            setPickerVariantProduct(product);
                          } else {
                            handlePickProduct(product);
                          }
                        }}
                        className="h-11 sm:h-7 px-3 sm:px-2.5 rounded-xl text-xs font-bold shrink-0"
                      >
                        {hasVariantsOrMatrix ? 'Opciones' : 'Elegir'}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Sheet>
  );
};
