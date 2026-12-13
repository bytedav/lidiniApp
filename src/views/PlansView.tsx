import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BalanceTransaction,
  PLANS_CONFIG,
  PlanDefinition,
  Product,
  StoreSettings,
} from '../types';
import {
  atomicPayPlanWithBalance,
  cancelAndDowngradeToFreePlan,
  createMercadoPagoSubscriptionCheckout,
  fetchSubscriptionDetails,
  SubscriptionPaymentItem,
  syncMercadoPagoSubscription,
} from '../services/storeService';
import { usePublicPlansQuery, useSaasConfigQuery } from '../hooks/usePlatformQueries';
import { CANONICAL_PLAN_META, getCanonicalPlanMeta } from '../utils/planMeta';
import { formatPriceNumber } from '../utils/formatMoney';
import { notifyAction } from '../components/ActionToast';
import { Confetti } from '../components/motion/confetti';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../components/ui/collapsible';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '../components/ui/tooltip';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Label } from '../components/ui/label';
import { Spinner } from '../components/ui/spinner';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '../components/ui/sheet';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '../components/ui/alert-dialog';
import {
  IoArrowBackOutline,
  IoArrowForwardOutline,
  IoCardOutline,
  IoCheckmarkCircle,
  IoCheckmarkOutline,
  IoChevronDownOutline,
  IoCloseOutline,
  IoHelpCircleOutline,
  IoInformationCircleOutline,
  IoOpenOutline,
  IoShieldCheckmarkOutline,
  IoSparklesOutline,
  IoWalletOutline,
} from '../components/Icons';
import { isPlainLeftClick, pathFromState } from '../routing/dashboardRoutes';
import { resolveStorePermissions } from '../utils/rolePermissions';

export interface PlansViewProps {
  settings: StoreSettings;
  subscription?: any;
  products: Product[];
  userBalance?: number;
  onAddTransaction?: (tx: BalanceTransaction, options?: { localOnly?: boolean }) => void;
  onDeductBalance?: (amount: number) => void;
  onOpenBalanceModal?: () => void;
  onUpdateSubscription?: (newSub: any) => void;
  onOpenHelp?: () => void;
  showComparison?: boolean;
  onShowComparisonChange?: (show: boolean) => void;
}

type PlanKey = 'inicial' | 'comercial' | 'premium';
type BillingCycle = 'mensual' | 'trimestral' | 'anual';
type CheckoutPaymentMethod = 'mercadopago' | 'saldo';

interface PlanFeatureItem {
  label: string;
  info: string;
}

function cycleLabel(cycle: string | undefined): string {
  if (cycle === 'anual') return 'Anual';
  if (cycle === 'trimestral') return 'Trimestral';
  return 'Mensual';
}

function cyclePeriodNote(cycle: BillingCycle): string {
  if (cycle === 'anual') return 'cada 12 meses';
  if (cycle === 'trimestral') return 'cada 3 meses';
  return 'cada mes';
}

function formatShortDate(raw: string | null | undefined): string {
  if (!raw) return 'Sin vencimiento';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleDateString('es-PE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function providerDisplayLabel(sub: any, isFree: boolean): { title: string; subtitle: string } {
  if (isFree) {
    return { title: 'Plan gratuito', subtitle: 'Sin cobros recurrentes' };
  }
  const provider = String(sub?.paymentProvider || 'balance').toLowerCase();
  if (provider === 'mercadopago') {
    return {
      title: 'Mercado Pago',
      subtitle: sub?.autoRenew ? 'Débito automático activo' : 'Suscripción vinculada',
    };
  }
  if (provider === 'admin') {
    return { title: 'Asignación directa', subtitle: 'Gestionado por plataforma' };
  }
  return { title: 'Saldo LIDINI', subtitle: 'Pago único del período' };
}

function paymentStatusLabel(status: string): { label: string; className: string } {
  const s = String(status || '').toLowerCase();
  if (s === 'approved') {
    return {
      label: 'Aprobado',
      className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (s === 'rejected') {
    return {
      label: 'Rechazado',
      className: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }
  if (s === 'cancelled' || s === 'refunded') {
    return {
      label: s === 'refunded' ? 'Reembolsado' : 'Cancelado',
      className: 'bg-slate-100 text-slate-600 border-slate-200',
    };
  }
  return {
    label: 'Pendiente',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  };
}

export const PlansView: React.FC<PlansViewProps> = ({
  settings,
  subscription,
  products,
  userBalance = 0,
  onAddTransaction,
  onDeductBalance,
  onOpenBalanceModal,
  onUpdateSubscription,
  onOpenHelp,
  showComparison: controlledShowComparison,
  onShowComparisonChange,
}) => {
  const perms = resolveStorePermissions(settings);
  const canManageBilling = perms.canManageBilling;

  const [billingCycle, setBillingCycle] = useState<BillingCycle>('trimestral');
  const [internalShowComparison, setInternalShowComparison] = useState<boolean>(
    Boolean(controlledShowComparison)
  );
  const showComparison =
    controlledShowComparison !== undefined ? controlledShowComparison : internalShowComparison;
  const setShowComparison = (next: boolean) => {
    setInternalShowComparison(next);
    onShowComparisonChange?.(next);
  };
  useEffect(() => {
    if (controlledShowComparison !== undefined) {
      setInternalShowComparison(controlledShowComparison);
    }
  }, [controlledShowComparison]);

  const [activeInfoKey, setActiveInfoKey] = useState<string | null>(null);
  const [showPaymentHistory, setShowPaymentHistory] = useState(false);

  const [subDetails, setSubDetails] = useState<{
    subscription: any;
    payments: SubscriptionPaymentItem[];
    mpSubscriptionsEnabled: boolean;
    mpEnvironment: 'production' | 'sandbox';
  } | null>(null);
  const [isSyncingMp, setIsSyncingMp] = useState(false);

  // Checkout drawer state
  const [checkoutPlan, setCheckoutPlan] = useState<{
    id: PlanKey;
    name: 'PLAN INICIAL' | 'PLAN COMERCIAL' | 'PLAN PREMIUM';
    monthlyRate: number;
    totalPrice: number;
    originalPrice: number;
    discountPercent: number;
    billingCycle: BillingCycle;
    maxProducts: string;
    productLimit?: number | null;
    badgeBg: string;
    badgeText: string;
  } | null>(null);
  const [checkoutMethod, setCheckoutMethod] = useState<CheckoutPaymentMethod>('mercadopago');
  const [checkoutError, setCheckoutError] = useState<string>('');
  const [isProcessingPayment, setIsProcessingPayment] = useState<boolean>(false);
  const [paymentSuccess, setPaymentSuccess] = useState<boolean>(false);
  const [paymentTxnId, setPaymentTxnId] = useState<string>('');
  const [paymentSuccessLabel, setPaymentSuccessLabel] = useState<string>('Saldo LIDINI');

  // Cancel plan modal state
  const [showCancelModal, setShowCancelModal] = useState<boolean>(false);
  const [isCancellingPlan, setIsCancellingPlan] = useState<boolean>(false);
  const [cancelPlanError, setCancelPlanError] = useState<string>('');

  const { data: publicPlansRows = [] } = usePublicPlansQuery(true);
  const { data: saasConfig } = useSaasConfigQuery(true);

  const mpSubscriptionsEnabled = Boolean(
    subDetails?.mpSubscriptionsEnabled ?? saasConfig?.mpSubscriptionsEnabled
  );
  const mpEnvironment =
    subDetails?.mpEnvironment || saasConfig?.mpEnvironment || 'production';

  const loadSubscriptionDetails = useCallback(async () => {
    if (!canManageBilling || !settings.username) return;
    const details = await fetchSubscriptionDetails(settings.username);
    if (details) {
      setSubDetails(details);
    }
  }, [canManageBilling, settings.username]);

  useEffect(() => {
    void loadSubscriptionDetails();
  }, [loadSubscriptionDetails]);

  // Automatic verification after returning from Mercado Pago Preapproval checkout
  const mpReturnHandledRef = useRef(false);
  useEffect(() => {
    if (mpReturnHandledRef.current || !canManageBilling || !settings.username) return;
    if (typeof window === 'undefined') return;

    const params = new URLSearchParams(window.location.search);
    const mpSubRef = params.get('mp_sub_ref')?.trim() || '';
    const preapprovalId = params.get('preapproval_id')?.trim() || '';
    if (!mpSubRef && !preapprovalId) return;

    mpReturnHandledRef.current = true;
    setIsSyncingMp(true);

    // Strip return parameters from URL immediately
    params.delete('mp_sub_ref');
    params.delete('preapproval_id');
    const qs = params.toString();
    const cleanUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
    window.history.replaceState({}, '', cleanUrl);

    void syncMercadoPagoSubscription({
      storeSlug: settings.username,
      ...(preapprovalId ? { preapprovalId } : {}),
      ...(mpSubRef ? { externalReference: mpSubRef } : {}),
    })
      .then((res) => {
        if (!res.success) {
          notifyAction(
            res.error || 'No se pudo verificar el estado de Mercado Pago aún.',
            'error'
          );
          return;
        }
        if (res.subscription) {
          onUpdateSubscription?.(res.subscription);
        }
        if (res.payments) {
          setSubDetails((prev) => ({
            subscription: res.subscription || prev?.subscription,
            payments: res.payments || prev?.payments || [],
            mpSubscriptionsEnabled: prev?.mpSubscriptionsEnabled ?? mpSubscriptionsEnabled,
            mpEnvironment: prev?.mpEnvironment ?? mpEnvironment,
          }));
        }
        if (res.action === 'activated') {
          notifyAction('Suscripción activada con Mercado Pago', 'success');
        } else if (res.mpStatus === 'pending') {
          notifyAction(
            'Tu suscripción está pendiente de autorización en Mercado Pago. Se activará al confirmarse.',
            'info'
          );
        } else {
          notifyAction(`Estado de suscripción: ${res.mpStatus || 'actualizado'}`, 'info');
        }
      })
      .finally(() => {
        setIsSyncingMp(false);
      });
  }, [
    canManageBilling,
    mpEnvironment,
    mpSubscriptionsEnabled,
    onUpdateSubscription,
    settings.username,
  ]);

  const { plansConfig, freePlanLimit, freePlanName } = useMemo(() => {
    let resolvedFreeLimit: number | null = 25;
    const resolvedFreeName = CANONICAL_PLAN_META.gratuito.name;

    const nextConfig: Record<PlanKey, PlanDefinition> = {
      inicial: { ...PLANS_CONFIG.inicial },
      comercial: { ...PLANS_CONFIG.comercial },
      premium: { ...PLANS_CONFIG.premium },
    };

    publicPlansRows.forEach((p: any) => {
      const rawKey = String(p.planKey || '').toLowerCase();
      if (rawKey === 'gratuito') {
        resolvedFreeLimit = p.productLimit ?? null;
        return;
      }
      const key = rawKey as PlanKey;
      if (!nextConfig[key]) return;

      const monthlyRate =
        p.monthlyRatePEN !== undefined && p.monthlyRatePEN !== null
          ? Number(p.monthlyRatePEN)
          : nextConfig[key].pricing.mensual.monthlyRatePEN;
      const trimTotal =
        p.trimestralTotalPricePEN !== undefined && p.trimestralTotalPricePEN !== null
          ? Number(p.trimestralTotalPricePEN)
          : nextConfig[key].pricing.trimestral.totalPricePEN;
      const trimMonthly =
        trimTotal > 0
          ? Number((trimTotal / 3).toFixed(2))
          : nextConfig[key].pricing.trimestral.monthlyRatePEN;
      const trimOrig =
        p.trimestralOriginalPricePEN !== undefined && p.trimestralOriginalPricePEN !== null
          ? Number(p.trimestralOriginalPricePEN)
          : nextConfig[key].pricing.trimestral.originalPricePEN;
      const anualTotal =
        p.anualTotalPricePEN !== undefined && p.anualTotalPricePEN !== null
          ? Number(p.anualTotalPricePEN)
          : nextConfig[key].pricing.anual.totalPricePEN;
      const anualMonthly =
        anualTotal > 0
          ? Number((anualTotal / 12).toFixed(2))
          : nextConfig[key].pricing.anual.monthlyRatePEN;
      const anualOrig =
        p.anualOriginalPricePEN !== undefined && p.anualOriginalPricePEN !== null
          ? Number(p.anualOriginalPricePEN)
          : nextConfig[key].pricing.anual.originalPricePEN;

      const canonicalMeta = getCanonicalPlanMeta(key);
      nextConfig[key] = {
        ...nextConfig[key],
        name: canonicalMeta.name,
        badgeBg: canonicalMeta.badgeBg,
        badgeText: canonicalMeta.badgeText,
        productLimit: p.productLimit ?? null,
        storeLimit: p.storeLimit !== undefined ? (p.storeLimit ?? null) : null,
        maxProducts:
          p.maxProducts ||
          (p.productLimit !== null && p.productLimit !== undefined
            ? `Hasta ${p.productLimit} productos`
            : 'Productos ilimitados'),
        features: p.features && p.features.length > 0 ? p.features : nextConfig[key].features,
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
              p.trimestralDiscountPercent ?? nextConfig[key].pricing.trimestral.discountPercent,
          },
          anual: {
            monthlyRatePEN: anualMonthly,
            monthlyRateCents: Math.round(anualMonthly * 100),
            totalPricePEN: anualTotal,
            totalPriceCents: Math.round(anualTotal * 100),
            originalPricePEN: anualOrig,
            originalPriceCents: Math.round(anualOrig * 100),
            discountPercent:
              p.anualDiscountPercent ?? nextConfig[key].pricing.anual.discountPercent,
          },
        },
      };
    });

    return {
      plansConfig: nextConfig,
      freePlanLimit: resolvedFreeLimit,
      freePlanName: resolvedFreeName,
    };
  }, [publicPlansRows]);

  const effectiveSubscription = subDetails?.subscription || subscription;
  const rawSubPlanName = String(effectiveSubscription?.planName || '').toUpperCase();
  const isCancelled = Boolean(effectiveSubscription?.isCancelled);
  const isFreePlan = !rawSubPlanName || rawSubPlanName === 'PLAN_GRATUITO' || isCancelled;
  const isStorePlanDeactivated = !isFreePlan && effectiveSubscription?.planIsActive === false;

  const currentPlanKey: 'gratuito' | PlanKey = useMemo(() => {
    if (isFreePlan) return 'gratuito';
    if (rawSubPlanName.includes('INICIAL')) return 'inicial';
    if (rawSubPlanName.includes('COMERCIAL')) return 'comercial';
    if (rawSubPlanName.includes('PREMIUM')) return 'premium';
    return 'gratuito';
  }, [isFreePlan, rawSubPlanName]);

  const activeProductLimit: number | null = useMemo(() => {
    if (
      effectiveSubscription &&
      'productLimit' in effectiveSubscription &&
      effectiveSubscription.productLimit !== undefined
    ) {
      return effectiveSubscription.productLimit;
    }
    if (currentPlanKey === 'gratuito') return freePlanLimit;
    return plansConfig[currentPlanKey]?.productLimit ?? null;
  }, [effectiveSubscription, currentPlanKey, freePlanLimit, plansConfig]);

  const activeProductsCount = useMemo(
    () => products.filter((p) => !p.isArchived).length,
    [products]
  );

  const capacityPercent = useMemo(() => {
    if (activeProductLimit === null || activeProductLimit <= 0) return 0;
    return Math.min(100, Math.round((activeProductsCount / activeProductLimit) * 100));
  }, [activeProductsCount, activeProductLimit]);

  const providerSummary = useMemo(
    () => providerDisplayLabel(effectiveSubscription, currentPlanKey === 'gratuito'),
    [effectiveSubscription, currentPlanKey]
  );

  const hasPendingMpAttempt = useMemo(
    () =>
      (subDetails?.payments || []).some(
        (p) => p.provider === 'mercadopago' && p.status === 'pending'
      ),
    [subDetails?.payments]
  );

  const maxTrimestralDiscount = Math.max(
    plansConfig.inicial.pricing.trimestral.discountPercent,
    plansConfig.comercial.pricing.trimestral.discountPercent,
    plansConfig.premium.pricing.trimestral.discountPercent
  );
  const maxAnualDiscount = Math.max(
    plansConfig.inicial.pricing.anual.discountPercent,
    plansConfig.comercial.pricing.anual.discountPercent,
    plansConfig.premium.pricing.anual.discountPercent
  );

  const handleManualSyncMp = async () => {
    if (!canManageBilling || isSyncingMp) return;
    setIsSyncingMp(true);
    const res = await syncMercadoPagoSubscription({ storeSlug: settings.username });
    setIsSyncingMp(false);
    if (!res.success) {
      notifyAction(res.error || 'No se pudo sincronizar con Mercado Pago', 'error');
      return;
    }
    if (res.subscription) {
      onUpdateSubscription?.(res.subscription);
    }
    await loadSubscriptionDetails();
    if (res.action === 'activated') {
      notifyAction('Suscripción confirmada y activada', 'success');
    } else {
      notifyAction(`Estado actual en Mercado Pago: ${res.mpStatus || 'pendiente'}`, 'info');
    }
  };

  const handleStartCheckout = (planId: PlanKey) => {
    if (!canManageBilling) {
      notifyAction('Solo el propietario o un administrador puede cambiar de plan.', 'info');
      return;
    }
    const plan = plansConfig[planId];
    const pricing = plan.pricing[billingCycle];

    setCheckoutPlan({
      id: planId,
      name: plan.name as 'PLAN INICIAL' | 'PLAN COMERCIAL' | 'PLAN PREMIUM',
      monthlyRate: pricing.monthlyRatePEN,
      totalPrice: pricing.totalPricePEN,
      originalPrice: pricing.originalPricePEN,
      discountPercent: pricing.discountPercent,
      billingCycle,
      maxProducts: plan.maxProducts,
      productLimit: plan.productLimit ?? null,
      badgeBg: plan.badgeBg,
      badgeText: plan.badgeText,
    });
    setCheckoutMethod(mpSubscriptionsEnabled ? 'mercadopago' : 'saldo');
    setCheckoutError('');
    setPaymentSuccess(false);
    setIsProcessingPayment(false);
  };

  const handleConfirmMercadoPagoCheckout = async () => {
    if (!canManageBilling || !checkoutPlan || isProcessingPayment) return;
    setIsProcessingPayment(true);
    setCheckoutError('');
    try {
      const res = await createMercadoPagoSubscriptionCheckout({
        storeSlug: settings.username,
        planName: checkoutPlan.name,
        billingCycle: checkoutPlan.billingCycle,
      });
      if (!res.success || !res.initPoint) {
        setCheckoutError(
          res.error || 'No se pudo iniciar la suscripción con Mercado Pago.'
        );
        setIsProcessingPayment(false);
        return;
      }
      window.location.assign(res.initPoint);
    } catch (err: any) {
      setCheckoutError(err?.message || 'Error conectando con Mercado Pago.');
      setIsProcessingPayment(false);
    }
  };

  const handleConfirmBalancePayment = async () => {
    if (!canManageBilling || !checkoutPlan || isProcessingPayment) return;

    const totalPEN = checkoutPlan.totalPrice;
    if (userBalance < totalPEN) {
      setCheckoutError(
        `Saldo insuficiente. Tu saldo es S/ ${formatPriceNumber(userBalance)} y el plan cuesta S/ ${formatPriceNumber(totalPEN)}.`
      );
      return;
    }

    setIsProcessingPayment(true);
    setCheckoutError('');
    try {
      const res = await atomicPayPlanWithBalance(
        settings.username,
        totalPEN,
        checkoutPlan.name,
        checkoutPlan.billingCycle
      );

      if (!res.success) {
        setCheckoutError(res.error || 'Saldo insuficiente o no se pudo debitar del saldo.');
        return;
      }

      const txnId = res.txId || 'SALDO-' + Math.floor(100000 + Math.random() * 900000);
      setPaymentTxnId(txnId);
      setPaymentSuccessLabel('Saldo LIDINI');
      setPaymentSuccess(true);

      const newSubObj = {
        planName: checkoutPlan.name.toUpperCase().replace(/\s+/g, '_'),
        billingCycle: checkoutPlan.billingCycle,
        planExpiryDate:
          res.expiryDate || new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
        planIsActive: true,
        isCancelled: false,
        paymentProvider: 'balance',
        autoRenew: false,
        productLimit: checkoutPlan.productLimit ?? null,
        planConfigName: checkoutPlan.name,
      };

      onUpdateSubscription?.(newSubObj);
      onDeductBalance?.(totalPEN);
      onAddTransaction?.(
        {
          id: txnId,
          date: new Date(),
          type: 'pago_plan',
          title: `Pago ${checkoutPlan.name} (Saldo)`,
          amount: -totalPEN,
          status: 'completado',
          planName: checkoutPlan.name,
        },
        { localOnly: true }
      );
      void loadSubscriptionDetails();
      notifyAction(`${checkoutPlan.name} activado con éxito`, 'success');
    } catch (err: any) {
      setCheckoutError(err?.message || 'Error procesando el débito de saldo.');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  const handleConfirmCancelPlan = async () => {
    if (!canManageBilling || isCancellingPlan) return;
    setIsCancellingPlan(true);
    setCancelPlanError('');
    try {
      const res = await cancelAndDowngradeToFreePlan(settings.username);
      if (!res.success) {
        setCancelPlanError(res.error || 'No se pudo dar de baja el plan.');
        return;
      }

      const resolvedFreeLimit =
        res.subscription?.productLimit !== undefined
          ? res.subscription.productLimit
          : freePlanLimit;

      onUpdateSubscription?.({
        planName: 'PLAN_GRATUITO',
        billingCycle: 'mensual',
        productLimit: resolvedFreeLimit,
        planMaxProducts:
          resolvedFreeLimit === null ? 'Sin límite' : `Hasta ${resolvedFreeLimit} productos`,
        planConfigName: freePlanName,
        planConfigId: res.subscription?.planConfigId || 'plan_gratuito',
        planExpiryDate: null,
        planIsActive: true,
        isCancelled: false,
        paymentProvider: 'free',
        autoRenew: false,
      });

      setShowCancelModal(false);
      void loadSubscriptionDetails();
      notifyAction('Suscripción cancelada · Pasaste al PLAN GRATUITO', 'success');
    } catch (err: any) {
      setCancelPlanError(err?.message || 'Error procesando la baja del plan.');
    } finally {
      setIsCancellingPlan(false);
    }
  };

  const inicialFeatures: PlanFeatureItem[] = [
    {
      label: 'Vendedor IA en WhatsApp 24/7',
      info: 'Chatbot conectado a tu catálogo para responder consultas y registrar pedidos por WhatsApp.',
    },
    {
      label: `Catálogo web · ${plansConfig.inicial.maxProducts}`,
      info: 'Tienda web y panel administrativo sincronizados en tiempo real con variantes y precios.',
    },
    {
      label: 'Pedidos ilimitados y seguimiento',
      info: 'Recepción ilimitada de pedidos en caja y link de seguimiento en vivo para clientes.',
    },
    {
      label: 'Promociones, cupones y pagos',
      info: 'Cupones de descuento, packs promocionales, Yape/Plin y transferencias bancarias.',
    },
  ];

  const comercialFeatures: PlanFeatureItem[] = [
    {
      label: `Catálogo ampliado · ${plansConfig.comercial.maxProducts}`,
      info: 'Mayor capacidad de productos activos con stock, categorías múltiples y SKUs.',
    },
    {
      label: 'Carga masiva Excel / CSV',
      info: 'Importa y actualiza precios, variantes y existencias masivamente desde plantillas.',
    },
    {
      label: 'Reportes completos y exportación',
      info: 'Analítica por producto, categoría, método de pago, envío y descarga en PDF.',
    },
    {
      label: 'Dominio personalizado (según plan)',
      info: 'Conecta tu dominio propio directamente a tu tienda web con SSL automático.',
    },
  ];

  const premiumFeatures: PlanFeatureItem[] = [
    {
      label: 'Catálogo ilimitado de productos',
      info: 'Publica productos, variantes y listas mayoristas sin restricción de cantidad.',
    },
    {
      label: 'Dominios y métricas avanzadas',
      info: 'Capacidad máxima para dominios propios, reportes y operaciones de alto volumen.',
    },
    {
      label: 'Soporte técnico prioritario',
      info: 'Atención preferente directa por WhatsApp para resolver incidencias operativas.',
    },
  ];

  const renderFeatureRow = (item: PlanFeatureItem, keyId: string, dark = false) => {
    const isInfoOpen = activeInfoKey === keyId;
    return (
      <div key={keyId} className="space-y-1">
        <div className="flex items-start justify-between gap-2 text-xs leading-snug">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <IoCheckmarkOutline
              className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                dark ? 'text-[#34d399]' : 'text-[#164e43]'
              }`}
            />
            <span className={dark ? 'text-white/95 font-medium' : 'text-slate-700 font-medium'}>
              {item.label}
            </span>
          </div>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => setActiveInfoKey(isInfoOpen ? null : keyId)}
                aria-label={`Más información sobre ${item.label}`}
                className={`p-0.5 rounded-full shrink-0 ${
                  dark
                    ? 'text-white/45 hover:text-white/85 hover:bg-white/10'
                    : 'text-slate-400 hover:text-slate-700'
                }`}
              >
                <IoInformationCircleOutline className="w-3.5 h-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{item.info}</TooltipContent>
          </Tooltip>
        </div>

        {isInfoOpen && (
          <div
            className={`ml-5 px-2.5 py-1.5 rounded-lg text-[0.71875rem] leading-relaxed ${
              dark
                ? 'bg-white/10 text-emerald-100 border border-white/10'
                : 'bg-slate-50 text-slate-600 border border-slate-200/80'
            }`}
          >
            {item.info}
          </div>
        )}
      </div>
    );
  };

  const getBillingSubline = (key: PlanKey) => {
    const p = plansConfig[key].pricing[billingCycle];
    if (billingCycle === 'mensual') {
      return `Cobro de S/ ${formatPriceNumber(p.totalPricePEN)} cada mes`;
    }
    if (billingCycle === 'trimestral') {
      return `Total S/ ${formatPriceNumber(p.totalPricePEN)} cada 3 meses`;
    }
    return `Total S/ ${formatPriceNumber(p.totalPricePEN)} al año`;
  };

  const paymentsList = subDetails?.payments || [];

  return (
    <div className="w-full max-w-[92.5rem] mx-auto px-3 sm:px-4 pt-1.5 pb-6 space-y-4 animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h1 className="text-[1.375rem] md:text-2xl font-bold text-slate-900 tracking-tight leading-[1.2]">
            Suscripción y Planes
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Administra tu plan activo, pagos recurrentes con Mercado Pago o débitos con Saldo LIDINI.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => onOpenHelp?.()}
          className="rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 h-9 md:h-8"
        >
          <IoHelpCircleOutline className="w-4 h-4 text-slate-500" />
          <span>¿Necesitas ayuda?</span>
        </Button>
      </div>

      {!canManageBilling && (
        <Alert className="bg-amber-50/90 border-amber-200 text-amber-900 rounded-xl p-2.5">
          <IoInformationCircleOutline className="w-4 h-4 text-amber-700" />
          <AlertDescription className="text-xs font-medium text-amber-900">
            Solo lectura · Rol Usuario. Únicamente el propietario o un administrador puede activar, cambiar o cancelar suscripciones.
          </AlertDescription>
        </Alert>
      )}

      {isSyncingMp && (
        <Alert className="bg-emerald-50 border-emerald-200 text-emerald-900 rounded-xl p-2.5">
          <Spinner />
          <AlertDescription className="text-xs font-medium text-emerald-900">
            Verificando autorización de suscripción con Mercado Pago...
          </AlertDescription>
        </Alert>
      )}

      {/* Section 1: Subscription Summary Card */}
      <Card className="rounded-2xl border-slate-200/90 bg-white shadow-2xs overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Suscripción actual
            </span>
            <Badge
              variant={isStorePlanDeactivated ? 'destructive' : 'secondary'}
              appearance="solid"
              size="sm"
              className={`px-2 py-0.5 rounded-md text-[0.6875rem] font-bold tracking-wider uppercase whitespace-nowrap border-transparent ${
                isStorePlanDeactivated
                  ? 'bg-rose-600 text-white'
                  : CANONICAL_PLAN_META[currentPlanKey].badgeClass
              }`}
            >
              {isStorePlanDeactivated ? 'PLAN INACTIVO' : CANONICAL_PLAN_META[currentPlanKey].name}
            </Badge>
            {!isFreePlan && !isStorePlanDeactivated && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[0.6875rem] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                <IoCheckmarkCircle className="w-3.5 h-3.5" />
                <span>{effectiveSubscription?.autoRenew ? 'Renovación automática' : 'Activa'}</span>
              </span>
            )}
          </div>

          {canManageBilling && (
            <div className="flex flex-wrap items-center gap-2">
              {hasPendingMpAttempt && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSyncingMp}
                  onClick={handleManualSyncMp}
                  className="rounded-xl text-xs font-semibold whitespace-nowrap h-9 md:h-8"
                >
                  {isSyncingMp ? 'Verificando...' : 'Verificar pago MP'}
                </Button>
              )}
              {currentPlanKey !== 'gratuito' && !isStorePlanDeactivated && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setCancelPlanError('');
                    setShowCancelModal(true);
                  }}
                  className="rounded-xl text-xs font-semibold whitespace-nowrap h-9 md:h-8 text-slate-700 hover:text-rose-700 hover:border-rose-200"
                >
                  Dar de baja
                </Button>
              )}
            </div>
          )}
        </div>

        {/* 3-metric KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
          <div className="px-4 sm:px-5 py-3.5 space-y-1">
            <div className="text-[0.6875rem] font-semibold uppercase tracking-wider text-slate-400">
              Ciclo y próximo cobro
            </div>
            <div className="text-sm sm:text-base font-bold text-slate-900 tabular-nums">
              {currentPlanKey === 'gratuito'
                ? 'Sin vencimiento'
                : `${cycleLabel(effectiveSubscription?.billingCycle)} · ${formatShortDate(
                    effectiveSubscription?.mpNextPaymentDate || effectiveSubscription?.planExpiryDate
                  )}`}
            </div>
            <div className="text-xs text-slate-500">
              {isStorePlanDeactivated
                ? 'Actualiza tu plan para reactivar tu tienda'
                : currentPlanKey === 'gratuito'
                  ? 'Plan gratuito permanente'
                  : effectiveSubscription?.autoRenew
                    ? 'Se renovará automáticamente al vencer el período'
                    : 'Fecha de vencimiento del período vigente'}
            </div>
          </div>

          <div className="px-4 sm:px-5 py-3.5 space-y-1">
            <div className="text-[0.6875rem] font-semibold uppercase tracking-wider text-slate-400">
              Método de cobro
            </div>
            <div className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5">
              {effectiveSubscription?.paymentProvider === 'mercadopago' ? (
                <IoCardOutline className="w-4 h-4 text-[#009ee3] shrink-0" />
              ) : (
                <IoWalletOutline className="w-4 h-4 text-[#164e43] shrink-0" />
              )}
              <span>{providerSummary.title}</span>
            </div>
            <div className="text-xs text-slate-500">{providerSummary.subtitle}</div>
          </div>

          <div className="px-4 sm:px-5 py-3.5 space-y-1.5">
            <div className="flex items-center justify-between text-[0.6875rem] font-semibold uppercase tracking-wider text-slate-400">
              <span>Capacidad de catálogo</span>
              {activeProductLimit !== null && (
                <span className="tabular-nums text-slate-600">{capacityPercent}%</span>
              )}
            </div>
            <div className="text-sm sm:text-base font-bold text-slate-900 tabular-nums">
              {activeProductsCount}{' '}
              <span className="text-xs font-medium text-slate-400">
                / {activeProductLimit === null ? 'Ilimitados' : `${activeProductLimit} productos`}
              </span>
            </div>
            {activeProductLimit !== null ? (
              <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    capacityPercent >= 95
                      ? 'bg-rose-600'
                      : capacityPercent >= 80
                        ? 'bg-amber-500'
                        : 'bg-[#164e43]'
                  }`}
                  style={{ width: `${capacityPercent}%` }}
                />
              </div>
            ) : (
              <div className="text-xs text-emerald-700 font-medium">
                Sin tope de productos activos
              </div>
            )}
          </div>
        </div>

        {/* Collapsible Payment History */}
        {paymentsList.length > 0 && (
          <Collapsible
            open={showPaymentHistory}
            onOpenChange={setShowPaymentHistory}
            className="border-t border-slate-100"
          >
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="w-full px-4 sm:px-5 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-600 hover:bg-slate-50/70 transition-colors cursor-pointer"
              >
                <span>Historial de cobros y suscripciones ({paymentsList.length})</span>
                <IoChevronDownOutline
                  className={`w-4 h-4 text-slate-400 transition-transform ${
                    showPaymentHistory ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="border-t border-slate-100 overflow-x-auto">
              <Table className="text-xs">
                <TableHeader>
                  <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                    <TableHead className="py-2 px-4">Fecha</TableHead>
                    <TableHead className="py-2 px-4">Plan</TableHead>
                    <TableHead className="py-2 px-4">Medio</TableHead>
                    <TableHead className="py-2 px-4 text-right">Importe</TableHead>
                    <TableHead className="py-2 px-4 text-right">Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="tabular-nums">
                  {paymentsList.map((p) => {
                    const st = paymentStatusLabel(p.status);
                    return (
                      <TableRow key={p.id}>
                        <TableCell className="py-2 px-4 text-slate-600 whitespace-nowrap">
                          {formatShortDate(p.paidAt || p.createdAt)}
                        </TableCell>
                        <TableCell className="py-2 px-4 font-medium text-slate-900 whitespace-nowrap">
                          {p.planName} · {cycleLabel(p.billingCycle)}
                        </TableCell>
                        <TableCell className="py-2 px-4 text-slate-600 whitespace-nowrap">
                          {p.provider === 'mercadopago' ? 'Mercado Pago' : 'Saldo LIDINI'}
                        </TableCell>
                        <TableCell className="py-2 px-4 text-right font-semibold text-slate-900 whitespace-nowrap">
                          S/ {formatPriceNumber(p.amount)} {p.currency}
                        </TableCell>
                        <TableCell className="py-2 px-4 text-right whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[0.6875rem] font-semibold ${st.className}`}
                          >
                            {st.label}
                          </span>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CollapsibleContent>
          </Collapsible>
        )}
      </Card>

      {/* Section 2: Available Plans */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">Planes disponibles</h2>
            <p className="text-xs text-slate-500">
              {mpSubscriptionsEnabled
                ? 'Elige tu ciclo y suscríbete con débito automático en Mercado Pago o paga con Saldo LIDINI.'
                : 'Elige tu ciclo de facturación y activa de inmediato con tu Saldo LIDINI.'}
            </p>
          </div>

          <Tabs
            value={billingCycle}
            onValueChange={(v) => setBillingCycle(v as BillingCycle)}
            className="self-start sm:self-auto max-w-full"
          >
            <TabsList className="inline-flex items-center p-1 rounded-full bg-white border border-slate-200/90 shadow-2xs max-w-full overflow-x-auto no-scrollbar h-auto">
              <TabsTrigger
                value="mensual"
                className="px-3.5 md:px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap text-slate-600 hover:text-slate-900 data-[state=active]:bg-[#164e43] data-[state=active]:text-white"
              >
                Mensual
              </TabsTrigger>

              <TabsTrigger
                value="trimestral"
                className="inline-flex items-center gap-1.5 px-3.5 md:px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap text-slate-600 hover:text-slate-900 data-[state=active]:bg-[#164e43] data-[state=active]:text-white"
              >
                <span>Trimestral</span>
                {maxTrimestralDiscount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[0.625rem] font-bold leading-none tabular-nums ${
                      billingCycle === 'trimestral'
                        ? 'bg-[#10b981] text-[#062019]'
                        : 'bg-[#f0fdf4] text-[#164e43] border border-emerald-200'
                    }`}
                  >
                    -{maxTrimestralDiscount}%
                  </span>
                )}
              </TabsTrigger>

              <TabsTrigger
                value="anual"
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap text-slate-600 hover:text-slate-900 data-[state=active]:bg-[#164e43] data-[state=active]:text-white"
              >
                <span>Anual</span>
                {maxAnualDiscount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[0.625rem] font-bold leading-none tabular-nums ${
                      billingCycle === 'anual'
                        ? 'bg-[#10b981] text-[#062019]'
                        : 'bg-[#f0fdf4] text-[#164e43] border border-emerald-200'
                    }`}
                  >
                    -{maxAnualDiscount}%
                  </span>
                )}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {/* 3 Plan Cards Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 rounded-2xl border border-slate-200/90 overflow-hidden bg-white shadow-2xs divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80">
          {/* Card 1: Inicial */}
          <div className="p-4 sm:p-5 flex flex-col justify-between bg-white">
            <div className="space-y-4">
              <div>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-[0.6875rem] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.inicial.badgeClass}`}
                >
                  {CANONICAL_PLAN_META.inicial.name}
                </span>
                <p className="text-xs text-slate-500 mt-2 leading-snug">
                  Para emprendimientos que inician sus ventas digitales por WhatsApp y catálogo web.
                </p>
              </div>

              <div className="space-y-1 py-1">
                <div className="flex items-baseline gap-1 tabular-nums">
                  <span className="text-3xl font-bold text-slate-900">
                    S/ {formatPriceNumber(plansConfig.inicial.pricing[billingCycle].monthlyRatePEN)}
                  </span>
                  <span className="text-xs text-slate-500">/mes</span>
                </div>
                <div className="text-xs text-slate-500 tabular-nums">
                  {getBillingSubline('inicial')}
                </div>
                <div className="text-xs font-semibold text-[#164e43] pt-0.5">
                  {plansConfig.inicial.maxProducts}
                </div>
              </div>

              <Button
                type="button"
                disabled={!canManageBilling}
                onClick={() => handleStartCheckout('inicial')}
                variant={currentPlanKey === 'inicial' && !isStorePlanDeactivated ? 'outline' : 'default'}
                className="w-full h-10 rounded-xl text-xs font-bold"
              >
                <span>
                  {currentPlanKey === 'inicial' && !isStorePlanDeactivated
                    ? 'Cambiar ciclo o medio de pago'
                    : 'Elegir PLAN INICIAL'}
                </span>
                <IoArrowForwardOutline className="w-3.5 h-3.5" />
              </Button>

              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="text-[0.6875rem] font-bold uppercase tracking-wider text-slate-400">
                  Incluye
                </div>
                <div className="space-y-2">
                  {inicialFeatures.map((item, idx) =>
                    renderFeatureRow(item, `inicial-${idx}`, false)
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Comercial */}
          <div className="p-4 sm:p-5 flex flex-col justify-between bg-emerald-50/20">
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[0.6875rem] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.comercial.badgeClass}`}
                  >
                    {CANONICAL_PLAN_META.comercial.name}
                  </span>
                  <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-[#164e43]">
                    Recomendado
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-2 leading-snug">
                  Para negocios en crecimiento que requieren mayor catálogo, carga masiva y reportes.
                </p>
              </div>

              <div className="space-y-1 py-1">
                <div className="flex items-baseline gap-1 tabular-nums">
                  <span className="text-3xl font-bold text-slate-900">
                    S/ {formatPriceNumber(plansConfig.comercial.pricing[billingCycle].monthlyRatePEN)}
                  </span>
                  <span className="text-xs text-slate-500">/mes</span>
                </div>
                <div className="text-xs text-slate-500 tabular-nums">
                  {getBillingSubline('comercial')}
                </div>
                <div className="text-xs font-semibold text-[#164e43] pt-0.5">
                  {plansConfig.comercial.maxProducts}
                </div>
              </div>

              <Button
                type="button"
                disabled={!canManageBilling}
                onClick={() => handleStartCheckout('comercial')}
                className="w-full h-10 rounded-xl bg-[#164e43] hover:bg-[#123f36] text-white text-xs font-bold"
              >
                <span>
                  {currentPlanKey === 'comercial' && !isStorePlanDeactivated
                    ? 'Cambiar ciclo o medio de pago'
                    : 'Elegir PLAN COMERCIAL'}
                </span>
                <IoArrowForwardOutline className="w-3.5 h-3.5" />
              </Button>

              <div className="pt-3 border-t border-slate-200/70 space-y-2.5">
                <div className="text-[0.6875rem] font-bold uppercase tracking-wider text-[#164e43] flex items-center gap-1.5">
                  <IoSparklesOutline className="w-3.5 h-3.5 shrink-0" />
                  <span>Todo lo de PLAN INICIAL, más:</span>
                </div>
                <div className="space-y-2">
                  {comercialFeatures.map((item, idx) =>
                    renderFeatureRow(item, `comercial-${idx}`, false)
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Card 3: Premium */}
          <div className="p-4 sm:p-5 flex flex-col justify-between bg-[#062019] text-white">
            <div className="space-y-4">
              <div>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-[0.6875rem] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.premium.badgeClass}`}
                >
                  {CANONICAL_PLAN_META.premium.name}
                </span>
                <p className="text-xs text-emerald-100/75 mt-2 leading-snug">
                  Para marcas y mayoristas con catálogos extensos sin límite de productos.
                </p>
              </div>

              <div className="space-y-1 py-1">
                <div className="flex items-baseline gap-1 tabular-nums">
                  <span className="text-3xl font-bold text-white">
                    S/ {formatPriceNumber(plansConfig.premium.pricing[billingCycle].monthlyRatePEN)}
                  </span>
                  <span className="text-xs text-emerald-100/70">/mes</span>
                </div>
                <div className="text-xs text-emerald-100/70 tabular-nums">
                  {getBillingSubline('premium')}
                </div>
                <div className="text-xs font-semibold text-[#34d399] pt-0.5">
                  {plansConfig.premium.maxProducts}
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                disabled={!canManageBilling}
                onClick={() => handleStartCheckout('premium')}
                className="w-full h-10 rounded-xl bg-white/10 hover:bg-[#a855f7] text-white hover:text-white border-white/20 text-xs font-bold"
              >
                <span>
                  {currentPlanKey === 'premium' && !isStorePlanDeactivated
                    ? 'Cambiar ciclo o medio de pago'
                    : 'Elegir PLAN PREMIUM'}
                </span>
                <IoArrowForwardOutline className="w-3.5 h-3.5" />
              </Button>

              <div className="pt-3 border-t border-white/10 space-y-2.5">
                <div className="text-[0.6875rem] font-bold uppercase tracking-wider text-emerald-200 flex items-center gap-1.5">
                  <IoSparklesOutline className="w-3.5 h-3.5 shrink-0" />
                  <span>Todo lo de PLAN COMERCIAL, más:</span>
                </div>
                <div className="space-y-2">
                  {premiumFeatures.map((item, idx) =>
                    renderFeatureRow(item, `premium-${idx}`, true)
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Comparison Table Toggle */}
        <div className="flex flex-col items-center gap-3 pt-1">
          <Button
            asChild
            variant="outline"
            className="px-4 py-2 h-auto rounded-full border-slate-200 hover:border-slate-300 shadow-2xs text-xs font-semibold text-slate-800"
          >
            <a
              href={pathFromState({ tab: 'planes', plansCompare: !showComparison })}
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                setShowComparison(!showComparison);
              }}
            >
              <span>
                {showComparison ? 'Ocultar detalle comparativo' : 'Ver tabla comparativa de planes'}
              </span>
              <IoChevronDownOutline
                className={`w-4 h-4 text-slate-500 transition-transform ${
                  showComparison ? 'rotate-180' : ''
                }`}
              />
            </a>
          </Button>

          <AnimatePresence initial={false}>
            {showComparison && (
              <motion.div
                key="plans-comparison-table"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="w-full bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-x-auto"
              >
                <Table className="text-xs">
                  <TableHeader>
                    <TableRow className="border-b border-slate-100 bg-slate-50/70 hover:bg-slate-50/70">
                      <TableHead className="py-2.5 px-4 font-semibold text-slate-600">Característica</TableHead>
                      <TableHead className="py-2.5 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[0.6875rem] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.gratuito.badgeClass}`}
                        >
                          {CANONICAL_PLAN_META.gratuito.name}
                        </span>
                      </TableHead>
                      <TableHead className="py-2.5 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[0.6875rem] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.inicial.badgeClass}`}
                        >
                          {CANONICAL_PLAN_META.inicial.name}
                        </span>
                      </TableHead>
                      <TableHead className="py-2.5 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[0.6875rem] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.comercial.badgeClass}`}
                        >
                          {CANONICAL_PLAN_META.comercial.name}
                        </span>
                      </TableHead>
                      <TableHead className="py-2.5 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[0.6875rem] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.premium.badgeClass}`}
                        >
                          {CANONICAL_PLAN_META.premium.name}
                        </span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="tabular-nums">
                    <TableRow>
                      <TableCell className="py-2.5 px-4 font-medium text-slate-700">
                        Tarifa ({cycleLabel(billingCycle)})
                      </TableCell>
                      <TableCell className="py-2.5 px-4 text-slate-500">S/ 0.00</TableCell>
                      <TableCell className="py-2.5 px-4 font-bold text-slate-900">
                        S/ {formatPriceNumber(plansConfig.inicial.pricing[billingCycle].monthlyRatePEN)}/mes
                      </TableCell>
                      <TableCell className="py-2.5 px-4 font-bold text-slate-900">
                        S/ {formatPriceNumber(plansConfig.comercial.pricing[billingCycle].monthlyRatePEN)}/mes
                      </TableCell>
                      <TableCell className="py-2.5 px-4 font-bold text-slate-900">
                        S/ {formatPriceNumber(plansConfig.premium.pricing[billingCycle].monthlyRatePEN)}/mes
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="py-2.5 px-4 font-medium text-slate-700">
                        Productos en catálogo
                      </TableCell>
                      <TableCell className="py-2.5 px-4 text-slate-600">
                        {freePlanLimit === null ? 'Sin límite' : `Hasta ${freePlanLimit}`}
                      </TableCell>
                      <TableCell className="py-2.5 px-4 text-slate-700">
                        {plansConfig.inicial.maxProducts}
                      </TableCell>
                      <TableCell className="py-2.5 px-4 text-slate-700">
                        {plansConfig.comercial.maxProducts}
                      </TableCell>
                      <TableCell className="py-2.5 px-4 font-semibold text-[#164e43]">
                        {plansConfig.premium.maxProducts}
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="py-2.5 px-4 font-medium text-slate-700">
                        Vendedor IA en WhatsApp y Tienda web
                      </TableCell>
                      <TableCell className="py-2.5 px-4 text-[#164e43] font-semibold">Incluido</TableCell>
                      <TableCell className="py-2.5 px-4 text-[#164e43] font-semibold">Incluido</TableCell>
                      <TableCell className="py-2.5 px-4 text-[#164e43] font-semibold">Incluido</TableCell>
                      <TableCell className="py-2.5 px-4 text-[#164e43] font-semibold">Incluido</TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="py-2.5 px-4 font-medium text-slate-700">
                        Carga masiva CSV/Excel y reportes
                      </TableCell>
                      <TableCell className="py-2.5 px-4 text-slate-400">Básico</TableCell>
                      <TableCell className="py-2.5 px-4 text-slate-600">Estándar</TableCell>
                      <TableCell className="py-2.5 px-4 text-[#164e43] font-semibold">Completo</TableCell>
                      <TableCell className="py-2.5 px-4 text-[#164e43] font-semibold">Completo</TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="py-2.5 px-4 font-medium text-slate-700">
                        Suscripción automática Mercado Pago
                      </TableCell>
                      <TableCell className="py-2.5 px-4 text-slate-400">No aplica</TableCell>
                      <TableCell className="py-2.5 px-4 text-[#164e43] font-semibold">Disponible</TableCell>
                      <TableCell className="py-2.5 px-4 text-[#164e43] font-semibold">Disponible</TableCell>
                      <TableCell className="py-2.5 px-4 text-[#164e43] font-semibold">Disponible</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </section>

      {/* Checkout Drawer (Radix Sheet) */}
      <Sheet
        open={Boolean(checkoutPlan)}
        onOpenChange={(open) => {
          if (!open && !isProcessingPayment) {
            setCheckoutPlan(null);
            setPaymentSuccess(false);
          }
        }}
      >
        {checkoutPlan && (
          <SheetContent
            side="right"
            showCloseButton={false}
            className="w-full sm:w-[29rem] sm:max-w-full p-0 flex flex-col overflow-hidden z-[111]"
          >
            <SheetTitle className="sr-only">Activar {checkoutPlan.name}</SheetTitle>
            <SheetDescription className="sr-only">
              Resumen de suscripción y elección de método de pago
            </SheetDescription>

            {!paymentSuccess ? (
              <>
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between shrink-0 bg-white">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isProcessingPayment}
                    onClick={() => setCheckoutPlan(null)}
                    className="h-auto px-2 py-1 text-xs font-bold text-slate-600 hover:text-slate-900"
                  >
                    <IoArrowBackOutline className="w-4 h-4" />
                    <span>Volver a los planes</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={isProcessingPayment}
                    onClick={() => setCheckoutPlan(null)}
                    className="text-slate-400 hover:text-slate-700"
                    aria-label="Cerrar"
                  >
                    <IoCloseOutline className="w-5 h-5" />
                  </Button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                  {/* Order Summary */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span
                        className={`px-2 py-0.5 text-xs font-bold rounded-lg ${checkoutPlan.badgeBg} ${checkoutPlan.badgeText}`}
                      >
                        {checkoutPlan.name}
                      </span>
                      <span className="text-xs font-bold text-slate-700 uppercase">
                        Ciclo {checkoutPlan.billingCycle}
                      </span>
                    </div>

                    <div className="space-y-1.5 text-xs border-t border-slate-200 pt-2.5 tabular-nums">
                      <div className="flex justify-between text-slate-600">
                        <span>Precio regular ({checkoutPlan.billingCycle}):</span>
                        <span>S/ {formatPriceNumber(checkoutPlan.originalPrice)} PEN</span>
                      </div>
                      {checkoutPlan.discountPercent > 0 && (
                        <div className="flex justify-between text-emerald-700 font-semibold">
                          <span>Descuento aplicado ({checkoutPlan.discountPercent}%):</span>
                          <span>
                            - S/ {formatPriceNumber(checkoutPlan.originalPrice - checkoutPlan.totalPrice)}{' '}
                            PEN
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between text-slate-600">
                        <span>Tarifa mensual equivalente:</span>
                        <span className="font-medium">
                          S/ {formatPriceNumber(checkoutPlan.monthlyRate)} PEN / mes
                        </span>
                      </div>
                      <div className="flex justify-between items-baseline pt-2 border-t border-slate-200 text-slate-900 font-bold">
                        <span className="text-sm">Total a pagar hoy:</span>
                        <span className="text-xl text-[#164e43]">
                          S/ {formatPriceNumber(checkoutPlan.totalPrice)} PEN
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Payment Method Selection */}
                  <div className="space-y-2.5">
                    <Label className="block text-xs font-bold text-slate-800">
                      Elige cómo pagar
                    </Label>

                    {mpSubscriptionsEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          setCheckoutMethod('mercadopago');
                          setCheckoutError('');
                        }}
                        className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer space-y-2 ${
                          checkoutMethod === 'mercadopago'
                            ? 'border-[#009ee3] bg-sky-50/40'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 flex items-center gap-2">
                            <span
                              className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                                checkoutMethod === 'mercadopago'
                                  ? 'border-[#009ee3] bg-[#009ee3]'
                                  : 'border-slate-300'
                              }`}
                            >
                              {checkoutMethod === 'mercadopago' && (
                                <span className="w-1.5 h-1.5 rounded-full bg-white" />
                              )}
                            </span>
                            <IoCardOutline className="w-4 h-4 text-[#009ee3]" />
                            <span>Mercado Pago · Suscripción automática</span>
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 text-[0.6875rem] font-semibold">
                            Recurrente
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed pl-6">
                          Cobro automático de{' '}
                          <strong className="font-semibold text-slate-800 tabular-nums">
                            S/ {formatPriceNumber(checkoutPlan.totalPrice)} PEN
                          </strong>{' '}
                          {cyclePeriodNote(checkoutPlan.billingCycle)} con tarjeta o saldo Mercado Pago. Cancela cuando quieras.
                        </p>
                        {mpEnvironment === 'sandbox' && (
                          <p className="text-[0.6875rem] font-semibold text-amber-700 pl-6">
                            Entorno de pruebas (Sandbox) habilitado.
                          </p>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setCheckoutMethod('saldo');
                        setCheckoutError('');
                      }}
                      className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer space-y-2 ${
                        checkoutMethod === 'saldo'
                          ? 'border-[#164e43] bg-emerald-50/40'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 flex items-center gap-2">
                          <span
                            className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                              checkoutMethod === 'saldo'
                                ? 'border-[#164e43] bg-[#164e43]'
                                : 'border-slate-300'
                            }`}
                          >
                            {checkoutMethod === 'saldo' && (
                              <span className="w-1.5 h-1.5 rounded-full bg-white" />
                            )}
                          </span>
                          <IoWalletOutline className="w-4 h-4 text-[#164e43]" />
                          <span>Saldo LIDINI (Pago único del período)</span>
                        </span>
                        <span className="text-xs font-bold text-slate-900 bg-white px-2 py-0.5 rounded-md border border-slate-200 tabular-nums">
                          S/ {formatPriceNumber(userBalance)}
                        </span>
                      </div>

                      <div className="pl-6">
                        {userBalance >= checkoutPlan.totalPrice ? (
                          <p className="text-xs text-emerald-700 font-medium">
                            Saldo disponible para activación inmediata por {cycleLabel(checkoutPlan.billingCycle).toLowerCase()}.
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            <p className="text-xs text-amber-800 leading-snug tabular-nums">
                              Te faltan{' '}
                              <strong>
                                S/ {formatPriceNumber(checkoutPlan.totalPrice - userBalance)} PEN
                              </strong>{' '}
                              en tu saldo.
                            </p>
                            {onOpenBalanceModal && checkoutMethod === 'saldo' && (
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenBalanceModal();
                                }}
                                className="h-8 text-xs font-semibold"
                              >
                                <IoWalletOutline className="w-3.5 h-3.5" />
                                <span>Recargar mi saldo</span>
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </button>

                    {checkoutError && (
                      <Alert
                        variant="destructive"
                        className="p-2.5 bg-rose-50 border-rose-200 rounded-xl text-rose-800"
                      >
                        <IoCloseOutline className="w-4 h-4 text-rose-600" />
                        <AlertDescription className="text-xs text-rose-800 font-medium leading-snug">
                          {checkoutError}
                        </AlertDescription>
                      </Alert>
                    )}

                    <div className="flex items-center gap-2 text-[0.6875rem] text-slate-400 pt-1">
                      <IoShieldCheckmarkOutline className="w-4 h-4 shrink-0 text-slate-400" />
                      <span>
                        Precios autorizados directamente en servidor y verificación segura por webhook.
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 sm:p-4 border-t border-slate-200 bg-white shrink-0">
                  {checkoutMethod === 'mercadopago' && mpSubscriptionsEnabled ? (
                    <Button
                      type="button"
                      size="default"
                      onClick={handleConfirmMercadoPagoCheckout}
                      disabled={isProcessingPayment}
                      className="w-full h-10 rounded-xl bg-[#009ee3] hover:bg-[#0086c3] text-white font-bold text-sm"
                    >
                      {isProcessingPayment ? (
                        <>
                          <Spinner />
                          <span>Preparando checkout de Mercado Pago...</span>
                        </>
                      ) : (
                        <>
                          <IoOpenOutline className="w-4 h-4" />
                          <span>Suscribirme con Mercado Pago</span>
                        </>
                      )}
                    </Button>
                  ) : userBalance >= checkoutPlan.totalPrice ? (
                    <Button
                      type="button"
                      size="default"
                      onClick={handleConfirmBalancePayment}
                      disabled={isProcessingPayment}
                      className="w-full h-10 rounded-xl font-bold text-sm"
                    >
                      {isProcessingPayment ? (
                        <>
                          <Spinner />
                          <span>Debitando saldo y activando plan...</span>
                        </>
                      ) : (
                        <>
                          <IoWalletOutline className="w-4 h-4" />
                          <span>Activar con Saldo LIDINI</span>
                        </>
                      )}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="default"
                      onClick={() => onOpenBalanceModal?.()}
                      className="w-full h-10 rounded-xl font-bold text-sm"
                    >
                      <IoWalletOutline className="w-4 h-4" />
                      <span>Recargar Saldo para Activar</span>
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <div className="relative p-5 text-center max-w-md mx-auto space-y-3 py-8 my-auto">
                <Confetti
                  fire={paymentSuccess}
                  className="z-30"
                  colors={['#164e43', '#10b981', '#86efac', '#f59e0b', '#a855f7']}
                />
                <div className="w-12 h-12 bg-emerald-100 text-[#16a34a] rounded-full flex items-center justify-center mx-auto">
                  <IoCheckmarkCircle className="w-8 h-8" />
                </div>

                <div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900">
                    ¡Suscripción activada con éxito!
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Tu plan <strong className="font-bold text-slate-900">{checkoutPlan.name}</strong> ya se encuentra activo.
                  </p>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-1.5 text-left tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Transacción:</span>
                    <span className="font-mono font-bold text-slate-800">{paymentTxnId}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Plan activado:</span>
                    <span className="font-bold text-slate-900">{checkoutPlan.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Medio de pago:</span>
                    <span className="font-bold text-slate-800">{paymentSuccessLabel}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Importe:</span>
                    <span className="font-bold text-[#164e43]">
                      S/ {formatPriceNumber(checkoutPlan.totalPrice)} PEN
                    </span>
                  </div>
                </div>

                <Button
                  type="button"
                  size="default"
                  onClick={() => {
                    setCheckoutPlan(null);
                    setPaymentSuccess(false);
                  }}
                  className="w-full h-10 rounded-xl font-bold text-sm"
                >
                  Continuar
                </Button>
              </div>
            )}
          </SheetContent>
        )}
      </Sheet>

      {/* Cancel Subscription Modal */}
      <AlertDialog
        open={showCancelModal}
        onOpenChange={(open) => {
          if (!open && !isCancellingPlan) setShowCancelModal(false);
        }}
      >
        <AlertDialogContent className="p-4 sm:p-5 max-h-[90dvh] overflow-y-auto space-y-3">
          <div className="flex items-center justify-between">
            <AlertDialogTitle className="text-base font-bold text-slate-900">
              Dar de baja suscripción
            </AlertDialogTitle>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={isCancellingPlan}
              onClick={() => setShowCancelModal(false)}
              className="text-slate-400 hover:text-slate-600"
              aria-label="Cerrar"
            >
              <IoCloseOutline className="w-5 h-5" />
            </Button>
          </div>
          <AlertDialogDescription className="text-xs text-slate-600 leading-snug space-y-2">
            <span>
              Al confirmar, pasarás al{' '}
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[0.6875rem] font-bold tracking-wider uppercase align-middle ${CANONICAL_PLAN_META.gratuito.badgeClass}`}
              >
                {freePlanName}
              </span>
              .
              {effectiveSubscription?.paymentProvider === 'mercadopago'
                ? ' También cancelaremos el débito automático recurrente en Mercado Pago para que no se generen próximos cobros.'
                : ' Los productos que excedan el límite gratuito quedarán archivados automáticamente hasta que vuelvas a mejorar tu plan.'}
            </span>
          </AlertDialogDescription>
          {cancelPlanError && (
            <Alert variant="destructive" className="p-2.5 rounded-xl bg-rose-50 border-rose-200 text-rose-700">
              <AlertDescription className="col-span-full text-xs text-rose-700 font-medium">
                {cancelPlanError}
              </AlertDescription>
            </Alert>
          )}
          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isCancellingPlan}
              onClick={() => setShowCancelModal(false)}
              className="rounded-xl"
            >
              Mantener plan
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={isCancellingPlan}
              onClick={handleConfirmCancelPlan}
              className="rounded-xl"
            >
              {isCancellingPlan ? 'Cancelando...' : 'Confirmar baja'}
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
