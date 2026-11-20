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
import { fetchPublicPlans } from '../services/saasPublicService';
import { useLiveSync } from '../hooks/useLiveSync';
import { usePublicPlansQuery, useInvalidatePlatformQueries } from '../hooks/usePlatformQueries';
import { notifyAction } from '../components/ActionToast';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '../components/ui/tooltip';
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
  IoLogoInstagram,
  IoLogoTiktok,
  IoLogoWhatsapp,
  IoSparklesOutline,
  IoStar,
  IoWalletOutline,
  MenuMessengerIcon,
  MenuMetaAdsIcon,
} from '../components/Icons';

import { isPlainLeftClick, pathFromState } from '../routing/dashboardRoutes';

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
  icons?: 'channels' | 'meta';
}

const EXTRA_CONVERSATION_TIERS = [
  { count: 1000, label: '1000', totalUSD: 66, perConv: '$0,066' },
  { count: 2500, label: '2500', totalUSD: 155, perConv: '$0,062' },
  { count: 3500, label: '3500', totalUSD: 206, perConv: '$0,059' },
  { count: 5000, label: '5000', totalUSD: 280, perConv: '$0,056' },
  { count: 8000, label: '8000', totalUSD: 424, perConv: '$0,053' },
  { count: 10000, label: '10.000', totalUSD: 500, perConv: '$0,050' },
  { count: 15000, label: '15.000', totalUSD: 705, perConv: '$0,047' },
];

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
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('trimestral');
  const [extraConvStep, setExtraConvStep] = useState<number>(0);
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

  const { data: publicPlansRows = [] } = usePublicPlansQuery(true);
  const { invalidatePublicPlans } = useInvalidatePlatformQueries();

  const { plansConfig, freePlanLimit, freePlanName } = useMemo(() => {
    let resolvedFreeLimit: number | null = 25;
    let resolvedFreeName = 'Plan Gratuito';

    const nextConfig: Record<PlanKey, PlanDefinition> = {
      inicial: { ...PLANS_CONFIG.inicial },
      comercial: { ...PLANS_CONFIG.comercial },
      premium: { ...PLANS_CONFIG.premium },
    };

    publicPlansRows.forEach((p: any) => {
      const rawKey = String(p.planKey || '').toLowerCase();
      if (rawKey === 'gratuito') {
        resolvedFreeLimit = p.productLimit ?? null;
        if (p.name) resolvedFreeName = p.name;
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

      nextConfig[key] = {
        ...nextConfig[key],
        name: p.name || nextConfig[key].name,
        productLimit: p.productLimit ?? null,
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
      freePlanName: resolvedFreeName,
    };
  }, [publicPlansRows]);

  useLiveSync({
    enabled: Boolean(settings?.id || settings?.username),
    channelName: `plans-view-live-${settings?.id || settings?.username || 'global'}`,
    tables: [{ table: 'plans' }],
    onSync: async () => {
      await fetchPublicPlans(true);
      await invalidatePublicPlans();
    },
    syncOnMount: false,
    pollMs: checkoutPlan ? 10000 : 25000,
    safetyPollMs: 60000,
  });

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
    if (isStorePlanDeactivated) return 'LIDINI Inactivo';
    if (currentPlanKey === 'inicial') return 'LIDINI Inicial';
    if (currentPlanKey === 'comercial') return 'LIDINI Comercial';
    if (currentPlanKey === 'premium') return 'LIDINI Premium';
    return `LIDINI ${freePlanName.replace(/^Plan\s+/i, '') || 'Gratuito'}`;
  }, [isStorePlanDeactivated, currentPlanKey, freePlanName]);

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
    if (!checkoutPlan || isProcessingPayment) return;

    const totalPEN = checkoutPlan.totalPrice;
    if (userBalance < totalPEN) {
      setCheckoutError(
        `Saldo insuficiente. Tu saldo es S/ ${userBalance.toFixed(2)} y el plan cuesta S/ ${totalPEN.toFixed(2)}.`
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
      notifyAction('Suscripción dada de baja · Pasaste al Plan Gratuito', 'success');
    } catch (err: any) {
      setCancelPlanError(err?.message || 'Error procesando la baja del plan.');
    } finally {
      setIsCancellingPlan(false);
    }
  };

  const selectedTier = EXTRA_CONVERSATION_TIERS[extraConvStep] || EXTRA_CONVERSATION_TIERS[0];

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
    {
      label: 'Métricas con Pixel + Meta Ads',
      info: 'Integración de conversiones con Meta Ads.',
      isStar: true,
      icons: 'meta',
      pronto: true,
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
      label: 'Gestionamos tu publicidad en Meta Ads',
      info: 'Administración de campañas y optimización de anuncios en Meta.',
      isStar: true,
      icons: 'meta',
      pronto: true,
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
        <div className="flex items-start justify-between gap-2 text-[13px] leading-snug">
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

              {item.icons === 'meta' && (
                <span
                  title="Meta Ads (Pronto)"
                  className={`inline-flex items-center justify-center w-5 h-5 rounded-full mt-1 ${
                    dark
                      ? 'bg-white/10 text-emerald-200/70'
                      : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  <MenuMetaAdsIcon className="w-3.5 h-3.5" />
                </span>
              )}
            </div>
          </div>

          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => setActiveInfoKey(isInfoOpen ? null : keyId)}
                aria-label={`Más información sobre ${item.label}`}
                className={`p-0.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                  dark
                    ? 'text-white/40 hover:text-white/80'
                    : 'text-slate-400 hover:text-slate-700'
                }`}
              >
                <IoInformationCircleOutline className="w-4 h-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{item.info}</TooltipContent>
          </Tooltip>
        </div>

        {isInfoOpen && (
          <div
            className={`ml-5 px-2.5 py-1.5 rounded-lg text-[11.5px] leading-relaxed ${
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
      return `1 pago de S/ ${p.totalPricePEN.toFixed(2)}`;
    }
    if (billingCycle === 'trimestral') {
      return `Pago trimestral · total S/ ${p.totalPricePEN.toFixed(2)}`;
    }
    return `Pago anual · total S/ ${p.totalPricePEN.toFixed(2)}`;
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-2 pb-12 space-y-6 animate-fade-in">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Planes</h1>

        <button
          type="button"
          onClick={() => {
            if (onOpenHelp) {
              onOpenHelp();
            } else {
              triggerPronto('Centro de ayuda');
            }
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <IoHelpCircleOutline className="w-4 h-4 text-slate-500" />
          <span>¿Necesitas ayuda?</span>
        </button>
      </div>

      {/* Section 1: Plan actual */}
      <section className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-2xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h2 className="text-lg font-bold text-slate-900">Plan actual</h2>
            <span
              className={`px-2.5 py-1 rounded-lg text-xs font-bold tracking-tight whitespace-nowrap ${
                isStorePlanDeactivated
                  ? 'bg-rose-600 text-white'
                  : currentPlanKey === 'premium'
                    ? 'bg-[#062019] text-white'
                    : currentPlanKey === 'comercial' || currentPlanKey === 'inicial'
                      ? 'bg-[#164e43] text-white'
                      : 'bg-[#f0fdf4] text-[#164e43] border border-emerald-200'
              }`}
            >
              {currentPlanBadgeLabel}
            </span>
            <span className="text-xs text-slate-500">{formattedExpirySentence}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {currentPlanKey !== 'gratuito' && !isStorePlanDeactivated && (
              <button
                type="button"
                onClick={() => {
                  setCancelPlanError('');
                  setShowCancelModal(true);
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Dar de baja
              </button>
            )}

            <button
              type="button"
              onClick={() => triggerPronto('Gestionar métodos de pago')}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <IoCardOutline className="w-4 h-4 text-slate-500 shrink-0" />
              <span>Gestionar métodos de pago</span>
              {renderProntoPill()}
            </button>
          </div>
        </div>

        {/* 3 Metric Columns */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-1 pb-4 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Conversaciones mensuales</span>
              {renderProntoPill()}
            </div>
            <div className="text-lg font-bold text-slate-400 tabular-nums">—</div>
            <div className="flex items-center gap-1 text-xs text-slate-400">
              <span>Conversaciones en tu plan</span>
              <IoInformationCircleOutline className="w-3.5 h-3.5 shrink-0" />
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-500">Productos</div>
            <div className="text-lg font-bold text-slate-900 tabular-nums">
              {activeProductsCount}
              <span className="text-sm font-medium text-slate-400">
                {' '}
                / {activeProductLimit === null ? 'Sin límite' : activeProductLimit}
              </span>
            </div>
            <div className="flex items-center gap-1 text-xs text-slate-500">
              <span>Productos registrados en el catálogo</span>
              <IoInformationCircleOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Asesor de Negocio</span>
              {renderProntoPill()}
            </div>
            <div className="text-lg font-bold text-slate-400 tabular-nums">—</div>
            <div className="flex items-center gap-1 text-xs text-slate-400">
              <span>mensajes/día</span>
              <IoInformationCircleOutline className="w-3.5 h-3.5 shrink-0" />
            </div>
          </div>
        </div>

        {/* Conversaciones adicionales toggle row (Pronto) */}
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-800">
                Conversaciones adicionales
              </span>
              {renderProntoPill()}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Al llegar al 100% de tu plan, tu vendedor sigue atendiendo tus conversaciones con tarifa adicional.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={false}
            onClick={() => triggerPronto('Conversaciones adicionales')}
            className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-slate-200 cursor-pointer transition-colors"
            title="Disponible pronto"
          >
            <span className="inline-block h-4.5 w-4.5 translate-x-1 rounded-full bg-white shadow-xs" />
          </button>
        </div>
      </section>

      {/* Section 2: Saldo WhatsApp */}
      <section className="bg-white rounded-2xl border border-slate-200/90 px-5 py-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Saldo WhatsApp</span>
            {renderProntoPill()}
          </div>
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <span>Sin saldo</span>
          </div>
          <p className="text-xs text-slate-500">
            Aparte de las conversaciones del plan · Tu saldo de plataforma disponible:{' '}
            <strong className="text-[#164e43] tabular-nums">
              S/ {userBalance.toFixed(2)}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenBalanceModal && (
            <button
              type="button"
              onClick={onOpenBalanceModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#f0fdf4] hover:bg-emerald-100/80 text-[#164e43] border border-emerald-200/80 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <IoWalletOutline className="w-4 h-4 shrink-0" />
              <span>Mi Saldo (S/ {userBalance.toFixed(2)})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => triggerPronto('Saldo WhatsApp')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Ver Saldo WhatsApp</span>
            <IoArrowForwardOutline className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* Section 3: Comprar más conversaciones */}
      <section className="space-y-3 pt-1">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">Comprar más conversaciones</h2>
            {renderProntoPill()}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Agrega conversaciones extra a tu plan. Se cobran todos los meses junto con tu suscripción.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          {/* Left slider */}
          <div className="flex-1 space-y-5">
            <p className="text-sm font-semibold text-slate-900">
              ¿Cuántas conversaciones extra necesitas al mes?
            </p>

            <div className="relative pt-1">
              <input
                type="range"
                min={0}
                max={EXTRA_CONVERSATION_TIERS.length - 1}
                step={1}
                value={extraConvStep}
                onChange={(e) => setExtraConvStep(Number(e.target.value))}
                aria-label="Cantidad de conversaciones extra al mes"
                className="w-full accent-[#164e43] cursor-pointer h-1.5 bg-slate-200 rounded-lg"
              />
              <div className="grid grid-cols-7 mt-2 text-center">
                {EXTRA_CONVERSATION_TIERS.map((tier, idx) => (
                  <button
                    key={tier.count}
                    type="button"
                    onClick={() => setExtraConvStep(idx)}
                    className={`text-[11px] sm:text-xs tabular-nums transition-colors cursor-pointer ${
                      idx === extraConvStep
                        ? 'font-bold text-[#164e43]'
                        : 'font-medium text-slate-400 hover:text-slate-700'
                    }`}
                  >
                    {tier.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right summary */}
          <div className="lg:w-72 lg:pl-6 lg:border-l border-slate-100 space-y-2.5 shrink-0">
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span className="text-2xl font-bold text-slate-900">{selectedTier.count}</span>
              <span className="text-xs text-slate-500">conversaciones</span>
            </div>
            <div>
              <div className="flex items-baseline gap-1 tabular-nums">
                <span className="text-lg font-bold text-slate-900">
                  US$ {selectedTier.totalUSD}
                </span>
                <span className="text-xs text-slate-500">/mes</span>
              </div>
              <p className="text-[11.5px] text-slate-400 tabular-nums">
                {selectedTier.perConv} por conversación
              </p>
            </div>
            <p className="text-[11.5px] text-slate-500 leading-relaxed">
              El primer mes se cobra proporcional a los días que faltan para tu renovación.
            </p>
            <button
              type="button"
              onClick={() => triggerPronto('Comprar más conversaciones')}
              className="w-full py-2.5 px-4 rounded-xl bg-[#164e43] hover:bg-[#123f36] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>Comprar {selectedTier.count} conversaciones</span>
              <span className="px-1.5 py-0.5 rounded-full bg-white/15 text-[10px] font-semibold">
                Pronto
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Section 4: Todos los planes */}
      <section className="space-y-5 pt-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h2 className="text-lg font-bold text-slate-900">Todos los planes</h2>

          {/* Billing Cycle Segmented Control (Radix Tabs) */}
          <Tabs
            value={billingCycle}
            onValueChange={(v) => setBillingCycle(v as BillingCycle)}
            className="self-start sm:self-auto max-w-full"
          >
            <TabsList className="inline-flex items-center p-1 rounded-full bg-white border border-slate-200/90 shadow-2xs max-w-full overflow-x-auto no-scrollbar h-auto">
              <TabsTrigger
                value="mensual"
                className="px-3 sm:px-4 py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:text-slate-900 data-[state=active]:bg-[#164e43] data-[state=active]:text-white"
              >
                Mensual
              </TabsTrigger>

              <TabsTrigger
                value="trimestral"
                className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:text-slate-900 data-[state=active]:bg-[#164e43] data-[state=active]:text-white"
              >
                <span>Trimestral</span>
                {maxTrimestralDiscount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none tabular-nums ${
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
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:text-slate-900 data-[state=active]:bg-[#164e43] data-[state=active]:text-white"
              >
                <span>Anual</span>
                {maxAnualDiscount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none tabular-nums ${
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

        {/* 3 Plan Cards Grid (NO purple: white + emerald + dark #062019) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 rounded-2xl border border-slate-200/90 overflow-hidden bg-white shadow-2xs divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80">
          {/* Card 1: Inicial */}
          <div className="p-6 flex flex-col justify-between bg-white">
            <div className="space-y-5">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#164e43] text-white text-xs font-bold">
                  <span>LIDINI</span>
                  <span className="text-[#86efac]">Inicial</span>
                </div>
                <p className="text-xs text-slate-500 mt-3 leading-relaxed">
                  Para perfiles digitales y negocios que recién empiezan.
                </p>
              </div>

              <div className="text-center space-y-1.5 py-1">
                <div className="flex items-baseline justify-center gap-1 tabular-nums">
                  <span className="text-3xl font-bold text-slate-900">
                    S/ {plansConfig.inicial.pricing[billingCycle].monthlyRatePEN.toFixed(2)}
                  </span>
                  <span className="text-xs text-slate-500">/por mes</span>
                </div>
                <div className="text-xs text-slate-400 tabular-nums">
                  {getBillingSubline('inicial')}
                </div>
                <div className="text-xs font-semibold text-slate-800 pt-1">
                  {plansConfig.inicial.maxProducts}
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => handleStartCheckout('inicial')}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#164e43] hover:bg-[#123f36] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>
                    {currentPlanKey === 'inicial' && !isStorePlanDeactivated
                      ? 'Seguir en Inicial'
                      : 'Elegir Inicial'}
                  </span>
                  <IoArrowForwardOutline className="w-3.5 h-3.5" />
                </button>
                <p className="text-[11px] text-slate-400 text-center mt-2">
                  Cancela o cambia de plan cuando quieras.
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="px-3 py-1.5 rounded-lg bg-[#f0fdf4] text-[#164e43] text-xs font-semibold flex items-center gap-1.5">
                  <IoSparklesOutline className="w-3.5 h-3.5 shrink-0" />
                  <span>Todo lo que necesitas para vender por chat:</span>
                </div>
                <div className="space-y-3">
                  {inicialFeatures.map((item, idx) =>
                    renderFeatureRow(item, `inicial-${idx}`, false)
                  )}
                </div>
              </div>
            </div>

            <div className="pt-6 mt-6 border-t border-slate-100 text-[11px] text-slate-400">
              Opcional: conversaciones adicionales ·{' '}
              <span className="font-semibold text-[#164e43]">Pronto</span>
            </div>
          </div>

          {/* Card 2: Comercial (Más popular) */}
          <div className="p-6 flex flex-col justify-between bg-white">
            <div className="space-y-5">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#164e43] text-white text-xs font-bold">
                    <span>LIDINI</span>
                    <span className="text-[#86efac]">Comercial</span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#f0fdf4] text-[#164e43] border border-emerald-200 text-[11px] font-semibold">
                    Más popular
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-3 leading-relaxed">
                  Para negocios que quieren consolidar sus ventas y catálogo en línea.
                </p>
              </div>

              <div className="text-center space-y-1.5 py-1">
                <div className="flex items-baseline justify-center gap-1 tabular-nums">
                  <span className="text-3xl font-bold text-slate-900">
                    S/ {plansConfig.comercial.pricing[billingCycle].monthlyRatePEN.toFixed(2)}
                  </span>
                  <span className="text-xs text-slate-500">/por mes</span>
                </div>
                <div className="text-xs text-slate-400 tabular-nums">
                  {getBillingSubline('comercial')}
                </div>
                <div className="text-xs font-semibold text-slate-800 pt-1">
                  {plansConfig.comercial.maxProducts}
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => handleStartCheckout('comercial')}
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-[#164e43] text-slate-900 hover:text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>
                    {currentPlanKey === 'comercial' && !isStorePlanDeactivated
                      ? 'Seguir en Comercial'
                      : 'Elegir Comercial'}
                  </span>
                  <IoArrowForwardOutline className="w-3.5 h-3.5" />
                </button>
                <p className="text-[11px] text-slate-400 text-center mt-2">
                  Activación inmediata con tu Saldo LIDINI.
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="px-3 py-1.5 rounded-lg bg-[#f0fdf4] text-[#164e43] text-xs font-semibold flex items-center gap-1.5">
                  <IoSparklesOutline className="w-3.5 h-3.5 shrink-0" />
                  <span>Todo lo de Inicial, y además:</span>
                </div>
                <div className="space-y-3">
                  {comercialFeatures.map((item, idx) =>
                    renderFeatureRow(item, `comercial-${idx}`, false)
                  )}
                </div>
              </div>
            </div>

            <div className="pt-6 mt-6 border-t border-slate-100 text-[11px] text-slate-400">
              Opcional: conversaciones adicionales ·{' '}
              <span className="font-semibold text-[#164e43]">Pronto</span>
            </div>
          </div>

          {/* Card 3: Premium (Dark Emerald #062019 — replacing purple) */}
          <div className="p-6 flex flex-col justify-between bg-[#062019] text-white">
            <div className="space-y-5">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-emerald-400/20 text-white text-xs font-bold">
                  <span>LIDINI</span>
                  <span className="text-[#34d399]">Premium</span>
                </div>
                <p className="text-xs text-emerald-100/75 mt-3 leading-relaxed">
                  Para negocios que quieren escalar sin límites de catálogo.
                </p>
              </div>

              <div className="text-center space-y-1.5 py-1">
                <div className="flex items-baseline justify-center gap-1 tabular-nums">
                  <span className="text-3xl font-bold text-white">
                    S/ {plansConfig.premium.pricing[billingCycle].monthlyRatePEN.toFixed(2)}
                  </span>
                  <span className="text-xs text-emerald-100/70">/por mes</span>
                </div>
                <div className="text-xs text-emerald-100/60 tabular-nums">
                  {getBillingSubline('premium')}
                </div>
                <div className="text-xs font-semibold text-[#34d399] pt-1">
                  {plansConfig.premium.maxProducts}
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => handleStartCheckout('premium')}
                  className="w-full py-2.5 px-4 rounded-xl bg-white/10 hover:bg-[#10b981] text-white hover:text-[#062019] border border-emerald-400/30 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>
                    {currentPlanKey === 'premium' && !isStorePlanDeactivated
                      ? 'Seguir en Premium'
                      : 'Elegir Premium'}
                  </span>
                  <IoArrowForwardOutline className="w-3.5 h-3.5" />
                </button>
                <p className="text-[11px] text-emerald-100/50 text-center mt-2">
                  Catálogo sin tope de productos ni variantes.
                </p>
              </div>

              <div className="pt-3 border-t border-white/10 space-y-3">
                <div className="px-3 py-1.5 rounded-lg bg-white/10 text-emerald-200 text-xs font-semibold flex items-center gap-1.5">
                  <IoSparklesOutline className="w-3.5 h-3.5 shrink-0" />
                  <span>Todo lo de Comercial, y además:</span>
                </div>
                <div className="space-y-3">
                  {premiumFeatures.map((item, idx) =>
                    renderFeatureRow(item, `premium-${idx}`, true)
                  )}
                </div>
              </div>
            </div>

            <div className="pt-6 mt-6 border-t border-white/10 text-[11px] text-emerald-100/60">
              Opcional: conversaciones adicionales ·{' '}
              <span className="font-semibold text-[#34d399]">Pronto</span>
            </div>
          </div>
        </div>

        {/* Comparison Accordion Button */}
        <div className="flex flex-col items-center gap-4 pt-1">
          <a
            href={pathFromState({ tab: 'planes', plansCompare: !showComparison })}
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              setShowComparison(!showComparison);
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white border border-slate-200 hover:border-slate-300 shadow-2xs text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
          >
            <span>¿Quieres ver el detalle comparativo entre planes? Míralo aquí</span>
            <IoChevronDownOutline
              className={`w-4 h-4 text-slate-500 transition-transform ${
                showComparison ? 'rotate-180' : ''
              }`}
            />
          </a>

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
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70">
                      <th className="py-3 px-4 font-semibold text-slate-600">Característica</th>
                      <th className="py-3 px-4 font-bold text-slate-700">Gratuito</th>
                      <th className="py-3 px-4 font-bold text-[#164e43]">Inicial</th>
                      <th className="py-3 px-4 font-bold text-[#164e43]">Comercial</th>
                      <th className="py-3 px-4 font-bold text-[#062019]">Premium</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    <tr>
                      <td className="py-3 px-4 font-medium text-slate-700">Precio ({billingCycle})</td>
                      <td className="py-3 px-4 text-slate-500">S/ 0.00</td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        S/ {plansConfig.inicial.pricing[billingCycle].monthlyRatePEN.toFixed(2)}/mes
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        S/ {plansConfig.comercial.pricing[billingCycle].monthlyRatePEN.toFixed(2)}/mes
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        S/ {plansConfig.premium.pricing[billingCycle].monthlyRatePEN.toFixed(2)}/mes
                      </td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4 font-medium text-slate-700">Productos en catálogo</td>
                      <td className="py-3 px-4 text-slate-600">
                        {freePlanLimit === null ? 'Sin límite' : `Hasta ${freePlanLimit}`}
                      </td>
                      <td className="py-3 px-4 text-slate-700">{plansConfig.inicial.maxProducts}</td>
                      <td className="py-3 px-4 text-slate-700">{plansConfig.comercial.maxProducts}</td>
                      <td className="py-3 px-4 font-semibold text-[#164e43]">
                        {plansConfig.premium.maxProducts}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4 font-medium text-slate-700">Chatbot WhatsApp con IA</td>
                      <td className="py-3 px-4 text-[#164e43] font-semibold">Incluido</td>
                      <td className="py-3 px-4 text-[#164e43] font-semibold">Incluido</td>
                      <td className="py-3 px-4 text-[#164e43] font-semibold">Incluido</td>
                      <td className="py-3 px-4 text-[#164e43] font-semibold">Incluido</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4 font-medium text-slate-700">Promociones y descuentos</td>
                      <td className="py-3 px-4 text-[#164e43] font-semibold">Incluido</td>
                      <td className="py-3 px-4 text-[#164e43] font-semibold">Incluido</td>
                      <td className="py-3 px-4 text-[#164e43] font-semibold">Incluido</td>
                      <td className="py-3 px-4 text-[#164e43] font-semibold">Incluido</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4 font-medium text-slate-700">
                        Módulo de asesores / Facturación
                      </td>
                      <td className="py-3 px-4 text-slate-400">Pronto</td>
                      <td className="py-3 px-4 text-slate-400">Pronto</td>
                      <td className="py-3 px-4 text-slate-400">Pronto</td>
                      <td className="py-3 px-4 text-slate-400">Pronto</td>
                    </tr>
                  </tbody>
                </table>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </section>

      {/* Section 5: Asesoría con un experto */}
      <section className="space-y-3 pt-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Asesoría con un experto</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Configúralo con alguien de nuestro equipo y sal a vender hoy.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 flex-1 min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="w-7 h-7 rounded-lg bg-[#062019] text-white text-[11px] font-black flex items-center justify-center shrink-0">
                L!
              </div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#164e43]">
                EXPERTO CERTIFICADO LIDINI
              </span>
              {renderProntoPill()}
            </div>

            <div>
              <h3 className="text-base font-bold text-slate-900">
                Asesoría de implementación de tu vendedor IA
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Una hora por videollamada con un experto de LIDINI para dejar tu catálogo y vendedor listos para vender.
              </p>
            </div>

            <div className="space-y-1.5 pt-1 text-xs text-slate-700">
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

          <div className="lg:w-64 lg:pl-6 lg:border-l border-slate-100 space-y-2.5 shrink-0">
            <div className="tabular-nums">
              <div className="text-2xl font-bold text-slate-900">US$ 50</div>
              <div className="text-xs text-slate-400">1 hora · pago único</div>
            </div>

            <button
              type="button"
              onClick={() => triggerPronto('Asesoría con un experto')}
              className="w-full py-2.5 px-4 rounded-xl bg-[#164e43] hover:bg-[#123f36] text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>Agendar asesoría</span>
              <span className="px-1.5 py-0.5 rounded-full bg-white/15 text-[10px] font-semibold">
                Pronto
              </span>
            </button>

            <p className="text-[11px] text-slate-400 text-center">
              Eliges el día y pagas al reservar
            </p>
          </div>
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
            className="w-full sm:w-[460px] sm:max-w-full p-0 flex flex-col overflow-hidden z-[111]"
          >
            <SheetTitle className="sr-only">
              Activar {checkoutPlan.name}
            </SheetTitle>
            <SheetDescription className="sr-only">
              Resumen de suscripción y pago con tu saldo LIDINI
            </SheetDescription>
            {!paymentSuccess ? (
              <>
                <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between shrink-0 bg-white">
                  <button
                    type="button"
                    disabled={isProcessingPayment}
                    onClick={() => setCheckoutPlan(null)}
                    className="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    <IoArrowBackOutline className="w-4 h-4" />
                    <span>Volver a los planes</span>
                  </button>
                  <button
                    type="button"
                    disabled={isProcessingPayment}
                    onClick={() => setCheckoutPlan(null)}
                    className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
                    aria-label="Cerrar"
                  >
                    <IoCloseOutline className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-4">
                    <div className="flex items-center justify-between">
                      <span
                        className={`px-2.5 py-0.5 text-xs font-bold rounded-lg ${checkoutPlan.badgeBg} ${checkoutPlan.badgeText}`}
                      >
                        {checkoutPlan.name}
                      </span>
                      <span className="text-xs font-bold text-slate-800 uppercase">
                        Facturación {checkoutPlan.billingCycle}
                      </span>
                    </div>

                    <div className="space-y-2 text-xs border-t border-slate-200 pt-3 tabular-nums">
                      <div className="flex justify-between text-slate-600">
                        <span>Precio regular ({checkoutPlan.billingCycle}):</span>
                        <span>S/ {checkoutPlan.originalPrice.toFixed(2)} PEN</span>
                      </div>
                      {checkoutPlan.discountPercent > 0 && (
                        <div className="flex justify-between text-emerald-700 font-semibold">
                          <span>Descuento aplicado ({checkoutPlan.discountPercent}%):</span>
                          <span>
                            - S/ {(checkoutPlan.originalPrice - checkoutPlan.totalPrice).toFixed(2)}{' '}
                            PEN
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between text-slate-600">
                        <span>Tarifa mensual equivalente:</span>
                        <span className="font-medium">
                          S/ {checkoutPlan.monthlyRate.toFixed(2)} PEN / mes
                        </span>
                      </div>
                      <div className="flex justify-between items-baseline pt-2 border-t border-slate-200 text-slate-900 font-bold">
                        <span className="text-sm">Total a pagar hoy:</span>
                        <span className="text-2xl text-[#164e43]">
                          S/ {checkoutPlan.totalPrice.toFixed(2)} PEN
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <label className="block text-xs font-bold text-slate-800">
                      Método de pago
                    </label>

                    <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                          <IoWalletOutline className="w-4 h-4 text-[#164e43]" />
                          Mi Saldo
                        </span>
                        <span className="text-sm font-bold text-slate-900 bg-white px-2.5 py-0.5 rounded-lg border border-emerald-200 tabular-nums">
                          S/ {userBalance.toFixed(2)}
                        </span>
                      </div>

                      {userBalance >= checkoutPlan.totalPrice ? (
                        <div className="p-2.5 bg-white border border-emerald-200 rounded-lg text-xs text-emerald-900 font-medium flex items-center gap-2">
                          <IoCheckmarkCircle className="w-4 h-4 text-[#16a34a] shrink-0" />
                          <span>Saldo suficiente disponible para activación inmediata.</span>
                        </div>
                      ) : (
                        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-2">
                          <p className="font-bold text-amber-950">
                            Saldo insuficiente para esta compra
                          </p>
                          <p className="text-xs text-amber-800 leading-relaxed tabular-nums">
                            Te faltan{' '}
                            <strong>
                              S/ {(checkoutPlan.totalPrice - userBalance).toFixed(2)} PEN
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
                        </div>
                      )}
                    </div>

                    {checkoutError && (
                      <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 font-medium flex items-start gap-2">
                        <IoCloseOutline className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <span className="flex-1 leading-relaxed">{checkoutError}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-4 sm:p-5 border-t border-slate-200 bg-white shrink-0">
                  {userBalance >= checkoutPlan.totalPrice ? (
                    <Button
                      type="button"
                      size="lg"
                      onClick={handleConfirmPayment}
                      disabled={isProcessingPayment}
                      className="w-full py-3 rounded-xl font-bold text-sm"
                    >
                      {isProcessingPayment ? (
                        <>
                          <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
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
                      size="lg"
                      onClick={() => onOpenBalanceModal?.()}
                      className="w-full py-3 rounded-xl font-bold text-sm"
                    >
                      <IoWalletOutline className="w-4 h-4" />
                      <span>Recargar Saldo para Activar</span>
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <div className="p-8 text-center max-w-md mx-auto space-y-4 py-12 my-auto">
                <div className="w-16 h-16 bg-emerald-100 text-[#16a34a] rounded-full flex items-center justify-center mx-auto">
                  <IoCheckmarkCircle className="w-10 h-10" />
                </div>

                <div>
                  <h3 className="text-lg font-bold text-slate-900">¡Pago realizado con éxito!</h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Tu suscripción a <strong className="font-bold text-slate-900">{checkoutPlan.name}</strong> ya se encuentra activa.
                  </p>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs space-y-2 text-left tabular-nums">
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
                      S/ {checkoutPlan.totalPrice.toFixed(2)} PEN
                    </span>
                  </div>
                </div>

                <Button
                  type="button"
                  size="lg"
                  onClick={() => {
                    setCheckoutPlan(null);
                    setPaymentSuccess(false);
                  }}
                  className="w-full py-3 rounded-xl font-bold text-sm"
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
        <AlertDialogContent className="p-6 max-h-[90dvh] overflow-y-auto space-y-4">
          <div className="flex items-center justify-between">
            <AlertDialogTitle className="text-base font-bold text-slate-900">
              Dar de baja suscripción
            </AlertDialogTitle>
            <button
              type="button"
              disabled={isCancellingPlan}
              onClick={() => setShowCancelModal(false)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              aria-label="Cerrar"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>
          </div>
          <AlertDialogDescription className="text-xs text-slate-600 leading-relaxed">
            Al dar de baja tu suscripción pasarás al <strong>{freePlanName}</strong>. Los productos que excedan el límite gratuito quedarán archivados automáticamente hasta que vuelvas a mejorar tu plan.
          </AlertDialogDescription>
          {cancelPlanError && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
              {cancelPlanError}
            </div>
          )}
          <div className="flex items-center justify-end gap-2 pt-2">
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
