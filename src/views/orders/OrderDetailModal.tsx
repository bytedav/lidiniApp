import React, { useEffect, useMemo, useState } from 'react';
import {
  Order,
  OrderItem,
  OrderPaymentCondition,
  OrderWorkflowStage,
  Product,
  Promotion,
  StoreSettings,
  StoreShippingIntegration,
} from '../../types';
import { fetchPromotions } from '../../services/promotionService';
import { dispatchOrderWithShalom } from '../../services/storeService';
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
  getEffectiveCarrier,
  getEffectiveChannel,
  getEffectiveOrigin,
  getEffectivePaymentCondition,
  getEffectiveWorkflowStage,
  getItemImage,
  getNextWorkflowAction,
  getOrderDisplayNumber,
  getOrderUnitsCount,
  PAYMENT_CONDITION_META,
  PAYMENT_METHODS_LIST,
  SHALOM_AGENCIES,
  SHIPPING_OPTIONS,
  STAGE_META,
} from './orderHelpers';
import { StageIcon, StageStatusMenu } from './StageStatusMenu';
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

interface OrderDetailModalProps {
  order: Order | null;
  settings: StoreSettings;
  products: Product[];
  shalomIntegration: StoreShippingIntegration | null;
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
  onOpenShalomConnect: () => void;
  onOrderMerged: (order: Order) => void;
}

export const OrderDetailModal: React.FC<OrderDetailModalProps> = ({
  order,
  settings,
  products,
  shalomIntegration,
  onClose,
  onUpdateStatus,
  onPatchOrder,
  onRequestReject,
  onRequestDelete,
  onOpenShalomConnect,
  onOrderMerged,
}) => {
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [printMenuOpen, setPrintMenuOpen] = useState(false);
  const [productsExpanded, setProductsExpanded] = useState(true);

  // Payment validation / editing
  const [paymentDraftCond, setPaymentDraftCond] = useState<OrderPaymentCondition>('pendiente');
  const [paymentDraftPendingStr, setPaymentDraftPendingStr] = useState('');
  const [paymentDraftMethod, setPaymentDraftMethod] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);
  const [partialModalOpen, setPartialModalOpen] = useState(false);

  // Shipping editing & Shalom dispatch
  const [carrierDraft, setCarrierDraft] = useState('');
  const [trackingDraft, setTrackingDraft] = useState('');
  const [shalomAgencyDraft, setShalomAgencyDraft] = useState<string>(SHALOM_AGENCIES[0]);
  const [isDispatchingShalom, setIsDispatchingShalom] = useState(false);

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
    setPartialModalOpen(false);
    setEditMode(false);
    setReviewChangesStep(false);
    setEditPromoOpen(false);
    setPickerMode('none');
    setPickerSearch('');
    setEditingCustomer(false);
    setEditingBilling(false);

    if (settings.username) {
      fetchPromotions(settings.username)
        .then(({ promotions: list }) => setPromotions((list || []).filter((p) => p.isActive)))
        .catch(() => setPromotions([]));
    }
  }, [order?.id, settings.username]);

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
    setShalomAgencyDraft(shalomIntegration?.originAgency || SHALOM_AGENCIES[0]);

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
    shalomIntegration?.originAgency,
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
      .filter((p) => (!q ? true : p.name.toLowerCase().includes(q)));
  }, [products, pickerSearch]);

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

  const handleStageSelect = async (newStage: OrderWorkflowStage) => {
    setStatusMenuOpen(false);
    if (isFinalized) return;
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
    }
  };

  const handleSavePaymentCondition = async (condOverride?: OrderPaymentCondition) => {
    if (isFinalized) return;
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

  const handleSaveCarrierAndTracking = async (nextCarrier?: string) => {
    if (isFinalized) return;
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

  const handleShalomDispatch = async () => {
    if (isFinalized) return;
    setIsDispatchingShalom(true);
    try {
      const res = await dispatchOrderWithShalom(order.id, shalomAgencyDraft);
      if (!res.success || !res.order) {
        notifyAction(res.error || 'No se pudo generar guía Shalom', 'error');
        return;
      }
      onOrderMerged(res.order);
      setCarrierDraft(res.order.shippingCarrier || 'Shalom');
      setTrackingDraft(res.order.trackingCode || '');
      notifyAction(`Guía Shalom generada: ${res.order.trackingCode}`);
    } finally {
      setIsDispatchingShalom(false);
    }
  };

  const handleSaveCustomerInfo = async () => {
    if (isFinalized) return;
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
    if (isFinalized) return;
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
    if (isFinalized || editItems.length === 0) return;
    setIsSavingItems(true);
    try {
      const res = await onPatchOrder(order.id, {
        items: editItems.map((it) => ({
          id: it.id,
          productId: it.productId || null,
          variantOptionIds: it.variantOptionIds || [],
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
        notifyAction('Productos y totales actualizados');
      }
    } finally {
      setIsSavingItems(false);
    }
  };

  const handlePickProduct = (product: Product, optionId?: string, optionName?: string, extraPrice = 0) => {
    const finalName = optionName ? `${product.name} (${optionName})` : product.name;
    const finalPrice = +(Number(product.price || 0) + extraPrice).toFixed(2);
    const img = product.imageUrl || product.images?.[0] || null;
    const optionIds = optionId ? [optionId] : [];

    if (pickerMode !== 'none' && pickerMode.kind === 'swap') {
      const swapId = pickerMode.itemId;
      setEditItems((prev) =>
        prev.map((it) =>
          it.id === swapId
            ? {
                ...it,
                productId: product.id,
                variantOptionIds: optionIds,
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
          name: finalName,
          price: finalPrice,
          quantity: 1,
          imageUrl: img,
        },
      ]);
    }
    setPickerMode('none');
    setPickerSearch('');
  };

  return (
    <div
      className="fixed inset-0 z-[105] bg-black/40 backdrop-blur-[1px] flex justify-end animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full md:w-[560px] lg:w-[620px] h-[100dvh] bg-white shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-700 hover:text-slate-900 px-2 py-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <IoArrowBackOutline className="w-4 h-4" />
              <span>Cerrar</span>
            </button>
            <span className="text-base font-extrabold text-slate-900 tabular-nums truncate">
              #{displayNumber}
            </span>
            <span className="hidden sm:inline-flex px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold">
              {getEffectiveChannel(order)}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={isFinalized}
              onClick={async () => {
                if (isFinalized) return;
                const nextVal = !order.isTestOrder;
                const res = await onPatchOrder(order.id, { isTestOrder: nextVal });
                if (res.success) {
                  notifyAction(nextVal ? 'Marcado como pedido de prueba' : 'Marcado como pedido real');
                }
              }}
              title={
                isFinalized
                  ? 'Pedido finalizado (solo vista)'
                  : order.isTestOrder
                    ? 'Quitar marca de prueba'
                    : 'Marcar como prueba'
              }
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                isFinalized
                  ? 'opacity-50 cursor-not-allowed'
                  : 'cursor-pointer'
              } ${
                order.isTestOrder
                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:hover:bg-white'
              }`}
            >
              <IoFlaskOutline className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{order.isTestOrder ? 'Prueba' : 'Real'}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setPrintMenuOpen((v) => !v)}
                aria-label="Imprimir"
                className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center cursor-pointer"
              >
                <IoPrintOutline className="w-4 h-4" />
              </button>
              {printMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-48 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5 z-30">
                  <button
                    type="button"
                    onClick={() => {
                      setPrintMenuOpen(false);
                      void downloadComandaTicket(order, settings);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Ticket térmico 80mm
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPrintMenuOpen(false);
                      void downloadComandaA4(order, settings);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Comanda A4
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPrintMenuOpen(false);
                      void downloadOrderPdf(order, settings);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Comprobante PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPrintMenuOpen(false);
                      void downloadOrdersDispatchPdf([order], settings);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Guía para despachar PDF
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={isFinalized}
              onClick={() => {
                if (!isFinalized) onRequestDelete(order);
              }}
              aria-label="Eliminar pedido"
              title={isFinalized ? 'Pedido finalizado (solo vista)' : 'Eliminar pedido'}
              className={`w-8 h-8 rounded-lg border border-slate-200 bg-white flex items-center justify-center transition-colors ${
                isFinalized
                  ? 'text-slate-300 opacity-50 cursor-not-allowed'
                  : 'hover:bg-rose-50 hover:border-rose-200 text-slate-500 hover:text-rose-600 cursor-pointer'
              }`}
            >
              <IoTrashOutline className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-6">
          {/* Workflow Header + 5-Step Progress */}
          <section className="space-y-3">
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
                {isFinalized ? (
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold cursor-default ${stageMeta.badgeClass}`}
                    title="Pedido finalizado (solo vista)"
                  >
                    <StageIcon stage={stage} className="w-3.5 h-3.5" />
                    <span>{stageMeta.label}</span>
                    <IoLockClosedOutline className="w-3 h-3 opacity-75" />
                  </span>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setStatusMenuOpen((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer ${stageMeta.badgeClass}`}
                    >
                      <StageIcon stage={stage} className="w-3.5 h-3.5" />
                      <span>{stageMeta.label}</span>
                      <IoChevronDownOutline className="w-3.5 h-3.5 opacity-75" />
                    </button>

                    {statusMenuOpen && (
                      <StageStatusMenu
                        currentStage={stage}
                        onSelectStage={(stKey) => {
                          void handleStageSelect(stKey);
                        }}
                        className="absolute right-0 mt-1.5"
                      />
                    )}
                  </>
                )}
              </div>
            </div>

            {/* 5-step progress track */}
            <div className="grid grid-cols-5 gap-1.5 pt-1">
              {ACTIVE_PROGRESS_STAGES.map((stKey, idx) => {
                const reached = progressStepIndex >= 0 && idx <= progressStepIndex;
                return (
                  <button
                    key={stKey}
                    type="button"
                    disabled={isFinalized}
                    onClick={() => {
                      if (!isFinalized) void handleStageSelect(stKey);
                    }}
                    title={isFinalized ? undefined : `Cambiar a ${STAGE_META[stKey].label}`}
                    className={`text-left group ${isFinalized ? 'cursor-default' : 'cursor-pointer'}`}
                  >
                    <div
                      className={`h-1.5 rounded-full transition-colors ${
                        reached
                          ? 'bg-[#164e43]'
                          : isFinalized
                            ? 'bg-slate-200'
                            : 'bg-slate-200 group-hover:bg-slate-300'
                      }`}
                    />
                    <div
                      className={`text-[10px] mt-1 font-semibold truncate ${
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
          <section className="space-y-3 border-t border-slate-100 pt-5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setProductsExpanded((v) => !v)}
                className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 cursor-pointer"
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
                <button
                  type="button"
                  disabled={isFinalized}
                  onClick={() => {
                    if (isFinalized) return;
                    setEditItems(order.items || []);
                    setEditShippingCostStr(String(order.shippingCost ?? 0));
                    setEditPromoId(order.promotionId || '');
                    setEditManualDiscountStr(
                      order.discountAmount && !order.promotionId ? String(order.discountAmount) : ''
                    );
                    setReviewChangesStep(false);
                    setEditMode(true);
                    setProductsExpanded(true);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 ${
                    isFinalized
                      ? 'opacity-45 cursor-not-allowed'
                      : 'hover:bg-slate-50 cursor-pointer'
                  }`}
                >
                  <IoPencilOutline className="w-3.5 h-3.5" />
                  <span>Editar</span>
                </button>
              )}
            </div>

            {productsExpanded && (!editMode || isFinalized) && (
              <div className="space-y-2">
                <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                  {(order.items || []).map((item) => {
                    const img = getItemImage(item, products);
                    return (
                      <div key={item.id} className="p-3.5 flex items-center justify-between gap-3">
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

            {productsExpanded && editMode && !isFinalized && (
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5">
                {reviewChangesStep ? (
                  <div className="space-y-3 bg-white rounded-xl border border-slate-200 p-4">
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
                      <button
                        type="button"
                        onClick={() => setReviewChangesStep(false)}
                        disabled={isSavingItems}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Volver a editar
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveItemsAndTotals}
                        disabled={isSavingItems}
                        className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-bold cursor-pointer"
                      >
                        {isSavingItems ? 'Guardando...' : 'Guardar cambios'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Quick toggles inside edit mode */}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingCustomer((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        <IoCreateOutline className="w-3.5 h-3.5" />
                        <span>Editar cliente y entrega</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditPromoOpen((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        <IoPricetagOutline className="w-3.5 h-3.5 text-[#164e43]" />
                        <span>Agregar o cambiar promoción</span>
                      </button>
                    </div>

                    {editPromoOpen && (
                      <div className="p-3 rounded-xl border border-emerald-200 bg-white space-y-2.5">
                        <div className="text-xs font-bold text-slate-900">Promoción aplicable</div>
                        <select
                          value={editPromoId}
                          onChange={(e) => {
                            setEditPromoId(e.target.value);
                            if (e.target.value) setEditManualDiscountStr('');
                          }}
                          className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                        >
                          <option value="">Sin promoción automática</option>
                          {promotions.map((pr) => (
                            <option key={pr.id} value={pr.id}>
                              {pr.name}
                            </option>
                          ))}
                        </select>
                        {!editPromoId && (
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              O ingresa descuento manual (S/)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="0.10"
                              value={editManualDiscountStr}
                              onChange={(e) => setEditManualDiscountStr(e.target.value)}
                              className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 tabular-nums"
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
                            className="p-3 rounded-xl border border-slate-200 bg-white space-y-2.5"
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
                                  className="w-7 h-7 flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer font-bold"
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
                                  className="w-7 h-7 flex items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer font-bold"
                                >
                                  +
                                </button>
                              </div>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setPickerMode({ kind: 'swap', itemId: it.id })}
                                  className="text-xs font-semibold text-slate-700 hover:text-[#164e43] cursor-pointer"
                                >
                                  Cambiar producto
                                </button>
                                <button
                                  type="button"
                                  disabled={editItems.length <= 1}
                                  onClick={() =>
                                    setEditItems((prev) => prev.filter((x) => x.id !== it.id))
                                  }
                                  title={
                                    editItems.length <= 1
                                      ? 'Un pedido necesita al menos un producto'
                                      : 'Quitar producto'
                                  }
                                  className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                                >
                                  <IoTrashOutline className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            {editItems.length <= 1 && (
                              <p className="text-[11px] text-slate-500 leading-snug pt-1 border-t border-slate-100">
                                Un pedido necesita al menos un producto. Si el cliente ya no quiere nada, rechaza el pedido.
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => setPickerMode({ kind: 'add' })}
                      className="w-full py-2.5 rounded-xl bg-[#18181b] hover:bg-zinc-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <IoAddOutline className="w-4 h-4" />
                      <span>Agregar producto</span>
                    </button>

                    <div className="pt-1">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Costo de envío
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.10"
                        value={editShippingCostStr}
                        onChange={(e) => setEditShippingCostStr(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 tabular-nums"
                      />
                      <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                        Importe cobrado en este pedido. Cambiarlo no vuelve a cotizar ni modifica una etiqueta de envío.
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-bold text-slate-900">Total estimado</div>
                        <div className="text-[11px] text-slate-500">
                          Vista previa. El total definitivo lo calcula el servidor al guardar.
                        </div>
                      </div>
                      <div className="text-base font-extrabold text-slate-900 tabular-nums shrink-0">
                        {formatMoney(editEstimatedTotal, order.currency)}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditMode(false);
                          setReviewChangesStep(false);
                        }}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => setReviewChangesStep(true)}
                        className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-bold cursor-pointer"
                      >
                        Revisar cambios
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </section>

          {/* Entrega + Shalom Pro */}
          <section className="space-y-3 border-t border-slate-100 pt-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <IoCubeOutline className="w-4 h-4 text-slate-500" />
                <span>Información de envío</span>
              </div>
              <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">
                {getEffectiveCarrier(order) || 'Sin envío'}
              </span>
            </div>

            {!shalomIntegration?.isConnected ? (
              <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3 text-center">
                <p className="text-xs text-slate-600">
                  Conecta tu cuenta de Shalom Pro para enviar por Shalom y generar guías desde aquí.
                </p>
                <button
                  type="button"
                  disabled={isFinalized}
                  onClick={() => {
                    if (!isFinalized) onOpenShalomConnect();
                  }}
                  className={`w-full py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-900 transition-colors ${
                    isFinalized
                      ? 'opacity-45 cursor-not-allowed'
                      : 'hover:bg-slate-50 cursor-pointer'
                  }`}
                >
                  Conectar Shalom
                </button>
              </div>
            ) : (
              <div className="p-4 rounded-2xl border border-emerald-200 bg-[#ecfdf5]/40 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#164e43]">
                    <IoCheckmarkCircle className="w-4 h-4 text-[#10b981]" />
                    <span>Shalom Pro conectado</span>
                  </div>
                  {order.trackingCode && (
                    <span className="px-2 py-0.5 rounded-md bg-white border border-emerald-200 text-[11px] font-bold text-[#164e43] tabular-nums">
                      Guía: {order.trackingCode}
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={shalomAgencyDraft}
                    disabled={isFinalized}
                    onChange={(e) => setShalomAgencyDraft(e.target.value)}
                    className="flex-1 h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-500 disabled:cursor-not-allowed"
                  >
                    {SHALOM_AGENCIES.map((ag) => (
                      <option key={ag} value={ag}>
                        {ag}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleShalomDispatch}
                    disabled={isFinalized || isDispatchingShalom}
                    className="px-4 h-9 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-[#164e43] text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    {isDispatchingShalom
                      ? 'Generando...'
                      : order.trackingCode
                        ? 'Regenerar guía Shalom'
                        : 'Enviar por Shalom'}
                  </button>
                </div>
              </div>
            )}

            {/* Manual Courier & Tracking */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Courier / Método de envío
                </label>
                <select
                  value={carrierDraft}
                  disabled={isFinalized}
                  onChange={(e) => {
                    if (isFinalized) return;
                    setCarrierDraft(e.target.value);
                    void handleSaveCarrierAndTracking(e.target.value);
                  }}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 cursor-pointer disabled:bg-slate-50 disabled:text-slate-500 disabled:cursor-not-allowed"
                >
                  <option value="">Elegir envío</option>
                  {SHIPPING_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Código de rastreo / Guía
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={trackingDraft}
                    disabled={isFinalized}
                    onChange={(e) => setTrackingDraft(e.target.value)}
                    placeholder={isFinalized ? 'Sin código registrado' : 'Ej: SHL-004821'}
                    className="flex-1 h-9 px-3 rounded-xl border border-slate-200 text-xs text-slate-900 tabular-nums disabled:bg-slate-50 disabled:text-slate-500 disabled:cursor-not-allowed"
                  />
                  <button
                    type="button"
                    disabled={isFinalized}
                    onClick={() => void handleSaveCarrierAndTracking()}
                    className="px-3 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-white text-xs font-bold text-slate-800 cursor-pointer"
                  >
                    OK
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Informaciones de pago / Confirmar condición de pago */}
          <section className="space-y-3 border-t border-slate-100 pt-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Informaciones de pago</h3>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-xs font-semibold ${payMeta.badgeClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${payMeta.dotClass}`} />
                {payMeta.label}
              </span>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
              <div className="text-xs font-bold text-slate-800">Confirmar condición de pago</div>

              <div className="space-y-2">
                {(
                  [
                    { key: 'completo', label: 'Pago completado' },
                    { key: 'parcial', label: 'Pago parcial' },
                    { key: 'contra_entrega', label: 'Pago contra entrega' },
                  ] as const
                ).map((opt) => {
                  const selected = paymentDraftCond === opt.key;
                  return (
                    <label
                      key={opt.key}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm transition-colors ${
                        isFinalized
                          ? 'cursor-not-allowed opacity-70'
                          : 'cursor-pointer'
                      } ${
                        selected
                          ? 'border-[#164e43] bg-[#ecfdf5]/60 text-slate-900 font-semibold'
                          : isFinalized
                            ? 'border-slate-200 bg-slate-50/70 text-slate-500'
                            : 'border-slate-200 hover:border-slate-300 text-slate-700'
                      }`}
                    >
                      <span>{opt.label}</span>
                      <input
                        type="radio"
                        name="detail_payment_cond"
                        disabled={isFinalized}
                        checked={selected}
                        onChange={() => {
                          if (isFinalized) return;
                          setPaymentDraftCond(opt.key);
                          if (opt.key === 'parcial') {
                            setPartialModalOpen(true);
                          }
                        }}
                        className="sr-only"
                      />
                      <span
                        className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-[#164e43] border-[#164e43] text-white'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {selected && <IoCheckmarkOutline className="w-3 h-3" />}
                      </span>
                    </label>
                  );
                })}
              </div>

              {paymentDraftCond === 'parcial' && (
                <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">Pago pendiente (S/)</span>
                    <span className="text-slate-600 tabular-nums">
                      Pagado: {formatMoney(Math.max(0, Number(order.amount || 0) - (Number(paymentDraftPendingStr) || 0)), order.currency)}
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={isFinalized}
                    value={paymentDraftPendingStr}
                    onChange={(e) => setPaymentDraftPendingStr(e.target.value)}
                    placeholder="0.00"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 tabular-nums disabled:bg-slate-50 disabled:text-slate-500 disabled:cursor-not-allowed"
                  />
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                <select
                  value={paymentDraftMethod}
                  disabled={isFinalized}
                  onChange={(e) => setPaymentDraftMethod(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 disabled:bg-slate-50 disabled:text-slate-500 disabled:cursor-not-allowed"
                >
                  <option value="">Método: Sin especificar</option>
                  {PAYMENT_METHODS_LIST.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void handleSavePaymentCondition()}
                  disabled={isFinalized || savingPayment}
                  className="px-4 h-9 rounded-xl bg-[#18181b] hover:bg-zinc-800 disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-[#18181b] text-white text-xs font-bold cursor-pointer"
                >
                  {savingPayment ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </div>
          </section>

          {/* Informaciones del cliente + Facturación */}
          <section className="space-y-3 border-t border-slate-100 pt-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <IoPersonOutline className="w-4 h-4 text-slate-500" />
                <span>Informaciones del cliente</span>
              </div>
              <button
                type="button"
                disabled={isFinalized}
                onClick={() => {
                  if (!isFinalized) setEditingCustomer((v) => !v);
                }}
                className={`text-xs font-semibold ${
                  isFinalized
                    ? 'text-slate-400 opacity-50 cursor-not-allowed'
                    : 'text-[#164e43] hover:underline cursor-pointer'
                }`}
              >
                {editingCustomer && !isFinalized ? 'Cancelar' : 'Editar'}
              </button>
            </div>

            {editingCustomer && !isFinalized ? (
              <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={custNameDraft}
                    onChange={(e) => setCustNameDraft(e.target.value)}
                    placeholder="Nombre del cliente"
                    className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs"
                  />
                  <input
                    type="tel"
                    value={custPhoneDraft}
                    onChange={(e) => setCustPhoneDraft(e.target.value)}
                    placeholder="Teléfono"
                    className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs tabular-nums"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={custDocTypeDraft}
                    onChange={(e) => setCustDocTypeDraft(e.target.value as any)}
                    className="h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs"
                  >
                    <option value="DNI">DNI</option>
                    <option value="CE">CE</option>
                    <option value="RUC">RUC</option>
                  </select>
                  <input
                    type="text"
                    value={custDocNumDraft}
                    onChange={(e) => setCustDocNumDraft(e.target.value)}
                    placeholder="Documento"
                    className="col-span-2 h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs tabular-nums"
                  />
                </div>
                <input
                  type="text"
                  value={addrDraft}
                  onChange={(e) => setAddrDraft(e.target.value)}
                  placeholder="Dirección completa o agencia"
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={districtDraft}
                    onChange={(e) => setDistrictDraft(e.target.value)}
                    placeholder="Distrito / Ciudad"
                    className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs"
                  />
                  <input
                    type="text"
                    value={instructionsDraft}
                    onChange={(e) => setInstructionsDraft(e.target.value)}
                    placeholder="Referencia de entrega"
                    className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs"
                  />
                </div>
                <textarea
                  rows={2}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Notas del pedido"
                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-white text-xs resize-none"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveCustomerInfo}
                    className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-bold cursor-pointer"
                  >
                    Guardar datos
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl border border-slate-200 bg-white text-xs space-y-1.5">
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
              </div>
            )}

            {/* Facturación */}
            <div className="p-3.5 rounded-2xl border border-slate-200 bg-white space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <IoReceiptOutline className="w-4 h-4 text-slate-500" />
                  <span>Datos de facturación</span>
                </div>
                <button
                  type="button"
                  disabled={isFinalized}
                  onClick={() => {
                    if (!isFinalized) setEditingBilling((v) => !v);
                  }}
                  className={`text-xs font-semibold ${
                    isFinalized
                      ? 'text-slate-400 opacity-50 cursor-not-allowed'
                      : 'text-[#164e43] hover:underline cursor-pointer'
                  }`}
                >
                  {editingBilling && !isFinalized ? 'Cancelar' : order.billingType ? 'Editar' : 'Agregar'}
                </button>
              </div>

              {editingBilling && !isFinalized ? (
                <div className="space-y-2.5 pt-1">
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['Boleta', 'Factura', 'Nota de venta'] as const).map((bt) => (
                      <button
                        key={bt}
                        type="button"
                        onClick={() => setBillingTypeDraft(bt)}
                        className={`py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                          billingTypeDraft === bt
                            ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        {bt}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={billingDocTypeDraft}
                      onChange={(e) => setBillingDocTypeDraft(e.target.value as any)}
                      className="h-9 px-2 rounded-xl border border-slate-200 bg-white text-xs"
                    >
                      <option value="DNI">DNI</option>
                      <option value="RUC">RUC</option>
                      <option value="CE">CE</option>
                    </select>
                    <input
                      type="text"
                      value={billingDocNumberDraft}
                      onChange={(e) => setBillingDocNumberDraft(e.target.value)}
                      placeholder="N° documento"
                      className="col-span-2 h-9 px-3 rounded-xl border border-slate-200 text-xs tabular-nums"
                    />
                  </div>
                  <input
                    type="text"
                    value={billingNameDraft}
                    onChange={(e) => setBillingNameDraft(e.target.value)}
                    placeholder="Nombre o razón social"
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleSaveBillingInfo}
                      className="px-4 py-1.5 rounded-xl bg-[#164e43] text-white text-xs font-bold cursor-pointer"
                    >
                      Guardar facturación
                    </button>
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
            </div>
          </section>

          {/* Historial */}
          <section className="space-y-3 border-t border-slate-100 pt-5 pb-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <IoTimeOutline className="w-4 h-4 text-slate-500" />
              <span>Historial</span>
            </div>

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
                      <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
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
          </section>
        </div>

        {/* Sticky Footer */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 bg-white flex items-center gap-3 shrink-0">
          {!isTerminal && (
            <button
              type="button"
              onClick={() => onRequestReject(order)}
              className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-rose-600 text-sm font-bold transition-colors cursor-pointer"
            >
              Rechazar
            </button>
          )}
          {nextAction ? (
            <button
              type="button"
              onClick={() => handleStageSelect(nextAction.nextStage)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-bold transition-colors cursor-pointer"
            >
              <IoCheckmarkOutline className="w-4 h-4" />
              <span>{nextAction.buttonLabel}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 px-5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold transition-colors cursor-pointer"
            >
              Cerrar
            </button>
          )}
        </div>
      </div>

      {/* Sub-modal: Agregar / Cambiar producto */}
      {pickerMode !== 'none' && !isFinalized && (
        <div
          className="fixed inset-0 z-[130] bg-black/50 flex items-end md:items-center justify-center p-0 md:p-4"
          onClick={() => setPickerMode('none')}
        >
          <div
            className="w-full md:max-w-lg bg-white rounded-t-3xl md:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h4 className="text-base font-bold text-slate-900">
                {pickerMode.kind === 'swap' ? 'Cambiar producto' : 'Agregar producto'}
              </h4>
              <button
                type="button"
                onClick={() => setPickerMode('none')}
                className="w-8 h-8 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 border-b border-slate-100">
              <div className="relative">
                <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Buscar producto..."
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm text-slate-900"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {pickerProducts.map((product) => {
                const thumb = product.imageUrl || product.images?.[0];
                const firstOptions = product.variants?.[0]?.options || [];
                return (
                  <div key={product.id} className="p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-3">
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
                            {formatMoney(product.price)}
                          </div>
                        </div>
                      </div>
                      {firstOptions.length === 0 && (
                        <button
                          type="button"
                          onClick={() => handlePickProduct(product)}
                          className="px-3.5 py-1.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-bold cursor-pointer shrink-0"
                        >
                          Elegir
                        </button>
                      )}
                    </div>
                    {firstOptions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pl-12">
                        {firstOptions.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              handlePickProduct(product, opt.id, opt.name, Number(opt.price || 0))
                            }
                            className="px-2.5 py-1 rounded-lg border border-slate-200 hover:border-[#164e43] bg-slate-50 hover:bg-[#ecfdf5] text-xs font-semibold text-slate-800 cursor-pointer tabular-nums"
                          >
                            {opt.name} ({formatMoney(Number(product.price || 0) + Number(opt.price || 0))})
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {/* Modal Pago pendiente al elegir Pago parcial */}
      {partialModalOpen && !isFinalized && (
        <div
          className="fixed inset-0 z-[125] bg-black/35 flex items-center justify-center p-4"
          onClick={() => setPartialModalOpen(false)}
        >
          <div
            className="w-full max-w-[290px] bg-white rounded-2xl border border-slate-200 shadow-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-[15px] font-bold text-slate-900">Pago pendiente</div>
            <input
              type="number"
              min="0"
              max={Number(order.amount || 0)}
              step="0.01"
              autoFocus
              value={paymentDraftPendingStr}
              onChange={(e) => setPaymentDraftPendingStr(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  setPartialModalOpen(false);
                  void handleSavePaymentCondition('parcial');
                } else if (e.key === 'Escape') {
                  setPartialModalOpen(false);
                }
              }}
              placeholder="0.00"
              className="w-full h-11 px-3.5 rounded-xl border border-[#164e43]/75 focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/20 text-sm text-slate-900 placeholder:text-slate-400 tabular-nums outline-none"
            />
            <div className="flex items-center justify-end gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => setPartialModalOpen(false)}
                disabled={savingPayment}
                className="px-4 py-2 rounded-xl bg-[#f4f4f5] hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await handleSavePaymentCondition('parcial');
                  setPartialModalOpen(false);
                }}
                disabled={savingPayment}
                className="px-4 py-2 rounded-xl bg-[#18181b] hover:bg-zinc-800 disabled:opacity-60 text-white text-xs font-bold cursor-pointer transition-colors"
              >
                {savingPayment ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
