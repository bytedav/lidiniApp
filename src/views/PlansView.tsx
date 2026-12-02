import React, { useEffect, useMemo, useState } from 'react';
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
} from '../services/storeService';
import { usePublicPlansQuery } from '../hooks/usePlatformQueries';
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
  IoCheckmarkCircle,
  IoCheckmarkOutline,
  IoChevronDownOutline,
  IoCloseOutline,
  IoHelpCircleOutline,
  IoInformationCircleOutline,
  IoLogoInstagram,
  IoLogoTiktok,
  IoLogoWhatsapp,
  IoSparklesOutline,
  IoStar,
  IoWalletOutline,
  MenuMessengerIcon,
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

interface PlanFeatureItem {
  label: string;
  info: string;
  pronto?: boolean;
  isStar?: boolean;
  icons?: 'channels';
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

  // Checkout drawer state
  const [checkoutPlan, setCheckoutPlan] = useState<{
    id: PlanKey;
    name: 'PLAN GRATUITO' | 'PLAN INICIAL' | 'PLAN COMERCIAL' | 'PLAN PREMIUM';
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
  const [checkoutError, setCheckoutError] = useState<string>('');
  const [isProcessingPayment, setIsProcessingPayment] = useState<boolean>(false);
  const [paymentSuccess, setPaymentSuccess] = useState<boolean>(false);
  const [paymentTxnId, setPaymentTxnId] = useState<string>('');

  // Cancel plan modal state
  const [showCancelModal, setShowCancelModal] = useState<boolean>(false);
  const [isCancellingPlan, setIsCancellingPlan] = useState<boolean>(false);
  const [cancelPlanError, setCancelPlanError] = useState<string>('');
  const [expandedPlanFeatures, setExpandedPlanFeatures] = useState<Record<string, boolean>>({});

  const { data: publicPlansRows = [] } = usePublicPlansQuery(true);

  const { plansConfig, freePlanLimit, freePlanStoreLimit, freePlanName } = useMemo(() => {
    let resolvedFreeLimit: number | null = 25;
    let resolvedFreeStoreLimit: number | null = 1;
    let resolvedFreeName = CANONICAL_PLAN_META.gratuito.name;

    const nextConfig: Record<PlanKey, PlanDefinition> = {
      inicial: { ...PLANS_CONFIG.inicial },
      comercial: { ...PLANS_CONFIG.comercial },
      premium: { ...PLANS_CONFIG.premium },
    };

    publicPlansRows.forEach((p: any) => {
      const rawKey = String(p.planKey || '').toLowerCase();
      if (rawKey === 'gratuito') {
        resolvedFreeLimit = p.productLimit ?? null;
        resolvedFreeStoreLimit = p.storeLimit !== undefined ? (p.storeLimit ?? null) : 1;
        resolvedFreeName = CANONICAL_PLAN_META.gratuito.name;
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
            ? `Hasta ${p.productLimit} productos.`
            : 'Sin límite.'),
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
      freePlanStoreLimit: resolvedFreeStoreLimit,
      freePlanName: resolvedFreeName,
    };
  }, [publicPlansRows]);



  // Resolve current plan status cleanly from subscription
  const rawSubPlanName = String(subscription?.planName || '').toUpperCase();
  const isCancelled = Boolean(subscription?.isCancelled);
  const isFreePlan =
    !rawSubPlanName || rawSubPlanName === 'PLAN_GRATUITO' || isCancelled;
  const isStorePlanDeactivated =
    !isFreePlan && subscription?.planIsActive === false;

  const currentPlanKey: 'gratuito' | PlanKey = useMemo(() => {
    if (isFreePlan) return 'gratuito';
    if (rawSubPlanName.includes('INICIAL')) return 'inicial';
    if (rawSubPlanName.includes('COMERCIAL')) return 'comercial';
    if (rawSubPlanName.includes('PREMIUM')) return 'premium';
    return 'gratuito';
  }, [isFreePlan, rawSubPlanName]);

  const currentPlanBadgeLabel = useMemo(() => {
    if (isStorePlanDeactivated) return 'PLAN INACTIVO';
    return CANONICAL_PLAN_META[currentPlanKey].name;
  }, [isStorePlanDeactivated, currentPlanKey]);

  const activeProductLimit: number | null = useMemo(() => {
    if (subscription && 'productLimit' in subscription && subscription.productLimit !== undefined) {
      return subscription.productLimit;
    }
    if (currentPlanKey === 'gratuito') return freePlanLimit;
    return plansConfig[currentPlanKey]?.productLimit ?? null;
  }, [subscription, currentPlanKey, freePlanLimit, plansConfig]);

  const activeProductsCount = useMemo(
    () => products.filter((p) => !p.isArchived).length,
    [products]
  );

  const formattedExpirySentence = useMemo(() => {
    if (isStorePlanDeactivated) {
      return 'Suscripción inactiva · Actualiza tu plan para reactivar la tienda';
    }
    if (currentPlanKey === 'gratuito') {
      return isCancelled
        ? 'Suscripción cancelada · Plan gratuito activo'
        : 'Plan gratuito permanente · Sin fecha de vencimiento';
    }
    if (!subscription?.planExpiryDate) {
      return 'Suscripción activa con renovación automática';
    }
    const d = new Date(subscription.planExpiryDate);
    if (isNaN(d.getTime())) {
      return `Tu próximo pago es el ${String(subscription.planExpiryDate)}`;
    }
    const label = d.toLocaleDateString('es-PE', {
      day: 'numeric',
      month: 'long',
    });
    return `Tu próximo pago es el ${label}`;
  }, [isStorePlanDeactivated, currentPlanKey, isCancelled, subscription?.planExpiryDate]);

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

  const triggerPronto = (label: string) => {
    notifyAction(`"${label}" estará disponible pronto`, 'pronto');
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
      name: plan.name,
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
    setCheckoutError('');
    setPaymentSuccess(false);
    setIsProcessingPayment(false);
  };

  const handleConfirmPayment = async () => {
    if (!canManageBilling) return;
    if (!checkoutPlan || isProcessingPayment) return;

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
      setPaymentSuccess(true);

      const newSubObj = {
        planName: checkoutPlan.name.toUpperCase().replace(/\s+/g, '_'),
        billingCycle: checkoutPlan.billingCycle,
        planExpiryDate:
          res.expiryDate || new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
        planIsActive: true,
        isCancelled: false,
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
      notifyAction(`${checkoutPlan.name} activado con éxito`, 'success');
    } catch (err: any) {
      setCheckoutError(err?.message || 'Error procesando el débito de saldo.');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  const handleConfirmCancelPlan = async () => {
    if (!canManageBilling) return;
    if (isCancellingPlan) return;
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
          resolvedFreeLimit === null ? 'Sin límite.' : `Hasta ${resolvedFreeLimit} productos.`,
        planConfigName: freePlanName,
        planConfigId: res.subscription?.planConfigId || 'plan_gratuito',
        planExpiryDate: null,
        planIsActive: true,
        isCancelled: false,
      });

      setShowCancelModal(false);
      notifyAction('Suscripción dada de baja · Pasaste al PLAN GRATUITO', 'success');
    } catch (err: any) {
      setCancelPlanError(err?.message || 'Error procesando la baja del plan.');
    } finally {
      setIsCancellingPlan(false);
    }
  };

  const inicialFeatures: PlanFeatureItem[] = [
    {
      label: 'Vendedor de IA en WhatsApp',
      info: 'Chatbot de WhatsApp conectado con inteligencia artificial para atender clientes y tomar pedidos 24/7.',
      isStar: true,
      icons: 'channels',
    },
    {
      label: 'Tienda web + inventario en línea',
      info: `Catálogo público conectado en tiempo real. Capacidad del plan: ${plansConfig.inicial.maxProducts}`,
      isStar: true,
    },
    {
      label: 'Pedidos ilimitados y seguimiento',
      info: 'Recepción de pedidos en tu panel con estados en vivo y enlace de seguimiento para tus clientes.',
      isStar: true,
    },
    {
      label: 'Promociones y pagos',
      info: 'Descuentos con código, promociones 2x1, regalos con compra y configuración de Yape/Plin o transferencia.',
      isStar: true,
    },
  ];

  const comercialFeatures: PlanFeatureItem[] = [
    {
      label: `Capacidad ampliada: ${plansConfig.comercial.maxProducts.replace(/\.$/, '')}`,
      info: 'Publica y administra más productos con variantes y control de stock.',
      isStar: true,
    },
    {
      label: 'Planilla Excel y carga masiva CSV',
      info: 'Actualiza precios, stocks, dimensiones e importa todo tu catálogo en segundos.',
      isStar: true,
    },
    {
      label: 'Reportes completos y exportación',
      info: 'Analítica de ventas por producto, categoría, método de pago y descarga en PDF/comanda.',
      isStar: true,
    },
    {
      label: 'Implementación presencial',
      info: 'Acompañamiento presencial de puesta en marcha.',
      isStar: true,
      pronto: true,
    },
    {
      label: '4 h al mes de consultoría 1:1',
      info: 'Sesiones mensuales personalizadas con especialistas.',
      isStar: true,
      pronto: true,
    },
    {
      label: 'Módulo de asesores',
      info: 'Gestión multiagente para asignar conversaciones a tu equipo de ventas.',
      isStar: true,
      pronto: true,
    },
    {
      label: 'Módulo de facturación',
      info: 'Emisión de comprobantes electrónicos conectada a tus pedidos.',
      pronto: true,
    },
    {
      label: 'Números de WhatsApp ilimitados',
      info: 'Conecta múltiples líneas de WhatsApp en una sola cuenta.',
      pronto: true,
    },
  ];

  const premiumFeatures: PlanFeatureItem[] = [
    {
      label: 'Productos ilimitados en el catálogo',
      info: 'Sin restricción en la cantidad de productos publicados en tu tienda.',
      isStar: true,
    },
    {
      label: 'Prioridad en soporte técnico',
      info: 'Atención prioritaria vía canal directo de WhatsApp de soporte.',
      isStar: true,
    },
    {
      label: 'Acompañamiento estratégico dedicado',
      info: 'Seguimiento semanal dedicado para escalar tus ventas.',
      isStar: true,
      pronto: true,
    },
  ];

  const renderProntoPill = (dark = false) => (
    <Badge
      variant="primary"
      appearance="light"
      size="xs"
      className={
        dark
          ? 'bg-emerald-400/15 text-emerald-200 border-emerald-400/30 rounded-full px-2'
          : 'rounded-full px-2'
      }
    >
      Pronto
    </Badge>
  );

  const renderFeatureRow = (
    item: PlanFeatureItem,
    keyId: string,
    dark = false
  ) => {
    const isInfoOpen = activeInfoKey === keyId;
    return (
      <div key={keyId} className="space-y-1">
        <div className="flex items-start justify-between gap-2 text-[0.875rem] md:text-[0.8125rem] leading-snug">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            {item.isStar ? (
              <IoStar
                className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                  item.pronto
                    ? dark
                      ? 'text-emerald-300/45'
                      : 'text-slate-400'
                    : dark
                      ? 'text-[#34d399]'
                      : 'text-[#164e43]'
                }`}
              />
            ) : (
              <IoCheckmarkOutline
                className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                  item.pronto
                    ? dark
                      ? 'text-emerald-300/45'
                      : 'text-slate-400'
                    : dark
                      ? 'text-[#34d399]'
                      : 'text-[#164e43]'
                }`}
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={
                    item.pronto
                      ? dark
                        ? 'text-white/60'
                        : 'text-slate-400'
                      : dark
                        ? 'text-white font-medium'
                        : 'text-slate-700 font-medium'
                  }
                >
                  {item.label}
                </span>
                {item.pronto && renderProntoPill(dark)}
              </div>

              {item.icons === 'channels' && (
                <div className="flex items-center gap-1.5 mt-1.5">
                  <span
                    title="WhatsApp activo"
                    className="w-5 h-5 rounded-full bg-emerald-50 border border-emerald-200 text-[#16a34a] flex items-center justify-center"
                  >
                    <IoLogoWhatsapp className="w-3 h-3" />
                  </span>
                  <span
                    title="Instagram (Pronto)"
                    className="w-5 h-5 rounded-full bg-slate-100 border border-slate-200 text-slate-400 flex items-center justify-center"
                  >
                    <IoLogoInstagram className="w-3 h-3" />
                  </span>
                  <span
                    title="Messenger (Pronto)"
                    className="w-5 h-5 rounded-full bg-slate-100 border border-slate-200 text-slate-400 flex items-center justify-center"
                  >
                    <MenuMessengerIcon className="w-3 h-3" />
                  </span>
                  <span
                    title="TikTok (Pronto)"
                    className="w-5 h-5 rounded-full bg-slate-100 border border-slate-200 text-slate-400 flex items-center justify-center"
                  >
                    <IoLogoTiktok className="w-3 h-3" />
                  </span>
                </div>
              )}
            </div>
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
                    ? 'text-white/40 hover:text-white/80 hover:bg-white/10'
                    : 'text-slate-400 hover:text-slate-700'
                }`}
              >
                <IoInformationCircleOutline className="w-4 h-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{item.info}</TooltipContent>
          </Tooltip>
        </div>

        {isInfoOpen && (
          <div
            className={`ml-5 px-2.5 py-1.5 rounded-lg text-xs md:text-[0.71875rem] leading-relaxed ${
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
      return `1 pago de S/ ${formatPriceNumber(p.totalPricePEN)}`;
    }
    if (billingCycle === 'trimestral') {
      return `Pago trimestral · total S/ ${formatPriceNumber(p.totalPricePEN)}`;
    }
    return `Pago anual · total S/ ${formatPriceNumber(p.totalPricePEN)}`;
  };

  return (
    <div className="w-full max-w-[92.5rem] mx-auto px-3 sm:px-4 pt-1.5 pb-3 space-y-2.5 sm:space-y-3 animate-fade-in">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h1 className="text-[1.375rem] md:text-2xl font-bold text-slate-900 tracking-tight leading-[1.25]">Planes</h1>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            if (onOpenHelp) {
              onOpenHelp();
            } else {
              triggerPronto('Centro de ayuda');
            }
          }}
          className="rounded-xl text-sm md:text-xs font-semibold whitespace-nowrap shrink-0 h-10 md:h-8"
        >
          <IoHelpCircleOutline className="w-4 h-4 text-slate-500" />
          <span>¿Necesitas ayuda?</span>
        </Button>
      </div>

      {!canManageBilling && (
        <Alert className="bg-amber-50/90 border-amber-200 text-amber-900 rounded-xl p-2.5">
          <IoInformationCircleOutline className="w-4 h-4 text-amber-700" />
          <AlertDescription className="text-xs font-medium text-amber-900">
            Solo lectura · Rol Usuario. Únicamente el propietario o un administrador puede activar, cambiar o dar de baja planes de suscripción.
          </AlertDescription>
        </Alert>
      )}

      {/* Section 1: Plan actual */}
      <Card className="rounded-2xl border-slate-200/90 py-3 px-4 sm:px-5 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">Plan actual</h2>
            <Badge
              variant={isStorePlanDeactivated ? 'destructive' : 'secondary'}
              appearance="solid"
              size="sm"
              className={`px-2 py-0.5 rounded-md text-xs md:text-[0.6875rem] font-bold tracking-wider uppercase whitespace-nowrap border-transparent ${
                isStorePlanDeactivated
                  ? 'bg-rose-600 text-white'
                  : CANONICAL_PLAN_META[currentPlanKey].badgeClass
              }`}
            >
              {currentPlanBadgeLabel}
            </Badge>
            <span className="text-xs text-slate-500">{formattedExpirySentence}</span>
          </div>

          {canManageBilling && currentPlanKey !== 'gratuito' && !isStorePlanDeactivated && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setCancelPlanError('');
                  setShowCancelModal(true);
                }}
                className="rounded-xl text-sm md:text-xs font-semibold whitespace-nowrap h-10 md:h-8"
              >
                Dar de baja
              </Button>
            </div>
          )}
        </div>

        {/* Active Catalog Limit Metric */}
        <div className="pt-0.5">
          <div className="space-y-0.5">
            <div className="text-xs font-medium text-slate-500">Productos</div>
            <div className="text-base sm:text-lg font-bold text-slate-900 tabular-nums">
              {activeProductsCount}
              <span className="text-xs sm:text-sm font-medium text-slate-400">
                {' '}
                / {activeProductLimit === null ? 'Sin límite' : activeProductLimit}
              </span>
            </div>
            <div className="flex items-center gap-1 text-xs md:text-[0.71875rem] text-slate-500">
              <span>Productos registrados en el catálogo</span>
              <IoInformationCircleOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </div>
          </div>
        </div>
      </Card>

      {/* Section 2: Todos los planes */}
      <section className="space-y-2.5 pt-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <h2 className="text-base sm:text-lg font-bold text-slate-900">Todos los planes</h2>

          {/* Billing Cycle Segmented Control (Radix Tabs) */}
          <Tabs
            value={billingCycle}
            onValueChange={(v) => setBillingCycle(v as BillingCycle)}
            className="self-start sm:self-auto max-w-full"
          >
            <TabsList className="inline-flex items-center p-1 rounded-full bg-white border border-slate-200/90 shadow-2xs max-w-full overflow-x-auto no-scrollbar h-auto">
              <TabsTrigger
                value="mensual"
                className="px-3.5 md:px-4 py-2 md:py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:text-slate-900 data-[state=active]:bg-[#164e43] data-[state=active]:text-white"
              >
                Mensual
              </TabsTrigger>

              <TabsTrigger
                value="trimestral"
                className="inline-flex items-center gap-1.5 px-3.5 md:px-4 py-2 md:py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:text-slate-900 data-[state=active]:bg-[#164e43] data-[state=active]:text-white"
              >
                <span>Trimestral</span>
                {maxTrimestralDiscount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-xs md:text-[0.625rem] font-bold leading-none tabular-nums ${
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
                className="inline-flex items-center gap-1.5 px-4 py-2 md:py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:text-slate-900 data-[state=active]:bg-[#164e43] data-[state=active]:text-white"
              >
                <span>Anual</span>
                {maxAnualDiscount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-xs md:text-[0.625rem] font-bold leading-none tabular-nums ${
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
            <div className="space-y-3.5">
              <div>
                <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs md:text-[0.6875rem] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.inicial.badgeClass}`}>
                  {CANONICAL_PLAN_META.inicial.name}
                </span>
                <p className="hidden md:block text-xs text-slate-500 mt-2 leading-snug">
                  Para perfiles digitales y negocios que recién empiezan.
                </p>
              </div>

              <div className="text-center space-y-1 py-0.5">
                <div className="flex items-baseline justify-center gap-1 tabular-nums">
                  <span className="text-2xl sm:text-3xl font-bold text-slate-900">
                    S/ {formatPriceNumber(plansConfig.inicial.pricing[billingCycle].monthlyRatePEN)}
                  </span>
                  <span className="text-xs text-slate-500">/por mes</span>
                </div>
                <div className="text-xs text-slate-400 tabular-nums">
                  {getBillingSubline('inicial')}
                </div>
                <div className="text-xs font-semibold text-slate-800 pt-0.5">
                  {plansConfig.inicial.maxProducts}
                </div>
              </div>

              <div>
                <Button
                  type="button"
                  disabled={!canManageBilling}
                  onClick={() => handleStartCheckout('inicial')}
                  className="w-full h-11 md:h-9 rounded-xl bg-[#164e43] hover:bg-[#123f36] text-white text-sm md:text-xs font-bold disabled:opacity-50"
                >
                  <span>
                    {currentPlanKey === 'inicial' && !isStorePlanDeactivated
                      ? 'Seguir en PLAN INICIAL'
                      : 'Elegir PLAN INICIAL'}
                  </span>
                  <IoArrowForwardOutline className="w-3.5 h-3.5" />
                </Button>
                <p className="hidden md:block text-xs md:text-[0.6875rem] text-slate-400 text-center mt-1.5">
                  Cancela o cambia de plan cuando quieras.
                </p>
              </div>

              <div className="pt-2.5 border-t border-slate-100 space-y-2.5">
                <div className="px-3 py-1.5 rounded-lg bg-[#f0fdf4] text-[#164e43] text-xs font-semibold flex items-center gap-1.5">
                  <IoSparklesOutline className="w-3.5 h-3.5 shrink-0" />
                  <span>Todo lo que necesitas para vender por chat:</span>
                </div>
                <div className="space-y-2.5">
                  {inicialFeatures.slice(0, 4).map((item, idx) =>
                    renderFeatureRow(item, `inicial-${idx}`, false)
                  )}
                </div>
                {inicialFeatures.length > 4 && (
                  <Collapsible
                    open={Boolean(expandedPlanFeatures.inicial)}
                    onOpenChange={(open) =>
                      setExpandedPlanFeatures((prev) => ({ ...prev, inicial: open }))
                    }
                  >
                    <CollapsibleContent className="space-y-2.5 pb-2 animate-fade-in">
                      {inicialFeatures.slice(4).map((item, idx) =>
                        renderFeatureRow(item, `inicial-extra-${idx}`, false)
                      )}
                    </CollapsibleContent>
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#164e43] hover:underline cursor-pointer"
                      >
                        <span>
                          {expandedPlanFeatures.inicial
                            ? 'Ocultar funciones'
                            : `Ver ${inicialFeatures.length - 4} funciones más`}
                        </span>
                        <IoChevronDownOutline
                          className={`w-3.5 h-3.5 transition-transform ${
                            expandedPlanFeatures.inicial ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    </CollapsibleTrigger>
                  </Collapsible>
                )}
              </div>
            </div>
          </div>

          {/* Card 2: Comercial (Más popular) */}
          <div className="p-4 sm:p-5 flex flex-col justify-between bg-white">
            <div className="space-y-3.5">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs md:text-[0.6875rem] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.comercial.badgeClass}`}>
                    {CANONICAL_PLAN_META.comercial.name}
                  </span>
                  <Badge variant="primary" appearance="light" size="xs" className="rounded-full">
                    Más popular
                  </Badge>
                </div>
                <p className="hidden md:block text-xs text-slate-500 mt-2 leading-snug">
                  Para negocios que quieren consolidar sus ventas y catálogo en línea.
                </p>
              </div>

              <div className="text-center space-y-1 py-0.5">
                <div className="flex items-baseline justify-center gap-1 tabular-nums">
                  <span className="text-2xl sm:text-3xl font-bold text-slate-900">
                    S/ {formatPriceNumber(plansConfig.comercial.pricing[billingCycle].monthlyRatePEN)}
                  </span>
                  <span className="text-xs text-slate-500">/por mes</span>
                </div>
                <div className="text-xs text-slate-400 tabular-nums">
                  {getBillingSubline('comercial')}
                </div>
                <div className="text-xs font-semibold text-slate-800 pt-0.5">
                  {plansConfig.comercial.maxProducts}
                </div>
              </div>

              <div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!canManageBilling}
                  onClick={() => handleStartCheckout('comercial')}
                  className="w-full h-11 md:h-9 rounded-xl bg-slate-100 hover:bg-[#164e43] text-slate-900 hover:text-white text-sm md:text-xs font-bold disabled:opacity-50"
                >
                  <span>
                    {currentPlanKey === 'comercial' && !isStorePlanDeactivated
                      ? 'Seguir en PLAN COMERCIAL'
                      : 'Elegir PLAN COMERCIAL'}
                  </span>
                  <IoArrowForwardOutline className="w-3.5 h-3.5" />
                </Button>
                <p className="hidden md:block text-xs md:text-[0.6875rem] text-slate-400 text-center mt-1.5">
                  Activación inmediata con tu Saldo LIDINI.
                </p>
              </div>

              <div className="pt-2.5 border-t border-slate-100 space-y-2.5">
                <div className="px-3 py-1.5 rounded-lg bg-[#f0fdf4] text-[#164e43] text-xs font-semibold flex items-center gap-1.5">
                  <IoSparklesOutline className="w-3.5 h-3.5 shrink-0" />
                  <span>Todo lo de PLAN INICIAL, y además:</span>
                </div>
                <div className="space-y-2.5">
                  {comercialFeatures.slice(0, 4).map((item, idx) =>
                    renderFeatureRow(item, `comercial-${idx}`, false)
                  )}
                </div>
                {comercialFeatures.length > 4 && (
                  <Collapsible
                    open={Boolean(expandedPlanFeatures.comercial)}
                    onOpenChange={(open) =>
                      setExpandedPlanFeatures((prev) => ({ ...prev, comercial: open }))
                    }
                  >
                    <CollapsibleContent className="space-y-2.5 pb-2 animate-fade-in">
                      {comercialFeatures.slice(4).map((item, idx) =>
                        renderFeatureRow(item, `comercial-extra-${idx}`, false)
                      )}
                    </CollapsibleContent>
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#164e43] hover:underline cursor-pointer"
                      >
                        <span>
                          {expandedPlanFeatures.comercial
                            ? 'Ocultar funciones'
                            : `Ver ${comercialFeatures.length - 4} funciones más`}
                        </span>
                        <IoChevronDownOutline
                          className={`w-3.5 h-3.5 transition-transform ${
                            expandedPlanFeatures.comercial ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    </CollapsibleTrigger>
                  </Collapsible>
                )}
              </div>
            </div>
          </div>

          {/* Card 3: Premium */}
          <div className="p-4 sm:p-5 flex flex-col justify-between bg-[#062019] text-white">
            <div className="space-y-3.5">
              <div>
                <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs md:text-[0.6875rem] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.premium.badgeClass}`}>
                  {CANONICAL_PLAN_META.premium.name}
                </span>
                <p className="hidden md:block text-xs text-emerald-100/75 mt-2 leading-snug">
                  Para negocios que quieren escalar sin límites de catálogo.
                </p>
              </div>

              <div className="text-center space-y-1 py-0.5">
                <div className="flex items-baseline justify-center gap-1 tabular-nums">
                  <span className="text-2xl sm:text-3xl font-bold text-white">
                    S/ {formatPriceNumber(plansConfig.premium.pricing[billingCycle].monthlyRatePEN)}
                  </span>
                  <span className="text-xs text-emerald-100/70">/por mes</span>
                </div>
                <div className="text-xs text-emerald-100/60 tabular-nums">
                  {getBillingSubline('premium')}
                </div>
                <div className="text-xs font-semibold text-[#34d399] pt-0.5">
                  {plansConfig.premium.maxProducts}
                </div>
              </div>

              <div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!canManageBilling}
                  onClick={() => handleStartCheckout('premium')}
                  className="w-full h-11 md:h-9 rounded-xl bg-white/10 hover:bg-[#a855f7] text-white hover:text-white border-white/20 text-sm md:text-xs font-bold disabled:opacity-50"
                >
                  <span>
                    {currentPlanKey === 'premium' && !isStorePlanDeactivated
                      ? 'Seguir en PLAN PREMIUM'
                      : 'Elegir PLAN PREMIUM'}
                  </span>
                  <IoArrowForwardOutline className="w-3.5 h-3.5" />
                </Button>
                <p className="hidden md:block text-xs md:text-[0.6875rem] text-emerald-100/50 text-center mt-1.5">
                  Catálogo sin tope de productos ni variantes.
                </p>
              </div>

              <div className="pt-2.5 border-t border-white/10 space-y-2.5">
                <div className="px-3 py-1.5 rounded-lg bg-white/10 text-emerald-200 text-xs font-semibold flex items-center gap-1.5">
                  <IoSparklesOutline className="w-3.5 h-3.5 shrink-0" />
                  <span>Todo lo de PLAN COMERCIAL, y además:</span>
                </div>
                <div className="space-y-2.5">
                  {premiumFeatures.slice(0, 4).map((item, idx) =>
                    renderFeatureRow(item, `premium-${idx}`, true)
                  )}
                </div>
                {premiumFeatures.length > 4 && (
                  <Collapsible
                    open={Boolean(expandedPlanFeatures.premium)}
                    onOpenChange={(open) =>
                      setExpandedPlanFeatures((prev) => ({ ...prev, premium: open }))
                    }
                  >
                    <CollapsibleContent className="space-y-2.5 pb-2 animate-fade-in">
                      {premiumFeatures.slice(4).map((item, idx) =>
                        renderFeatureRow(item, `premium-extra-${idx}`, true)
                      )}
                    </CollapsibleContent>
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#34d399] hover:underline cursor-pointer"
                      >
                        <span>
                          {expandedPlanFeatures.premium
                            ? 'Ocultar funciones'
                            : `Ver ${premiumFeatures.length - 4} funciones más`}
                        </span>
                        <IoChevronDownOutline
                          className={`w-3.5 h-3.5 transition-transform ${
                            expandedPlanFeatures.premium ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    </CollapsibleTrigger>
                  </Collapsible>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Comparison Accordion Button */}
        <div className="flex flex-col items-center gap-2.5 pt-0.5">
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
              <span>¿Quieres ver el detalle comparativo entre planes? Míralo aquí</span>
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
                      <TableHead className="py-2 px-3 font-semibold text-slate-600 normal-case tracking-normal">Característica</TableHead>
                      <TableHead className="py-2 px-3 normal-case tracking-normal">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs md:text-[0.6875rem] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.gratuito.badgeClass}`}>
                          {CANONICAL_PLAN_META.gratuito.name}
                        </span>
                      </TableHead>
                      <TableHead className="py-2 px-3 normal-case tracking-normal">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs md:text-[0.6875rem] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.inicial.badgeClass}`}>
                          {CANONICAL_PLAN_META.inicial.name}
                        </span>
                      </TableHead>
                      <TableHead className="py-2 px-3 normal-case tracking-normal">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs md:text-[0.6875rem] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.comercial.badgeClass}`}>
                          {CANONICAL_PLAN_META.comercial.name}
                        </span>
                      </TableHead>
                      <TableHead className="py-2 px-3 normal-case tracking-normal">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs md:text-[0.6875rem] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.premium.badgeClass}`}>
                          {CANONICAL_PLAN_META.premium.name}
                        </span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="tabular-nums">
                    <TableRow>
                      <TableCell className="py-2 px-3 font-medium text-slate-700">Precio ({billingCycle})</TableCell>
                      <TableCell className="py-2 px-3 text-slate-500">S/ 0.00</TableCell>
                      <TableCell className="py-2 px-3 font-bold text-slate-900">
                        S/ {formatPriceNumber(plansConfig.inicial.pricing[billingCycle].monthlyRatePEN)}/mes
                      </TableCell>
                      <TableCell className="py-2 px-3 font-bold text-slate-900">
                        S/ {formatPriceNumber(plansConfig.comercial.pricing[billingCycle].monthlyRatePEN)}/mes
                      </TableCell>
                      <TableCell className="py-2 px-3 font-bold text-slate-900">
                        S/ {formatPriceNumber(plansConfig.premium.pricing[billingCycle].monthlyRatePEN)}/mes
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="py-2 px-3 font-medium text-slate-700">Productos en catálogo</TableCell>
                      <TableCell className="py-2 px-3 text-slate-600">
                        {freePlanLimit === null ? 'Sin límite' : `Hasta ${freePlanLimit}`}
                      </TableCell>
                      <TableCell className="py-2 px-3 text-slate-700">{plansConfig.inicial.maxProducts}</TableCell>
                      <TableCell className="py-2 px-3 text-slate-700">{plansConfig.comercial.maxProducts}</TableCell>
                      <TableCell className="py-2 px-3 font-semibold text-[#164e43]">
                        {plansConfig.premium.maxProducts}
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="py-2 px-3 font-medium text-slate-700">Chatbot WhatsApp con IA</TableCell>
                      <TableCell className="py-2 px-3 text-[#164e43] font-semibold">Incluido</TableCell>
                      <TableCell className="py-2 px-3 text-[#164e43] font-semibold">Incluido</TableCell>
                      <TableCell className="py-2 px-3 text-[#164e43] font-semibold">Incluido</TableCell>
                      <TableCell className="py-2 px-3 text-[#164e43] font-semibold">Incluido</TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="py-2 px-3 font-medium text-slate-700">Promociones y descuentos</TableCell>
                      <TableCell className="py-2 px-3 text-[#164e43] font-semibold">Incluido</TableCell>
                      <TableCell className="py-2 px-3 text-[#164e43] font-semibold">Incluido</TableCell>
                      <TableCell className="py-2 px-3 text-[#164e43] font-semibold">Incluido</TableCell>
                      <TableCell className="py-2 px-3 text-[#164e43] font-semibold">Incluido</TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="py-2 px-3 font-medium text-slate-700">
                        Módulo de asesores / Facturación
                      </TableCell>
                      <TableCell className="py-2 px-3 text-slate-400">Pronto</TableCell>
                      <TableCell className="py-2 px-3 text-slate-400">Pronto</TableCell>
                      <TableCell className="py-2 px-3 text-slate-400">Pronto</TableCell>
                      <TableCell className="py-2 px-3 text-slate-400">Pronto</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </section>

      {/* Section 5: Asesoría con un experto */}
      <section className="space-y-2 pt-1">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900">Asesoría con un experto</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Configúralo con alguien de nuestro equipo y sal a vender hoy.
          </p>
        </div>

        <Card className="rounded-2xl border-slate-200/90 p-3.5 sm:p-5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2 flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="w-6 h-6 rounded-lg bg-[#062019] text-white text-xs md:text-[0.625rem] font-black flex items-center justify-center shrink-0">
                L!
              </div>
              <span className="text-xs md:text-[0.6875rem] font-bold uppercase tracking-wider text-[#164e43]">
                EXPERTO CERTIFICADO LIDINI
              </span>
              {renderProntoPill()}
            </div>

            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Asesoría de implementación de tu vendedor IA
              </h3>
              <p className="hidden md:block text-xs text-slate-500 mt-0.5">
                Una hora por videollamada con un experto de LIDINI para dejar tu catálogo y vendedor listos para vender.
              </p>
            </div>

            <div className="space-y-1 pt-0.5 text-xs text-slate-700">
              <div className="flex items-center gap-2">
                <IoCheckmarkOutline className="w-3.5 h-3.5 text-[#16a34a] shrink-0" />
                <span>Tu catálogo y variantes listos para vender</span>
              </div>
              <div className="flex items-center gap-2">
                <IoCheckmarkOutline className="w-3.5 h-3.5 text-[#16a34a] shrink-0" />
                <span>Reglas de venta y tono de tu vendedor ajustados</span>
              </div>
              <div className="flex items-center gap-2">
                <IoCheckmarkOutline className="w-3.5 h-3.5 text-[#16a34a] shrink-0" />
                <span>WhatsApp conectado y una venta de prueba hecha</span>
              </div>
            </div>
          </div>

          <div className="lg:w-60 lg:pl-5 lg:border-l border-slate-100 space-y-2 shrink-0">
            <div className="tabular-nums">
              <div className="text-xl sm:text-2xl font-bold text-slate-900">US$ 50</div>
              <div className="text-xs text-slate-400">1 hora · pago único</div>
            </div>

            <Button
              type="button"
              onClick={() => triggerPronto('Asesoría con un experto')}
              className="w-full h-11 md:h-9 rounded-xl bg-[#164e43] hover:bg-[#123f36] text-white text-sm md:text-xs font-bold gap-2"
            >
              <span>Agendar asesoría</span>
              <span className="px-1.5 py-0.5 rounded-full bg-white/15 text-xs md:text-[0.625rem] font-semibold">
                Pronto
              </span>
            </Button>

            <p className="hidden md:block text-xs md:text-[0.6875rem] text-slate-400 text-center">
              Eliges el día y pagas al reservar
            </p>
          </div>
        </Card>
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
            className="w-full sm:w-[28.75rem] sm:max-w-full p-0 flex flex-col overflow-hidden z-[111]"
          >
            <SheetTitle className="sr-only">
              Activar {checkoutPlan.name}
            </SheetTitle>
            <SheetDescription className="sr-only">
              Resumen de suscripción y pago con tu saldo LIDINI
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

                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span
                        className={`px-2 py-0.5 text-xs font-bold rounded-lg ${checkoutPlan.badgeBg} ${checkoutPlan.badgeText}`}
                      >
                        {checkoutPlan.name}
                      </span>
                      <span className="text-xs font-bold text-slate-800 uppercase">
                        Facturación {checkoutPlan.billingCycle}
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

                  <div className="space-y-2">
                    <Label className="block text-xs font-bold text-slate-800">
                      Método de pago
                    </Label>

                    <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                          <IoWalletOutline className="w-4 h-4 text-[#164e43]" />
                          Mi Saldo
                        </span>
                        <span className="text-sm font-bold text-slate-900 bg-white px-2.5 py-0.5 rounded-lg border border-emerald-200 tabular-nums">
                          S/ {formatPriceNumber(userBalance)}
                        </span>
                      </div>

                      {userBalance >= checkoutPlan.totalPrice ? (
                        <Alert className="p-2.5 bg-white border-emerald-200 text-xs text-emerald-900">
                          <IoCheckmarkCircle className="w-4 h-4 text-[#16a34a]" />
                          <AlertDescription className="text-xs text-emerald-900 font-medium">
                            Saldo suficiente disponible para activación inmediata.
                          </AlertDescription>
                        </Alert>
                      ) : (
                        <Alert className="p-2.5 bg-amber-50 border-amber-200 text-xs text-amber-900">
                          <AlertDescription className="col-span-full text-xs text-amber-900 space-y-1.5 w-full">
                            <p className="font-bold text-amber-950">
                              Saldo insuficiente para esta compra
                            </p>
                            <p className="text-xs text-amber-800 leading-snug tabular-nums">
                              Te faltan{' '}
                              <strong>
                                S/ {formatPriceNumber(checkoutPlan.totalPrice - userBalance)} PEN
                              </strong>
                              . Puedes recargar saldo en tu cuenta para activar este plan.
                            </p>
                            {onOpenBalanceModal && (
                              <Button
                                type="button"
                                size="sm"
                                onClick={onOpenBalanceModal}
                              >
                                <IoWalletOutline className="w-3.5 h-3.5" />
                                <span>Recargar mi saldo ahora</span>
                              </Button>
                            )}
                          </AlertDescription>
                        </Alert>
                      )}
                    </div>

                    {checkoutError && (
                      <Alert variant="destructive" className="p-2.5 bg-rose-50 border-rose-200 rounded-xl text-rose-800">
                        <IoCloseOutline className="w-4 h-4 text-rose-600" />
                        <AlertDescription className="text-xs text-rose-800 font-medium leading-snug">
                          {checkoutError}
                        </AlertDescription>
                      </Alert>
                    )}
                  </div>
                </div>

                <div className="p-3.5 sm:p-4 border-t border-slate-200 bg-white shrink-0">
                  {userBalance >= checkoutPlan.totalPrice ? (
                    <Button
                      type="button"
                      size="default"
                      onClick={handleConfirmPayment}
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
                          <span>Activar Plan</span>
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
                  <h3 className="text-base sm:text-lg font-bold text-slate-900">¡Pago realizado con éxito!</h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Tu suscripción a <strong className="font-bold text-slate-900">{checkoutPlan.name}</strong> ya se encuentra activa.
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
                    <span className="text-slate-500">Importe pagado:</span>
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

      {/* Cancel Subscription Modal (Radix AlertDialog) */}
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
          <AlertDialogDescription className="text-xs text-slate-600 leading-snug">
            Al dar de baja tu suscripción pasarás al{' '}
            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs md:text-[0.6875rem] font-bold tracking-wider uppercase align-middle ${CANONICAL_PLAN_META.gratuito.badgeClass}`}>
              {freePlanName}
            </span>
            . Los productos que excedan el límite gratuito quedarán archivados automáticamente hasta que vuelvas a mejorar tu plan.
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
              {isCancellingPlan ? 'Procesando...' : 'Confirmar baja'}
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
