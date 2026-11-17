import React, { useState, useEffect, useRef } from 'react';
import { 
  InicioSubTab, 
  StoreSettings,
  BalanceTransaction,
  StoreVisit,
  PLANS_CONFIG,
  PlanDefinition
} from '../types';
import { 
  updateOrderStatusInSupabase, 
  deleteOrderFromSupabase, 
  submitFeedbackToSupabase,
  atomicPayPlanWithBalance,
  cancelAndDowngradeToFreePlan,
  fetchNewsFromSupabase
} from '../services/storeService';
import { downloadOrderPdf, downloadComandaTicket, downloadComandaA4, formatOrderDate } from '../utils/orderPdfGenerator';
import { useLiveSync } from '../hooks/useLiveSync';
import { uploadImageToR2, deleteImageFromR2 } from '../services/r2Service';
import { NEWS_BADGE_CONFIG, fetchPublicPlans } from '../services/saasPublicService';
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
  IoSearchOutline, 
  IoDownloadOutline, 
  IoChevronForwardOutline, 
  IoChevronBackOutline,
  IoCloseOutline, 
  IoSendOutline,
  IoChatbubbleOutline,
  IoChatbubbleEllipsesOutline,
  IoSparklesOutline,
  IoArrowForwardOutline,
  IoArrowBackOutline,
  IoOpenOutline,
  IoEllipsisHorizontal,
  IoTrashOutline,
  IoEyeOutline,
  IoChevronDownOutline,
  IoPrintOutline,
  IoDocumentTextOutline,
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
  IoMicOutline,
  IoMegaphoneOutline,
  MenuVendedorIcon,
  MenuMiWebIcon,
} from '../components/Icons';

export type OrderStatus = 
  | 'Pendiente' 
  | 'Confirmado' 
  | 'Cobrado' 
  | 'Enviado' 
  | 'Entregado' 
  | 'Cancelado' 
  | 'Rechazado' 
  | 'Histórico';

interface OrderItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
}

interface Order {
  id: string;
  dateStr: string;
  amount: number;
  currency: string;
  status: OrderStatus;
  items: OrderItem[];
  customerName?: string;
  customerPhone?: string;
  paymentMethod?: string;
  deliveryMethod?: string;
  shippingAddress?: string;
  notes?: string;
  additionalFieldValues?: Record<string, string>;
  createdAt?: string | Date;
}

interface HomeViewProps {
  settings: StoreSettings;
  subscription?: any;
  onNavigateToTab: (tab: any, subtab?: string) => void;
  userBalance?: number;
  pendingRechargesCount?: number;
  onAddTransaction?: (tx: BalanceTransaction, opts?: { localOnly?: boolean }) => void;
  onDeductBalance?: (amount: number) => void;
  onOpenBalanceModal?: () => void;
  orders?: Order[];
  visits?: StoreVisit[];
  onUpdateOrderStatus?: (orderId: string, newStatus: OrderStatus) => void;
  onDeleteOrder?: (orderId: string) => void;
  onUpdateSubscription?: (sub: any) => void;
  autoOpenPlanModal?: boolean;
  onClearAutoOpenPlanModal?: () => void;
  subTab?: InicioSubTab;
  onSubTabChange?: (tab: InicioSubTab) => void;
}

const STATUS_DESCRIPTIONS: Record<OrderStatus, string> = {
  Pendiente: 'Requiere la aprobación del administrador del comercio. No descuenta stock.',
  Confirmado: 'Indica que el pedido fue aceptado y está en proceso de preparación. Descuenta el stock.',
  Cobrado: 'El pago del pedido fue recibido y acreditado.',
  Enviado: 'El pedido ha sido despachado y está en camino al cliente.',
  Entregado: 'El cliente ha recibido satisfactoriamente su pedido.',
  Cancelado: 'El pedido fue cancelado antes de su entrega. Devuelve el stock descontado.',
  Rechazado: 'El pedido fue rechazado por el comercio. Devuelve el stock descontado.',
  Histórico: 'Pedido archivado de períodos anteriores.',
};

const ALL_STATUS_OPTIONS: OrderStatus[] = [
  'Histórico',
  'Pendiente',
  'Confirmado',
  'Cobrado',
  'Enviado',
  'Entregado',
  'Cancelado',
  'Rechazado',
];

const PLURAL_STATUS_MAP: Record<OrderStatus, string> = {
  Pendiente: 'Pendientes',
  Confirmado: 'Confirmados',
  Cobrado: 'Cobrados',
  Enviado: 'Enviados',
  Entregado: 'Entregados',
  Cancelado: 'Cancelados',
  Rechazado: 'Rechazados',
  Histórico: 'Históricos',
};

const STATUS_BADGE_STYLES: Record<OrderStatus, string> = {
  Pendiente: 'bg-[#fef5e4] hover:bg-[#fde9c9] text-slate-800',
  Confirmado: 'bg-[#e6f6ec] hover:bg-[#d2eedd] text-slate-800',
  Cobrado: 'bg-[#eaf5fd] hover:bg-[#d7ecfb] text-slate-800',
  Enviado: 'bg-[#f3edf7] hover:bg-[#e8ddf1] text-slate-800',
  Entregado: 'bg-[#e5f6f4] hover:bg-[#d0ede9] text-slate-800',
  Cancelado: 'bg-[#fff0e5] hover:bg-[#ffe1cc] text-slate-800',
  Rechazado: 'bg-[#fdebed] hover:bg-[#fad6da] text-slate-800',
  Histórico: 'bg-[#edf1f6] hover:bg-[#e1e7ef] text-slate-800',
};

const STATUS_DOT_COLORS: Record<OrderStatus, string> = {
  Pendiente: 'bg-[#f5c26b]',
  Confirmado: 'bg-[#6fd098]',
  Cobrado: 'bg-[#7cc4f5]',
  Enviado: 'bg-[#c19ee5]',
  Entregado: 'bg-[#5fc7bc]',
  Cancelado: 'bg-[#f4a574]',
  Rechazado: 'bg-[#ee8896]',
  Histórico: 'bg-[#9fb0c4]',
};

export const HomeView: React.FC<HomeViewProps> = ({
  settings,
  subscription,
  onNavigateToTab,
  userBalance = 15.00,
  pendingRechargesCount = 0,
  onAddTransaction,
  onDeductBalance,
  onOpenBalanceModal,
  orders: initialOrdersProp,
  visits = [],
  onUpdateOrderStatus,
  onDeleteOrder,
  onUpdateSubscription,
  autoOpenPlanModal,
  onClearAutoOpenPlanModal,
  subTab: controlledSubTab,
  onSubTabChange,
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
  const [homePeriod, setHomePeriod] = useState<'30 días' | 'Hoy' | 'Semana' | 'Mes'>('30 días');
  const [assistantPrompt, setAssistantPrompt] = useState('');
  const [newsIndex, setNewsIndex] = useState(0);
  const [orderFilterStatus, setOrderFilterStatus] = useState<string>('Todos');
  const [orderSearchId, setOrderSearchId] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [showWelcomeModal, setShowWelcomeModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [showNewsModal, setShowNewsModal] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [orderToDelete, setOrderToDelete] = useState<any | null>(null);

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
      'Métricas, reportes, cupones y métodos de pago',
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

  // Orders State con aislamiento estricto por tienda (sin compartir pedidos entre tiendas)
  const [orders, setOrders] = useState<Order[]>(() => normalizeOrders(initialOrdersProp));

  useEffect(() => {
    setOrders(normalizeOrders(initialOrdersProp));
  }, [initialOrdersProp]);

  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [activeMenuOrderId, setActiveMenuOrderId] = useState<string | null>(null);
  const [activeTableStatusOrderId, setActiveTableStatusOrderId] = useState<string | null>(null);
  const [showModalStatusDropdown, setShowModalStatusDropdown] = useState(false);
  const [showModalTooltip, setShowModalTooltip] = useState(false);
  const [showComandaDropdown, setShowComandaDropdown] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isDownloadingComanda, setIsDownloadingComanda] = useState(false);
  const [isDownloadingCsv, setIsDownloadingCsv] = useState(false);

  // Active fields from store settings
  const activeOrderFields = (settings.orderFields || []).filter((f) => f.isActive);

  const getOrderFieldValue = (field: any, order: Order): string | null => {
    if (order.additionalFieldValues) {
      if (order.additionalFieldValues[field.name]) return order.additionalFieldValues[field.name];
      if (order.additionalFieldValues[field.id]) return order.additionalFieldValues[field.id];
    }
    const norm = (field.name || '').toLowerCase().trim();
    if (norm.includes('nombre')) {
      return order.customerName || order.additionalFieldValues?.['Nombre completo'] || '-';
    }
    if (norm.includes('pago')) {
      return order.paymentMethod || order.additionalFieldValues?.['Forma de pago'] || '-';
    }
    if (norm.includes('entrega')) {
      return order.deliveryMethod || order.additionalFieldValues?.['Método de entrega'] || '-';
    }
    if (norm.includes('direcci')) {
      return order.shippingAddress || order.additionalFieldValues?.['Dirección de envío'] || '-';
    }
    if (norm.includes('aclaraci')) {
      return order.notes || order.additionalFieldValues?.['Aclaraciones del pedido'] || '-';
    }
    return order.additionalFieldValues?.[field.id] || order.additionalFieldValues?.[field.name] || '-';
  };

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

  const openOrderModal = (order: Order) => {
    setActiveTableStatusOrderId(null);
    setActiveMenuOrderId(null);
    setSelectedOrder(order);
  };

  const handleUpdateOrderStatus = (orderId: string, newStatus: OrderStatus) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o))
    );
    if (selectedOrder && selectedOrder.id === orderId) {
      setSelectedOrder(null);
      setShowModalTooltip(false);
      setShowComandaDropdown(false);
      setIsDownloadingPdf(false);
      setIsDownloadingComanda(false);
    }
    setActiveTableStatusOrderId(null);
    setShowModalStatusDropdown(false);
    if (onUpdateOrderStatus) {
      onUpdateOrderStatus(orderId, newStatus);
    } else {
      void updateOrderStatusInSupabase(orderId, newStatus);
    }
  };

  const handleAcceptOrder = (orderId: string) => {
    handleUpdateOrderStatus(orderId, 'Confirmado');
  };

  const handleRejectOrder = (orderId: string) => {
    handleUpdateOrderStatus(orderId, 'Rechazado');
  };

  const handleDeleteOrder = (orderId: string) => {
    setOrders((prev) => prev.filter((o) => o.id !== orderId));
    if (selectedOrder && selectedOrder.id === orderId) {
      setSelectedOrder(null);
    }
    setActiveMenuOrderId(null);
    if (onDeleteOrder) {
      onDeleteOrder(orderId);
    } else {
      void deleteOrderFromSupabase(orderId);
    }
  };

  const handleToggleSelectAll = () => {
    if (selectedOrderIds.length === filteredOrders.length) {
      setSelectedOrderIds([]);
    } else {
      setSelectedOrderIds(filteredOrders.map((o) => o.id));
    }
  };

  const handleToggleSelectOrder = (id: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  // CSV Export matching image_cae9de89.png
  const handleExportCSV = () => {
    if (isDownloadingCsv) return;
    setIsDownloadingCsv(true);
    try {
      const csvRows = [
        'ID\tFecha\tMonto\tMoneda\tEstado',
        ...orders.map((o) => {
          const formattedAmount = o.amount % 1 === 0 ? o.amount.toString() : o.amount.toFixed(2);
          const pluralStatus = PLURAL_STATUS_MAP[o.status] || o.status;
          return `${o.id}\t${o.dateStr}\t${formattedAmount}\t${o.currency}\t${pluralStatus}`;
        }),
      ];
      const csvContent = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csvRows.join('\n'));
      const link = document.createElement('a');
      link.setAttribute('href', csvContent);
      link.setAttribute('download', `pedidos_${settings.username || 'tienda'}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setTimeout(() => setIsDownloadingCsv(false), 600);
    }
  };

  // Filtered orders
  const filteredOrders = orders.filter((o) => {
    if (orderFilterStatus === 'Todos') {
      // Matches all
    } else {
      const expectedPlural = PLURAL_STATUS_MAP[o.status];
      if (expectedPlural !== orderFilterStatus) {
        return false;
      }
    }
    if (orderSearchId.trim()) {
      return o.id.toLowerCase().includes(orderSearchId.toLowerCase().trim());
    }
    return true;
  });

  const pendingCount = orders.filter((o) => o.status === 'Pendiente').length;


  // Dynamic announcements fetched from Supabase / API con soporte de negocio específico
  const [novedadesList, setNovedadesList] = useState<any[]>([]);
  const [isLoadingNews, setIsLoadingNews] = useState<boolean>(false);
  const [isRefreshingNews, setIsRefreshingNews] = useState<boolean>(false);
  const newsRequestSeqRef = useRef(0);
  const newsAbortRef = useRef<AbortController | null>(null);
  const [lastSeenNewsTime, setLastSeenNewsTime] = useState<string>(() => {
    if (typeof window !== 'undefined' && settings?.username) {
      return localStorage.getItem(`lidini_news_seen_${settings.username}`) || '';
    }
    return '';
  });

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

  const periodVisitsCount = visits.filter((v) => {
    const dt = parseHomeDate(v.visitedAt);
    if (!dt) return false;
    const ymd = toHomeLocalYMD(dt);
    return ymd >= homeBounds.curr.start && ymd <= homeBounds.curr.end;
  }).length;
  const prevPeriodVisitsCount = visits.filter((v) => {
    const dt = parseHomeDate(v.visitedAt);
    if (!dt) return false;
    const ymd = toHomeLocalYMD(dt);
    return ymd >= homeBounds.prev.start && ymd <= homeBounds.prev.end;
  }).length;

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

  // Simplified Inicio KPIs (aligned with homePeriod selector: 30 días, Hoy, Semana, Mes)
  const getInicioRangeStartYMD = (p: '30 días' | 'Hoy' | 'Semana' | 'Mes') => {
    const now = new Date();
    if (p === 'Hoy') return toHomeLocalYMD(now);
    if (p === 'Semana') {
      const d = new Date(now);
      d.setDate(d.getDate() - 6);
      return toHomeLocalYMD(d);
    }
    if (p === 'Mes') {
      const d = new Date(now.getFullYear(), now.getMonth(), 1);
      return toHomeLocalYMD(d);
    }
    const d = new Date(now);
    d.setDate(d.getDate() - 29);
    return toHomeLocalYMD(d);
  };
  const inicioStartYMD = getInicioRangeStartYMD(homePeriod);
  const inicioEndYMD = toHomeLocalYMD(new Date());
  const inicioComparisonLabel =
    homePeriod === 'Hoy'
      ? 'vs. ayer'
      : homePeriod === 'Semana'
        ? 'vs. 7 días antes'
        : homePeriod === 'Mes'
          ? 'vs. mes anterior'
          : 'vs. 30 días antes';

  const inicioOrders = validOrdersAll.filter((o) => {
    const dt = parseHomeDate(o.createdAt || o.dateStr);
    if (!dt) return false;
    const ymd = toHomeLocalYMD(dt);
    return ymd >= inicioStartYMD && ymd <= inicioEndYMD;
  });

  const inicioVisitsCount = visits.filter((v) => {
    const dt = parseHomeDate(v.visitedAt);
    if (!dt) return false;
    const ymd = toHomeLocalYMD(dt);
    return ymd >= inicioStartYMD && ymd <= inicioEndYMD;
  }).length;

  const inicioTotalAmount = inicioOrders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
  const inicioConversionRate =
    inicioVisitsCount > 0 ? `${((inicioOrders.length / inicioVisitsCount) * 100).toFixed(1)}%` : '—';
  const inicioUniqueCustomers = new Set(
    inicioOrders.map((o) => (o.customerPhone || o.customerName || o.id).trim().toLowerCase())
  ).size;
  const inicioPayingCustomers = new Set(
    inicioOrders
      .filter((o) => ['Confirmado', 'Cobrado', 'Enviado', 'Entregado'].includes(o.status))
      .map((o) => (o.customerPhone || o.customerName || o.id).trim().toLowerCase())
  ).size;

  const safeNewsIndex = novedadesList.length > 0 ? newsIndex % novedadesList.length : 0;
  const activeNewsItem = novedadesList.length > 0 ? novedadesList[safeNewsIndex] : null;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-2 pb-10">
      {/* Plan Upgrade & Payment Modal (Right-side attached drawer) */}
      {showPlanModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end">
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
        </div>
      )}

      {/* Feedback Modal matching screenshot 10 */}
      {showFeedbackModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full p-6 relative border border-slate-200">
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
        </div>
      )}

      {/* Novedades Slide-Over Right Drawer matching image_59855007.png & image_39bd55ec.png */}
      {showNewsModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex justify-end animate-fade-in">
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
        </div>
      )}

      {/* Order Detail Modal matching screenshots 34faacb4 and 09f549bd */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl max-w-sm w-full p-6 relative border border-slate-200 animate-scale-in">
            {/* Close button with soft box */}
            <button
              onClick={() => {
                setSelectedOrder(null);
                setShowComandaDropdown(false);
                setIsDownloadingPdf(false);
                setIsDownloadingComanda(false);
              }}
              className="absolute top-4 right-4 w-7 h-7 rounded border border-slate-300 text-slate-500 hover:text-slate-800 flex items-center justify-center cursor-pointer transition-colors"
            >
              <IoCloseOutline className="w-4 h-4" />
            </button>

            {/* Modal Title */}
            <h3 className="text-base font-bold text-slate-900 mb-4 pr-8">
              Pedido {selectedOrder.id}
            </h3>

            {/* Status section matching screenshots 77ed41a9 and 9c77b467 */}
            {selectedOrder.status === 'Pendiente' ? (
              <div className="flex items-center gap-2 mb-4">
                <button
                  type="button"
                  onClick={() => handleAcceptOrder(selectedOrder.id)}
                  className="px-4 py-1.5 rounded-md text-xs font-bold bg-[#1b4d3e] hover:bg-[#164034] text-white transition-colors cursor-pointer"
                >
                  Aceptar
                </button>
                <button
                  type="button"
                  onClick={() => handleRejectOrder(selectedOrder.id)}
                  className="px-4 py-1.5 rounded-md text-xs font-semibold border border-[#1b4d3e] text-[#1b4d3e] hover:bg-emerald-50/50 transition-colors cursor-pointer"
                >
                  Rechazar
                </button>
                <button
                  type="button"
                  onClick={() => setShowModalTooltip(!showModalTooltip)}
                  className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                  title="Ayuda sobre pedidos"
                >
                  <IoHelpCircleOutline className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="relative mb-4">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowModalStatusDropdown(!showModalStatusDropdown)}
                    className={`px-3 py-1.5 rounded-md font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer ${STATUS_BADGE_STYLES[selectedOrder.status] || 'bg-[#edf2f7] hover:bg-slate-200 text-slate-800'}`}
                  >
                    <span>{selectedOrder.status}</span>
                    <IoChevronDownOutline className={`w-3.5 h-3.5 text-slate-600 transition-transform ${showModalStatusDropdown ? 'rotate-180' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowModalTooltip(!showModalTooltip)}
                    className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                    title="Ayuda sobre pedidos"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                  </button>
                </div>

                {/* Tooltip bubble when clicking help icon */}
                {showModalTooltip && STATUS_DESCRIPTIONS[selectedOrder.status] && (
                  <div className="mt-1.5 p-2 bg-[#1e293b] text-white text-xs rounded-md shadow-md animate-fade-in leading-relaxed">
                    {STATUS_DESCRIPTIONS[selectedOrder.status]}
                  </div>
                )}

                {/* Status Dropdown Menu matching image_9c77b467.png */}
                {showModalStatusDropdown && (
                  <div className="absolute left-0 top-full mt-1 w-40 bg-white border border-slate-200 rounded-lg shadow-2xl py-1 z-50 text-xs animate-scale-in">
                    {ALL_STATUS_OPTIONS
                      .filter((s) => s !== selectedOrder.status)
                      .map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => handleUpdateOrderStatus(selectedOrder.id, opt)}
                          className="w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-50 cursor-pointer text-xs flex items-center gap-2"
                        >
                          <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT_COLORS[opt]}`} />
                          <span>{opt}</span>
                        </button>
                      ))}
                  </div>
                )}
              </div>
            )}


            {/* Items list */}
            <div className="space-y-1.5 py-3 border-t border-slate-100 text-xs text-slate-800">
              {selectedOrder.items.map((item) => (
                <div key={item.id} className="flex justify-between items-center">
                  <span>{item.name}:</span>
                  <span className="font-medium">S/ {item.price.toFixed(2)}</span>
                </div>
              ))}
            </div>

            {/* Total */}
            <div className="py-2.5 border-t border-slate-100 text-xs sm:text-sm font-bold text-slate-900">
              Total: S/ {selectedOrder.amount.toFixed(2)} {selectedOrder.currency}
            </div>

            {/* Additional Fields filled by Customer (Matching Captura_de_pantalla_2026-11-06_082349_c26ea971.png) */}
            {activeOrderFields.length > 0 && (
              <div className="py-2 text-xs sm:text-sm text-slate-800 space-y-1 mb-2">
                {activeOrderFields.map((field) => {
                  const val = getOrderFieldValue(field, selectedOrder);
                  if (!val) return null;
                  return (
                    <div key={field.id} className="leading-snug">
                      <span className="text-slate-800 font-normal">{field.name}: </span>
                      <span className="text-slate-900 font-normal">{val}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Download Buttons matching screenshots */}
            <div className="space-y-2.5">
              <button
                type="button"
                disabled={isDownloadingPdf}
                onClick={async () => {
                  if (isDownloadingPdf) return;
                  setIsDownloadingPdf(true);
                  try {
                    await Promise.all([
                      downloadOrderPdf(selectedOrder, settings),
                      new Promise((resolve) => setTimeout(resolve, 450)),
                    ]);
                  } catch (err) {
                    console.error('Error al descargar PDF:', err);
                  } finally {
                    setIsDownloadingPdf(false);
                  }
                }}
                className={`w-full py-2.5 bg-[#1b4d3e] text-white font-bold rounded-md text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 shadow-xs ${
                  isDownloadingPdf ? 'opacity-80 cursor-wait' : 'hover:bg-[#164034] cursor-pointer'
                }`}
              >
                {isDownloadingPdf ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Descargando...</span>
                  </>
                ) : (
                  <>
                    <IoDownloadOutline className="w-4 h-4 text-white" />
                    <span>Descargar PDF</span>
                  </>
                )}
              </button>

              {/* Descargar Comanda dropdown */}
              <div className={`relative ${showComandaDropdown ? 'z-50' : 'z-10'}`}>
                <button
                  type="button"
                  disabled={isDownloadingComanda}
                  onClick={() => !isDownloadingComanda && setShowComandaDropdown(!showComandaDropdown)}
                  className={`w-full py-2.5 border border-[#1b4d3e] text-[#1b4d3e] font-semibold rounded-md text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 bg-white ${
                    isDownloadingComanda ? 'opacity-80 cursor-wait bg-emerald-50/40' : 'hover:bg-emerald-50/50 cursor-pointer'
                  }`}
                >
                  {isDownloadingComanda ? (
                    <>
                      <span className="w-4 h-4 border-2 border-[#1b4d3e]/30 border-t-[#1b4d3e] rounded-full animate-spin" />
                      <span>Descargando...</span>
                    </>
                  ) : (
                    <>
                      <IoDownloadOutline className="w-4 h-4 text-[#1b4d3e]" />
                      <span>Descargar Comanda</span>
                      <IoChevronDownOutline className={`w-3.5 h-3.5 transition-transform ${showComandaDropdown ? 'rotate-180' : ''}`} />
                    </>
                  )}
                </button>

                {showComandaDropdown && !isDownloadingComanda && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-lg shadow-2xl py-1 z-50 animate-fade-in text-xs">
                    <button
                      type="button"
                      onClick={async () => {
                        setShowComandaDropdown(false);
                        setIsDownloadingComanda(true);
                        try {
                          await Promise.all([
                            downloadComandaTicket(selectedOrder, settings),
                            new Promise((resolve) => setTimeout(resolve, 450)),
                          ]);
                        } catch (err) {
                          console.error('Error al descargar comanda ticket:', err);
                        } finally {
                          setIsDownloadingComanda(false);
                        }
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-slate-100 text-slate-800 flex items-center gap-2.5 cursor-pointer font-medium"
                    >
                      <IoPrintOutline className="w-4 h-4 text-slate-500" />
                      <span>Comanda 80mm (ticket)</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setShowComandaDropdown(false);
                        setIsDownloadingComanda(true);
                        try {
                          await Promise.all([
                            downloadComandaA4(selectedOrder, settings),
                            new Promise((resolve) => setTimeout(resolve, 450)),
                          ]);
                        } catch (err) {
                          console.error('Error al descargar comanda A4:', err);
                        } finally {
                          setIsDownloadingComanda(false);
                        }
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-slate-100 text-slate-800 flex items-center gap-2.5 cursor-pointer font-medium"
                    >
                      <IoDocumentTextOutline className="w-4 h-4 text-slate-500" />
                      <span>Comanda A4</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Delete link matching screenshots */}
            <div className="text-center pt-5">
              <button
                type="button"
                onClick={() => {
                  setOrderToDelete(selectedOrder);
                }}
                className="text-xs text-[#1b4d3e] hover:underline font-semibold cursor-pointer"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmación para eliminar pedido matching image_7fef2fd6.png */}
      {orderToDelete && (
        <div className="fixed inset-0 z-70 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 relative space-y-4 animate-scale-in">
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
                Pedido {orderToDelete.id}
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
        </div>
      )}

      {/* =========================================
          SUBTAB 1: INICIO SIMPLIFICADO (General)
          ========================================= */}
      {subTab === 'general' && (
        <div className="space-y-6">
          {/* 1. TUS RESULTADOS + 4-column KPI bar */}
          <section>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  TUS RESULTADOS
                </span>

                <div className="inline-flex items-center p-0.5 rounded-full border border-slate-200 bg-white">
                  {(['30 días', 'Hoy', 'Semana', 'Mes'] as const).map((period) => {
                    const active = homePeriod === period;
                    return (
                      <button
                        key={period}
                        type="button"
                        onClick={() => setHomePeriod(period)}
                        className={`px-3 py-1 rounded-full text-[12px] transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#164e43] text-white font-semibold'
                            : 'text-slate-600 hover:text-slate-900 font-medium'
                        }`}
                      >
                        {period}
                      </button>
                    );
                  })}
                </div>

                <span className="text-[12px] text-slate-400">{inicioComparisonLabel}</span>
              </div>

              <button
                type="button"
                onClick={() => onNavigateToTab('reportes')}
                className="text-[13px] font-semibold text-[#164e43] hover:text-[#10b981] transition-colors cursor-pointer inline-flex items-center gap-0.5"
              >
                <span>Ver métricas</span>
                <IoChevronForwardOutline className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200/90 rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 overflow-hidden">
              <div className="px-5 py-4">
                <div className="text-[12px] font-medium text-slate-500 mb-1.5">
                  Monto en pedidos
                </div>
                <div className="text-[18px] font-bold text-slate-900 tabular-nums">
                  S/ {inicioTotalAmount.toFixed(2)}
                </div>
              </div>

              <div className="px-5 py-4">
                <div className="text-[12px] font-medium text-slate-500 mb-1.5">
                  Tasa de conversión
                </div>
                <div className="text-[18px] font-bold text-slate-900 tabular-nums">
                  {inicioConversionRate}
                </div>
              </div>

              <div className="px-5 py-4">
                <div className="text-[12px] font-medium text-slate-500 mb-1.5">
                  Clientes
                </div>
                <div className="text-[18px] font-bold text-slate-900 tabular-nums">
                  {inicioUniqueCustomers}
                </div>
              </div>

              <div className="px-5 py-4">
                <div className="text-[12px] font-medium text-slate-500 mb-1.5">
                  Clientes con venta
                </div>
                <div className="text-[18px] font-bold text-slate-900 tabular-nums">
                  {inicioPayingCustomers}
                </div>
              </div>
            </div>
          </section>

          {/* 2. Hero Assistant Prompt Card */}
          <section className="bg-white border border-slate-200/90 rounded-2xl px-5 py-8 sm:py-10 text-center">
            <p className="text-[13.5px] font-medium text-slate-400 mb-1">
              Hola, {settings.businessName?.trim() || settings.username || 'tienda'}
            </p>
            <h1 className="text-[24px] sm:text-[26px] font-extrabold text-slate-900 tracking-tight mb-5">
              ¿En qué te ayudo hoy?
            </h1>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                notifyAction('"Asistente rápido" estará disponible pronto', 'pronto');
              }}
              className="max-w-[520px] mx-auto flex items-center gap-2.5 p-1.5 pl-2 rounded-full border border-slate-200/90 bg-white shadow-2xs"
            >
              <div className="w-9 h-9 rounded-full bg-[#f0fdf4] border border-emerald-200/80 text-[#164e43] flex items-center justify-center shrink-0">
                <MenuVendedorIcon className="w-[18px] h-[18px]" />
              </div>

              <input
                type="text"
                value={assistantPrompt}
                onChange={(e) => setAssistantPrompt(e.target.value)}
                placeholder="Actualiza mi stock"
                className="flex-1 min-w-0 bg-transparent text-[14px] text-slate-700 placeholder:text-slate-400 text-center focus:outline-none px-2"
              />

              <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#f0fdf4] text-[#164e43] border border-emerald-200/80 shrink-0">
                Pronto
              </span>

              <button
                type="button"
                onClick={() => notifyAction('"Asistente por voz" estará disponible pronto', 'pronto')}
                title="Dictado por voz (Pronto)"
                aria-label="Dictado por voz"
                className="p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer shrink-0"
              >
                <IoMicOutline className="w-[18px] h-[18px]" />
              </button>

              <button
                type="submit"
                title="Enviar (Pronto)"
                aria-label="Enviar consulta"
                className="w-9 h-9 rounded-full bg-[#164e43] hover:bg-[#164034] text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 19V5" />
                  <path d="M5 12l7-7 7 7" />
                </svg>
              </button>
            </form>
          </section>

          {/* 3. VENDE MÁS CON TU EQUIPO */}
          <section>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3">
              VENDE MÁS CON TU EQUIPO
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left Card: ACTIVA A TU PRÓXIMO AGENTE - Comentarios (Pronto) */}
              <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-stretch gap-5">
                <div className="sm:w-48 min-h-[164px] rounded-xl bg-gradient-to-br from-[#f0fdf4] via-emerald-50 to-emerald-100/80 border border-emerald-200/70 flex flex-col items-center justify-center p-4 gap-2.5 shrink-0">
                  <div className="w-14 h-14 rounded-2xl bg-[#164e43] text-white flex items-center justify-center shadow-xs">
                    <IoChatbubbleEllipsesOutline className="w-7 h-7" />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-full bg-white text-[#164e43] text-[10.5px] font-semibold border border-emerald-200/80 shadow-2xs">
                      ¿Precio?
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-white text-[#164e43] text-[10.5px] font-semibold border border-emerald-200/80 shadow-2xs">
                      ¿Stock?
                    </span>
                  </div>
                </div>

                <div className="flex flex-col justify-center items-start">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      ACTIVA A TU PRÓXIMO AGENTE
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#f0fdf4] text-[#164e43] border border-emerald-200/80">
                      Pronto
                    </span>
                  </div>
                  <h3 className="text-[20px] font-extrabold text-slate-900 leading-tight">
                    Comentarios
                  </h3>
                  <p className="text-[13.5px] text-slate-500 mt-1 mb-4">
                    Responde tus posts
                  </p>
                  <button
                    type="button"
                    onClick={() => notifyAction('"Comentarios" estará disponible pronto', 'pronto')}
                    className="px-5 py-2.5 rounded-full bg-[#164e43] hover:bg-[#164034] text-white text-[13px] font-semibold transition-colors cursor-pointer"
                  >
                    Contratar Comentarios
                  </button>
                </div>
              </div>

              {/* Right Card: TU EQUIPO */}
              <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    TU EQUIPO · 30 DÍAS
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigateToTab('planes')}
                    className="text-[12px] font-semibold text-[#164e43] hover:text-[#10b981] cursor-pointer transition-colors"
                  >
                    {currentPlan}
                  </button>
                </div>

                <div className="space-y-3">
                  {/* Vendedor */}
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onNavigateToTab('configuracion', 'informacion-general')}
                      className="flex items-center gap-3 min-w-0 text-left group cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-full bg-[#f0fdf4] border border-emerald-200/80 text-[#164e43] flex items-center justify-center shrink-0">
                        <MenuVendedorIcon className="w-[18px] h-[18px]" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-bold text-slate-900 group-hover:text-[#164e43] transition-colors truncate">
                          Vendedor
                        </div>
                        <div className="text-[12px] text-slate-400 truncate">
                          Tu negocio y métodos de pago
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateToTab('configuracion', 'informacion-general')}
                      aria-label="Abrir Vendedor"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
                    >
                      <IoEllipsisHorizontal className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Campañas (Pronto) */}
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => notifyAction('"Campañas" estará disponible pronto', 'pronto')}
                      className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-full bg-slate-100 border border-slate-200/80 text-slate-500 flex items-center justify-center shrink-0">
                        <IoMegaphoneOutline className="w-[18px] h-[18px]" />
                      </div>
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="text-[13.5px] font-bold text-slate-700 truncate">
                          Campañas
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#f0fdf4] text-[#164e43] border border-emerald-200/80 shrink-0">
                          Pronto
                        </span>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => notifyAction('"Campañas" estará disponible pronto', 'pronto')}
                      aria-label="Campañas pronto"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
                    >
                      <IoEllipsisHorizontal className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Mi web */}
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onNavigateToTab('configuracion', 'personalizacion')}
                      className="flex items-center gap-3 min-w-0 text-left group cursor-pointer"
                    >
                      <div className="relative w-10 h-10 rounded-full bg-[#f0fdf4] border border-emerald-200/80 text-[#164e43] flex items-center justify-center shrink-0">
                        <MenuMiWebIcon className="w-[18px] h-[18px]" />
                        <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#10b981] border-2 border-white" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-bold text-slate-900 group-hover:text-[#164e43] transition-colors truncate">
                          Mi web
                        </div>
                        <div className="text-[12px] text-slate-400 truncate">
                          Tu catálogo en un link
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateToTab('configuracion', 'personalizacion')}
                      aria-label="Abrir Mi web"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
                    >
                      <IoEllipsisHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 4. Bottom Dark Banner: NOVEDADES (connected to real news from database) */}
          <section className="rounded-2xl bg-[#062019] text-white p-5 sm:px-6 sm:py-5 relative overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 rounded-full bg-white/10 border border-white/15 flex items-center justify-center shrink-0 relative">
                  <IoNotificationsOutline className="w-5 h-5 text-emerald-300" />
                  {hasUnreadNews && (
                    <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#10b981] border-2 border-[#062019]" />
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-300">
                      NOVEDADES
                    </span>
                    {hasUnreadNews && (
                      <span className="px-1.5 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 text-[10px] font-bold">
                        {unreadNews.length} nueva{unreadNews.length === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                  <h4 className="text-[16px] sm:text-[18px] font-bold text-white truncate">
                    {activeNewsItem
                      ? activeNewsItem.title
                      : 'Mantente al día con las novedades de LIDINI'}
                  </h4>
                  <p className="text-[13px] text-emerald-100/75 truncate mt-0.5">
                    {activeNewsItem
                      ? activeNewsItem.description || activeNewsItem.desc || 'Consulta los detalles de esta actualización.'
                      : 'Aquí verás avisos, mejoras de catálogo y nuevas funciones para tu tienda.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                {novedadesList.length > 1 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setNewsIndex((prev) => (prev - 1 + novedadesList.length) % novedadesList.length)
                      }
                      aria-label="Novedad anterior"
                      className="p-1.5 rounded-full text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <IoChevronBackOutline className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewsIndex((prev) => (prev + 1) % novedadesList.length)}
                      aria-label="Siguiente novedad"
                      className="p-1.5 rounded-full text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <IoChevronForwardOutline className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowNewsModal(true);
                    const now = new Date().toISOString();
                    setLastSeenNewsTime(now);
                    if (settings?.username) {
                      localStorage.setItem(`lidini_news_seen_${settings.username}`, now);
                    }
                  }}
                  className="px-5 py-2.5 rounded-full bg-white hover:bg-emerald-50 text-slate-900 text-[13px] font-bold transition-colors cursor-pointer shadow-xs"
                >
                  Ver novedades
                </button>
              </div>
            </div>

            {novedadesList.length > 1 && (
              <div className="flex items-center justify-end gap-1.5 mt-3">
                {novedadesList.slice(0, 6).map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setNewsIndex(idx)}
                    aria-label={`Novedad ${idx + 1}`}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      safeNewsIndex === idx ? 'w-4 bg-white' : 'w-1.5 bg-white/30 hover:bg-white/60'
                    }`}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* =========================================
          SUBTAB 2: PEDIDOS (matching image_d7e9919f.png on mobile and 09c5fc93 on desktop)
          ========================================= */}
      {subTab === 'pedidos' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                Pedidos
              </h1>
              {pendingCount > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200/80">
                  {pendingCount} pendiente{pendingCount === 1 ? '' : 's'}
                </span>
              )}
            </div>
          </div>

          {/* Mobile Controls (matching image_d7e9919f.png) */}
          <div className="md:hidden space-y-3">
            {/* Centered filter */}
            <div className="flex justify-center">
              <div className="relative inline-block">
                <select
                  value={orderFilterStatus}
                  onChange={(e) => setOrderFilterStatus(e.target.value)}
                  className="bg-transparent md:text-xs font-bold text-slate-800 outline-none cursor-pointer pr-5 appearance-none text-center"
                >
                  <option value="Todos">Todos</option>
                  <option value="Históricos">Históricos</option>
                  <option value="Pendientes">Pendientes</option>
                  <option value="Confirmados">Confirmados</option>
                  <option value="Cobrados">Cobrados</option>
                  <option value="Enviados">Enviados</option>
                  <option value="Entregados">Entregados</option>
                  <option value="Cancelados">Cancelados</option>
                  <option value="Rechazados">Rechazados</option>
                </select>
                <IoChevronDownOutline className="w-3 h-3 text-slate-500 absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Search row with Buscar button */}
            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center bg-white border border-slate-300 rounded-md px-3 py-2 shadow-2xs">
                <IoSearchOutline className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
                <input
                  type="text"
                  placeholder="Buscar por ID de pedido"
                  value={orderSearchId}
                  onChange={(e) => setOrderSearchId(e.target.value)}
                  className="md:text-xs bg-transparent text-slate-800 outline-none w-full"
                />
              </div>
              <button
                type="button"
                className="px-4 py-2 bg-[#1b4d3e] text-white text-xs font-bold rounded-md hover:bg-[#164034] transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 shadow-2xs"
              >
                <IoSearchOutline className="w-3.5 h-3.5" />
                <span>Buscar</span>
              </button>
            </div>

            {/* Download icon button directly beneath search */}
            <div>
              <button
                type="button"
                onClick={handleExportCSV}
                className="p-2 border border-slate-300 bg-white text-slate-700 hover:text-slate-900 rounded-md cursor-pointer transition-colors shadow-2xs inline-flex items-center justify-center"
                title="Descargar CSV"
              >
                <IoDownloadOutline className="w-4 h-4 text-slate-600" />
              </button>
            </div>
          </div>

          {/* Desktop Controls Bar (matching reference order filters layout) */}
          <div className="hidden md:flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              {/* Search by ID */}
              <div className="flex items-center bg-white border border-slate-200 rounded-xl px-3.5 py-2 focus-within:border-[#1b4d3e]/50 focus-within:ring-2 focus-within:ring-[#1b4d3e]/10 flex-1 max-w-sm">
                <IoSearchOutline className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
                <input
                  type="text"
                  placeholder="Buscar por ID de pedido..."
                  value={orderSearchId}
                  onChange={(e) => setOrderSearchId(e.target.value)}
                  className="md:text-xs bg-transparent text-slate-800 placeholder-slate-400 outline-none w-full"
                />
              </div>

              {/* Status Select */}
              <div className="relative">
                <select
                  value={orderFilterStatus}
                  onChange={(e) => setOrderFilterStatus(e.target.value)}
                  className="px-3.5 py-2 bg-white border border-slate-200 rounded-xl md:text-xs font-semibold text-slate-700 outline-none cursor-pointer pr-8 appearance-none hover:border-slate-300"
                >
                  <option value="Todos">Todos</option>
                  <option value="Históricos">Históricos</option>
                  <option value="Pendientes">Pendientes</option>
                  <option value="Confirmados">Confirmados</option>
                  <option value="Cobrados">Cobrados</option>
                  <option value="Enviados">Enviados</option>
                  <option value="Entregados">Entregados</option>
                  <option value="Cancelados">Cancelados</option>
                  <option value="Rechazados">Rechazados</option>
                </select>
                <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              <button
                type="button"
                className="px-4 py-2 bg-[#1b4d3e] text-white text-xs font-bold rounded-xl hover:bg-[#164034] transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <IoSearchOutline className="w-3.5 h-3.5" />
                <span>Buscar</span>
              </button>
            </div>

            {/* Download CSV button */}
            <button
              type="button"
              disabled={isDownloadingCsv}
              onClick={handleExportCSV}
              className={`flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 bg-white text-slate-700 rounded-xl text-xs font-semibold transition-colors ${
                isDownloadingCsv ? 'opacity-80 cursor-wait' : 'hover:bg-slate-50 hover:text-slate-900 cursor-pointer'
              }`}
            >
              {isDownloadingCsv ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-slate-300 border-t-slate-700 rounded-full animate-spin" />
                  <span>Descargando...</span>
                </>
              ) : (
                <>
                  <IoDownloadOutline className="w-4 h-4 text-slate-600" />
                  <span>Descargar CSV</span>
                </>
              )}
            </button>
          </div>

          {/* Orders Table or Mobile Cards */}
          {filteredOrders.length > 0 ? (
            <div className="space-y-4">
              {/* Mobile Card representation (matching image_d7e9919f.png) */}
              <div className="md:hidden space-y-4">
                {filteredOrders.map((order) => (
                  <div
                    key={order.id}
                    onClick={() => openOrderModal(order)}
                    className="py-3 border-b border-slate-100 space-y-2 cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={selectedOrderIds.includes(order.id)}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => handleToggleSelectOrder(order.id)}
                          className="rounded text-[#1b4d3e] focus:ring-[#1b4d3e] cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openOrderModal(order);
                          }}
                          className="font-bold text-xs text-slate-900 hover:text-[#1b4d3e] cursor-pointer"
                        >
                          {order.id}
                        </button>
                      </div>
                      <span className="text-xs text-slate-600 font-medium">
                        {order.dateStr}
                      </span>
                    </div>

                    <div className="text-xs font-semibold text-slate-900 pl-7">
                      S/ {order.amount.toFixed(2)} {order.currency}
                    </div>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="pl-7 cursor-default"
                    >
                      <div
                        className={`relative inline-block ${activeTableStatusOrderId === order.id ? 'z-50' : 'z-10'}`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setActiveTableStatusOrderId(
                              activeTableStatusOrderId === order.id ? null : order.id
                            )
                          }
                          className={`px-3 py-1 rounded-md font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer ${STATUS_BADGE_STYLES[order.status] || 'bg-[#edf2f7] hover:bg-slate-200 text-slate-800'}`}
                        >
                          <span>{order.status}</span>
                          <IoChevronDownOutline className={`w-3.5 h-3.5 text-slate-600 transition-transform ${activeTableStatusOrderId === order.id ? 'rotate-180' : ''}`} />
                        </button>

                        {activeTableStatusOrderId === order.id && (
                          <div className="absolute left-0 top-full mt-1 w-40 bg-white border border-slate-200 rounded-lg shadow-2xl py-1 z-50 text-xs animate-scale-in">
                            {ALL_STATUS_OPTIONS
                              .filter((s) => s !== order.status)
                              .map((opt) => (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => handleUpdateOrderStatus(order.id, opt)}
                                  className="w-full px-3 py-1.5 text-left text-slate-700 hover:bg-slate-50 cursor-pointer text-xs flex items-center gap-2"
                                >
                                  <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT_COLORS[opt]}`} />
                                  <span>{opt}</span>
                                </button>
                              ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table View */}
              <div className="hidden md:block bg-white border border-slate-200/90 rounded-2xl overflow-visible shadow-2xs">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-[#f0f4f8] text-slate-800 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4 w-10">
                        <input
                          type="checkbox"
                          checked={selectedOrderIds.length > 0 && selectedOrderIds.length === filteredOrders.length}
                          onChange={handleToggleSelectAll}
                          className="rounded text-[#1b4d3e] focus:ring-[#1b4d3e] cursor-pointer"
                        />
                      </th>
                      <th className="py-3 px-4">Pedidos</th>
                      <th className="py-3 px-4">Fecha y hora</th>
                      <th className="py-3 px-4">Monto</th>
                      <th className="py-3 px-4">Estado</th>
                      <th className="py-3 px-4 w-12 text-center"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredOrders.map((order) => (
                      <tr
                        key={order.id}
                        onClick={() => openOrderModal(order)}
                        className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                      >
                        <td className="py-4 px-4">
                          <input
                            type="checkbox"
                            checked={selectedOrderIds.includes(order.id)}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => handleToggleSelectOrder(order.id)}
                            className="rounded text-[#1b4d3e] focus:ring-[#1b4d3e] cursor-pointer"
                          />
                        </td>
                        <td className="py-4 px-4 font-bold text-slate-900">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openOrderModal(order);
                            }}
                            className="font-bold text-slate-900 hover:text-[#1b4d3e] hover:underline cursor-pointer text-left"
                          >
                            {order.id}
                          </button>
                        </td>
                        <td className="py-4 px-4 text-slate-700">
                          {order.dateStr}
                        </td>
                        <td className="py-4 px-4 font-semibold text-slate-900">
                          S/ {order.amount.toFixed(2)} {order.currency}
                        </td>
                        <td
                          className="py-4 px-4 cursor-default"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {order.status === 'Pendiente' ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleAcceptOrder(order.id)}
                                className="px-3.5 py-1.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-xl text-xs transition-colors cursor-pointer"
                              >
                                Aceptar
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRejectOrder(order.id)}
                                className="px-3.5 py-1.5 border border-[#1b4d3e] text-[#1b4d3e] hover:bg-emerald-50 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                              >
                                Rechazar
                              </button>
                            </div>
                          ) : (
                            <div className={`relative inline-block ${activeTableStatusOrderId === order.id ? 'z-50' : 'z-10'}`}>
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveTableStatusOrderId(
                                    activeTableStatusOrderId === order.id ? null : order.id
                                  )
                                }
                                className={`px-3 py-1.5 rounded-xl font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer ${STATUS_BADGE_STYLES[order.status] || 'bg-[#edf2f7] hover:bg-slate-200 text-slate-800'}`}
                              >
                                <span>{order.status}</span>
                                <IoChevronDownOutline className={`w-3.5 h-3.5 text-slate-600 transition-transform ${activeTableStatusOrderId === order.id ? 'rotate-180' : ''}`} />
                              </button>

                              {/* Dropdown Options matching screenshot 60ea9dd1 */}
                              {activeTableStatusOrderId === order.id && (
                                <div className="absolute left-0 top-full mt-1.5 w-44 bg-white border border-slate-200 rounded-2xl shadow-2xl py-1.5 z-50 text-xs animate-scale-in">
                                  {ALL_STATUS_OPTIONS
                                    .filter((s) => s !== order.status)
                                    .map((opt) => (
                                      <button
                                        key={opt}
                                        type="button"
                                        onClick={() => handleUpdateOrderStatus(order.id, opt)}
                                        className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 cursor-pointer text-xs flex items-center gap-2"
                                      >
                                        <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT_COLORS[opt]}`} />
                                        <span>{opt}</span>
                                      </button>
                                    ))}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td
                          onClick={(e) => e.stopPropagation()}
                          className={`py-4 px-4 text-center relative cursor-default ${activeMenuOrderId === order.id ? 'z-50' : 'z-10'}`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setActiveMenuOrderId(
                                activeMenuOrderId === order.id ? null : order.id
                              )
                            }
                            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-xl hover:bg-slate-100 cursor-pointer"
                          >
                            <IoEllipsisHorizontal className="w-4 h-4" />
                          </button>

                          {activeMenuOrderId === order.id && (
                            <div className="absolute right-4 top-10 w-40 bg-white border border-slate-200 rounded-2xl shadow-2xl py-1.5 z-50 text-left text-xs animate-scale-in">
                              <button
                                type="button"
                                onClick={() => openOrderModal(order)}
                                className="w-full px-3.5 py-2 text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer font-medium"
                              >
                                <IoEyeOutline className="w-3.5 h-3.5 text-slate-500" />
                                <span>Ver detalles</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveMenuOrderId(null);
                                  setOrderToDelete(order);
                                }}
                                className="w-full px-3.5 py-2 text-rose-600 hover:bg-rose-50 flex items-center gap-2 cursor-pointer font-medium"
                              >
                                <IoTrashOutline className="w-3.5 h-3.5 text-rose-500" />
                                <span>Eliminar</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination matching screenshots */}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled
                  className="w-8 h-8 rounded-xl bg-slate-200 text-slate-500 flex items-center justify-center text-xs opacity-60 cursor-not-allowed"
                >
                  &lt;
                </button>
                <span className="text-xs text-slate-700 px-2 font-medium">
                  Pagina 1 de 1
                </span>
                <button
                  type="button"
                  disabled
                  className="w-8 h-8 rounded-xl bg-slate-200 text-slate-500 flex items-center justify-center text-xs opacity-60 cursor-not-allowed"
                >
                  &gt;
                </button>
              </div>
            </div>
          ) : (
            /* Empty Orders Box */
            <div className="max-w-2xl mx-auto my-12 bg-[#eff7f3] border border-[#d6ebe0] rounded-2xl p-8 flex flex-col md:flex-row items-center gap-6">
              {/* Illustrated Browser box */}
              <div className="w-28 h-20 bg-white border-2 border-slate-700 rounded-xl p-1 shadow-sm shrink-0 flex flex-col">
                <div className="flex items-center gap-1 border-b border-slate-200 pb-1 mb-1">
                  <div className="w-2 h-2 rounded-full bg-slate-300" />
                  <div className="w-2 h-2 rounded-full bg-slate-300" />
                  <div className="w-2 h-2 rounded-full bg-slate-300" />
                </div>
                <div className="flex gap-1 flex-1">
                  <div className="w-1/3 bg-blue-100 rounded-xs" />
                  <div className="w-1/3 bg-amber-100 rounded-xs" />
                  <div className="w-1/3 bg-emerald-100 rounded-xs" />
                </div>
              </div>

              <div className="space-y-2 text-center md:text-left">
                <h4 className="text-sm font-bold text-slate-900">
                  {orderFilterStatus === 'Pendientes' 
                    ? 'No tienes ningun pedido Pendiente.' 
                    : `No tienes ningun pedido ${orderFilterStatus !== 'Todos' ? orderFilterStatus : ''}.`}
                </h4>
                {orderFilterStatus === 'Pendientes' && (
                  <p className="text-xs text-slate-600">
                    Pendiente: Requiere la aprobación del administrador del comercio.
                  </p>
                )}
                <p className="text-xs text-slate-600">
                  Ingresa a la categoría “Todos” para ver el resto de tus órdenes.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setOrderFilterStatus('Todos')}
                    className="px-6 py-2 bg-[#1b4d3e] text-white text-xs font-bold rounded-xl hover:bg-[#164034] transition-colors cursor-pointer"
                  >
                    Ver pedidos
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal: Confirmación Dar de baja de plan */}
      {showCancelPlanModal && (
        <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 relative space-y-4 animate-scale-in">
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
        </div>
      )}

    </div>
  );
};