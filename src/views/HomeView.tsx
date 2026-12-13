import React, { useState, useEffect, useMemo, Suspense } from 'react';
import { 
  InicioSubTab, 
  StoreSettings,
  BalanceTransaction,
  StoreVisit,
  Product,
  Order,
  OrderItem,
  OrderOnlinePaymentSummary,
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
  createMercadoPagoSubscriptionCheckout,
} from '../services/storeService';
import { formatOrderDate, getEffectiveWorkflowStage, getOrderDisplayNumber, OrderBoardTab, OrderTableTab } from './orders/orderHelpers';
import { OrdersSplitSkeleton } from '../components/Skeleton';
import {
  isPlainLeftClick,
  type OrderRouteSection,
  pathFromState,
} from '../routing/dashboardRoutes';
import { usePrimaryStoreLink } from '../services/domainService';
import { usePublicPlansQuery, useSaasConfigQuery } from '../hooks/usePlatformQueries';
import { resolveStorePermissions } from '../utils/rolePermissions';
import { CANONICAL_PLAN_META, getCanonicalPlanMeta } from '../utils/planMeta';
import { formatPriceNumber } from '../utils/formatMoney';

const PedidosModule = React.lazy(() =>
  import('./orders/PedidosModule').then((m) => ({ default: m.PedidosModule }))
);
import { SubTabsNav } from '../components/SubTabsNav';
import { notifyAction } from '../components/ActionToast';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '../components/ui/sheet';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../components/ui/alert-dialog';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Card } from '../components/ui/card';
import { Textarea } from '../components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group';
import { Label } from '../components/ui/label';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Spinner } from '../components/ui/spinner';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '../components/ui/collapsible';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '../components/ui/hover-card';
import { ToggleGroup, ToggleGroupItem } from '../components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '../components/ui/tooltip';
import { AnimatedNumber } from '../components/dashboardblocks/animated-number';
import { BreakdownBar } from '../components/dashboardblocks/breakdown';
import { Details } from '../components/dashboardblocks/details';
import { KPI, KPITitle, KPIValue } from '../components/dashboardblocks/kpi';
import { Confetti } from '../components/motion/confetti';
import { 
  IoHelpCircleOutline, 
  IoAlertCircleOutline,
  IoCloseOutline, 
  IoCheckmarkOutline, 
  IoArrowBackOutline,
  IoArrowForwardOutline,
  IoChevronDownOutline,
  IoHappyOutline,
  IoCheckmarkCircle,
  IoWalletOutline,
  IoCardOutline,
  IoOpenOutline,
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
  ordersReady?: boolean;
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
  routeOrderId?: string | null;
  routeOrderStage?: OrderWorkflowStage | null;
  routeOrderSection?: OrderRouteSection | null;
  onOrderRouteChange?: (
    params: {
      orderId?: string | null;
      orderStage?: OrderWorkflowStage | null;
      orderSection?: OrderRouteSection | null;
      ordersView?: 'table' | 'board';
      ordersTab?: OrderTableTab;
      ordersBoardTab?: OrderBoardTab;
    },
    mode?: 'push' | 'replace'
  ) => void;
  onOnlinePaymentGenerated?: (orderId: string, payment: OrderOnlinePaymentSummary) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  settings,
  subscription,
  products = [],
  onNavigateToTab,
  userBalance = 0,
  pendingRechargesCount = 0,
  onAddTransaction,
  onDeductBalance,
  onOpenBalanceModal,
  orders: initialOrdersProp,
  ordersReady = true,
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
  routeOrderId,
  routeOrderStage,
  routeOrderSection,
  onOrderRouteChange,
  onOnlinePaymentGenerated,
}) => {
  const perms = resolveStorePermissions(settings);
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
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);

  // Subscription Plan & Payment State - dynamically derived from database subscription & plans
  const isSubFree = (sub: any) => {
    const raw = String(sub?.planName || '').toUpperCase();
    return !sub || !sub.planName || sub.isCancelled || sub.planIsActive === false || raw === 'PLAN_GRATUITO';
  };

  const { data: publicPlansRows = [] } = usePublicPlansQuery(true);
  const { data: saasConfig } = useSaasConfigQuery(true);
  const mpSubscriptionsEnabled = Boolean(saasConfig?.mpSubscriptionsEnabled);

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
    if (!perms.canManageBilling) {
      setCancelPlanError('Tu rol Usuario no puede modificar el plan.');
      return;
    }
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

  const { plansConfig, freePlanLimit, freePlanName } = useMemo(() => {
    let resolvedFreeLimit: number | null =
      subscription && isSubFree(subscription) && 'productLimit' in subscription && subscription.productLimit !== undefined
        ? subscription.productLimit
        : 25;
    let resolvedFreeName = CANONICAL_PLAN_META.gratuito.name;
    const newConfig = { ...PLANS_CONFIG };

    publicPlansRows.forEach((p: any) => {
      const rawKey = String(p.planKey || '').toLowerCase();
      if (rawKey === 'gratuito') {
        resolvedFreeLimit = p.productLimit ?? null;
        resolvedFreeName = CANONICAL_PLAN_META.gratuito.name;
        return;
      }
      const key = rawKey as 'inicial' | 'comercial' | 'premium';
      if (newConfig[key]) {
        const canonicalMeta = getCanonicalPlanMeta(key);
        const monthlyRate =
          p.monthlyRatePEN !== undefined && p.monthlyRatePEN !== null
            ? Number(p.monthlyRatePEN)
            : newConfig[key].pricing.mensual.monthlyRatePEN;
        const trimTotal =
          p.trimestralTotalPricePEN !== undefined && p.trimestralTotalPricePEN !== null
            ? Number(p.trimestralTotalPricePEN)
            : newConfig[key].pricing.trimestral.totalPricePEN;
        const trimMonthly =
          trimTotal > 0
            ? Number((trimTotal / 3).toFixed(2))
            : newConfig[key].pricing.trimestral.monthlyRatePEN;
        const trimOrig =
          p.trimestralOriginalPricePEN !== undefined && p.trimestralOriginalPricePEN !== null
            ? Number(p.trimestralOriginalPricePEN)
            : newConfig[key].pricing.trimestral.originalPricePEN;
        const anualTotal =
          p.anualTotalPricePEN !== undefined && p.anualTotalPricePEN !== null
            ? Number(p.anualTotalPricePEN)
            : newConfig[key].pricing.anual.totalPricePEN;
        const anualMonthly =
          anualTotal > 0
            ? Number((anualTotal / 12).toFixed(2))
            : newConfig[key].pricing.anual.monthlyRatePEN;
        const anualOrig =
          p.anualOriginalPricePEN !== undefined && p.anualOriginalPricePEN !== null
            ? Number(p.anualOriginalPricePEN)
            : newConfig[key].pricing.anual.originalPricePEN;

        newConfig[key] = {
          ...newConfig[key],
          name: canonicalMeta.name,
          badgeBg: canonicalMeta.badgeBg,
          badgeText: canonicalMeta.badgeText,
          productLimit: p.productLimit ?? null,
          maxProducts:
            p.maxProducts ||
            (p.productLimit !== null && p.productLimit !== undefined
              ? `Hasta ${p.productLimit} productos.`
              : 'Sin límite.'),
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
              discountPercent:
                p.trimestralDiscountPercent ?? newConfig[key].pricing.trimestral.discountPercent,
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

    return {
      plansConfig: newConfig,
      freePlanLimit: resolvedFreeLimit,
      freePlanName: resolvedFreeName,
    };
  }, [publicPlansRows, subscription]);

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

  // Checkout & Payment State (Mercado Pago Suscripciones / Saldo LIDINI)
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

  const [paymentMethod, setPaymentMethod] = useState<'mercadopago' | 'saldo'>('saldo');
  const [receiptError, setReceiptError] = useState('');
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [paymentTxnId, setPaymentTxnId] = useState('');

  useEffect(() => {
    if (autoOpenPlanModal) {
      if (onClearAutoOpenPlanModal) {
        onClearAutoOpenPlanModal();
      }
      if (perms.canManageBilling) {
        onNavigateToTab('planes');
      }
    }
  }, [autoOpenPlanModal, perms.canManageBilling]);

  const handleStartCheckout = (planId: 'inicial' | 'comercial' | 'premium') => {
    if (!perms.canManageBilling) {
      notifyAction('Tu rol Usuario no puede modificar el plan.', 'error');
      return;
    }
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
    setReceiptError('');
    setIsProcessingPayment(false);
    setPaymentMethod(mpSubscriptionsEnabled ? 'mercadopago' : 'saldo');
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutPlan || !perms.canManageBilling || isProcessingPayment) return;

    if (paymentMethod === 'mercadopago') {
      setIsProcessingPayment(true);
      setReceiptError('');
      try {
        const res = await createMercadoPagoSubscriptionCheckout({
          storeSlug: settings.username,
          planName: checkoutPlan.name,
          billingCycle: checkoutPlan.billingCycle,
        });
        if (!res.success || !res.initPoint) {
          setReceiptError(
            res.error || 'No se pudo iniciar la suscripción con Mercado Pago.'
          );
          setIsProcessingPayment(false);
          return;
        }
        window.location.assign(res.initPoint);
      } catch (err: any) {
        setIsProcessingPayment(false);
        setReceiptError(err?.message || 'Error conectando con Mercado Pago.');
      }
      return;
    }

    // Precio fijo en soles (PEN) sin conversiones
    const totalPEN = checkoutPlan.totalPrice;

    // Flujo de débito atómico de saldo (previene saldos negativos con WHERE balance >= totalPEN)
    if (userBalance < totalPEN) {
      setReceiptError(`Saldo insuficiente. Tu saldo es S/ ${formatPriceNumber(userBalance)} y el plan cuesta S/ ${formatPriceNumber(totalPEN)}.`);
      return;
    }
    setIsProcessingPayment(true);
    setReceiptError('');

    try {
      const res = await atomicPayPlanWithBalance(
        settings.username,
        totalPEN,
        checkoutPlan.name,
        checkoutPlan.billingCycle
      );
      setIsProcessingPayment(false);
      if (!res.success) {
        setReceiptError(res.error || 'Saldo insuficiente o no se pudo debitar del saldo.');
        return;
      }

      setPaymentSuccess(true);
      const txnId = res.txId || ('SALDO-' + Math.floor(100000 + Math.random() * 900000));
      setPaymentTxnId(txnId);

      if (res.expiryDate) {
        const d = new Date(res.expiryDate);
        setPlanExpiryDate(isNaN(d.getTime()) ? res.expiryDate : d.toLocaleDateString('es-PE'));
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
        paymentProvider: 'saldo_lidini',
        autoRenew: false,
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
    } catch (err: any) {
      setIsProcessingPayment(false);
      setReceiptError(err?.message || 'Error procesando el débito de saldo.');
    }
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

  const storeUrl = usePrimaryStoreLink(settings.username).url;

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
    if (!perms.canDeleteOrders) {
      notifyAction('Tu rol Usuario no puede eliminar pedidos.', 'error');
      return;
    }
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

  const getHomeVisitYmd = (v: StoreVisit): string | null => {
    if (typeof v.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.day)) {
      return v.day;
    }
    const dt = parseHomeDate(v.visitedAt);
    return dt ? toHomeLocalYMD(dt) : null;
  };
  const periodVisitsCount = visits.reduce((sum, v) => {
    const ymd = getHomeVisitYmd(v);
    if (!ymd) return sum;
    return ymd >= homeBounds.curr.start && ymd <= homeBounds.curr.end
      ? sum + (v.count != null ? Number(v.count) || 0 : 1)
      : sum;
  }, 0);
  const prevPeriodVisitsCount = visits.reduce((sum, v) => {
    const ymd = getHomeVisitYmd(v);
    if (!ymd) return sum;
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
      ? CANONICAL_PLAN_META.inicial.badgeClass
      : currentPlan === 'PLAN COMERCIAL'
        ? CANONICAL_PLAN_META.comercial.badgeClass
        : currentPlan === 'PLAN PREMIUM'
          ? CANONICAL_PLAN_META.premium.badgeClass
          : CANONICAL_PLAN_META.gratuito.badgeClass;

  return (
    <div
      className={
        subTab === 'pedidos'
          ? 'w-full px-2 sm:px-4 pt-1 pb-0 md:pb-1.5 flex-1 flex flex-col min-h-0 overflow-hidden'
          : 'w-full max-w-[92.5rem] mx-auto px-2.5 sm:px-4 pt-1.5 pb-3'
      }
    >
      {/* Plan Upgrade & Payment Modal (Right-side attached drawer) */}
      <Sheet
        open={showPlanModal}
        onOpenChange={(next) => {
          if (!next) {
            setShowPlanModal(false);
            setCheckoutPlan(null);
            setPaymentSuccess(false);
          }
        }}
      >
        <SheetContent
          side="right"
          showCloseButton={false}
          className="w-full sm:max-w-[42.5rem] md:max-w-[51.25rem] lg:max-w-[60rem] p-0 gap-0 overflow-hidden flex flex-col"
        >
          <SheetTitle className="sr-only">Planes y actualización de suscripción</SheetTitle>
          <SheetDescription className="sr-only">
            Selecciona un plan y realiza el pago con Mercado Pago o Saldo LIDINI
          </SheetDescription>

          {/* Top Close Button (for plan selection view) */}
          {!checkoutPlan && (
            <Button
              type="button"
              variant="secondary"
              size="icon-sm"
              onClick={() => {
                setShowPlanModal(false);
                setCheckoutPlan(null);
                setPaymentSuccess(false);
              }}
              className="absolute top-3 right-3 z-30 rounded-full bg-white/90 hover:bg-white text-slate-700 shadow-xs"
              title="Cerrar"
            >
              <IoCloseOutline className="w-5 h-5" />
            </Button>
          )}

          {!checkoutPlan ? (
              /* VIEW 1: PLAN SELECTION & PRICING */
              <div className="flex-1 overflow-y-auto">
                {/* Header Banner */}
                <div className="bg-[#1a4d3a] relative overflow-hidden px-4 py-3.5 md:px-7 md:py-4.5 text-white">
                  {/* Subtle Grid overlay */}
                  <div 
                    className="absolute inset-0 opacity-10 pointer-events-none" 
                    style={{ backgroundImage: 'radial-gradient(#ffffff 1px, transparent 1px)', backgroundSize: '1rem 1rem' }}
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
                <div className="block md:hidden px-3 pt-3 pb-4">
                  {/* Top 3 Plan Pill Buttons */}
                  <ToggleGroup
                    type="single"
                    value={selectedMobilePlan}
                    onValueChange={(v) => {
                      if (v) setSelectedMobilePlan(v as 'inicial' | 'comercial' | 'premium');
                    }}
                    spacing={2}
                    className="grid grid-cols-3 w-full mb-3"
                  >
                    <ToggleGroupItem
                      value="inicial"
                      className={`h-auto min-h-11 md:min-h-0 py-2 px-1 text-center rounded-full text-xs font-bold uppercase tracking-wide transition-all cursor-pointer ${
                        selectedMobilePlan === 'inicial'
                          ? 'bg-[#86efac] text-slate-800 shadow-xs hover:bg-[#86efac] hover:text-slate-800'
                          : 'bg-white border-[0.09375rem] border-[#86efac] text-emerald-700 hover:bg-emerald-50/50'
                      }`}
                    >
                      PLAN INICIAL
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value="comercial"
                      className={`h-auto min-h-11 md:min-h-0 py-2 px-1 text-center rounded-full text-xs font-bold uppercase tracking-wide transition-all cursor-pointer ${
                        selectedMobilePlan === 'comercial'
                          ? 'bg-[#ff7b72] text-white shadow-xs hover:bg-[#ff7b72] hover:text-white'
                          : 'bg-white border-[0.09375rem] border-[#fca5a5] text-[#ff7b72] hover:bg-rose-50/50'
                      }`}
                    >
                      PLAN COMERCIAL
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value="premium"
                      className={`h-auto min-h-11 md:min-h-0 py-2 px-1 text-center rounded-full text-xs font-bold uppercase tracking-wide transition-all cursor-pointer ${
                        selectedMobilePlan === 'premium'
                          ? 'bg-[#a855f7] text-white shadow-xs hover:bg-[#a855f7] hover:text-white'
                          : 'bg-white border-[0.09375rem] border-[#d8b4fe] text-[#a855f7] hover:bg-purple-50/50'
                      }`}
                    >
                      PLAN PREMIUM
                    </ToggleGroupItem>
                  </ToggleGroup>

                  {/* Active Plan Colored Bar */}
                  <div
                    className={`w-full py-2 rounded-lg text-center font-bold text-sm uppercase tracking-wider mb-4 shadow-xs transition-colors ${
                      selectedMobilePlan === 'inicial'
                        ? 'bg-[#86efac] text-slate-800'
                        : selectedMobilePlan === 'comercial'
                        ? 'bg-[#ff7b72] text-white'
                        : 'bg-[#a855f7] text-white'
                    }`}
                  >
                    {selectedMobilePlan === 'inicial'
                      ? 'PLAN INICIAL'
                      : selectedMobilePlan === 'comercial'
                      ? 'PLAN COMERCIAL'
                      : 'PLAN PREMIUM'}
                  </div>

                  {/* Billing Cycle Radio Bar with Horizontal Divider */}
                  <div className="relative my-3">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-slate-200"></div>
                    </div>
                    <div className="relative flex justify-center">
                      <RadioGroup
                        value={planBillingCycle}
                        onValueChange={(v) => setPlanBillingCycle(v as 'mensual' | 'trimestral' | 'anual')}
                        aria-label="Ciclo de facturación"
                        className="bg-white px-2 flex items-center gap-3.5 sm:gap-4 text-xs font-bold text-slate-700"
                      >
                        <Label
                          htmlFor="mobile-billing-mensual"
                          className="flex items-center gap-1.5 cursor-pointer hover:text-slate-900 font-bold"
                        >
                          <RadioGroupItem
                            id="mobile-billing-mensual"
                            value="mensual"
                            className="border-[#1b4d3e] text-[#1b4d3e] data-[state=checked]:border-[#1b4d3e]"
                          />
                          <span className="text-xs text-slate-600">MENSUAL</span>
                        </Label>

                        <Label
                          htmlFor="mobile-billing-trimestral"
                          className="relative flex items-center gap-1.5 cursor-pointer hover:text-slate-900 font-bold"
                        >
                          <span className="absolute -top-3.5 right-0 bg-[#86efac] text-[#064e3b] text-xs font-bold px-1.5 py-0.2 rounded-full shadow-xs">
                            -15%
                          </span>
                          <RadioGroupItem
                            id="mobile-billing-trimestral"
                            value="trimestral"
                            className="border-[#1b4d3e] text-[#1b4d3e] data-[state=checked]:border-[#1b4d3e]"
                          />
                          <span className="text-xs text-slate-700 font-bold">TRIMESTRAL</span>
                        </Label>

                        <Label
                          htmlFor="mobile-billing-anual"
                          className="relative flex items-center gap-1.5 cursor-pointer hover:text-slate-900 font-bold"
                        >
                          <span className="absolute -top-3.5 right-0 bg-[#86efac] text-[#064e3b] text-xs font-bold px-1.5 py-0.2 rounded-full shadow-xs">
                            -25%
                          </span>
                          <RadioGroupItem
                            id="mobile-billing-anual"
                            value="anual"
                            className="border-[#1b4d3e] text-[#1b4d3e] data-[state=checked]:border-[#1b4d3e]"
                          />
                          <span className="text-xs text-slate-600">ANUAL</span>
                        </Label>
                      </RadioGroup>
                    </div>
                  </div>

                  {/* Active Plan Pricing & Details Card */}
                  <div className="text-center pt-2 pb-1 space-y-3">
                    <div>
                      <div className="flex items-baseline justify-center gap-1">
                        <span className="text-3xl font-bold text-[#1b4d3e] tracking-tight">
                          S/ {formatPriceNumber(plansConfig[selectedMobilePlan].pricing[planBillingCycle].monthlyRatePEN)}
                        </span>
                        <span className="text-xs text-slate-500 font-medium ml-1">/Mes</span>
                      </div>
                      <div className="text-xs text-slate-600 mt-1">
                        Total a pagar S/ {formatPriceNumber(plansConfig[selectedMobilePlan].pricing[planBillingCycle].totalPricePEN)} PEN
                      </div>
                    </div>

                    {/* Pagar Button */}
                    <div className="pt-2">
                      <Button
                        type="button"
                        onClick={() => handleStartCheckout(selectedMobilePlan)}
                        className="w-full py-2.5 h-auto bg-[#1b4d3e] hover:bg-[#153e32] text-white font-bold text-base rounded-md shadow-xs"
                      >
                        Pagar
                      </Button>
                    </div>

                    {/* Ver funcionalidades Accordion */}
                    <Collapsible open={showMobileFeatures} onOpenChange={setShowMobileFeatures} className="pt-1">
                      <CollapsibleTrigger asChild>
                        <Button
                          type="button"
                          variant="secondary"
                          className="w-full py-2 px-3 h-auto bg-slate-100 hover:bg-slate-200/80 rounded-md text-xs font-semibold text-slate-700 flex items-center justify-between"
                        >
                          <span>Ver beneficios y servicios</span>
                          <IoChevronDownOutline className={`w-3.5 h-3.5 text-slate-600 transition-transform ${showMobileFeatures ? 'rotate-180' : ''}`} />
                        </Button>
                      </CollapsibleTrigger>

                      <CollapsibleContent className="mt-2 text-left bg-slate-50 border border-slate-200/80 rounded-md p-3 text-xs space-y-2 animate-fade-in">
                        {getPlanBenefitsList(plansConfig[selectedMobilePlan]).map((feat, idx) => (
                          <div key={idx} className="flex items-start gap-2 text-slate-700">
                            <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            <span className={idx === 0 ? 'font-bold text-slate-900' : ''}>{feat}</span>
                          </div>
                        ))}
                      </CollapsibleContent>
                    </Collapsible>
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
                  <div className="grid grid-cols-3 gap-2.5 sm:gap-3 px-4 sm:px-5 pt-3.5 sm:pt-4">
                    <div className="bg-[#86efac] text-slate-800 font-bold text-xs py-1.5 rounded-md tracking-wider uppercase text-center shadow-xs">
                      PLAN INICIAL
                    </div>
                    <div className="bg-[#ff7b72] text-white font-bold text-xs py-1.5 rounded-md tracking-wider uppercase text-center shadow-xs">
                      PLAN COMERCIAL
                    </div>
                    <div className="bg-[#a855f7] text-white font-bold text-xs py-1.5 rounded-md tracking-wider uppercase text-center shadow-xs">
                      PLAN PREMIUM
                    </div>
                  </div>

                  {/* Billing Cycle Radio Bar with Horizontal Divider */}
                  <div className="relative my-3 px-4 sm:px-5">
                    <div className="absolute inset-0 flex items-center px-4 sm:px-5">
                      <div className="w-full border-t border-slate-200"></div>
                    </div>
                    <div className="relative flex justify-center">
                      <RadioGroup
                        value={planBillingCycle}
                        onValueChange={(v) => setPlanBillingCycle(v as 'mensual' | 'trimestral' | 'anual')}
                        aria-label="Ciclo de facturación"
                        className="bg-white px-3 sm:px-5 flex items-center gap-4 sm:gap-6"
                      >
                        <Label
                          htmlFor="desktop-billing-mensual"
                          className="flex items-center gap-1.5 cursor-pointer text-xs font-bold text-slate-700 hover:text-slate-900"
                        >
                          <RadioGroupItem
                            id="desktop-billing-mensual"
                            value="mensual"
                            className="border-[#1b4d3e] text-[#1b4d3e] data-[state=checked]:border-[#1b4d3e]"
                          />
                          <span>MENSUAL</span>
                        </Label>

                        <Label
                          htmlFor="desktop-billing-trimestral"
                          className="relative flex items-center gap-1.5 cursor-pointer text-xs font-bold text-slate-700 hover:text-slate-900"
                        >
                          <span className="absolute -top-3.5 right-0 bg-[#86efac] text-[#0f3b2e] text-xs font-bold px-1.5 py-0.2 rounded-full shadow-xs">
                            -15%
                          </span>
                          <RadioGroupItem
                            id="desktop-billing-trimestral"
                            value="trimestral"
                            className="border-[#1b4d3e] text-[#1b4d3e] data-[state=checked]:border-[#1b4d3e]"
                          />
                          <span>TRIMESTRAL</span>
                        </Label>

                        <Label
                          htmlFor="desktop-billing-anual"
                          className="relative flex items-center gap-1.5 cursor-pointer text-xs font-bold text-slate-700 hover:text-slate-900"
                        >
                          <span className="absolute -top-3.5 right-0 bg-[#86efac] text-[#0f3b2e] text-xs font-bold px-1.5 py-0.2 rounded-full shadow-xs">
                            -25%
                          </span>
                          <RadioGroupItem
                            id="desktop-billing-anual"
                            value="anual"
                            className="border-[#1b4d3e] text-[#1b4d3e] data-[state=checked]:border-[#1b4d3e]"
                          />
                          <span>ANUAL</span>
                        </Label>
                      </RadioGroup>
                    </div>
                  </div>

                  {/* 3 Pricing Columns */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 px-4 sm:px-5 pb-4">
                    {/* Plan Inicial */}
                    <div className="flex flex-col justify-between p-3 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-white hover:border-emerald-200 transition-all">
                      <div>
                        <div className="mb-1">
                          <span className="text-2xl sm:text-3xl font-bold text-[#1b4d3e] tracking-tight">
                            S/ {formatPriceNumber(plansConfig.inicial.pricing[planBillingCycle].monthlyRatePEN)}
                          </span>
                          <span className="text-xs sm:text-sm text-slate-500 font-medium ml-1">/Mes</span>
                        </div>
                        <div className="text-xs text-slate-600 mb-3">
                          Total a pagar S/ {formatPriceNumber(plansConfig.inicial.pricing[planBillingCycle].totalPricePEN)} PEN
                        </div>
                        <div className="space-y-1.5 text-xs text-slate-700 mb-3.5 border-t border-slate-100 pt-2.5 grow">
                          {getPlanBenefitsList(plansConfig.inicial).map((feat, idx) => (
                            <div key={idx} className="flex items-start gap-2">
                              <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                              <span className={idx === 0 ? 'font-bold text-slate-900' : ''}>{feat}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <Button
                        type="button"
                        onClick={() => handleStartCheckout('inicial')}
                        className="w-full py-2 h-auto bg-[#1b4d3e] hover:bg-[#153e32] text-white font-bold text-sm rounded-md shadow-xs"
                      >
                        Pagar
                      </Button>
                    </div>

                    {/* Plan Comercial */}
                    <div className="flex flex-col justify-between p-3 rounded-xl border border-rose-100 bg-rose-50/20 hover:bg-white hover:border-rose-300 transition-all">
                      <div>
                        <div className="mb-1">
                          <span className="text-2xl sm:text-3xl font-bold text-[#1b4d3e] tracking-tight">
                            S/ {formatPriceNumber(plansConfig.comercial.pricing[planBillingCycle].monthlyRatePEN)}
                          </span>
                          <span className="text-xs sm:text-sm text-slate-500 font-medium ml-1">/Mes</span>
                        </div>
                        <div className="text-xs text-slate-600 mb-3">
                          Total a pagar S/ {formatPriceNumber(plansConfig.comercial.pricing[planBillingCycle].totalPricePEN)} PEN
                        </div>
                        <div className="space-y-1.5 text-xs text-slate-700 mb-3.5 border-t border-slate-100 pt-2.5 grow">
                          {getPlanBenefitsList(plansConfig.comercial).map((feat, idx) => (
                            <div key={idx} className="flex items-start gap-2">
                              <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                              <span className={idx === 0 ? 'font-bold text-slate-900' : ''}>{feat}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <Button
                        type="button"
                        onClick={() => handleStartCheckout('comercial')}
                        className="w-full py-2 h-auto bg-[#1b4d3e] hover:bg-[#153e32] text-white font-bold text-sm rounded-md shadow-xs"
                      >
                        Pagar
                      </Button>
                    </div>

                    {/* Plan Premium */}
                    <div className="flex flex-col justify-between p-3 rounded-xl border border-purple-100 bg-purple-50/20 hover:bg-white hover:border-purple-300 transition-all">
                      <div>
                        <div className="mb-1">
                          <span className="text-2xl sm:text-3xl font-bold text-[#1b4d3e] tracking-tight">
                            S/ {formatPriceNumber(plansConfig.premium.pricing[planBillingCycle].monthlyRatePEN)}
                          </span>
                          <span className="text-xs sm:text-sm text-slate-500 font-medium ml-1">/Mes</span>
                        </div>
                        <div className="text-xs text-slate-600 mb-3">
                          Total a pagar S/ {formatPriceNumber(plansConfig.premium.pricing[planBillingCycle].totalPricePEN)} PEN
                        </div>
                        <div className="space-y-1.5 text-xs text-slate-700 mb-3.5 border-t border-slate-100 pt-2.5 grow">
                          {getPlanBenefitsList(plansConfig.premium).map((feat, idx) => (
                            <div key={idx} className="flex items-start gap-2">
                              <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                              <span className={idx === 0 ? 'font-bold text-slate-900' : ''}>{feat}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <Button
                        type="button"
                        onClick={() => handleStartCheckout('premium')}
                        className="w-full py-2 h-auto bg-[#1b4d3e] hover:bg-[#153e32] text-white font-bold text-sm rounded-md shadow-xs"
                      >
                        Pagar
                      </Button>
                    </div>
                  </div>

                  {/* Desktop Footer Disclaimer */}
                  <div className="border-t border-slate-200 px-5 py-2.5 bg-slate-50/50">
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
                <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between shrink-0 bg-white">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setCheckoutPlan(null);
                      setReceiptError('');
                    }}
                    className="h-auto px-2 py-1 text-xs font-bold text-slate-600 hover:text-slate-900"
                  >
                    <IoArrowBackOutline className="w-4 h-4" />
                    <span>Volver a los planes</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => {
                      setShowPlanModal(false);
                      setCheckoutPlan(null);
                      setPaymentSuccess(false);
                      setReceiptError('');
                    }}
                    className="text-slate-400 hover:text-slate-700"
                    title="Cerrar"
                    aria-label="Cerrar"
                  >
                    <IoCloseOutline className="w-5 h-5" />
                  </Button>
                </div>

                {/* Body scrollable */}
                <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3">

                  {/* Resumen del Pedido Card (selected elements removed) */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className={`px-2 py-0.5 text-xs font-bold rounded ${checkoutPlan.badgeBg} ${checkoutPlan.badgeText}`}>
                        {checkoutPlan.name}
                      </span>
                      <span className="text-xs font-bold text-slate-800 uppercase">
                        Facturación {checkoutPlan.billingCycle}
                      </span>
                    </div>

                    <div className="space-y-1.5 text-xs border-t border-slate-200 pt-2">
                      <div className="flex justify-between text-slate-600">
                        <span>Precio regular ({checkoutPlan.billingCycle}):</span>
                        <span>S/ {formatPriceNumber(checkoutPlan.originalPrice)} PEN</span>
                      </div>
                      {checkoutPlan.discountPercent > 0 && (
                        <div className="flex justify-between text-emerald-700 font-semibold">
                          <span>Descuento aplicado ({checkoutPlan.discountPercent}%):</span>
                          <span>- S/ {formatPriceNumber(checkoutPlan.originalPrice - checkoutPlan.totalPrice)} PEN</span>
                        </div>
                      )}
                      <div className="flex justify-between text-slate-600">
                        <span>Tarifa mensual equivalente:</span>
                        <span className="font-medium">S/ {formatPriceNumber(checkoutPlan.monthlyRate)} PEN / mes</span>
                      </div>
                      <div className="flex justify-between items-baseline pt-2 border-t border-slate-200 text-slate-900 font-bold">
                        <span className="text-sm">Total a pagar hoy:</span>
                        <span className="text-xl text-[#1b4d3e]">
                          S/ {formatPriceNumber(checkoutPlan.totalPrice)} PEN
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Payment methods: Mercado Pago Suscripciones / Saldo LIDINI */}
                  <div className="space-y-2.5">
                    <Label className="block text-xs font-bold text-slate-800">
                      Método de pago
                    </Label>

                    {mpSubscriptionsEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMethod('mercadopago');
                          setReceiptError('');
                        }}
                        className={`w-full text-left p-3 rounded-xl border transition-colors ${
                          paymentMethod === 'mercadopago'
                            ? 'border-[#1b4d3e] bg-emerald-50/40'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-sky-50 border border-sky-200 flex items-center justify-center shrink-0">
                              <IoCardOutline className="w-4 h-4 text-sky-700" />
                            </div>
                            <div>
                              <p className="text-xs font-bold text-slate-900">
                                Mercado Pago · Suscripción automática
                              </p>
                              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                                Cobro recurrente en Soles (PEN) con renovación {checkoutPlan.billingCycle} y activación inmediata al aprobarse.
                              </p>
                            </div>
                          </div>
                          <span
                            className={`w-4 h-4 rounded-full border-2 shrink-0 mt-0.5 flex items-center justify-center ${
                              paymentMethod === 'mercadopago'
                                ? 'border-[#1b4d3e] bg-[#1b4d3e]'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {paymentMethod === 'mercadopago' && (
                              <span className="w-1.5 h-1.5 rounded-full bg-white" />
                            )}
                          </span>
                        </div>
                      </button>
                    )}

                    <div
                      onClick={() => {
                        setPaymentMethod('saldo');
                        setReceiptError('');
                      }}
                      className={`p-3 rounded-xl border transition-colors cursor-pointer space-y-2 ${
                        paymentMethod === 'saldo'
                          ? 'border-[#1b4d3e] bg-emerald-50/40'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                          <IoWalletOutline className="w-4 h-4 text-emerald-700" />
                          Saldo LIDINI
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-emerald-200 tabular-nums">
                            S/ {formatPriceNumber(userBalance)}
                          </span>
                          <span
                            className={`w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center ${
                              paymentMethod === 'saldo'
                                ? 'border-[#1b4d3e] bg-[#1b4d3e]'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {paymentMethod === 'saldo' && (
                              <span className="w-1.5 h-1.5 rounded-full bg-white" />
                            )}
                          </span>
                        </div>
                      </div>

                      {paymentMethod === 'saldo' &&
                        (userBalance >= checkoutPlan.totalPrice ? (
                          <Alert className="p-2.5 bg-white border-emerald-200 text-xs text-emerald-900">
                            <IoCheckmarkCircle className="w-4 h-4 text-emerald-600" />
                            <AlertDescription className="text-xs text-emerald-900 font-medium">
                              Saldo suficiente disponible para activación inmediata.
                            </AlertDescription>
                          </Alert>
                        ) : (
                          <Alert className="p-3 bg-amber-50 border-amber-200 text-xs text-amber-900">
                            <AlertDescription className="col-span-full text-xs text-amber-900 space-y-2 w-full">
                              <p className="font-bold text-amber-950">
                                Saldo insuficiente para esta compra
                              </p>
                              <p className="text-xs text-amber-800 leading-relaxed">
                                Te faltan <strong className="tabular-nums">S/ {formatPriceNumber(checkoutPlan.totalPrice - userBalance)} PEN</strong>. Puedes recargar saldo en tu cuenta para activar este plan.
                              </p>
                              {onOpenBalanceModal && (
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    onOpenBalanceModal();
                                  }}
                                  className="h-auto px-3 py-1.5 bg-[#1b4d3e] hover:bg-[#153e32] text-white text-xs font-bold rounded-lg shadow-xs"
                                >
                                  <IoWalletOutline className="w-3.5 h-3.5" />
                                  <span>Recargar mi saldo ahora</span>
                                </Button>
                              )}
                            </AlertDescription>
                          </Alert>
                        ))}
                    </div>

                    {receiptError && (
                      <Alert variant="destructive" className="p-3 bg-rose-50 border-rose-200 rounded-xl text-rose-800">
                        <IoCloseOutline className="w-4 h-4 text-rose-600" />
                        <AlertDescription className="text-xs text-rose-800 font-medium leading-relaxed">
                          {receiptError}
                        </AlertDescription>
                      </Alert>
                    )}
                  </div>
                </div>

                {/* Footer action button */}
                <div className="px-4 py-3 border-t border-slate-200 bg-white shrink-0">
                  {paymentMethod === 'mercadopago' && mpSubscriptionsEnabled ? (
                    <Button
                      type="button"
                      onClick={() => handleConfirmPayment({ preventDefault: () => {} } as any)}
                      disabled={isProcessingPayment}
                      className="w-full py-2.5 h-auto bg-[#1b4d3e] hover:bg-[#153e32] text-white font-bold text-sm rounded-xl shadow-md"
                    >
                      {isProcessingPayment ? (
                        <>
                          <Spinner />
                          <span>Conectando con Mercado Pago...</span>
                        </>
                      ) : (
                        <>
                          <span>Continuar en Mercado Pago</span>
                          <IoOpenOutline className="w-4 h-4" />
                        </>
                      )}
                    </Button>
                  ) : userBalance >= checkoutPlan.totalPrice ? (
                    <Button
                      type="button"
                      onClick={() => handleConfirmPayment({ preventDefault: () => {} } as any)}
                      disabled={isProcessingPayment}
                      className="w-full py-2.5 h-auto bg-[#1b4d3e] hover:bg-[#153e32] text-white font-bold text-sm rounded-xl shadow-md"
                    >
                      {isProcessingPayment ? (
                        <>
                          <Spinner />
                          <span>Debitando saldo y activando plan...</span>
                        </>
                      ) : (
                        <>
                          <IoWalletOutline className="w-4 h-4" />
                          <span>Activar Plan</span>
                        </>
                      )}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      onClick={() => {
                        if (onOpenBalanceModal) onOpenBalanceModal();
                      }}
                      className="w-full py-2.5 h-auto bg-[#1b4d3e] hover:bg-[#153e32] text-white font-bold text-sm rounded-xl shadow-md"
                    >
                      <IoWalletOutline className="w-4 h-4" />
                      <span>Recargar Saldo para Activar</span>
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              /* VIEW 3: PAYMENT CONFIRMED / SUCCESS SCREEN */
              <div className="relative px-4 py-5 text-center max-w-md mx-auto space-y-2.5">
                <Confetti
                  fire={paymentSuccess}
                  className="z-30"
                  colors={['#164e43', '#10b981', '#86efac', '#f59e0b', '#a855f7']}
                />
                <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-inner">
                  <IoCheckmarkCircle className="w-8 h-8" />
                </div>

                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    ¡Pago realizado con éxito!
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Tu suscripción a <strong className="font-bold text-slate-900">{checkoutPlan?.name}</strong> ya se encuentra activa.
                  </p>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-1.5 text-left">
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
                      {paymentMethod === 'mercadopago' ? 'Mercado Pago Suscripciones' : 'Saldo LIDINI'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Importe pagado:</span>
                    <span className="font-bold text-[#1b4d3e] tabular-nums">
                      S/ {formatPriceNumber(checkoutPlan?.totalPrice || 0)} PEN
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Estado:</span>
                    <span className="font-bold text-emerald-700">Completado y Activo</span>
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={handleFinishUpgrade}
                  className="w-full h-11 font-bold text-sm rounded-lg shadow-md"
                >
                  Continuar a mi panel
                </Button>
              </div>
            )}
        </SheetContent>
      </Sheet>

      {/* Feedback Modal */}
      <Dialog open={showFeedbackModal} onOpenChange={setShowFeedbackModal}>
        <DialogContent className="sm:max-w-lg p-4 sm:p-5 gap-3">
          <DialogHeader className="text-left space-y-1 pr-8">
            <DialogTitle className="text-base font-bold text-slate-900">Feedback</DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              Comparte tus ideas para mejorar nuestra plataforma
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSendFeedback} className="space-y-3">
            <Textarea
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              placeholder="Escribe tu comentario o sugerencia aquí..."
              rows={4}
              className="md:text-xs border-slate-300 focus-visible:border-[#1b4d3e] resize-y"
              required
            />

            <DialogFooter className="flex-row justify-start sm:justify-start gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowFeedbackModal(false)}
                className="text-xs font-semibold"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={feedbackSent}
                className="text-xs font-semibold gap-1.5"
              >
                {feedbackSent ? (
                  <>
                    <IoCheckmarkOutline className="w-3.5 h-3.5" />
                    <span>¡Enviado!</span>
                  </>
                ) : (
                  <span>Enviar</span>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal de confirmación para eliminar pedido */}
      <AlertDialog
        open={Boolean(orderToDelete)}
        onOpenChange={(next) => {
          if (!next) setOrderToDelete(null);
        }}
      >
        <AlertDialogContent className="max-w-md p-4 sm:p-5 gap-3">
          <AlertDialogHeader className="space-y-2">
            <AlertDialogTitle className="text-lg font-bold text-slate-900 tracking-tight">
              ¿Eliminar este pedido?
            </AlertDialogTitle>
            {orderToDelete && (
              <div className="space-y-1">
                <p className="text-base font-bold text-slate-900">
                  Pedido #{getOrderDisplayNumber(orderToDelete)}
                </p>
                <p className="text-sm text-slate-500 font-normal">
                  {formatOrderDate(orderToDelete.dateStr || orderToDelete.createdAt)} · S/ {formatPriceNumber(orderToDelete.amount || 0)} {orderToDelete.currency || 'PEN'}
                </p>
              </div>
            )}
            <AlertDialogDescription className="text-sm text-slate-600 leading-relaxed">
              El pedido se va a borrar de tu historial y no vas a poder recuperarlo.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <AlertDialogFooter className="gap-2 pt-1.5">
            <AlertDialogCancel className="rounded-xl text-sm font-semibold">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!orderToDelete) return;
                const idToDelete = orderToDelete.id;
                setOrderToDelete(null);
                handleDeleteOrder(idToDelete);
              }}
              className="rounded-xl bg-[#e03131] hover:bg-[#c92a2a] text-white text-sm font-semibold"
            >
              Sí, eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {subTab !== 'pedidos' && (
        <SubTabsNav<InicioSubTab>
          className="mb-2"
          tabs={[
            { id: 'general', label: 'General' },
            {
              id: 'pedidos',
              label: 'Pedidos',
              badge:
                pendingCount > 0 ? (
                  <Badge variant="warning" size="xs" className="rounded-full leading-none tabular-nums">
                    {pendingCount}
                  </Badge>
                ) : undefined,
            },
          ]}
          activeTab={subTab}
          onChange={(t) => setSubTab(t)}
        />
      )}

      {/* =========================================
          SUBTAB 1: GENERAL (Reporte, Productos más vendidos, Tu plan, Feedback, Reportes)
          ========================================= */}
      {subTab === 'general' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3 items-start">
          {/* Left Column: Reporte + Productos más vendidos */}
          <div className="lg:col-span-7 space-y-2.5">
            {/* Reporte Card */}
            <Card className="bg-white border-slate-200/85 rounded-2xl py-2.5 px-3 sm:py-3 sm:px-4 shadow-none gap-0">
              <div className="flex items-center justify-between gap-2.5 mb-2">
                <h2 className="text-base md:text-[1rem] font-bold text-slate-900">
                  Reporte
                </h2>

                <Select value={reportPeriod} onValueChange={setReportPeriod}>
                  <SelectTrigger
                    aria-label="Período de reporte"
                    className="w-auto h-11 md:h-7 rounded-lg bg-slate-50 border-slate-200 px-3 md:px-2.5 text-sm md:text-xs font-medium text-slate-700 shadow-none gap-1.5"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end">
                    <SelectItem value="Últimos 7 días">Últimos 7 días</SelectItem>
                    <SelectItem value="Hoy">Hoy</SelectItem>
                    <SelectItem value="Ayer">Ayer</SelectItem>
                    <SelectItem value="Últimos 30 días">Últimos 30 días</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3 pt-1 border-t border-slate-100">
                <KPI className="border-t-0 pt-1.5 sm:pr-3 sm:border-r sm:border-slate-100">
                  <KPITitle className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <span>Visitas</span>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-label="Información sobre visitas"
                          className="relative text-slate-400 hover:text-slate-600 cursor-help inline-flex after:content-[''] after:absolute after:-inset-3 md:after:hidden"
                        >
                          <IoHelpCircleOutline className="w-3.5 h-3.5" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="max-w-56 text-xs">
                        Total de visitas recibidas en tu catálogo durante el período seleccionado
                      </TooltipContent>
                    </Tooltip>
                  </KPITitle>
                  <KPIValue
                    animated
                    value={periodVisitsCount}
                    className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900"
                  />
                  <span className={`mt-0.5 text-xs md:text-[0.71875rem] tabular-nums ${homeVisitsDelta.tone}`}>
                    {homeVisitsDelta.label} vs período anterior
                  </span>
                </KPI>

                <KPI className="border-t border-slate-100 sm:border-t-0 pt-1.5 sm:pr-3 sm:border-r sm:border-slate-100">
                  <KPITitle className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <span>Cantidad de ventas</span>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-label="Información sobre cantidad de ventas"
                          className="relative text-slate-400 hover:text-slate-600 cursor-help inline-flex after:content-[''] after:absolute after:-inset-3 md:after:hidden"
                        >
                          <IoHelpCircleOutline className="w-3.5 h-3.5" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="max-w-56 text-xs">
                        Pedidos válidos registrados en tu tienda durante el período seleccionado
                      </TooltipContent>
                    </Tooltip>
                  </KPITitle>
                  <KPIValue
                    animated
                    value={reportSalesCount}
                    className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900"
                  />
                  <span className={`mt-0.5 text-xs md:text-[0.71875rem] tabular-nums ${homeSalesDelta.tone}`}>
                    {homeSalesDelta.label} vs período anterior
                  </span>
                </KPI>

                <KPI className="border-t border-slate-100 sm:border-t-0 pt-1.5">
                  <KPITitle className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <span>Ticket promedio</span>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-label="Información sobre ticket promedio"
                          className="relative text-slate-400 hover:text-slate-600 cursor-help inline-flex after:content-[''] after:absolute after:-inset-3 md:after:hidden"
                        >
                          <IoHelpCircleOutline className="w-3.5 h-3.5" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="max-w-56 text-xs">
                        Monto promedio por pedido válido en el período seleccionado
                      </TooltipContent>
                    </Tooltip>
                  </KPITitle>
                  <KPIValue
                    animated
                    value={reportAvgTicketNum}
                    format={(v) => `S/ ${formatPriceNumber(v)}`}
                    className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900"
                  />
                  <span className={`mt-0.5 text-xs md:text-[0.71875rem] tabular-nums ${homeAvgDelta.tone}`}>
                    {homeAvgDelta.label} vs período anterior
                  </span>
                </KPI>
              </div>
            </Card>

            {/* Productos más vendidos Card */}
            <Card className="bg-white border-slate-200/85 rounded-2xl py-2.5 px-3 sm:py-3 sm:px-4 shadow-none gap-0">
              <div className="flex items-center justify-between gap-2.5 mb-2">
                <h2 className="text-base font-bold text-slate-900">
                  Productos más vendidos
                </h2>

                <Select value={reportPeriod} onValueChange={setReportPeriod}>
                  <SelectTrigger
                    aria-label="Período de productos más vendidos"
                    className="w-auto h-11 md:h-7 rounded-lg bg-slate-50 border-slate-200 px-3 md:px-2.5 text-sm md:text-xs font-medium text-slate-700 shadow-none gap-1.5"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end">
                    <SelectItem value="Últimos 7 días">Últimos 7 días</SelectItem>
                    <SelectItem value="Hoy">Hoy</SelectItem>
                    <SelectItem value="Ayer">Ayer</SelectItem>
                    <SelectItem value="Últimos 30 días">Últimos 30 días</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {topSoldProducts.length > 0 ? (
                <div className="space-y-2.5">
                  <BreakdownBar
                    segments={topSoldProducts.slice(0, 5).map((item, idx) => ({
                      label: item.name,
                      value: item.count,
                      color: ['#164e43', '#10b981', '#0f766e', '#64748b', '#94a3b8'][idx % 5],
                    }))}
                  />
                  <div className="divide-y divide-slate-100">
                    {topSoldProducts.slice(0, 5).map((item, idx) => (
                      <div
                        key={item.name}
                        className="flex items-center justify-between gap-3 py-1.5 text-xs sm:text-[0.8125rem]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor: ['#164e43', '#10b981', '#0f766e', '#64748b', '#94a3b8'][idx % 5],
                            }}
                          />
                          <span className="font-semibold text-slate-900 truncate">
                            {item.name}
                          </span>
                        </div>
                        <Details className="text-slate-600 shrink-0 tabular-nums">
                          <span className="font-semibold text-slate-900">
                            {item.count} {item.count === 1 ? 'venta' : 'ventas'}
                          </span>
                          <span>S/ {formatPriceNumber(item.total)}</span>
                        </Details>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Aún no tienes ventas registradas en este período.
                </p>
              )}
            </Card>
          </div>

          {/* Right Column: Tu plan + Feedback + Reportes Promo */}
          <div className="lg:col-span-5 space-y-2.5">
            {/* Tu plan Card */}
            {perms.canAccessPlans && (
              <Card className="bg-white border-slate-200/90 rounded-2xl py-2.5 px-3 sm:py-3 sm:px-4 shadow-none gap-0">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <span className="text-base md:text-[0.9375rem] font-bold text-slate-900">
                      Tu plan:
                    </span>
                    <HoverCard openDelay={150}>
                      <HoverCardTrigger asChild>
                        <span
                          className={`px-2.5 py-1 rounded-md text-xs md:text-[0.6875rem] font-bold uppercase tracking-wider cursor-default ${planBadgeClasses}`}
                        >
                          {currentPlan}
                        </span>
                      </HoverCardTrigger>
                      <HoverCardContent align="start" className="w-64 p-3.5 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`px-2 py-0.5 rounded-md text-xs md:text-[0.6875rem] font-bold uppercase tracking-wider ${planBadgeClasses}`}>
                            {currentPlan}
                          </span>
                          <Badge
                            variant={planIsActive ? 'success' : 'secondary'}
                            appearance="light"
                            size="xs"
                          >
                            {planIsActive ? 'Activo' : 'Inactivo'}
                          </Badge>
                        </div>
                        <p className="text-slate-600">
                          Límite del catálogo: <strong className="text-slate-900">{planMaxProducts}</strong> productos
                        </p>
                        <p className="text-slate-500">
                          {currentPlan === 'PLAN GRATUITO'
                            ? 'Plan permanente sin costo mensual.'
                            : planExpiryDate
                              ? `Próximo vencimiento: ${planExpiryDate}`
                              : 'Suscripción activa en tu tienda.'}
                        </p>
                      </HoverCardContent>
                    </HoverCard>
                  </div>

                  {perms.canManageBilling && (
                    <Button
                      asChild
                      size="xs"
                      className="rounded-full px-4 h-11 md:h-7 text-sm md:text-xs font-bold shrink-0"
                    >
                      <a
                        href={pathFromState({ tab: 'planes' })}
                        onClick={(e) => {
                          if (!isPlainLeftClick(e)) return;
                          e.preventDefault();
                          onNavigateToTab('planes');
                        }}
                      >
                        {currentPlan === 'PLAN GRATUITO' ? 'Mejorar' : 'Cambiar'}
                      </a>
                    </Button>
                  )}
                </div>

                <div className="mt-2 text-xs sm:text-[0.8125rem] text-slate-700">
                  Cantidad máxima de productos:{' '}
                  <strong className="font-bold text-slate-900">{planMaxProducts}</strong>
                </div>

                <div className="border-t border-slate-100 my-2" />

                {currentPlan === 'PLAN GRATUITO' ? (
                  <p className="hidden md:block text-xs text-slate-500 leading-normal">
                    Plan gratuito permanente. Los productos que superen este límite quedarán archivados.
                  </p>
                ) : (
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      {planIsActive ? 'Suscripción activa' : 'Plan inactivo'}
                      {planExpiryDate ? ` · Vence: ${planExpiryDate}` : ''}
                    </span>
                    {perms.canManageBilling && (
                      <Button
                        type="button"
                        variant="link"
                        size="xs"
                        onClick={() => setShowCancelPlanModal(true)}
                        className="relative h-auto p-0 text-xs text-slate-400 hover:text-rose-600 font-medium shrink-0 after:content-[''] after:absolute after:-inset-2 md:after:hidden"
                      >
                        Dar de baja
                      </Button>
                    )}
                  </div>
                )}
              </Card>
            )}

            {/* Feedback Card */}
            <Card className="bg-white border-slate-200/90 rounded-2xl py-2.5 px-3 sm:py-3 sm:px-4 shadow-none gap-0">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base md:text-[0.9375rem] font-bold text-slate-900">
                  Feedback
                </h2>
                <Button
                  type="button"
                  size="xs"
                  onClick={() => setShowFeedbackModal(true)}
                  className="rounded-full px-4 md:px-3.5 h-11 md:h-7 text-sm md:text-xs font-bold shrink-0"
                >
                  Comentar
                </Button>
              </div>
            </Card>

            {/* Reportes Promo Card */}
            {perms.canAccessReports && (
              <Card className="bg-white border-slate-200/90 rounded-2xl py-2.5 px-3 sm:py-3 sm:px-4 shadow-none gap-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="success" size="xs" className="text-xs md:text-[0.65625rem] font-extrabold uppercase tracking-wide shrink-0">
                    NUEVO
                  </Badge>
                  <h2 className="text-sm font-bold text-slate-900">
                    Conocé la nueva sección de Reportes
                  </h2>
                </div>

                <p className="hidden md:block text-xs sm:text-[0.8125rem] text-slate-500 leading-normal mt-1">
                  Consultá las estadísticas de tu tienda en el tiempo que quieras con filtros de fecha y desglose de pedidos.
                </p>

                <a
                  href={pathFromState({ tab: 'reportes' })}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onNavigateToTab('reportes');
                  }}
                  className="mt-2 min-h-11 md:min-h-0 w-full flex items-center justify-between text-sm md:text-[0.8125rem] font-bold text-[#164e43] hover:text-[#10b981] transition-colors cursor-pointer"
                >
                  <span>Ver estadísticas</span>
                  <IoArrowForwardOutline className="w-4 h-4" />
                </a>
              </Card>
            )}
          </div>
        </div>
      )}

      {subTab === 'pedidos' && (
        <Suspense fallback={<OrdersSplitSkeleton />}>
          <PedidosModule
            settings={settings}
            products={products}
            orders={orders}
            ordersReady={ordersReady}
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
            routeOrderId={routeOrderId}
            routeOrderStage={routeOrderStage}
            routeOrderSection={routeOrderSection}
            onOrderRouteChange={onOrderRouteChange}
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
              if (!perms.canDeleteOrders) {
                notifyAction('Tu rol Usuario no puede eliminar pedidos.', 'error');
                return;
              }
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
            onOnlinePaymentGenerated={onOnlinePaymentGenerated}
          />
        </Suspense>
      )}

      {/* Modal: Confirmación Dar de baja de plan */}
      <AlertDialog
        open={showCancelPlanModal}
        onOpenChange={(next) => {
          if (!next && !isCancellingPlan) setShowCancelPlanModal(false);
        }}
      >
        <AlertDialogContent className="max-w-md p-4 sm:p-5 gap-3">
          <AlertDialogHeader className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
              <IoAlertCircleOutline className="w-6 h-6" />
            </div>
            <AlertDialogTitle className="text-lg font-bold text-slate-900">
              ¿Dar de baja tu plan actual?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600 leading-relaxed">
              Al dar de baja tu plan, tu comercio volverá de forma inmediata al{' '}
              <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs md:text-[0.6875rem] font-bold tracking-wider uppercase align-middle ${CANONICAL_PLAN_META.gratuito.badgeClass}`}>
                {freePlanName || CANONICAL_PLAN_META.gratuito.name}
              </span>{' '}
              con un límite máximo de <strong className="text-slate-900 font-semibold">{freePlanLimit !== null && freePlanLimit !== undefined ? `${freePlanLimit} productos` : 'productos ilimitados'}</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-2">
            <Alert className="p-2.5 bg-amber-50 border-amber-200 rounded-xl text-amber-900">
              <AlertDescription className="col-span-full text-xs text-amber-900 leading-relaxed">
                <strong>Saldo no Rembolsable:</strong>
              </AlertDescription>
            </Alert>
            {cancelPlanError && (
              <Alert variant="destructive" className="p-2.5 bg-rose-50 border-rose-200 rounded-xl text-rose-800">
                <AlertDescription className="col-span-full text-xs text-rose-800 font-medium">
                  {cancelPlanError}
                </AlertDescription>
              </Alert>
            )}
          </div>

          <AlertDialogFooter className="gap-2 pt-1.5 border-t border-slate-100">
            <AlertDialogCancel disabled={isCancellingPlan} className="text-xs font-semibold">
              Mantener mi plan
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleConfirmCancelPlan}
              disabled={isCancellingPlan}
              className="text-xs font-bold gap-2"
            >
              {isCancellingPlan ? (
                <>
                  <Spinner className="size-3.5" />
                  <span>Dando de baja...</span>
                </>
              ) : (
                <span>Sí, dar de baja</span>
              )}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
};