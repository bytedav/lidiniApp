import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
  InicioSubTab, 
  StoreSettings,
  BalanceTransaction,
  StoreVisit,
  Product,
  Order,
  OrderItem,
  OrderStatus,
  OrderWorkflowStage,
  PLANS_CONFIG,
  PlanDefinition
} from '../types';
import { 
  deleteOrderFromSupabase, 
  submitFeedbackToSupabase,
  atomicPayPlanWithBalance,
  cancelAndDowngradeToFreePlan,
  fetchNewsFromSupabase,
  markStoreNewsSeenInBackend
} from '../services/storeService';
import { formatOrderDate } from '../utils/orderPdfGenerator';
import { PedidosModule } from './orders/PedidosModule';
import { getEffectiveWorkflowStage, getOrderDisplayNumber, OrderBoardTab, OrderTableTab } from './orders/orderHelpers';
import { isPlainLeftClick, pathFromState } from '../routing/dashboardRoutes';
import { useLiveSync } from '../hooks/useLiveSync';
import { uploadImageToR2, deleteImageFromR2 } from '../services/r2Service';
import { NEWS_BADGE_CONFIG, fetchPublicPlans } from '../services/saasPublicService';
import { SubTabsNav } from '../components/SubTabsNav';
import { notifyAction } from '../components/ActionToast';
import { 
  IoNotificationsOutline, 
  IoHelpCircleOutline, 
  IoAlertCircleOutline,
  IoCheckmarkCircleOutline, 
  IoColorPaletteOutline, 
  IoCubeOutline, 
  IoShareSocialOutline, 
  IoCopyOutline, 
  IoCheckmarkOutline, 
  IoCloseOutline, 
  IoSendOutline,
  IoChatbubbleOutline,
  IoSparklesOutline,
  IoArrowBackOutline,
  IoArrowForwardOutline,
  IoOpenOutline,
  IoChevronDownOutline,
  IoCardOutline,
  IoQrCodeOutline,
  IoShieldCheckmarkOutline,
  IoLockClosedOutline,
  IoHappyOutline,
  IoCheckmarkCircle,
  IoWalletOutline,
  IoCloudUploadOutline,
  IoBusinessOutline,
  IoImageOutline,
  IoRefreshOutline,
  IoTimeOutline,
} from '../components/Icons';

export type { OrderStatus, Order, OrderItem };

interface HomeViewProps {
  settings: StoreSettings;
  subscription?: any;
  products?: Product[];
  onNavigateToTab: (tab: any, subtab?: string) => void;
  userBalance?: number;
  pendingRechargesCount?: number;
  onAddTransaction?: (tx: BalanceTransaction, opts?: { localOnly?: boolean }) => void;
  onDeductBalance?: (amount: number) => void;
  onOpenBalanceModal?: () => void;
  orders?: Order[];
  visits?: StoreVisit[];
  onCreateOrder?: (order: Order) => Promise<{ success: boolean; order?: Order; error?: string }>;
  onUpdateOrderStatus?: (
    orderId: string,
    payload:
      | OrderStatus
      | {
          status?: OrderStatus;
          workflowStage?: OrderWorkflowStage;
          rejectionReason?: string;
          rejectionComment?: string;
        }
  ) => Promise<{ success: boolean; order?: Order }>;
  onPatchOrder?: (
    orderId: string,
    payload: Record<string, any>
  ) => Promise<{ success: boolean; order?: Order; error?: string }>;
  onBulkUpdateOrderStatus?: (
    orderIds: string[],
    payload: {
      status?: OrderStatus;
      workflowStage?: OrderWorkflowStage;
      rejectionReason?: string;
      rejectionComment?: string;
    }
  ) => Promise<{ success: boolean; orders?: Order[] }>;
  onRefreshStore?: () => void;
  onDeleteOrder?: (orderId: string) => Promise<{ success: boolean; error?: string }> | void;
  onUpdateSubscription?: (sub: any) => void;
  autoOpenPlanModal?: boolean;
  onClearAutoOpenPlanModal?: () => void;
  subTab?: InicioSubTab;
  onSubTabChange?: (tab: InicioSubTab) => void;
  onOpenCaja?: () => void;
  ordersInitialTab?: OrderTableTab;
  ordersView?: 'table' | 'board';
  onOrdersViewChange?: (mode: 'table' | 'board') => void;
  ordersTab?: OrderTableTab;
  onOrdersTabChange?: (tab: OrderTableTab) => void;
  ordersBoardTab?: OrderBoardTab;
  onOrdersBoardTabChange?: (tab: OrderBoardTab) => void;
  focusOrderId?: string | null;
  onClearFocusOrder?: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  settings,
  subscription,
  products = [],
  onNavigateToTab,
  userBalance = 15.00,
  pendingRechargesCount = 0,
  onAddTransaction,
  onDeductBalance,
  onOpenBalanceModal,
  orders: initialOrdersProp,
  visits = [],
  onCreateOrder,
  onUpdateOrderStatus,
  onPatchOrder,
  onBulkUpdateOrderStatus,
  onRefreshStore,
  onDeleteOrder,
  onUpdateSubscription,
  autoOpenPlanModal,
  onClearAutoOpenPlanModal,
  subTab: controlledSubTab,
  onSubTabChange,
  onOpenCaja,
  ordersInitialTab,
  ordersView,
  onOrdersViewChange,
  ordersTab,
  onOrdersTabChange,
  ordersBoardTab,
  onOrdersBoardTabChange,
  focusOrderId,
  onClearFocusOrder,
}) => {
  const [internalSubTab, setInternalSubTab] = useState<InicioSubTab>(controlledSubTab ?? 'general');
  const subTab = controlledSubTab ?? internalSubTab;
  const setSubTab = (tab: InicioSubTab) => {
    setInternalSubTab(tab);
    onSubTabChange?.(tab);
  };
  useEffect(() => {
    if (controlledSubTab) setInternalSubTab(controlledSubTab);
  }, [controlledSubTab]);
  const [reportPeriod, setReportPeriod] = useState('Últimos 7 días');
  const [copiedLink, setCopiedLink] = useState(false);
  const [showWelcomeModal, setShowWelcomeModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [showNewsModal, setShowNewsModal] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);

  // Subscription Plan & Payment State - dynamically derived from database subscription & plans
  const isSubFree = (sub: any) => {
    const raw = String(sub?.planName || '').toUpperCase();
    return !sub || !sub.planName || sub.isCancelled || sub.planIsActive === false || raw === 'PLAN_GRATUITO';
  };

  const [freePlanLimit, setFreePlanLimit] = useState<number | null>(() => {
    if (subscription && isSubFree(subscription) && 'productLimit' in subscription && subscription.productLimit !== undefined) {
      return subscription.productLimit;
    }
    return 25;
  });
  const [freePlanName, setFreePlanName] = useState<string>('PLAN GRATUITO');

  const [currentPlan, setCurrentPlan] = useState<'PLAN GRATUITO' | 'PLAN INICIAL' | 'PLAN COMERCIAL' | 'PLAN PREMIUM'>(() => {
    if (subscription?.planName && !subscription?.isCancelled && subscription?.planIsActive !== false) {
      if (subscription.planName === 'PLAN_INICIAL') return 'PLAN INICIAL';
      if (subscription.planName === 'PLAN_COMERCIAL') return 'PLAN COMERCIAL';
      if (subscription.planName === 'PLAN_PREMIUM') return 'PLAN PREMIUM';
    }
    return 'PLAN GRATUITO';
  });
  const [planMaxProducts, setPlanMaxProducts] = useState(() => {
    if (subscription && 'productLimit' in subscription && subscription.productLimit === null) {
      return 'Sin límite.';
    }
    if (typeof subscription?.productLimit === 'number') {
      return String(subscription.productLimit);
    }
    return '25';
  });
  const [planExpiryDate, setPlanExpiryDate] = useState(() => {
    if (isSubFree(subscription) || !subscription?.planExpiryDate) return '';
    const d = new Date(subscription.planExpiryDate);
    return isNaN(d.getTime()) ? String(subscription.planExpiryDate) : d.toLocaleDateString('es-PE');
  });
  const [planIsActive, setPlanIsActive] = useState(() =>
    subscription ? (subscription.planIsActive && !subscription.isCancelled) : true
  );

  const [showCancelPlanModal, setShowCancelPlanModal] = useState(false);
  const [isCancellingPlan, setIsCancellingPlan] = useState(false);
  const [cancelPlanError, setCancelPlanError] = useState('');

  const handleConfirmCancelPlan = async () => {
    setIsCancellingPlan(true);
    setCancelPlanError('');
    try {
      const res = await cancelAndDowngradeToFreePlan(settings.username);
      if (!res.success) {
        setCancelPlanError(res.error || 'No se pudo dar de baja el plan.');
        setIsCancellingPlan(false);
        return;
      }

      const resolvedFreeLimit = res.subscription?.productLimit !== undefined
        ? res.subscription.productLimit
        : freePlanLimit;
      const resolvedFreeLimitText = resolvedFreeLimit === null || resolvedFreeLimit === undefined
        ? 'Sin límite.'
        : String(resolvedFreeLimit);
      const resolvedFreeName = res.subscription?.planConfigName || freePlanName || 'PLAN GRATUITO';

      setCurrentPlan('PLAN GRATUITO');
      setPlanMaxProducts(resolvedFreeLimitText);
      setPlanExpiryDate('');
      setPlanIsActive(true);

      const downgradedSub = {
        planName: 'PLAN_GRATUITO',
        productLimit: resolvedFreeLimit,
        planMaxProducts: resolvedFreeLimitText,
        planConfigName: resolvedFreeName,
        planConfigId: res.subscription?.planConfigId || 'plan_gratuito',
        planExpiryDate: null,
        planIsActive: true,
        isCancelled: false,
      };

      if (onUpdateSubscription) {
        onUpdateSubscription(downgradedSub);
      }

      setIsCancellingPlan(false);
      setShowCancelPlanModal(false);
    } catch (err: any) {
      setIsCancellingPlan(false);
      setCancelPlanError(err?.message || 'Error procesando la baja del plan.');
    }
  };

  const [showPlanModal, setShowPlanModal] = useState(false);
  const [planBillingCycle, setPlanBillingCycle] = useState<'mensual' | 'trimestral' | 'anual'>('trimestral');
  const [selectedMobilePlan, setSelectedMobilePlan] = useState<'inicial' | 'comercial' | 'premium'>('inicial');
  const [showMobileFeatures, setShowMobileFeatures] = useState(true);
  const [plansConfig, setPlansConfig] = useState(PLANS_CONFIG);

  useEffect(() => {
    if (subscription) {
      const raw = String(subscription.planName || '').toUpperCase();
      if (subscription.isCancelled || subscription.planIsActive === false || raw === 'PLAN_GRATUITO' || !subscription.planName) {
        setCurrentPlan('PLAN GRATUITO');
        const lim = subscription.productLimit !== undefined ? subscription.productLimit : freePlanLimit;
        setPlanMaxProducts(lim === null ? 'Sin límite.' : String(lim ?? 25));
        setPlanExpiryDate('');
        setPlanIsActive(true);
      } else if (raw === 'PLAN_INICIAL') {
        setCurrentPlan('PLAN INICIAL');
        const lim = subscription.productLimit !== undefined ? subscription.productLimit : plansConfig.inicial.productLimit;
        setPlanMaxProducts(lim === null ? 'Sin límite.' : String(lim ?? 50));
      } else if (raw === 'PLAN_COMERCIAL') {
        setCurrentPlan('PLAN COMERCIAL');
        const lim = subscription.productLimit !== undefined ? subscription.productLimit : plansConfig.comercial.productLimit;
        setPlanMaxProducts(lim === null ? 'Sin límite.' : String(lim ?? 100));
      } else if (raw === 'PLAN_PREMIUM') {
        setCurrentPlan('PLAN PREMIUM');
        const lim = subscription.productLimit !== undefined ? subscription.productLimit : plansConfig.premium.productLimit;
        setPlanMaxProducts(lim === null || lim === undefined ? 'Sin límite.' : String(lim));
      } else {
        setCurrentPlan('PLAN GRATUITO');
        const lim = subscription.productLimit !== undefined ? subscription.productLimit : freePlanLimit;
        setPlanMaxProducts(lim === null ? 'Sin límite.' : String(lim ?? 25));
        setPlanExpiryDate('');
      }

      if (!isSubFree(subscription)) {
        if (subscription.planExpiryDate) {
          const d = new Date(subscription.planExpiryDate);
          setPlanExpiryDate(isNaN(d.getTime()) ? String(subscription.planExpiryDate) : d.toLocaleDateString('es-PE'));
        }
        if (typeof subscription.planIsActive === 'boolean') {
          setPlanIsActive(subscription.planIsActive && !subscription.isCancelled);
        }
      }
    }
  }, [subscription, freePlanLimit, plansConfig]);

  const getPlanBenefitsList = (plan: PlanDefinition) => {
    const rawLimit = plan.maxProducts || 'Productos';
    const cleanLimit = rawLimit.replace(/\.+$/, '').trim();
    const capacityText = /productos/i.test(cleanLimit)
      ? `Capacidad: ${cleanLimit}`
      : `Capacidad: ${cleanLimit} Productos`;

    const standardFeatures = [
      'Chatbot de WhatsApp con IA incluido gratis',
      'Pedidos ilimitados y seguimiento en tiempo real',
      'Catálogo online, variantes y control de stock',
      'Métricas, reportes, promociones y métodos de pago',
    ];

    return [capacityText, ...standardFeatures];
  };

  // Cargar configuración vigente de planes desde caché/API optimizado (incluye Plan Gratuito y límites reales)
  const fetchPlansConfig = async (forceFresh: boolean = false): Promise<void> => {
    const rows = await fetchPublicPlans(forceFresh);

    if (rows.length > 0) {
      const newConfig = { ...PLANS_CONFIG };
      rows.forEach((p: any) => {
        const rawKey = String(p.planKey || '').toLowerCase();
        if (rawKey === 'gratuito') {
          setFreePlanLimit(p.productLimit ?? null);
          if (p.name) setFreePlanName(p.name);
          return;
        }
        const key = rawKey as 'inicial' | 'comercial' | 'premium';
        if (newConfig[key]) {
          const monthlyRate = p.monthlyRatePEN !== undefined && p.monthlyRatePEN !== null
            ? Number(p.monthlyRatePEN)
            : newConfig[key].pricing.mensual.monthlyRatePEN;
          const trimTotal = p.trimestralTotalPricePEN !== undefined && p.trimestralTotalPricePEN !== null
            ? Number(p.trimestralTotalPricePEN)
            : newConfig[key].pricing.trimestral.totalPricePEN;
          const trimMonthly = trimTotal > 0 ? Number((trimTotal / 3).toFixed(2)) : newConfig[key].pricing.trimestral.monthlyRatePEN;
          const trimOrig = p.trimestralOriginalPricePEN !== undefined && p.trimestralOriginalPricePEN !== null
            ? Number(p.trimestralOriginalPricePEN)
            : newConfig[key].pricing.trimestral.originalPricePEN;
          const anualTotal = p.anualTotalPricePEN !== undefined && p.anualTotalPricePEN !== null
            ? Number(p.anualTotalPricePEN)
            : newConfig[key].pricing.anual.totalPricePEN;
          const anualMonthly = anualTotal > 0 ? Number((anualTotal / 12).toFixed(2)) : newConfig[key].pricing.anual.monthlyRatePEN;
          const anualOrig = p.anualOriginalPricePEN !== undefined && p.anualOriginalPricePEN !== null
            ? Number(p.anualOriginalPricePEN)
            : newConfig[key].pricing.anual.originalPricePEN;

          newConfig[key] = {
            ...newConfig[key],
            name: p.name,
            productLimit: p.productLimit ?? null,
            maxProducts: p.maxProducts || (p.productLimit !== null && p.productLimit !== undefined ? `Hasta ${p.productLimit} productos.` : 'Sin límite.'),
            features: p.features && p.features.length > 0 ? p.features : newConfig[key].features,
            pricing: {
              mensual: {
                monthlyRatePEN: monthlyRate,
                monthlyRateCents: Math.round(monthlyRate * 100),
                totalPricePEN: monthlyRate,
                totalPriceCents: Math.round(monthlyRate * 100),
                originalPricePEN: monthlyRate,
                originalPriceCents: Math.round(monthlyRate * 100),
                discountPercent: 0,
              },
              trimestral: {
                monthlyRatePEN: trimMonthly,
                monthlyRateCents: Math.round(trimMonthly * 100),
                totalPricePEN: trimTotal,
                totalPriceCents: Math.round(trimTotal * 100),
                originalPricePEN: trimOrig,
                originalPriceCents: Math.round(trimOrig * 100),
                discountPercent: p.trimestralDiscountPercent ?? newConfig[key].pricing.trimestral.discountPercent,
              },
              anual: {
                monthlyRatePEN: anualMonthly,
                monthlyRateCents: Math.round(anualMonthly * 100),
                totalPricePEN: anualTotal,
                totalPriceCents: Math.round(anualTotal * 100),
                originalPricePEN: anualOrig,
                originalPriceCents: Math.round(anualOrig * 100),
                discountPercent: p.anualDiscountPercent ?? newConfig[key].pricing.anual.discountPercent,
              },
            },
          };
        }
      });
      setPlansConfig(newConfig);
    }
  };

  useEffect(() => {
    void fetchPlansConfig();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Planes y límites en vivo vía AJAX: cualquier ajuste del admin se refleja sin recargar.
  useLiveSync({
    enabled: Boolean(settings?.id || settings?.username),
    channelName: `plans-live-${settings?.id || settings?.username || 'global'}`,
    tables: [{ table: 'plans' }],
    onSync: () => fetchPlansConfig(true),
    syncOnMount: false,
    pollMs: showPlanModal ? 10000 : 25000,
    safetyPollMs: 60000,
  });

  // Checkout & Payment State (Yape / Transferencia / Saldo con precio en Soles)
  const [checkoutPlan, setCheckoutPlan] = useState<{
    id: 'inicial' | 'comercial' | 'premium';
    name: 'PLAN GRATUITO' | 'PLAN INICIAL' | 'PLAN COMERCIAL' | 'PLAN PREMIUM';
    monthlyRate: number;
    monthlyRateCents: number;
    totalPrice: number;
    totalPriceCents: number;
    originalPrice: number;
    originalPriceCents: number;
    discountPercent: number;
    billingCycle: 'mensual' | 'trimestral' | 'anual';
    maxProducts: string;
    productLimit?: number | null;
    badgeBg: string;
    badgeText: string;
  } | null>(null);

  const [paymentMethod, setPaymentMethod] = useState<'yape' | 'transferencia' | 'saldo'>('saldo');
  const [operationCode, setOperationCode] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [receiptError, setReceiptError] = useState('');
  const [copiedBankField, setCopiedBankField] = useState<string | null>(null);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [paymentTxnId, setPaymentTxnId] = useState('');

  useEffect(() => {
    if (autoOpenPlanModal) {
      if (onClearAutoOpenPlanModal) {
        onClearAutoOpenPlanModal();
      }
      onNavigateToTab('planes');
    }
  }, [autoOpenPlanModal]);

  const handleStartCheckout = (planId: 'inicial' | 'comercial' | 'premium') => {
    const plan = plansConfig[planId];
    const pricing = plan.pricing[planBillingCycle];

    setCheckoutPlan({
      id: planId,
      name: plan.name,
      monthlyRate: pricing.monthlyRatePEN,
      monthlyRateCents: pricing.monthlyRateCents,
      totalPrice: pricing.totalPricePEN,
      totalPriceCents: pricing.totalPriceCents,
      originalPrice: pricing.originalPricePEN,
      originalPriceCents: pricing.originalPriceCents,
      discountPercent: pricing.discountPercent,
      billingCycle: planBillingCycle,
      maxProducts: plan.maxProducts,
      productLimit: plan.productLimit ?? null,
      badgeBg: plan.badgeBg,
      badgeText: plan.badgeText,
    });
    setPaymentSuccess(false);
    setOperationCode('');
    setReceiptFile(null);
    setReceiptPreview(null);
    setReceiptError('');
    setPaymentMethod('saldo');
  };

  const handleReceiptFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setReceiptFile(file);
      setReceiptError('');
      try {
        const res = await uploadImageToR2(file, 'receipts', receiptPreview || undefined);
        if (res?.url) {
          setReceiptPreview(res.url);
        }
      } catch (err) {
        console.error('Error al subir comprobante a R2:', err);
      }
    }
  };

  const handleRemoveReceipt = () => {
    if (receiptPreview) {
      deleteImageFromR2(receiptPreview);
    }
    setReceiptFile(null);
    setReceiptPreview(null);
  };

  const discardPendingReceipt = () => {
    if (!paymentSuccess && receiptPreview) {
      deleteImageFromR2(receiptPreview);
    }
    setReceiptFile(null);
    setReceiptPreview(null);
  };

  const copyBankToClipboard = (text: string, field: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedBankField(field);
    setTimeout(() => setCopiedBankField(null), 2000);
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutPlan) return;

    // Precio fijo en soles (PEN) sin conversiones
    const totalPEN = checkoutPlan.totalPrice;

    // Flujo de débito atómico de saldo (previene saldos negativos con WHERE balance >= totalPEN)
    if (paymentMethod === 'saldo') {
      if (userBalance < totalPEN) {
        setReceiptError(`Saldo insuficiente. Tu saldo es S/ ${userBalance.toFixed(2)} y el plan cuesta S/ ${totalPEN.toFixed(2)}.`);
        return;
      }
      setIsProcessingPayment(true);
      setReceiptError('');

      atomicPayPlanWithBalance(
        settings.username,
        totalPEN,
        checkoutPlan.name,
        checkoutPlan.billingCycle
      ).then((res) => {
        setIsProcessingPayment(false);
        if (!res.success) {
          setReceiptError(res.error || 'Saldo insuficiente o no se pudo debitar del saldo.');
          return;
        }

        setPaymentSuccess(true);
        const txnId = res.txId || ('SALDO-' + Math.floor(100000 + Math.random() * 900000));
        setPaymentTxnId(txnId);

        let finalExpiryDate = '';
        if (res.expiryDate) {
          const d = new Date(res.expiryDate);
          finalExpiryDate = isNaN(d.getTime()) ? res.expiryDate : d.toLocaleDateString('es-PE');
          setPlanExpiryDate(finalExpiryDate);
        }

        setCurrentPlan(checkoutPlan.name);
        setPlanMaxProducts(
          checkoutPlan.productLimit !== null && checkoutPlan.productLimit !== undefined
            ? String(checkoutPlan.productLimit)
            : checkoutPlan.maxProducts
        );
        setPlanIsActive(true);

        const newSubObj = {
          planName: checkoutPlan.name.toUpperCase().replace(/\s+/g, '_'),
          billingCycle: checkoutPlan.billingCycle,
          planExpiryDate: res.expiryDate || new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
          planIsActive: true,
          isCancelled: false,
          productLimit: checkoutPlan.productLimit ?? null,
          planConfigName: checkoutPlan.name,
        };

        if (onUpdateSubscription) {
          onUpdateSubscription(newSubObj);
        }

        if (onDeductBalance) {
          onDeductBalance(totalPEN);
        }
        if (onAddTransaction) {
          onAddTransaction({
            id: txnId,
            date: new Date(),
            type: 'pago_plan',
            title: `Pago ${checkoutPlan.name} (Saldo)`,
            amount: -totalPEN,
            status: 'completado',
            planName: checkoutPlan.name
          }, { localOnly: true });
        }
      }).catch((err) => {
        setIsProcessingPayment(false);
        setReceiptError(err?.message || 'Error procesando el débito de saldo.');
      });
      return;
    }

    // Validación de comprobante manual (Yape o Transferencia)
    if (!receiptPreview && !operationCode.trim()) {
      setReceiptError('Por favor ingresa el número de operación o sube el comprobante de pago.');
      return;
    }

    const prefix = paymentMethod === 'yape' ? 'YAP-' : 'TRF-';
    const randomCode = prefix + (operationCode.trim() || Math.floor(100000 + Math.random() * 900000));
    setIsProcessingPayment(false);
    setPaymentSuccess(true);
    setPaymentTxnId(randomCode);

    if (onAddTransaction) {
      onAddTransaction({
        id: 'TX-' + Date.now(),
        date: 'Hoy, ' + new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }),
        type: 'pago_plan',
        title: `Pago ${checkoutPlan.name} (${paymentMethod === 'yape' ? 'Yape / Plin' : 'Transferencia'})`,
        amount: -totalPEN,
        status: 'pendiente_verificacion',
        operationCode: operationCode.trim() || undefined,
        receiptUrl: receiptPreview || undefined,
        receiptName: receiptFile?.name || 'comprobante.jpg',
        planName: checkoutPlan.name
      });
    }
    setReceiptFile(null);
    setReceiptPreview(null);
  };

  const handleFinishUpgrade = () => {
    if (checkoutPlan) {
      setCurrentPlan(checkoutPlan.name);
      setPlanMaxProducts(
        checkoutPlan.productLimit !== null && checkoutPlan.productLimit !== undefined
          ? String(checkoutPlan.productLimit)
          : checkoutPlan.maxProducts
      );
      setPlanIsActive(true);
      const d = new Date();
      if (checkoutPlan.billingCycle === 'mensual') d.setMonth(d.getMonth() + 1);
      else if (checkoutPlan.billingCycle === 'trimestral') d.setMonth(d.getMonth() + 3);
      else d.setFullYear(d.getFullYear() + 1);
      const formattedDate = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
      setPlanExpiryDate(formattedDate);

      if (onUpdateSubscription) {
        onUpdateSubscription({
          planName: checkoutPlan.name.toUpperCase().replace(/\s+/g, '_'),
          billingCycle: checkoutPlan.billingCycle,
          planExpiryDate: d.toISOString(),
          planIsActive: true,
          isCancelled: false,
          productLimit: checkoutPlan.productLimit ?? null,
          planConfigName: checkoutPlan.name,
        });
      }
    }
    setShowPlanModal(false);
    setCheckoutPlan(null);
    setPaymentSuccess(false);
  };

  const normalizeOrderStatus = (status: string): OrderStatus =>
    status === 'Historico' ? 'Histórico' : (status as OrderStatus);

  const normalizeOrders = (list?: Order[]): Order[] =>
    (list || []).map((o) => ({ ...o, status: normalizeOrderStatus(o.status) }));

  // Orders State con aislamiento estricto por tienda
  const [orders, setOrders] = useState<Order[]>(() => normalizeOrders(initialOrdersProp));

  useEffect(() => {
    setOrders(normalizeOrders(initialOrdersProp));
  }, [initialOrdersProp]);

  const storeUrl = `https://lidini.com/${settings.username || ''}`;

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(storeUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleSendFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = feedbackText.trim();
    if (!text) return;
    setFeedbackSent(true);
    await submitFeedbackToSupabase(settings.username, text);
    setTimeout(() => {
      setFeedbackSent(false);
      setShowFeedbackModal(false);
      setFeedbackText('');
    }, 450);
  };

  const handleDeleteOrder = async (orderId: string) => {
    const prevOrder = orders.find((o) => o.id === orderId);
    if (prevOrder && getEffectiveWorkflowStage(prevOrder) === 'finalizado') {
      notifyAction('Un pedido finalizado es de solo vista y no se puede eliminar.', 'error');
      return;
    }
    if (onDeleteOrder) {
      const res = await onDeleteOrder(orderId);
      if (!res || res.success !== false) {
        setOrders((prev) => prev.filter((o) => o.id !== orderId));
      }
      return;
    }
    setOrders((prev) => prev.filter((o) => o.id !== orderId));
    const res = await deleteOrderFromSupabase(orderId);
    if (!res.success) {
      if (prevOrder) {
        setOrders((prev) => (prev.some((o) => o.id === orderId) ? prev : [prevOrder, ...prev]));
      }
      notifyAction(res.error || 'No se pudo eliminar el pedido', 'error');
    } else {
      notifyAction('Pedido eliminado');
    }
  };

  const pendingCount = orders.filter((o) => getEffectiveWorkflowStage(o) === 'en_validacion').length;


  // Dynamic announcements fetched from Supabase / API con soporte de negocio específico
  const [novedadesList, setNovedadesList] = useState<any[]>([]);
  const [isLoadingNews, setIsLoadingNews] = useState<boolean>(false);
  const [isRefreshingNews, setIsRefreshingNews] = useState<boolean>(false);
  const newsRequestSeqRef = useRef(0);
  const newsAbortRef = useRef<AbortController | null>(null);
  const [lastSeenNewsTime, setLastSeenNewsTime] = useState<string>(() => {
    if (settings?.lastSeenNewsAt) return String(settings.lastSeenNewsAt);
    if (typeof window !== 'undefined' && settings?.username) {
      return localStorage.getItem(`lidini_news_seen_${settings.username}`) || '';
    }
    return '';
  });

  useEffect(() => {
    if (!settings?.lastSeenNewsAt) return;
    const dbIso = String(settings.lastSeenNewsAt);
    setLastSeenNewsTime((prev) => {
      const prevTs = prev ? new Date(prev).getTime() : 0;
      const dbTs = new Date(dbIso).getTime();
      return !Number.isNaN(dbTs) && dbTs > prevTs ? dbIso : prev;
    });
  }, [settings?.lastSeenNewsAt]);

  const loadNewsData = async (silent = false, forceFresh = false) => {
    const seq = ++newsRequestSeqRef.current;
    newsAbortRef.current?.abort();
    const controller = new AbortController();
    newsAbortRef.current = controller;

    if (!silent) {
      setIsLoadingNews(true);
    } else {
      setIsRefreshingNews(true);
    }

    try {
      const data = await fetchNewsFromSupabase(
        settings?.id,
        settings?.username,
        forceFresh,
        controller.signal
      );
      if (seq !== newsRequestSeqRef.current) return;
      const next = Array.isArray(data) ? data : [];
      setNovedadesList((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    } catch (err: any) {
      if (err?.name === 'AbortError' || seq !== newsRequestSeqRef.current) return;
      console.warn('Error cargando novedades desde la base de datos:', err);
      if (!silent) setNovedadesList([]);
    } finally {
      if (seq === newsRequestSeqRef.current) {
        setIsLoadingNews(false);
        setIsRefreshingNews(false);
      }
    }
  };

  useEffect(() => {
    return () => {
      newsRequestSeqRef.current += 1;
      newsAbortRef.current?.abort();
    };
  }, []);

  // Novedades en vivo: las que publica el admin aparecen sin recargar.
  useLiveSync({
    enabled: Boolean(settings?.id || settings?.username),
    channelName: `news-live-${settings?.id || settings?.username}`,
    tables: [{ table: 'news' }],
    onSync: () => { void loadNewsData(true, true); },
    pollMs: 12000,
    safetyPollMs: 30000,
  });

  // Mientras el panel de Novedades está abierto, sincronizar vía AJAX cada 4s y marcar leído automáticamente
  useEffect(() => {
    if (!showNewsModal) return;
    void loadNewsData(novedadesList.length > 0, true);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadNewsData(true, true);
      }
    }, 4000);
    return () => window.clearInterval(interval);
  }, [showNewsModal, settings?.id, settings?.username]);

  useEffect(() => {
    if (!showNewsModal || novedadesList.length === 0) return;
    const now = new Date().toISOString();
    setLastSeenNewsTime(now);
    if (settings?.username) {
      localStorage.setItem(`lidini_news_seen_${settings.username}`, now);
      void markStoreNewsSeenInBackend(settings.username, now);
    }
  }, [showNewsModal, novedadesList, settings?.username]);

  // Cálculo de novedades no leídas
  const unreadNews = novedadesList.filter((item) => {
    if (!lastSeenNewsTime) return true;
    const itemDate = new Date(item.createdAt || item.dateStr).getTime();
    const seenDate = new Date(lastSeenNewsTime).getTime();
    return itemDate > seenDate;
  });
  const hasUnreadNews = unreadNews.length > 0;
  const hasStoreSpecificUnread = unreadNews.some((item) => Boolean(item.storeId));

  // Dynamic report metrics computed from actual store orders & visits in the database
  const toHomeLocalYMD = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };
  const parseHomeDate = (raw: unknown): Date | null => {
    if (!raw) return null;
    if (raw instanceof Date) return isNaN(raw.getTime()) ? null : raw;
    const str = String(raw).trim();
    if (!str) return null;
    const iso = new Date(str);
    if (!isNaN(iso.getTime())) return iso;
    const m = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) {
      const parsed = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
      return isNaN(parsed.getTime()) ? null : parsed;
    }
    return null;
  };
  const getHomePeriodBounds = (period: string) => {
    const now = new Date();
    const mkOffset = (deltaDays: number) => {
      const d = new Date(now);
      d.setDate(d.getDate() + deltaDays);
      return toHomeLocalYMD(d);
    };
    if (period === 'Hoy') {
      return {
        curr: { start: mkOffset(0), end: mkOffset(0) },
        prev: { start: mkOffset(-1), end: mkOffset(-1) },
      };
    }
    if (period === 'Ayer') {
      return {
        curr: { start: mkOffset(-1), end: mkOffset(-1) },
        prev: { start: mkOffset(-2), end: mkOffset(-2) },
      };
    }
    if (period === 'Últimos 30 días') {
      return {
        curr: { start: mkOffset(-29), end: mkOffset(0) },
        prev: { start: mkOffset(-59), end: mkOffset(-30) },
      };
    }
    return {
      curr: { start: mkOffset(-6), end: mkOffset(0) },
      prev: { start: mkOffset(-13), end: mkOffset(-7) },
    };
  };

  const homeBounds = getHomePeriodBounds(reportPeriod);
  const validOrdersAll = orders.filter((o) => o.status !== 'Cancelado' && o.status !== 'Rechazado');
  const periodOrders = validOrdersAll.filter((o) => {
    const dt = parseHomeDate(o.createdAt || o.dateStr);
    if (!dt) return false;
    const ymd = toHomeLocalYMD(dt);
    return ymd >= homeBounds.curr.start && ymd <= homeBounds.curr.end;
  });
  const prevPeriodOrders = validOrdersAll.filter((o) => {
    const dt = parseHomeDate(o.createdAt || o.dateStr);
    if (!dt) return false;
    const ymd = toHomeLocalYMD(dt);
    return ymd >= homeBounds.prev.start && ymd <= homeBounds.prev.end;
  });

  const periodVisitsCount = visits.reduce((sum, v) => {
    const dt = parseHomeDate(v.visitedAt);
    if (!dt) return sum;
    const ymd = toHomeLocalYMD(dt);
    return ymd >= homeBounds.curr.start && ymd <= homeBounds.curr.end
      ? sum + (v.count != null ? Number(v.count) || 0 : 1)
      : sum;
  }, 0);
  const prevPeriodVisitsCount = visits.reduce((sum, v) => {
    const dt = parseHomeDate(v.visitedAt);
    if (!dt) return sum;
    const ymd = toHomeLocalYMD(dt);
    return ymd >= homeBounds.prev.start && ymd <= homeBounds.prev.end
      ? sum + (v.count != null ? Number(v.count) || 0 : 1)
      : sum;
  }, 0);

  const reportSalesCount = periodOrders.length;
  const reportTotalAmount = periodOrders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
  const reportAvgTicketNum = reportSalesCount > 0 ? reportTotalAmount / reportSalesCount : 0;
  const reportAvgTicket = reportAvgTicketNum.toFixed(2);

  const prevSalesCount = prevPeriodOrders.length;
  const prevTotalAmount = prevPeriodOrders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
  const prevAvgTicketNum = prevSalesCount > 0 ? prevTotalAmount / prevSalesCount : 0;

  const formatHomeDelta = (curr: number, prev: number) => {
    if (prev === 0) return { label: '0%', tone: 'text-slate-400' };
    const pct = ((curr - prev) / prev) * 100;
    if (Math.abs(pct) < 0.05) return { label: '0%', tone: 'text-slate-400' };
    const val = Math.abs(pct);
    const formatted = Number.isInteger(val) ? `${val}%` : `${val.toFixed(2).replace(/\.?0+$/, '')}%`;
    return {
      label: `${pct > 0 ? '↑' : '↓'} ${formatted}`,
      tone: pct > 0 ? 'text-[#1b4d3e] font-semibold' : 'text-rose-500 font-semibold',
    };
  };

  const homeVisitsDelta = formatHomeDelta(periodVisitsCount, prevPeriodVisitsCount);
  const homeSalesDelta = formatHomeDelta(reportSalesCount, prevSalesCount);
  const homeAvgDelta = formatHomeDelta(reportAvgTicketNum, prevAvgTicketNum);

  const productSalesMap = new Map<string, { count: number; total: number }>();
  periodOrders.forEach((o) => {
    (o.items || []).forEach((item) => {
      const key = item.name;
      const current = productSalesMap.get(key) || { count: 0, total: 0 };
      productSalesMap.set(key, {
        count: current.count + (item.quantity || 1),
        total: current.total + (Number(item.price) || 0) * (item.quantity || 1),
      });
    });
  });

  const topSoldProducts = Array.from(productSalesMap.entries())
    .map(([name, data]) => ({ name, ...data }))
    .sort((a, b) => b.count - a.count);

  const planBadgeClasses =
    currentPlan === 'PLAN INICIAL'
      ? `${plansConfig.inicial.badgeBg} ${plansConfig.inicial.badgeText}`
      : currentPlan === 'PLAN COMERCIAL'
        ? `${plansConfig.comercial.badgeBg} ${plansConfig.comercial.badgeText}`
        : currentPlan === 'PLAN PREMIUM'
          ? `${plansConfig.premium.badgeBg} ${plansConfig.premium.badgeText}`
          : 'bg-[#bbf7d0] text-[#164e43]';

  return (
    <div
      className={
        subTab === 'pedidos'
          ? 'w-full pl-2 pr-3 sm:pl-4 sm:pr-5 pt-2 pb-0 md:pb-2 flex-1 flex flex-col min-h-0 overflow-hidden'
          : 'w-full pl-3 pr-4 sm:pl-5 sm:pr-6 pt-2 pb-10'
      }
    >
      {/* Plan Upgrade & Payment Modal (Right-side attached drawer) */}
      {showPlanModal && createPortal(
        <div className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-xs flex justify-end">
          {/* Backdrop click to close */}
          <div 
            className="absolute inset-0"
            onClick={() => {
              discardPendingReceipt();
              setShowPlanModal(false);
              setCheckoutPlan(null);
              setPaymentSuccess(false);
            }}
          />

          <div className="bg-white w-full sm:w-[680px] md:w-[820px] lg:w-[960px] max-w-full h-full shadow-2xl border-l border-slate-200 relative flex flex-col z-10 overflow-hidden">
            
            {/* Top Close Button (for plan selection view) */}
            {!checkoutPlan && (
              <button
                onClick={() => {
                  setShowPlanModal(false);
                  setCheckoutPlan(null);
                  setPaymentSuccess(false);
                }}
                className="absolute top-3 right-3 z-30 w-8 h-8 rounded-full bg-white/90 hover:bg-white text-slate-700 flex items-center justify-center transition-colors cursor-pointer shadow-xs"
                title="Cerrar"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            )}

            {!checkoutPlan ? (
              /* VIEW 1: PLAN SELECTION & PRICING */
              <div className="flex-1 overflow-y-auto">
                {/* Header Banner */}
                <div className="bg-[#1a4d3a] relative overflow-hidden px-5 py-6 md:px-10 md:py-7 text-white">
                  {/* Subtle Grid overlay */}
                  <div 
                    className="absolute inset-0 opacity-10 pointer-events-none" 
                    style={{ backgroundImage: 'radial-gradient(#ffffff 1px, transparent 1px)', backgroundSize: '16px 16px' }}
                  />

                  {/* Playful ribbon loop & decorative shapes on right */}
                  <div className="absolute right-0 top-0 bottom-0 w-44 md:w-80 pointer-events-none overflow-hidden">
                    <svg viewBox="0 0 300 150" className="w-full h-full object-cover">
                      {/* Ribbon loop */}
                      <path
                        d="M 120 140 C 160 40, 260 20, 270 70 C 280 120, 180 140, 160 80 C 140 20, 240 0, 290 40"
                        fill="none"
                        stroke="#4ade80"
                        strokeWidth="16"
                        strokeLinecap="round"
                        className="opacity-90"
                      />
                      {/* Inner loop highlight */}
                      <path
                        d="M 120 140 C 160 40, 260 20, 270 70 C 280 120, 180 140, 160 80"
                        fill="none"
                        stroke="#22c55e"
                        strokeWidth="8"
                        strokeLinecap="round"
                        className="opacity-70"
                      />
                      {/* Yellow folded triangle accent in bottom right */}
                      <polygon points="250,150 300,100 300,150" fill="#facc15" opacity="0.9" />
                      <polygon points="270,150 300,120 300,150" fill="#eab308" opacity="0.6" />
                    </svg>
                  </div>

                  <div className="relative z-10 flex items-center gap-3 sm:gap-6">
                    {/* Smiley Green Badge */}
                    <div className="relative flex-shrink-0">
                      <div className="w-12 h-12 md:w-16 md:h-16 rounded-full bg-[#153e2f] border-2 border-[#2b6851] flex items-center justify-center relative shadow-inner">
                        {/* Circular repeating text */}
                        <svg className="absolute inset-0 w-full h-full animate-spin-slow opacity-80" viewBox="0 0 100 100">
                          <defs>
                            <path id="circlePath" d="M 50, 50 m -35, 0 a 35,35 0 1,1 70,0 a 35,35 0 1,1 -70,0" fill="none" />
                          </defs>
                          <text fontSize="9.5" fontWeight="bold" fill="#86efac" letterSpacing="2.5">
                            <textPath href="#circlePath">
                              LIDINI • LIDINI • LIDINI •
                            </textPath>
                          </text>
                        </svg>
                        <IoHappyOutline className="w-6 h-6 md:w-7 md:h-7 text-white relative z-10" />
                      </div>

                      {/* Sparkle badge overlapping */}
                      <div className="absolute -bottom-1 -right-2 md:-bottom-2 md:-right-3 w-8 h-8 md:w-10 md:h-10 rounded-full bg-[#d9f99d] text-[#1a4d3a] flex items-center justify-center shadow-lg border-2 border-[#1a4d3a]">
                        <svg className="w-4 h-4 md:w-5 md:h-5 fill-current" viewBox="0 0 24 24">
                          <path d="M12 0 L14.5 9.5 L24 12 L14.5 14.5 L12 24 L9.5 14.5 L0 12 L9.5 9.5 Z" />
                        </svg>
                      </div>
                    </div>

                    {/* Curved arrow pointing to title */}
                    <div className="flex-shrink-0">
                      <svg width="34" height="26" viewBox="0 0 48 36" fill="none" className="text-[#4ade80]">
                        <path d="M 4 28 C 16 28, 32 20, 42 6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                        <path d="M 32 4 L 43 5 L 41 16" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </div>

                    {/* Headline */}
                    <div className="relative">
                      <h2 className="text-lg sm:text-2xl md:text-3xl font-bold tracking-tight text-white leading-tight">
                        ¡Mejorá tu plan <br className="sm:hidden" />y vendé más!
                      </h2>
                      {/* Curved green underline accent */}
                      <svg className="w-36 sm:w-64 h-3 text-[#4ade80] mt-1" viewBox="0 0 240 12" fill="none">
                        <path d="M 4 7 C 60 11, 160 3, 236 8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                      </svg>
                    </div>
                  </div>
                </div>

                {/* =========================================
                    MOBILE VIEW (Matching image_cb822576.png)
                    ========================================= */}
                <div className="block md:hidden px-4 pt-5 pb-6">
                  {/* Top 3 Plan Pill Buttons */}
                  <div className="grid grid-cols-3 gap-2 mb-3">
                    <button
                      type="button"
                      onClick={() => setSelectedMobilePlan('inicial')}
                      className={`py-2 px-1 text-center rounded-full text-xs font-bold transition-all cursor-pointer ${
                        selectedMobilePlan === 'inicial'
                          ? 'bg-[#86efac] text-[#064e3b] shadow-xs'
                          : 'bg-white border-[1.5px] border-[#86efac] text-[#16a34a] hover:bg-emerald-50/50'
                      }`}
                    >
                      Inicial
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedMobilePlan('comercial')}
                      className={`py-2 px-1 text-center rounded-full text-xs font-bold transition-all cursor-pointer ${
                        selectedMobilePlan === 'comercial'
                          ? 'bg-[#ff7b72] text-white shadow-xs'
                          : 'bg-white border-[1.5px] border-[#fca5a5] text-[#f87171] hover:bg-rose-50/50'
                      }`}
                    >
                      Comercial
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedMobilePlan('premium')}
                      className={`py-2 px-1 text-center rounded-full text-xs font-bold transition-all cursor-pointer ${
                        selectedMobilePlan === 'premium'
                          ? 'bg-[#a855f7] text-white shadow-xs'
                          : 'bg-white border-[1.5px] border-[#d8b4fe] text-[#a855f7] hover:bg-purple-50/50'
                      }`}
                    >
                      Premium
                    </button>
                  </div>

                  {/* Active Plan Colored Bar */}
                  <div
                    className={`w-full py-2 rounded-lg text-center font-bold text-sm mb-4 shadow-xs text-white transition-colors ${
                      selectedMobilePlan === 'inicial'
                        ? 'bg-[#86efac] text-[#064e3b]'
                        : selectedMobilePlan === 'comercial'
                        ? 'bg-[#ff7b72]'
                        : 'bg-[#a855f7]'
                    }`}
                  >
                    {selectedMobilePlan === 'inicial'
                      ? 'Inicial'
                      : selectedMobilePlan === 'comercial'
                      ? 'Comercial'
                      : 'Premium'}
                  </div>

                  {/* Billing Cycle Radio Bar with Horizontal Divider */}
                  <div className="relative my-4">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-slate-200"></div>
                    </div>
                    <div className="relative flex justify-center">
                      <div className="bg-white px-2 flex items-center gap-3.5 sm:gap-4 text-xs font-bold text-slate-700">
                        <label className="flex items-center gap-1.5 cursor-pointer hover:text-slate-900">
                          <input
                            type="radio"
                            name="mobileBillingCycle"
                            checked={planBillingCycle === 'mensual'}
                            onChange={() => setPlanBillingCycle('mensual')}
                            className="w-4 h-4 text-[#1b4d3e] accent-[#1b4d3e] cursor-pointer"
                          />
                          <span className="text-xs text-slate-600">MENSUAL</span>
                        </label>

                        <label className="relative flex items-center gap-1.5 cursor-pointer hover:text-slate-900">
                          <span className="absolute -top-3.5 right-0 bg-[#86efac] text-[#064e3b] text-xs font-bold px-1.5 py-0.2 rounded-full shadow-xs">
                            -15%
                          </span>
                          <input
                            type="radio"
                            name="mobileBillingCycle"
                            checked={planBillingCycle === 'trimestral'}
                            onChange={() => setPlanBillingCycle('trimestral')}
                            className="w-4 h-4 text-[#1b4d3e] accent-[#1b4d3e] cursor-pointer"
                          />
                          <span className="text-xs text-slate-700 font-bold">TRIMESTRAL</span>
                        </label>

                        <label className="relative flex items-center gap-1.5 cursor-pointer hover:text-slate-900">
                          <span className="absolute -top-3.5 right-0 bg-[#86efac] text-[#064e3b] text-xs font-bold px-1.5 py-0.2 rounded-full shadow-xs">
                            -25%
                          </span>
                          <input
                            type="radio"
                            name="mobileBillingCycle"
                            checked={planBillingCycle === 'anual'}
                            onChange={() => setPlanBillingCycle('anual')}
                            className="w-4 h-4 text-[#1b4d3e] accent-[#1b4d3e] cursor-pointer"
                          />
                          <span className="text-xs text-slate-600">ANUAL</span>
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Active Plan Pricing & Details Card */}
                  <div className="text-center pt-2 pb-1 space-y-3">
                    <div>
                      <div className="flex items-baseline justify-center gap-1">
                        <span className="text-3xl font-bold text-[#1b4d3e] tracking-tight">
                          S/ {plansConfig[selectedMobilePlan].pricing[planBillingCycle].monthlyRatePEN.toFixed(2)}
                        </span>
                        <span className="text-xs text-slate-500 font-medium ml-1">/Mes</span>
                      </div>
                      <div className="text-xs text-slate-600 mt-1">
                        Total a pagar S/ {plansConfig[selectedMobilePlan].pricing[planBillingCycle].totalPricePEN.toFixed(2)} PEN
                      </div>
                    </div>

                    {/* Pagar Button */}
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => handleStartCheckout(selectedMobilePlan)}
                        className="w-full py-2.5 bg-[#1b4d3e] hover:bg-[#153e32] text-white font-bold text-base rounded-md transition-colors cursor-pointer shadow-xs active:scale-[0.99]"
                      >
                        Pagar
                      </button>
                    </div>

                    {/* Ver funcionalidades Accordion */}
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setShowMobileFeatures(!showMobileFeatures)}
                        className="w-full py-2 px-3 bg-slate-100 hover:bg-slate-200/80 rounded-md text-xs font-semibold text-slate-700 flex items-center justify-between cursor-pointer transition-colors"
                      >
                        <span>Ver beneficios y servicios</span>
                        <IoChevronDownOutline className={`w-3.5 h-3.5 text-slate-600 transition-transform ${showMobileFeatures ? 'rotate-180' : ''}`} />
                      </button>

                      {showMobileFeatures && (
                        <div className="mt-2 text-left bg-slate-50 border border-slate-200/80 rounded-md p-3 text-xs space-y-2 animate-fade-in">
                          {getPlanBenefitsList(plansConfig[selectedMobilePlan]).map((feat, idx) => (
                            <div key={idx} className="flex items-start gap-2 text-slate-700">
                              <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                              <span className={idx === 0 ? 'font-bold text-slate-900' : ''}>{feat}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Footer Disclaimer */}
                  <div className="border-t border-slate-200 pt-3 mt-4">
                    <p className="text-xs text-slate-500 text-center leading-relaxed">
                      Recuerda que puedes cancelar o modificar tu plan cuando quieras :).
                    </p>
                  </div>
                </div>

                {/* =========================================
                    DESKTOP VIEW (3-Column Layout)
                    ========================================= */}
                <div className="hidden md:block">
                  {/* Plan Header Pills (Initial, Comercial, Premium) */}
                  <div className="grid grid-cols-3 gap-2.5 sm:gap-4 px-4 sm:px-8 pt-5 sm:pt-6">
                    <div className="bg-[#86efac] text-slate-800 font-bold text-xs py-2 rounded-md tracking-wider uppercase text-center shadow-xs">
                      PLAN INICIAL
                    </div>
                    <div className="bg-[#ff7b72] text-white font-bold text-xs py-2 rounded-md tracking-wider uppercase text-center shadow-xs">
                      PLAN COMERCIAL
                    </div>
                    <div className="bg-[#a855f7] text-white font-bold text-xs py-2 rounded-md tracking-wider uppercase text-center shadow-xs">
                      PLAN PREMIUM
                    </div>
                  </div>

                  {/* Billing Cycle Radio Bar with Horizontal Divider */}
                  <div className="relative my-6 px-4 sm:px-8">
                    <div className="absolute inset-0 flex items-center px-4 sm:px-8">
                      <div className="w-full border-t border-slate-200"></div>
                    </div>
                    <div className="relative flex justify-center">
                      <div className="bg-white px-3 sm:px-6 flex items-center gap-5 sm:gap-8">
                        <label className="flex items-center gap-1.5 cursor-pointer text-xs font-bold text-slate-700 hover:text-slate-900">
                          <input
                            type="radio"
                            name="desktopBillingCycle"
                            checked={planBillingCycle === 'mensual'}
                            onChange={() => setPlanBillingCycle('mensual')}
                            className="w-4 h-4 text-[#1b4d3e] focus:ring-[#1b4d3e] accent-[#1b4d3e] cursor-pointer"
                          />
                          <span>MENSUAL</span>
                        </label>

                        <label className="relative flex items-center gap-1.5 cursor-pointer text-xs font-bold text-slate-700 hover:text-slate-900">
                          <span className="absolute -top-3.5 right-0 bg-[#86efac] text-[#0f3b2e] text-xs font-bold px-1.5 py-0.2 rounded-full shadow-xs">
                            -15%
                          </span>
                          <input
                            type="radio"
                            name="desktopBillingCycle"
                            checked={planBillingCycle === 'trimestral'}
                            onChange={() => setPlanBillingCycle('trimestral')}
                            className="w-4 h-4 text-[#1b4d3e] focus:ring-[#1b4d3e] accent-[#1b4d3e] cursor-pointer"
                          />
                          <span>TRIMESTRAL</span>
                        </label>

                        <label className="relative flex items-center gap-1.5 cursor-pointer text-xs font-bold text-slate-700 hover:text-slate-900">
                          <span className="absolute -top-3.5 right-0 bg-[#86efac] text-[#0f3b2e] text-xs font-bold px-1.5 py-0.2 rounded-full shadow-xs">
                            -25%
                          </span>
                          <input
                            type="radio"
                            name="desktopBillingCycle"
                            checked={planBillingCycle === 'anual'}
                            onChange={() => setPlanBillingCycle('anual')}
                            className="w-4 h-4 text-[#1b4d3e] focus:ring-[#1b4d3e] accent-[#1b4d3e] cursor-pointer"
                          />
                          <span>ANUAL</span>
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* 3 Pricing Columns */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-4 px-4 sm:px-8 pb-7">
                    {/* Plan Inicial */}
                    <div className="flex flex-col justify-between p-4 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-white hover:border-emerald-200 transition-all">
                      <div>
                        <div className="mb-1">
                          <span className="text-2xl sm:text-3xl font-bold text-[#1b4d3e] tracking-tight">
                            S/ {plansConfig.inicial.pricing[planBillingCycle].monthlyRatePEN.toFixed(2)}
                          </span>
                          <span className="text-xs sm:text-sm text-slate-500 font-medium ml-1">/Mes</span>
                        </div>
                        <div className="text-xs text-slate-600 mb-4">
                          Total a pagar S/ {plansConfig.inicial.pricing[planBillingCycle].totalPricePEN.toFixed(2)} PEN
                        </div>
                        <div className="space-y-2 text-xs text-slate-700 mb-5 border-t border-slate-100 pt-3 grow">
                          {getPlanBenefitsList(plansConfig.inicial).map((feat, idx) => (
                            <div key={idx} className="flex items-start gap-2">
                              <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                              <span className={idx === 0 ? 'font-bold text-slate-900' : ''}>{feat}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <button
                        onClick={() => handleStartCheckout('inicial')}
                        className="w-full py-2.5 bg-[#1b4d3e] hover:bg-[#153e32] text-white font-bold text-sm rounded-md transition-colors cursor-pointer shadow-xs active:scale-[0.99]"
                      >
                        Pagar
                      </button>
                    </div>

                    {/* Plan Comercial */}
                    <div className="flex flex-col justify-between p-4 rounded-xl border border-rose-100 bg-rose-50/20 hover:bg-white hover:border-rose-300 transition-all">
                      <div>
                        <div className="mb-1">
                          <span className="text-2xl sm:text-3xl font-bold text-[#1b4d3e] tracking-tight">
                            S/ {plansConfig.comercial.pricing[planBillingCycle].monthlyRatePEN.toFixed(2)}
                          </span>
                          <span className="text-xs sm:text-sm text-slate-500 font-medium ml-1">/Mes</span>
                        </div>
                        <div className="text-xs text-slate-600 mb-4">
                          Total a pagar S/ {plansConfig.comercial.pricing[planBillingCycle].totalPricePEN.toFixed(2)} PEN
                        </div>
                        <div className="space-y-2 text-xs text-slate-700 mb-5 border-t border-slate-100 pt-3 grow">
                          {getPlanBenefitsList(plansConfig.comercial).map((feat, idx) => (
                            <div key={idx} className="flex items-start gap-2">
                              <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                              <span className={idx === 0 ? 'font-bold text-slate-900' : ''}>{feat}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <button
                        onClick={() => handleStartCheckout('comercial')}
                        className="w-full py-2.5 bg-[#1b4d3e] hover:bg-[#153e32] text-white font-bold text-sm rounded-md transition-colors cursor-pointer shadow-xs active:scale-[0.99]"
                      >
                        Pagar
                      </button>
                    </div>

                    {/* Plan Premium */}
                    <div className="flex flex-col justify-between p-4 rounded-xl border border-purple-100 bg-purple-50/20 hover:bg-white hover:border-purple-300 transition-all">
                      <div>
                        <div className="mb-1">
                          <span className="text-2xl sm:text-3xl font-bold text-[#1b4d3e] tracking-tight">
                            S/ {plansConfig.premium.pricing[planBillingCycle].monthlyRatePEN.toFixed(2)}
                          </span>
                          <span className="text-xs sm:text-sm text-slate-500 font-medium ml-1">/Mes</span>
                        </div>
                        <div className="text-xs text-slate-600 mb-4">
                          Total a pagar S/ {plansConfig.premium.pricing[planBillingCycle].totalPricePEN.toFixed(2)} PEN
                        </div>
                        <div className="space-y-2 text-xs text-slate-700 mb-5 border-t border-slate-100 pt-3 grow">
                          {getPlanBenefitsList(plansConfig.premium).map((feat, idx) => (
                            <div key={idx} className="flex items-start gap-2">
                              <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                              <span className={idx === 0 ? 'font-bold text-slate-900' : ''}>{feat}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <button
                        onClick={() => handleStartCheckout('premium')}
                        className="w-full py-2.5 bg-[#1b4d3e] hover:bg-[#153e32] text-white font-bold text-sm rounded-md transition-colors cursor-pointer shadow-xs active:scale-[0.99]"
                      >
                        Pagar
                      </button>
                    </div>
                  </div>

                  {/* Desktop Footer Disclaimer */}
                  <div className="border-t border-slate-200 px-8 py-3.5 bg-slate-50/50">
                    <p className="text-xs text-slate-500 text-center leading-relaxed">
                      Recuerda que puedes cancelar o modificar tu plan cuando quieras :).
                    </p>
                  </div>
                </div>
              </div>
            ) : !paymentSuccess ? (
              /* VIEW 2: CHECKOUT & PAYMENT FLOW (Right-side attached drawer) */
              <div className="flex flex-col h-full bg-white">
                {/* Header with back button & close button */}
                <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between shrink-0 bg-white">
                  <button
                    type="button"
                    onClick={() => {
                      discardPendingReceipt();
                      setCheckoutPlan(null);
                    }}
                    className="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    <IoArrowBackOutline className="w-4 h-4" />
                    <span>Volver a los planes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      discardPendingReceipt();
                      setShowPlanModal(false);
                      setCheckoutPlan(null);
                      setPaymentSuccess(false);
                    }}
                    className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
                    title="Cerrar"
                  >
                    <IoCloseOutline className="w-5 h-5" />
                  </button>
                </div>

                {/* Body scrollable */}
                <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">

                  {/* Resumen del Pedido Card (selected elements removed) */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4.5 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className={`px-2 py-0.5 text-xs font-bold rounded ${checkoutPlan.badgeBg} ${checkoutPlan.badgeText}`}>
                        {checkoutPlan.name}
                      </span>
                      <span className="text-xs font-bold text-slate-800 uppercase">
                        Facturación {checkoutPlan.billingCycle}
                      </span>
                    </div>

                    <div className="space-y-2 text-xs border-t border-slate-200 pt-3">
                      <div className="flex justify-between text-slate-600">
                        <span>Precio regular ({checkoutPlan.billingCycle}):</span>
                        <span>S/ {checkoutPlan.originalPrice.toFixed(2)} PEN</span>
                      </div>
                      {checkoutPlan.discountPercent > 0 && (
                        <div className="flex justify-between text-emerald-700 font-semibold">
                          <span>Descuento aplicado ({checkoutPlan.discountPercent}%):</span>
                          <span>- S/ {(checkoutPlan.originalPrice - checkoutPlan.totalPrice).toFixed(2)} PEN</span>
                        </div>
                      )}
                      <div className="flex justify-between text-slate-600">
                        <span>Tarifa mensual equivalente:</span>
                        <span className="font-medium">S/ {checkoutPlan.monthlyRate.toFixed(2)} PEN / mes</span>
                      </div>
                      <div className="flex justify-between items-baseline pt-2 border-t border-slate-200 text-slate-900 font-bold">
                        <span className="text-sm">Total a pagar hoy:</span>
                        <span className="text-2xl text-[#1b4d3e]">
                          S/ {checkoutPlan.totalPrice.toFixed(2)} PEN
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Payment with Saldo */}
                  <div className="space-y-3">
                    <label className="block text-xs font-bold text-slate-800">
                      Método de pago
                    </label>

                    <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                          <IoWalletOutline className="w-4 h-4 text-emerald-700" />
                          Mi Saldo
                        </span>
                        <span className="text-sm font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-emerald-200 shadow-2xs">
                          S/ {userBalance.toFixed(2)}
                        </span>
                      </div>

                      {userBalance >= checkoutPlan.totalPrice ? (
                        <div className="p-2.5 bg-white border border-emerald-200 rounded-lg text-xs text-emerald-900 font-medium flex items-center gap-2">
                          <IoCheckmarkCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>Saldo suficiente disponible para activación inmediata.</span>
                        </div>
                      ) : (
                        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-2">
                          <p className="font-bold text-amber-950">
                            Saldo insuficiente para esta compra
                          </p>
                          <p className="text-xs text-amber-800 leading-relaxed">
                            Te faltan <strong>S/ {(checkoutPlan.totalPrice - userBalance).toFixed(2)} PEN</strong>. Puedes recargar saldo en tu cuenta para activar este plan.
                          </p>
                          {onOpenBalanceModal && (
                            <button
                              type="button"
                              onClick={onOpenBalanceModal}
                              className="px-3 py-1.5 bg-[#1b4d3e] text-white text-xs font-bold rounded-lg hover:bg-[#153e32] transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
                            >
                              <IoWalletOutline className="w-3.5 h-3.5" />
                              <span>Recargar mi saldo ahora</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {receiptError && (
                      <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 font-medium flex items-start gap-2">
                        <IoCloseOutline className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <span className="flex-1 leading-relaxed">{receiptError}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer action button */}
                <div className="p-4 sm:p-5 border-t border-slate-200 bg-white shrink-0">
                  {userBalance >= checkoutPlan.totalPrice ? (
                    <button
                      type="button"
                      onClick={() => handleConfirmPayment({ preventDefault: () => {} } as any)}
                      disabled={isProcessingPayment}
                      className="w-full py-3 bg-[#1b4d3e] hover:bg-[#153e32] text-white font-bold text-sm rounded-xl transition-all cursor-pointer shadow-md flex items-center justify-center gap-2"
                    >
                      {isProcessingPayment ? (
                        <>
                          <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                          <span>Debitando saldo y activando plan...</span>
                        </>
                      ) : (
                        <>
                          <IoWalletOutline className="w-4 h-4" />
                          <span>Activar Plan</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenBalanceModal) onOpenBalanceModal();
                      }}
                      className="w-full py-3 bg-[#1b4d3e] hover:bg-[#153e32] text-white font-bold text-sm rounded-xl transition-all cursor-pointer shadow-md flex items-center justify-center gap-2"
                    >
                      <IoWalletOutline className="w-4 h-4" />
                      <span>Recargar Saldo para Activar</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* VIEW 3: PAYMENT CONFIRMED / SUCCESS SCREEN */
              <div className="p-8 text-center max-w-md mx-auto space-y-4 py-12">
                <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-inner">
                  <IoCheckmarkCircle className="w-10 h-10" />
                </div>

                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    ¡Pago realizado con éxito!
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Tu suscripción a <strong className="font-bold text-slate-900">{checkoutPlan?.name}</strong> ya se encuentra activa.
                  </p>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs space-y-2 text-left">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Transacción:</span>
                    <span className="font-mono font-bold text-slate-800">{paymentTxnId}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Plan activado:</span>
                    <span className="font-bold text-slate-900">{checkoutPlan?.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Método de pago:</span>
                    <span className="font-bold text-slate-800">
                      {paymentMethod === 'saldo' ? 'Mi Saldo' : paymentMethod === 'yape' ? 'Yape / Plin' : 'Transferencia'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Importe pagado:</span>
                    <span className="font-bold text-[#1b4d3e]">
                      S/ {(checkoutPlan?.totalPrice || 0).toFixed(2)} PEN
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Estado:</span>
                    <span className="font-bold text-emerald-700">Completado y Activo</span>
                  </div>
                </div>

                <button
                  onClick={handleFinishUpgrade}
                  className="w-full py-3 bg-[#1b4d3e] hover:bg-[#153e32] text-white font-bold text-sm rounded-lg transition-colors cursor-pointer shadow-md"
                >
                  Continuar a mi panel
                </button>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* Feedback Modal matching screenshot 10 */}
      {showFeedbackModal && createPortal(
        <div className="fixed inset-0 z-[110] bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full max-h-[90dvh] overflow-y-auto p-6 relative border border-slate-200">
            <button
              onClick={() => setShowFeedbackModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>
            <h3 className="text-base font-bold text-slate-900 mb-2">
              Feedback
            </h3>
            <p className="text-xs text-slate-600 mb-4">
              Comparte tus ideas para mejorar nuestra plataforma
            </p>

            <form onSubmit={handleSendFeedback}>
              <textarea
                value={feedbackText}
                onChange={(e) => setFeedbackText(e.target.value)}
                placeholder="Escribe tu comentario o sugerencia aquí..."
                rows={4}
                className="w-full p-3 md:text-xs bg-white rounded-md border border-slate-300 focus:border-[#1b4d3e] focus:ring-1 focus:ring-[#1b4d3e] outline-none resize-y text-slate-900"
                required
              />

              <div className="flex justify-start gap-2.5 mt-4">
                <button
                  type="button"
                  onClick={() => setShowFeedbackModal(false)}
                  className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={feedbackSent}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  {feedbackSent ? (
                    <>
                      <IoCheckmarkOutline className="w-3.5 h-3.5" />
                      <span>¡Enviado!</span>
                    </>
                  ) : (
                    <span>Enviar</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Novedades Slide-Over Right Drawer matching image_59855007.png & image_39bd55ec.png */}
      {showNewsModal && createPortal(
        <div className="fixed inset-0 z-[110] bg-black/40 backdrop-blur-xs flex justify-end animate-fade-in">
          <div className="bg-white shadow-2xl w-full max-w-md h-full flex flex-col relative border-l border-slate-200">
            {/* Drawer Header */}
            <div className="flex items-center justify-between p-6 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-1.5">
                <h3 className="text-lg font-bold text-slate-900">
                  Novedades
                </h3>
                <IoHelpCircleOutline className="w-4 h-4 text-slate-400" />
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => { void loadNewsData(novedadesList.length > 0, true); }}
                  disabled={isLoadingNews || isRefreshingNews}
                  className="w-8 h-8 rounded-md border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center cursor-pointer transition-colors disabled:opacity-60"
                  title="Actualizar novedades"
                >
                  <IoRefreshOutline className={`w-4 h-4 ${isRefreshingNews ? 'animate-spin text-emerald-700' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewsModal(false)}
                  className="w-8 h-8 rounded-md border border-slate-300 text-slate-600 hover:text-slate-900 flex items-center justify-center cursor-pointer transition-colors"
                  title="Cerrar novedades"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Announcements List */}
            <div className="overflow-y-auto flex-1 p-6 space-y-6 text-xs text-slate-700 divide-y divide-slate-100">
              {isLoadingNews ? (
                <div className="py-16 flex flex-col items-center justify-center text-slate-400 gap-2">
                  <div className="w-5 h-5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
                  <span className="text-xs">Cargando novedades...</span>
                </div>
              ) : novedadesList.length > 0 ? (
                novedadesList.map((item, idx) => {
                  const isStoreSpecific = Boolean(item.storeId);
                  const bName = item.badge || 'NUEVO';
                  const cfg = NEWS_BADGE_CONFIG[bName] || {
                    bg: 'bg-emerald-100',
                    text: 'text-emerald-800',
                    border: 'border-emerald-200',
                  };

                  return (
                    <div
                      key={item.id || idx}
                      className={`space-y-2 transition-all ${idx > 0 ? 'pt-5' : ''} ${
                        isStoreSpecific
                          ? 'bg-amber-50/60 p-3.5 rounded-xl border border-amber-200/80 shadow-2xs'
                          : ''
                      }`}
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-xs font-bold uppercase px-1.5 py-0.5 rounded border tracking-wide ${cfg.bg} ${cfg.text} ${cfg.border}`}
                        >
                          {bName}
                        </span>
                        {isStoreSpecific && (
                          <span className="text-xs font-bold uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 tracking-wide">
                            Para tu negocio
                          </span>
                        )}
                        <span className="text-xs text-slate-400 font-medium">
                          {item.dateStr || (item.createdAt ? new Date(item.createdAt).toLocaleString('es-PE') : '')}
                        </span>
                      </div>
                      <h4 className="font-bold text-slate-900 text-xs sm:text-sm leading-snug">
                        {item.title}
                      </h4>
                      <p className="text-slate-600 text-xs leading-relaxed whitespace-pre-line">
                        {item.description || item.desc || ''}
                      </p>
                    </div>
                  );
                })
              ) : (
                <div className="py-16 text-center text-slate-400 space-y-1">
                  <p className="text-xs font-semibold text-slate-600">No hay novedades registradas</p>
                  <p className="text-xs text-slate-400">Las nuevas publicaciones aparecerán aquí cuando estén disponibles en la base de datos.</p>
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modal de confirmación para eliminar pedido matching image_7fef2fd6.png */}
      {orderToDelete && createPortal(
        <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-slate-100 relative space-y-4 animate-scale-in">
            {/* Header: Title and Close button */}
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 tracking-tight">
                ¿Eliminar este pedido?
              </h3>
              <button
                type="button"
                onClick={() => setOrderToDelete(null)}
                className="w-8 h-8 rounded-lg border border-sky-300 text-slate-600 hover:bg-slate-50 flex items-center justify-center cursor-pointer transition-colors"
                title="Cerrar"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            {/* Order details */}
            <div className="space-y-1">
              <p className="text-base font-bold text-slate-900">
                Pedido #{getOrderDisplayNumber(orderToDelete)}
              </p>
              <p className="text-sm text-slate-500 font-normal">
                {formatOrderDate(orderToDelete.dateStr || orderToDelete.createdAt)} · S/ {Number(orderToDelete.amount || 0).toFixed(2)} {orderToDelete.currency || 'PEN'}
              </p>
            </div>

            {/* Warning description */}
            <p className="text-sm text-slate-600 leading-relaxed">
              El pedido se va a borrar de tu historial y no vas a poder recuperarlo.
            </p>

            {/* Action buttons matching screenshot */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setOrderToDelete(null)}
                className="px-5 py-2.5 border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-xl text-sm font-semibold transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const idToDelete = orderToDelete.id;
                  setOrderToDelete(null);
                  handleDeleteOrder(idToDelete);
                }}
                className="px-5 py-2.5 bg-[#e03131] hover:bg-[#c92a2a] text-white rounded-xl text-sm font-semibold transition-colors shadow-xs cursor-pointer"
              >
                Sí, eliminar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {subTab !== 'pedidos' && (
        <SubTabsNav<InicioSubTab>
          className="mb-6"
          tabs={[
            { id: 'general', label: 'General' },
            {
              id: 'pedidos',
              label: 'Pedidos',
              badge:
                pendingCount > 0 ? (
                  <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-full bg-amber-100 text-amber-800 border border-amber-200/80 leading-none tabular-nums">
                    {pendingCount}
                  </span>
                ) : undefined,
            },
          ]}
          activeTab={subTab}
          onChange={(t) => setSubTab(t)}
          rightAction={
            <button
              type="button"
              onClick={() => {
                setShowNewsModal(true);
                const now = new Date().toISOString();
                setLastSeenNewsTime(now);
                if (settings?.username) {
                  localStorage.setItem(`lidini_news_seen_${settings.username}`, now);
                  void markStoreNewsSeenInBackend(settings.username, now);
                }
              }}
              className="relative inline-flex items-center gap-1.5 py-1.5 text-sm sm:text-base font-bold text-slate-900 hover:text-[#164e43] transition-colors cursor-pointer"
            >
              <span>Novedades</span>
              <span className="relative inline-flex">
                <IoNotificationsOutline className="w-[18px] h-[18px] text-[#164e43]" />
                {hasUnreadNews && (
                  <span
                    className={`absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full ${
                      hasStoreSpecificUnread ? 'bg-amber-500 animate-pulse' : 'bg-[#10b981]'
                    }`}
                  />
                )}
              </span>
            </button>
          }
        />
      )}

      {/* =========================================
          SUBTAB 1: GENERAL (Reporte, Productos más vendidos, Tu plan, Feedback, Reportes)
          ========================================= */}
      {subTab === 'general' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* Left Column: Reporte + Productos más vendidos */}
          <div className="lg:col-span-7 space-y-5">
            {/* Reporte Card */}
            <section className="bg-[#f2fbf5] border border-[#d6f5e1] rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3 mb-2">
                <h2 className="text-[15px] sm:text-base font-bold text-slate-900">
                  Reporte
                </h2>

                <div className="relative inline-flex items-center">
                  <select
                    value={reportPeriod}
                    onChange={(e) => setReportPeriod(e.target.value)}
                    aria-label="Período de reporte"
                    className="bg-white border border-slate-200 rounded-full pl-3.5 pr-8 py-1.5 text-xs font-medium text-slate-700 outline-none cursor-pointer appearance-none hover:border-slate-300 shadow-2xs"
                  >
                    <option value="Últimos 7 días">Últimos 7 días</option>
                    <option value="Hoy">Hoy</option>
                    <option value="Ayer">Ayer</option>
                    <option value="Últimos 30 días">Últimos 30 días</option>
                  </select>
                  <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-500 absolute right-3 pointer-events-none" />
                </div>
              </div>

              <div className="divide-y divide-emerald-200/50">
                <div className="flex items-center justify-between gap-4 py-3.5">
                  <div className="flex items-center gap-1.5 text-xs sm:text-[13px] font-medium text-slate-700">
                    <span>Visitas</span>
                    <span
                      title="Total de visitas recibidas en tu catálogo durante el período seleccionado"
                      className="text-slate-400 cursor-help inline-flex"
                    >
                      <IoHelpCircleOutline className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <div className="text-right">
                    <div className="text-sm sm:text-[15px] font-bold text-slate-900 tabular-nums">
                      {periodVisitsCount}
                    </div>
                    <div className={`text-[11.5px] tabular-nums ${homeVisitsDelta.tone}`}>
                      {homeVisitsDelta.label}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 py-3.5">
                  <div className="flex items-center gap-1.5 text-xs sm:text-[13px] font-medium text-slate-700">
                    <span>Cantidad de ventas</span>
                    <span
                      title="Pedidos válidos registrados en tu tienda durante el período seleccionado"
                      className="text-slate-400 cursor-help inline-flex"
                    >
                      <IoHelpCircleOutline className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <div className="text-right">
                    <div className="text-sm sm:text-[15px] font-bold text-slate-900 tabular-nums">
                      {reportSalesCount}
                    </div>
                    <div className={`text-[11.5px] tabular-nums ${homeSalesDelta.tone}`}>
                      {homeSalesDelta.label}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 pt-3.5 pb-1">
                  <div className="flex items-center gap-1.5 text-xs sm:text-[13px] font-medium text-slate-700">
                    <span>Ticket promedio</span>
                    <span
                      title="Monto promedio por pedido válido en el período seleccionado"
                      className="text-slate-400 cursor-help inline-flex"
                    >
                      <IoHelpCircleOutline className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <div className="text-right">
                    <div className="text-sm sm:text-[15px] font-bold text-slate-900 tabular-nums">
                      S/ {reportAvgTicket}
                    </div>
                    <div className={`text-[11.5px] tabular-nums ${homeAvgDelta.tone}`}>
                      {homeAvgDelta.label}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Productos más vendidos Card */}
            <section className="bg-[#f2fbf5] border border-[#d6f5e1] rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3 mb-4">
                <h2 className="text-[15px] sm:text-base font-bold text-slate-900">
                  Productos más vendidos
                </h2>

                <div className="relative inline-flex items-center">
                  <select
                    value={reportPeriod}
                    onChange={(e) => setReportPeriod(e.target.value)}
                    aria-label="Período de productos más vendidos"
                    className="bg-white border border-slate-200 rounded-full pl-3.5 pr-8 py-1.5 text-xs font-medium text-slate-700 outline-none cursor-pointer appearance-none hover:border-slate-300 shadow-2xs"
                  >
                    <option value="Últimos 7 días">Últimos 7 días</option>
                    <option value="Hoy">Hoy</option>
                    <option value="Ayer">Ayer</option>
                    <option value="Últimos 30 días">Últimos 30 días</option>
                  </select>
                  <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-500 absolute right-3 pointer-events-none" />
                </div>
              </div>

              {topSoldProducts.length > 0 ? (
                <div className="space-y-2.5">
                  {topSoldProducts.slice(0, 5).map((item) => (
                    <div
                      key={item.name}
                      className="flex items-center justify-between gap-4 text-xs sm:text-[13px]"
                    >
                      <span className="font-bold text-slate-900 truncate">
                        {item.name}
                      </span>
                      <span className="font-semibold text-slate-800 shrink-0 tabular-nums">
                        {item.count} {item.count === 1 ? 'venta' : 'ventas'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Aún no tienes ventas registradas en este período.
                </p>
              )}
            </section>
          </div>

          {/* Right Column: Tu plan + Feedback + Reportes Promo */}
          <div className="lg:col-span-5 space-y-5">
            {/* Tu plan Card */}
            <section className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap min-w-0">
                  <span className="text-[15px] font-bold text-slate-900">
                    Tu plan:
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wide ${planBadgeClasses}`}
                  >
                    {currentPlan}
                  </span>
                </div>

                <a
                  href={pathFromState({ tab: 'planes' })}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onNavigateToTab('planes');
                  }}
                  className="px-4 py-1.5 rounded-full bg-[#164e43] hover:bg-[#164034] text-white text-xs font-bold transition-colors cursor-pointer shrink-0 inline-flex items-center justify-center"
                >
                  {currentPlan === 'PLAN GRATUITO' ? 'Mejorar' : 'Cambiar'}
                </a>
              </div>

              <div className="mt-3 text-xs sm:text-[13px] text-slate-700">
                Cantidad máxima de productos:{' '}
                <strong className="font-bold text-slate-900">{planMaxProducts}</strong>
              </div>

              <div className="border-t border-slate-100 my-3.5" />

              {currentPlan === 'PLAN GRATUITO' ? (
                <p className="text-xs text-slate-500 leading-relaxed">
                  Plan gratuito permanente. Los productos que superen este límite quedarán archivados.
                </p>
              ) : (
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>
                    {planIsActive ? 'Suscripción activa' : 'Plan inactivo'}
                    {planExpiryDate ? ` · Vence: ${planExpiryDate}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCancelPlanModal(true)}
                    className="text-slate-400 hover:text-rose-600 font-medium cursor-pointer transition-colors shrink-0"
                  >
                    Dar de baja
                  </button>
                </div>
              )}
            </section>

            {/* Feedback Card */}
            <section className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[15px] font-bold text-slate-900">
                  Feedback
                </h2>
                <button
                  type="button"
                  onClick={() => setShowFeedbackModal(true)}
                  className="px-4 py-1.5 rounded-full bg-[#164e43] hover:bg-[#164034] text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
                >
                  Comentar
                </button>
              </div>
              <p className="text-xs sm:text-[13px] text-slate-500 mt-1.5 leading-relaxed">
                Comparte tus ideas para mejorar nuestra plataforma
              </p>
            </section>

            {/* Reportes Promo Card */}
            <section className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 rounded-md bg-[#d1fae5] text-[#164e43] text-[10.5px] font-extrabold uppercase tracking-wide shrink-0">
                  NUEVO
                </span>
                <h2 className="text-sm font-bold text-slate-900">
                  Conocé la nueva sección de Reportes
                </h2>
              </div>

              <p className="text-xs sm:text-[13px] text-slate-500 leading-relaxed mt-2.5">
                Consultá las estadísticas de tu tienda en el tiempo que quieras con filtros de fecha y desglose de pedidos.
              </p>

              <a
                href={pathFromState({ tab: 'reportes' })}
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  onNavigateToTab('reportes');
                }}
                className="mt-4 w-full flex items-center justify-between text-xs sm:text-[13px] font-bold text-[#164e43] hover:text-[#10b981] transition-colors cursor-pointer"
              >
                <span>Ver estadísticas</span>
                <IoArrowForwardOutline className="w-4 h-4" />
              </a>
            </section>
          </div>
        </div>
      )}

      {subTab === 'pedidos' && (
        <PedidosModule
          settings={settings}
          products={products}
          orders={orders}
          onOpenCaja={onOpenCaja}
          initialTableTab={ordersInitialTab}
          viewMode={ordersView}
          onViewModeChange={onOrdersViewChange}
          tableTab={ordersTab}
          onTableTabChange={onOrdersTabChange}
          boardTab={ordersBoardTab}
          onBoardTabChange={onOrdersBoardTabChange}
          focusOrderId={focusOrderId}
          onClearFocusOrder={onClearFocusOrder}
          onCreateOrder={async (newOrder) => {
            if (onCreateOrder) return onCreateOrder(newOrder);
            return { success: false, error: 'Operación no disponible' };
          }}
          onUpdateOrderStatus={async (orderId, payload) => {
            if (onUpdateOrderStatus) return onUpdateOrderStatus(orderId, payload);
            return { success: false };
          }}
          onPatchOrder={async (orderId, payload) => {
            if (onPatchOrder) return onPatchOrder(orderId, payload);
            return { success: false };
          }}
          onBulkUpdateOrderStatus={async (orderIds, payload) => {
            if (onBulkUpdateOrderStatus) return onBulkUpdateOrderStatus(orderIds, payload);
            return { success: false };
          }}
          onRequestDeleteOrder={(ord) => {
            if (getEffectiveWorkflowStage(ord) === 'finalizado') {
              notifyAction('Un pedido finalizado es de solo vista y no se puede eliminar.', 'error');
              return;
            }
            setOrderToDelete(ord);
          }}
          onOrderSynced={(updated) => {
            setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
            onRefreshStore?.();
          }}
        />
      )}

      {/* Modal: Confirmación Dar de baja de plan */}
      {showCancelPlanModal && createPortal(
        <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-slate-100 relative space-y-4 animate-scale-in">
            <div className="flex items-start justify-between">
              <div className="w-12 h-12 rounded-xl bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
                <IoAlertCircleOutline className="w-7 h-7" />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isCancellingPlan) setShowCancelPlanModal(false);
                }}
                disabled={isCancellingPlan}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer transition-colors"
                title="Cerrar"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <h3 className="text-lg font-bold text-slate-900">
                ¿Dar de baja tu plan actual?
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Al dar de baja tu plan, tu comercio volverá de forma inmediata al <strong className="text-slate-900 font-semibold">{freePlanName || 'Plan Gratuito'}</strong> con un límite máximo de <strong className="text-slate-900 font-semibold">{freePlanLimit !== null && freePlanLimit !== undefined ? `${freePlanLimit} productos` : 'productos ilimitados'}</strong>.
              </p>
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 leading-relaxed">
                <strong>Saldo no Rembolsable:</strong>
              </div>
              {cancelPlanError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 font-medium">
                  {cancelPlanError}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowCancelPlanModal(false)}
                disabled={isCancellingPlan}
                className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Mantener mi plan
              </button>
              <button
                type="button"
                onClick={handleConfirmCancelPlan}
                disabled={isCancellingPlan}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold transition-colors shadow-xs cursor-pointer flex items-center gap-2"
              >
                {isCancellingPlan ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Dando de baja...</span>
                  </>
                ) : (
                  <span>Sí, dar de baja</span>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

    </div>
  );
};