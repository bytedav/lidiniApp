import React, { useState, useEffect, useRef } from 'react';
import { 
  InicioSubTab, 
  StoreSettings,
  BalanceTransaction,
  StoreVisit,
  Product,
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
  IoSearchOutline, 
  IoDownloadOutline, 
  IoChevronForwardOutline, 
  IoChevronBackOutline,
  IoCloseOutline, 
  IoSendOutline,
  IoChatbubbleOutline,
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
  IoCalendarOutline,
  IoAddOutline,
  IoStorefrontOutline,
  IoLayersOutline,
  IoOptionsOutline,
  IoCheckboxOutline,
  IoTimeOutline,
  IoReceiptOutline,
  IoPersonOutline,
  IoPencilOutline,
  IoCarOutline,
  IoFunnelOutline,
  IoViewColumnsOutline,
  IoTableRowsOutline,
  IoSwapVerticalOutline,
  MenuCajaIcon,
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
  productId?: string;
  variantOptionIds?: string[];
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
  products?: Product[];
  onNavigateToTab: (tab: any, subtab?: string) => void;
  userBalance?: number;
  pendingRechargesCount?: number;
  onAddTransaction?: (tx: BalanceTransaction, opts?: { localOnly?: boolean }) => void;
  onDeductBalance?: (amount: number) => void;
  onOpenBalanceModal?: () => void;
  orders?: Order[];
  visits?: StoreVisit[];
  onCreateOrder?: (order: Order) => Promise<boolean> | boolean | void;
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
  const [orderFilterStatus, setOrderFilterStatus] = useState<string>('Todos');
  const [orderStageTab, setOrderStageTab] = useState<'por-confirmar' | 'en-curso' | 'terminados'>('por-confirmar');
  const [orderSearchId, setOrderSearchId] = useState('');
  const [showPeriodPicker, setShowPeriodPicker] = useState(false);
  const [periodAnchorMonth, setPeriodAnchorMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [periodStart, setPeriodStart] = useState<string | null>(null);
  const [periodEnd, setPeriodEnd] = useState<string | null>(null);
  const [showNewOrderMenu, setShowNewOrderMenu] = useState(false);
  const [showManualOrderDrawer, setShowManualOrderDrawer] = useState(false);
  const [manualCustomerName, setManualCustomerName] = useState('');
  const [manualCustomerPhone, setManualCustomerPhone] = useState('');
  const [manualChannel, setManualChannel] = useState('');
  const [manualPaymentMethod, setManualPaymentMethod] = useState('');
  const [manualPaymentCondition, setManualPaymentCondition] = useState<
    'pendiente' | 'completo' | 'parcial' | 'contra_entrega'
  >('pendiente');
  const [manualDeliveryMethod, setManualDeliveryMethod] = useState('');
  const [manualShippingCustomType, setManualShippingCustomType] = useState('');
  const [manualShippingDocType, setManualShippingDocType] = useState<'DNI' | 'CE' | 'RUC'>('DNI');
  const [manualShippingDocNumber, setManualShippingDocNumber] = useState('');
  const [manualShippingAddress, setManualShippingAddress] = useState('');
  const [manualShippingCost, setManualShippingCost] = useState('');
  const [manualNotes, setManualNotes] = useState('');
  const [manualShippingOpen, setManualShippingOpen] = useState(false);
  const [manualShowBilling, setManualShowBilling] = useState(false);
  const [manualBillingComprobante, setManualBillingComprobante] = useState('');
  const [manualBillingDocType, setManualBillingDocType] = useState('');
  const [manualBillingDoc, setManualBillingDoc] = useState('');
  const [manualBillingName, setManualBillingName] = useState('');
  const [manualProductSearch, setManualProductSearch] = useState('');
  const [manualShowCustomItem, setManualShowCustomItem] = useState(false);
  const [manualCustomItemName, setManualCustomItemName] = useState('');
  const [manualCustomItemPrice, setManualCustomItemPrice] = useState('');
  const [manualCartItems, setManualCartItems] = useState<
    Array<{
      key: string;
      productId?: string;
      variantOptionIds?: string[];
      name: string;
      price: number;
      quantity: number;
    }>
  >([]);
  const [isSavingManualOrder, setIsSavingManualOrder] = useState(false);
  const [activeFilterPopover, setActiveFilterPopover] = useState<
    'estado' | 'pago' | 'envio' | 'canal' | 'origen' | 'productos' | 'exportar' | 'boardExport' | null
  >(null);
  const [filterPayment, setFilterPayment] = useState<
    'Todos' | 'Completo' | 'Pendiente' | 'Parcial' | 'Pago por validar' | 'Contra entrega'
  >('Todos');
  const [filterDelivery, setFilterDelivery] = useState<string>('Todos');
  const [filterChannel, setFilterChannel] = useState<string>('Todos');
  const [filterOrigin, setFilterOrigin] = useState<'Todos' | 'Comprobante' | 'Atención de IA' | 'Manual'>('Todos');
  const [filterProduct, setFilterProduct] = useState<string>('Todos');
  const [showTestOrders, setShowTestOrders] = useState<boolean>(true);
  const [ordersViewMode, setOrdersViewMode] = useState<'table' | 'board'>('table');
  const [boardStageTab, setBoardStageTab] = useState<'por-confirmar' | 'en-curso' | 'completados' | 'cancelados'>('por-confirmar');
  const [finalizedMap, setFinalizedMap] = useState<Record<string, boolean>>({});
  const [draggedBoardOrderId, setDraggedBoardOrderId] = useState<string | null>(null);
  const [dragOverBoardColId, setDragOverBoardColId] = useState<string | null>(null);
  const [activeBoardColMenuId, setActiveBoardColMenuId] = useState<string | null>(null);
  const [boardColSortMenuOpenId, setBoardColSortMenuOpenId] = useState<string | null>(null);
  const [boardColSortMap, setBoardColSortMap] = useState<Record<string, 'recent' | 'oldest' | 'highest' | 'lowest'>>({});
  const [boardSelectionColsMap, setBoardSelectionColsMap] = useState<Record<string, boolean>>({});
  const [showBoardFilterPopover, setShowBoardFilterPopover] = useState(false);
  const [showBoardPeriodPicker, setShowBoardPeriodPicker] = useState(false);
  const [activeBoardCardStatusId, setActiveBoardCardStatusId] = useState<string | null>(null);
  const [showMobileSearchBar, setShowMobileSearchBar] = useState(false);
  const [showMobileFilterSheet, setShowMobileFilterSheet] = useState(false);
  const [mobileFilterView, setMobileFilterView] = useState<'main' | 'periodo'>('main');
  const [showMobileMoreSheet, setShowMobileMoreSheet] = useState(false);
  const [showMobileNewChoiceSheet, setShowMobileNewChoiceSheet] = useState(false);
  const [mobileSelectionMode, setMobileSelectionMode] = useState(false);
  const [activeMobileDeliveryOrderId, setActiveMobileDeliveryOrderId] = useState<string | null>(null);
  const [deliveryOverridesMap, setDeliveryOverridesMap] = useState<Record<string, string>>({});
  const [readyToShipMap, setReadyToShipMap] = useState<Record<string, boolean>>({});
  const [mobileOrderSubSheet, setMobileOrderSubSheet] = useState<
    'none' | 'status' | 'payment' | 'more' | 'history' | 'billing' | 'customer' | 'edit'
  >('none');
  const [mobileShowItemsList, setMobileShowItemsList] = useState(false);
  const [mobileEditDelivery, setMobileEditDelivery] = useState('');
  const [mobileEditAddress, setMobileEditAddress] = useState('');
  const [mobileEditPhone, setMobileEditPhone] = useState('');
  const [mobileEditNotes, setMobileEditNotes] = useState('');
  const [activePaymentMenuOrderId, setActivePaymentMenuOrderId] = useState<string | null>(null);
  const [drawerProductsExpanded, setDrawerProductsExpanded] = useState<boolean>(true);
  const [drawerPaymentEditing, setDrawerPaymentEditing] = useState<boolean>(false);
  const [drawerPrintMenuOpen, setDrawerPrintMenuOpen] = useState<boolean>(false);
  const [drawerPaymentConditionMap, setDrawerPaymentConditionMap] = useState<
    Record<string, 'completo' | 'parcial' | 'contra_entrega'>
  >({});
  const pedidosToolbarRef = useRef<HTMLDivElement>(null);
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
    setMobileOrderSubSheet('none');
    setMobileShowItemsList(false);
    setMobileEditDelivery(deliveryOverridesMap[order.id] ?? order.deliveryMethod ?? '');
    setMobileEditAddress(order.shippingAddress || '');
    setMobileEditPhone(order.customerPhone || '');
    setMobileEditNotes(order.notes || '');
    setSelectedOrder(order);
  };

  const handleUpdateOrderStatus = (
    orderId: string,
    newStatus: OrderStatus,
    closeDrawerOnSelect = false
  ) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o))
    );
    if (selectedOrder && selectedOrder.id === orderId) {
      if (closeDrawerOnSelect) {
        setSelectedOrder(null);
        setShowModalTooltip(false);
        setShowComandaDropdown(false);
        setIsDownloadingPdf(false);
        setIsDownloadingComanda(false);
      } else {
        setSelectedOrder((prev) => (prev ? { ...prev, status: newStatus } : null));
      }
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

  useEffect(() => {
    const handleDocClick = (e: MouseEvent) => {
      if (pedidosToolbarRef.current && !pedidosToolbarRef.current.contains(e.target as Node)) {
        setShowPeriodPicker(false);
        setShowNewOrderMenu(false);
        setActiveFilterPopover(null);
        setShowBoardFilterPopover(false);
        setShowBoardPeriodPicker(false);
        setActiveBoardColMenuId(null);
        setBoardColSortMenuOpenId(null);
        setActiveBoardCardStatusId(null);
      }
      setActivePaymentMenuOrderId(null);
    };
    document.addEventListener('mousedown', handleDocClick);
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, []);

  // CSV Export matching image_cae9de89.png
  const handleExportCSV = (onlyFiltered = false) => {
    if (isDownloadingCsv) return;
    setIsDownloadingCsv(true);
    try {
      const sourceOrders = onlyFiltered ? filteredOrders : orders;
      const csvRows = [
        'ID\tFecha\tMonto\tMoneda\tEstado',
        ...sourceOrders.map((o) => {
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

  const toOrderYMD = (raw?: string | Date): string => {
    if (!raw) return '';
    const d = raw instanceof Date ? raw : new Date(raw);
    if (!isNaN(d.getTime())) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    const m = String(raw).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return '';
  };

  const formatOrderTableDate = (o: Order): string => {
    const ymd = toOrderYMD(o.createdAt || o.dateStr);
    if (ymd) {
      const [y, m, d] = ymd.split('-');
      return `${d}-${m}-${y}`;
    }
    return o.dateStr || '-';
  };

  const getOrderChannelLabel = (o: Order): string => {
    const raw =
      o.additionalFieldValues?.['Canal'] ||
      o.additionalFieldValues?.['Origen'] ||
      o.notes ||
      '';
    const lower = String(raw).toLowerCase();
    if (lower.includes('whatsapp')) return 'WhatsApp';
    if (lower.includes('instagram')) return 'Instagram';
    if (lower.includes('física') || lower.includes('fisica') || lower.includes('caja')) return 'Tienda física';
    return 'Catálogo web';
  };

  const isOrderPaid = (o: Order): boolean => {
    const cond = drawerPaymentConditionMap[o.id];
    if (cond) return cond === 'completo';
    return o.status === 'Cobrado' || o.status === 'Confirmado' || o.status === 'Enviado' || o.status === 'Entregado';
  };

  const getOrderStage = (status: OrderStatus): 'por-confirmar' | 'en-curso' | 'terminados' => {
    if (status === 'Pendiente') return 'por-confirmar';
    if (status === 'Confirmado' || status === 'Cobrado' || status === 'Enviado') return 'en-curso';
    return 'terminados';
  };

  const distinctDeliveryMethods = Array.from(
    new Set(orders.map((o) => (o.deliveryMethod || '').trim()).filter(Boolean))
  );
  const distinctChannels = Array.from(
    new Set(orders.map((o) => getOrderChannelLabel(o)))
  );
  const distinctOrderedProducts = Array.from(
    new Set(orders.flatMap((o) => (o.items || []).map((it) => it.name)).filter(Boolean))
  );

  const porConfirmarCount = orders.filter((o) => getOrderStage(o.status) === 'por-confirmar').length;
  const enCursoCount = orders.filter((o) => getOrderStage(o.status) === 'en-curso').length;
  const completadosCount = orders.filter((o) => o.status === 'Entregado').length;
  const canceladosCount = orders.filter(
    (o) => o.status === 'Cancelado' || o.status === 'Rechazado' || o.status === 'Histórico'
  ).length;

  const getBoardStatusLabel = (o: Order): string => {
    if (o.status === 'Pendiente') return 'En validación';
    if (o.status === 'Enviado') return 'Enviado';
    if (o.status === 'Entregado') return finalizedMap[o.id] ? 'Finalizado' : 'Entregado';
    if (o.status === 'Rechazado') return 'Rechazado';
    if (o.status === 'Cancelado' || o.status === 'Histórico') return 'Cancelado';
    return readyToShipMap[o.id] ? 'Listo para envío' : 'En preparación';
  };

  const getBoardStatusPillClass = (o: Order): string => {
    if (o.status === 'Pendiente') return 'bg-[#fef5e4] text-amber-800';
    if (o.status === 'Enviado') return 'bg-[#ecfdf5] text-[#123e35]';
    if (o.status === 'Entregado') {
      return finalizedMap[o.id] ? 'bg-[#bbf7d0] text-[#123e35]' : 'bg-[#d1fae5] text-[#164e43]';
    }
    if (o.status === 'Rechazado' || o.status === 'Cancelado' || o.status === 'Histórico') {
      return 'bg-rose-50 text-rose-700';
    }
    return readyToShipMap[o.id] ? 'bg-[#fff7ed] text-amber-800' : 'bg-[#ecfdf5] text-[#164e43]';
  };

  const matchesOrderSearchQuery = (o: Order, queryStr: string) => {
    const q = queryStr.toLowerCase().trim();
    if (!q) return true;
    const hay = [
      o.id,
      o.customerName,
      o.customerPhone,
      ...(o.items || []).map((i) => i.name),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  };

  const matchesCommonOrderFilters = (o: Order) => {
    if (periodStart) {
      const ymd = toOrderYMD(o.createdAt || o.dateStr);
      if (!ymd || ymd < periodStart) return false;
      if (periodEnd && ymd > periodEnd) return false;
      if (!periodEnd && ymd !== periodStart) return false;
    }

    if (filterPayment !== 'Todos') {
      const paid = isOrderPaid(o);
      const cond = drawerPaymentConditionMap[o.id];
      const lowerNotes = `${o.notes || ''} ${o.paymentMethod || ''}`.toLowerCase();
      if (filterPayment === 'Completo' && !paid) return false;
      if (filterPayment === 'Pendiente' && (paid || cond === 'parcial' || cond === 'contra_entrega')) return false;
      if (filterPayment === 'Parcial' && cond !== 'parcial' && !lowerNotes.includes('parcial')) return false;
      if (filterPayment === 'Contra entrega' && cond !== 'contra_entrega' && !lowerNotes.includes('contra entrega')) return false;
      if (filterPayment === 'Pago por validar' && !lowerNotes.includes('validar') && o.status !== 'Pendiente') return false;
    }

    const effectiveDelivery = deliveryOverridesMap[o.id] ?? o.deliveryMethod ?? '';
    if (filterDelivery !== 'Todos') {
      if (filterDelivery === 'Shalom') {
        if (!effectiveDelivery.toLowerCase().includes('shalom')) return false;
      } else if (filterDelivery === 'Otro') {
        if (effectiveDelivery.toLowerCase().includes('shalom')) return false;
      } else if (effectiveDelivery !== filterDelivery) {
        return false;
      }
    }

    if (filterChannel !== 'Todos' && getOrderChannelLabel(o) !== filterChannel) {
      return false;
    }

    if (filterOrigin !== 'Todos') {
      const origTxt = `${o.additionalFieldValues?.['Origen'] || ''} ${o.notes || ''}`.toLowerCase();
      if (filterOrigin === 'Manual' && !origTxt.includes('manual') && !origTxt.includes('canal:')) return false;
      if (filterOrigin === 'Atención de IA' && !origTxt.includes('ia') && !origTxt.includes('bot')) return false;
      if (filterOrigin === 'Comprobante' && !origTxt.includes('comprobante')) return false;
    }

    if (filterProduct !== 'Todos') {
      if (filterProduct === 'Sin productos') {
        if ((o.items || []).length > 0) return false;
      } else if (!(o.items || []).some((it) => it.name === filterProduct)) {
        return false;
      }
    }

    if (!showTestOrders) {
      const txt = `${o.customerName || ''} ${o.notes || ''}`.toLowerCase();
      if (txt.includes('prueba') || txt.includes('test') || txt.includes('demo')) return false;
    }

    return true;
  };

  // Filtered orders (scoped to active tab/status + search + common filters)
  const filteredOrders = orders.filter((o) => {
    if (orderFilterStatus !== 'Todos') {
      if (orderFilterStatus === 'En preparación') {
        if (!((o.status === 'Confirmado' || o.status === 'Cobrado') && !readyToShipMap[o.id])) return false;
      } else if (orderFilterStatus === 'Listo para envío') {
        if (!((o.status === 'Confirmado' || o.status === 'Cobrado') && readyToShipMap[o.id])) return false;
      } else if (orderFilterStatus === 'Enviado') {
        if (o.status !== 'Enviado') return false;
      } else {
        const expectedPlural = PLURAL_STATUS_MAP[o.status];
        if (expectedPlural !== orderFilterStatus) return false;
      }
    } else {
      if (getOrderStage(o.status) !== orderStageTab) return false;
    }
    if (!matchesOrderSearchQuery(o, orderSearchId)) return false;
    return matchesCommonOrderFilters(o);
  });

  // Board filtered orders respect search and all common filters (stage handled per Kanban tab)
  const boardFilteredOrders = orders.filter(
    (o) => matchesOrderSearchQuery(o, orderSearchId) && matchesCommonOrderFilters(o)
  );

  const assignOrderBoardStage = (orderId: string, colId: string) => {
    setActiveBoardCardStatusId(null);
    if (colId === 'validacion') {
      setReadyToShipMap((prev) => ({ ...prev, [orderId]: false }));
      setFinalizedMap((prev) => ({ ...prev, [orderId]: false }));
      handleUpdateOrderStatus(orderId, 'Pendiente');
    } else if (colId === 'preparacion') {
      setReadyToShipMap((prev) => ({ ...prev, [orderId]: false }));
      setFinalizedMap((prev) => ({ ...prev, [orderId]: false }));
      handleUpdateOrderStatus(orderId, 'Confirmado');
    } else if (colId === 'listo') {
      setReadyToShipMap((prev) => ({ ...prev, [orderId]: true }));
      setFinalizedMap((prev) => ({ ...prev, [orderId]: false }));
      handleUpdateOrderStatus(orderId, 'Confirmado');
    } else if (colId === 'enviado') {
      setReadyToShipMap((prev) => ({ ...prev, [orderId]: false }));
      setFinalizedMap((prev) => ({ ...prev, [orderId]: false }));
      handleUpdateOrderStatus(orderId, 'Enviado');
    } else if (colId === 'entregado') {
      setFinalizedMap((prev) => ({ ...prev, [orderId]: false }));
      handleUpdateOrderStatus(orderId, 'Entregado');
    } else if (colId === 'finalizado') {
      setFinalizedMap((prev) => ({ ...prev, [orderId]: true }));
      handleUpdateOrderStatus(orderId, 'Entregado');
    } else if (colId === 'rechazado') {
      handleUpdateOrderStatus(orderId, 'Rechazado');
    } else if (colId === 'cancelado') {
      handleUpdateOrderStatus(orderId, 'Cancelado');
    }
  };

  // Mobile search looks across ALL stages ("Busca en todos tus pedidos") while respecting common active filters
  const mobileSearchOrders = orderSearchId.trim()
    ? orders.filter((o) => matchesOrderSearchQuery(o, orderSearchId) && matchesCommonOrderFilters(o))
    : [];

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
          ? 'w-full pl-2 pr-3 sm:pl-4 sm:pr-5 pt-2 pb-2 flex-1 flex flex-col min-h-0'
          : 'w-full pl-3 pr-4 sm:pl-5 sm:pr-6 pt-2 pb-10'
      }
    >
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

      {/* Right Slide-Over Order Detail Drawer */}
      {selectedOrder && (() => {
        const drawerTotalUnits = (selectedOrder.items || []).reduce(
          (acc, it) => acc + (it.quantity || 1),
          0
        );
        const currentPayCondition: 'completo' | 'parcial' | 'contra_entrega' =
          drawerPaymentConditionMap[selectedOrder.id] ||
          (isOrderPaid(selectedOrder) ? 'completo' : 'contra_entrega');
        const billingFields = activeOrderFields.filter((f) => {
          const n = (f.name || '').toLowerCase();
          return n.includes('ruc') || n.includes('razón') || n.includes('razon') || n.includes('factur') || n.includes('dni') || n.includes('boleta');
        });
        const filledBilling = billingFields
          .map((f) => ({ label: f.name, value: getOrderFieldValue(f, selectedOrder) }))
          .filter((entry) => entry.value && entry.value !== '-');
        const extraShippingFields = activeOrderFields.filter((f) => {
          const n = (f.name || '').toLowerCase();
          return (
            !n.includes('nombre') &&
            !n.includes('ruc') &&
            !n.includes('razón') &&
            !n.includes('razon') &&
            !n.includes('factur') &&
            !n.includes('dni') &&
            !n.includes('boleta')
          );
        });
        const channelLabel = getOrderChannelLabel(selectedOrder);

        const effectiveMobileDelivery =
          deliveryOverridesMap[selectedOrder.id] ?? selectedOrder.deliveryMethod ?? '';
        const isReadyToShip = Boolean(readyToShipMap[selectedOrder.id]);

        const getMobileOrderTimeLabel = () => {
          const ymd = toOrderYMD(selectedOrder.createdAt || selectedOrder.dateStr);
          const now = new Date();
          const todayYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
          const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
          const yesterdayYmd = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;
          let timeStr = '';
          if (selectedOrder.createdAt) {
            const d =
              selectedOrder.createdAt instanceof Date
                ? selectedOrder.createdAt
                : new Date(selectedOrder.createdAt);
            if (!isNaN(d.getTime())) {
              timeStr = d.toLocaleTimeString('es-PE', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              });
            }
          }
          if (!timeStr) {
            const m = String(selectedOrder.dateStr || '').match(/(\d{1,2}:\d{2})/);
            timeStr = m ? m[1] : '12:00';
          }
          if (ymd === todayYmd) return `Hoy ${timeStr}`;
          if (ymd === yesterdayYmd) return `Ayer ${timeStr}`;
          return `${formatOrderTableDate(selectedOrder).replace(/-/g, '/')} ${timeStr}`;
        };

        const mobileStepLabel =
          selectedOrder.status === 'Pendiente'
            ? 'Por confirmar'
            : (selectedOrder.status === 'Confirmado' || selectedOrder.status === 'Cobrado') &&
                isReadyToShip
              ? 'Listo para envío'
              : selectedOrder.status === 'Confirmado' || selectedOrder.status === 'Cobrado'
                ? 'En preparación'
                : selectedOrder.status;

        const mobileStepCount =
          selectedOrder.status === 'Pendiente'
            ? 1
            : (selectedOrder.status === 'Confirmado' || selectedOrder.status === 'Cobrado') &&
                !isReadyToShip
              ? 2
              : (selectedOrder.status === 'Confirmado' || selectedOrder.status === 'Cobrado') &&
                  isReadyToShip
                ? 3
                : selectedOrder.status === 'Enviado'
                  ? 4
                  : 5;

        const closeMobileOrderModal = () => {
          setSelectedOrder(null);
          setMobileOrderSubSheet('none');
          setMobileShowItemsList(false);
          setShowComandaDropdown(false);
          setDrawerPrintMenuOpen(false);
          setShowModalStatusDropdown(false);
          setDrawerPaymentEditing(false);
        };

        const customerInitial = (selectedOrder.customerName || 'C').trim().charAt(0).toUpperCase();

        return (
          <>
            {/* MOBILE BOTTOM-SHEET ORDER DETAIL (< md) */}
            <div className="md:hidden fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex flex-col justify-end animate-fade-in">
              <div className="flex-1" onClick={closeMobileOrderModal} />

              <div className="bg-white w-full max-h-[95dvh] rounded-t-3xl shadow-2xl border-t border-slate-200 flex flex-col overflow-hidden relative">
                {/* Drag Handle */}
                <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />

                {/* Top Bar: <- Cerrar #ID + ... */}
                <div className="px-5 py-3 flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={closeMobileOrderModal}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      <IoArrowBackOutline className="w-4 h-4" />
                      <span>Cerrar</span>
                    </button>
                    <span className="text-base font-bold text-slate-900 tabular-nums truncate">
                      #{selectedOrder.id}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setMobileOrderSubSheet('more')}
                    aria-label="Más opciones del pedido"
                    className="w-10 h-10 rounded-xl bg-[#f4f4f5] hover:bg-slate-200/80 text-slate-700 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  >
                    <IoEllipsisHorizontal className="w-5 h-5" />
                  </button>
                </div>

                {/* Scrollable Body */}
                <div className="flex-1 overflow-y-auto px-5 pb-6 space-y-5 text-xs">
                  {/* Customer Card */}
                  <div className="rounded-2xl border border-slate-200/85 bg-white p-4 space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-full bg-[#ecfdf5] text-[#164e43] font-bold text-base flex items-center justify-center shrink-0">
                        {customerInitial}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-bold text-slate-900 truncate">
                          {selectedOrder.customerName || 'Cliente sin nombre'}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
                          {selectedOrder.customerPhone ? `${selectedOrder.customerPhone} · ` : ''}
                          {getMobileOrderTimeLabel()}
                        </p>
                      </div>
                    </div>

                    <div>
                      <span className="inline-block px-3 py-1 rounded-full bg-[#f4f4f5] text-[11px] font-medium text-slate-600">
                        {channelLabel}
                      </span>
                    </div>
                  </div>

                  {/* Interactive 5-Step Progress Card */}
                  <button
                    type="button"
                    onClick={() => setMobileOrderSubSheet('status')}
                    className="w-full rounded-2xl border border-slate-200/85 bg-white p-4 text-left cursor-pointer active:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
                          selectedOrder.status === 'Pendiente'
                            ? 'bg-[#fef5e4] text-amber-900'
                            : ['Cancelado', 'Rechazado', 'Histórico'].includes(selectedOrder.status)
                              ? STATUS_BADGE_STYLES[selectedOrder.status] || 'bg-slate-100 text-slate-700'
                              : 'bg-[#ecfdf5] text-[#164e43]'
                        }`}
                      >
                        {selectedOrder.status === 'Entregado' ? (
                          <IoCheckmarkCircleOutline className="w-3.5 h-3.5 text-[#164e43]" />
                        ) : selectedOrder.status === 'Enviado' ? (
                          <IoCarOutline className="w-3.5 h-3.5 text-[#164e43]" />
                        ) : (
                          <IoCubeOutline className="w-3.5 h-3.5" />
                        )}
                        <span>{mobileStepLabel}</span>
                      </span>
                      <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>

                    <div className="grid grid-cols-5 gap-1.5 mt-3.5">
                      {[1, 2, 3, 4, 5].map((step) => (
                        <span
                          key={step}
                          className={`h-1 rounded-full transition-colors ${
                            ['Cancelado', 'Rechazado'].includes(selectedOrder.status)
                              ? step <= 1
                                ? 'bg-rose-500'
                                : 'bg-slate-200/80'
                              : step <= mobileStepCount
                                ? 'bg-[#164e43]'
                                : 'bg-slate-200/80'
                          }`}
                        />
                      ))}
                    </div>
                  </button>

                  {/* Products Thumbnails + Ver lista + Total */}
                  <section className="space-y-3.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-[15px] font-bold text-slate-900">
                        {drawerTotalUnits} {drawerTotalUnits === 1 ? 'unidad' : 'unidades'}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setMobileShowItemsList((v) => !v)}
                        className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        {mobileShowItemsList ? 'Ocultar lista' : 'Ver lista'}
                      </button>
                    </div>

                    {!mobileShowItemsList ? (
                      <div className="flex items-center gap-3 flex-wrap">
                        {(selectedOrder.items && selectedOrder.items.length > 0
                          ? selectedOrder.items
                          : [{ id: 'empty', name: 'Producto', price: selectedOrder.amount, quantity: 1 }]
                        ).map((item, idx) => (
                          <div
                            key={item.id || idx}
                            title={item.name}
                            className="w-16 h-16 rounded-2xl bg-[#f4f4f5] flex items-center justify-center relative shrink-0"
                          >
                            <IoCubeOutline className="w-6 h-6 text-slate-600" />
                            <span className="absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded-full bg-slate-950 text-white text-[10px] font-bold leading-none tabular-nums">
                              ×{item.quantity || 1}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {(selectedOrder.items || []).map((item, idx) => {
                          const qty = item.quantity || 1;
                          return (
                            <div
                              key={item.id || idx}
                              className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-9 h-9 rounded-lg bg-[#f4f4f5] flex items-center justify-center shrink-0">
                                  <IoCubeOutline className="w-4 h-4 text-slate-600" />
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-900 truncate">{item.name}</p>
                                  <p className="text-[11px] text-slate-500 tabular-nums">
                                    {qty} × S/ {Number(item.price || 0).toFixed(2)}
                                  </p>
                                </div>
                              </div>
                              <span className="font-bold text-slate-900 tabular-nums shrink-0">
                                S/ {(Number(item.price || 0) * qty).toFixed(2)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-sm font-bold text-slate-900">Total</span>
                      <span className="text-[15px] font-bold text-slate-900 tabular-nums">
                        S/ {selectedOrder.amount.toFixed(2)}
                      </span>
                    </div>
                  </section>

                  {/* Entrega Section */}
                  <section className="space-y-3 pt-1">
                    <h3 className="text-[15px] font-bold text-slate-900">Entrega</h3>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                        <IoCubeOutline className="w-4 h-4 text-slate-500" />
                        <span>Información de envío</span>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-[#f4f4f5] text-xs font-medium text-slate-700">
                        {effectiveMobileDelivery || 'Sin envío'}
                      </span>
                    </div>

                    {effectiveMobileDelivery || selectedOrder.shippingAddress ? (
                      <div className="rounded-2xl bg-[#f8f9fa] border border-slate-100 p-4 space-y-2.5 text-xs">
                        {effectiveMobileDelivery && (
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-slate-500">Tipo de envío</span>
                            <span className="font-semibold text-slate-900">{effectiveMobileDelivery}</span>
                          </div>
                        )}
                        {selectedOrder.shippingAddress && (
                          <div className="flex items-start justify-between gap-3">
                            <span className="text-slate-500 shrink-0">Dirección</span>
                            <span className="font-medium text-slate-900 text-right">
                              {selectedOrder.shippingAddress}
                            </span>
                          </div>
                        )}
                        <div className="pt-1 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setMobileOrderSubSheet('edit')}
                            className="flex-1 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-800 font-semibold cursor-pointer hover:bg-slate-50"
                          >
                            Editar envío
                          </button>
                          <button
                            type="button"
                            onClick={() => notifyAction('Conectar Shalom estará disponible pronto', 'pronto')}
                            className="flex-1 py-2.5 rounded-xl bg-[#f1f3f5] hover:bg-slate-200/80 text-slate-800 font-semibold cursor-pointer"
                          >
                            Conectar Shalom
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-2xl bg-[#f8f9fa] border border-slate-100 p-4 text-center space-y-3">
                        <p className="text-xs text-slate-500 leading-relaxed">
                          Conecta tu cuenta de Shalom Pro para enviar por Shalom.
                        </p>
                        <button
                          type="button"
                          onClick={() => notifyAction('Conectar Shalom estará disponible pronto', 'pronto')}
                          className="w-full py-2.5 rounded-xl bg-[#f1f3f5] hover:bg-slate-200/80 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
                        >
                          Conectar Shalom
                        </button>
                      </div>
                    )}
                  </section>

                  {/* Pago Section */}
                  <section className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between">
                      <h3 className="text-[15px] font-bold text-slate-900">Pago</h3>
                      <button
                        type="button"
                        onClick={() => setMobileOrderSubSheet('payment')}
                        className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Cambiar
                      </button>
                    </div>

                    <div className="rounded-2xl border border-slate-200/85 bg-white px-4 py-3 flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-700">
                        {selectedOrder.paymentMethod || 'Condición de pago'}
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                          currentPayCondition === 'completo'
                            ? 'bg-[#ecfdf5] text-[#164e43]'
                            : currentPayCondition === 'parcial'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-[#f4f4f5] text-slate-700'
                        }`}
                      >
                        {currentPayCondition === 'completo'
                          ? 'Completo'
                          : currentPayCondition === 'parcial'
                            ? 'Parcial'
                            : 'Contra entrega'}
                      </span>
                    </div>
                  </section>
                </div>

                {/* Sticky Bottom Primary CTA */}
                <div className="px-5 py-3.5 border-t border-slate-100 bg-white shrink-0">
                  {selectedOrder.status === 'Pendiente' ? (
                    <button
                      type="button"
                      onClick={() => handleUpdateOrderStatus(selectedOrder.id, 'Confirmado', false)}
                      className="w-full py-3.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white font-semibold text-sm transition-colors cursor-pointer"
                    >
                      Confirmar pedido
                    </button>
                  ) : (selectedOrder.status === 'Confirmado' || selectedOrder.status === 'Cobrado') &&
                    !isReadyToShip ? (
                    <button
                      type="button"
                      onClick={() =>
                        setReadyToShipMap((prev) => ({ ...prev, [selectedOrder.id]: true }))
                      }
                      className="w-full py-3.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white font-semibold text-sm transition-colors cursor-pointer"
                    >
                      Listo para envío
                    </button>
                  ) : (selectedOrder.status === 'Confirmado' || selectedOrder.status === 'Cobrado') &&
                    isReadyToShip ? (
                    <button
                      type="button"
                      onClick={() => handleUpdateOrderStatus(selectedOrder.id, 'Enviado', false)}
                      className="w-full py-3.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white font-semibold text-sm transition-colors cursor-pointer"
                    >
                      Marcar como enviado
                    </button>
                  ) : selectedOrder.status === 'Enviado' ? (
                    <button
                      type="button"
                      onClick={() => handleUpdateOrderStatus(selectedOrder.id, 'Entregado', false)}
                      className="w-full py-3.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white font-semibold text-sm transition-colors cursor-pointer"
                    >
                      Marcar como entregado
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={closeMobileOrderModal}
                      className="w-full py-3.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white font-semibold text-sm transition-colors cursor-pointer"
                    >
                      Finalizar
                    </button>
                  )}
                </div>
              </div>

              {/* SUB-SHEET 1: ORDER STATUS STEP PICKER (Image 2: Pedido #ID) */}
              {mobileOrderSubSheet === 'status' && (
                <div className="fixed inset-0 z-60 bg-black/40 flex flex-col justify-end animate-fade-in">
                  <div className="flex-1" onClick={() => setMobileOrderSubSheet('none')} />
                  <div className="bg-white w-full rounded-t-3xl shadow-2xl border-t border-slate-200 flex flex-col overflow-hidden">
                    <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />
                    <div className="px-5 pt-2 pb-3 flex items-center justify-between">
                      <h3 className="text-base font-bold text-slate-900 tabular-nums">
                        Pedido #{selectedOrder.id}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setMobileOrderSubSheet('none')}
                        className="w-9 h-9 rounded-xl bg-[#f4f4f5] text-slate-600 flex items-center justify-center cursor-pointer"
                      >
                        <IoCloseOutline className="w-5 h-5" />
                      </button>
                    </div>

                    <div className="px-5 pb-6 space-y-4 text-xs">
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                          EN CURSO
                        </div>
                        <div className="rounded-2xl border border-slate-200 bg-white p-1.5 space-y-1">
                          <button
                            type="button"
                            onClick={() => {
                              setReadyToShipMap((prev) => ({ ...prev, [selectedOrder.id]: false }));
                              handleUpdateOrderStatus(selectedOrder.id, 'Confirmado', false);
                              setMobileOrderSubSheet('none');
                            }}
                            className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-50 flex items-center justify-between cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ecfdf5] text-[#164e43] font-medium">
                              <IoCubeOutline className="w-3.5 h-3.5" />
                              <span>En preparación</span>
                            </span>
                            {(selectedOrder.status === 'Confirmado' || selectedOrder.status === 'Cobrado') &&
                              !isReadyToShip && <IoCheckmarkOutline className="w-4 h-4 text-[#164e43]" />}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setReadyToShipMap((prev) => ({ ...prev, [selectedOrder.id]: true }));
                              if (selectedOrder.status !== 'Confirmado' && selectedOrder.status !== 'Cobrado') {
                                handleUpdateOrderStatus(selectedOrder.id, 'Confirmado', false);
                              }
                              setMobileOrderSubSheet('none');
                            }}
                            className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-50 flex items-center justify-between cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#fef5e4] text-amber-900 font-medium">
                              <IoCubeOutline className="w-3.5 h-3.5" />
                              <span>Listo para envío</span>
                            </span>
                            {(selectedOrder.status === 'Confirmado' || selectedOrder.status === 'Cobrado') &&
                              isReadyToShip && <IoCheckmarkOutline className="w-4 h-4 text-[#164e43]" />}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              handleUpdateOrderStatus(selectedOrder.id, 'Enviado', false);
                              setMobileOrderSubSheet('none');
                            }}
                            className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-50 flex items-center justify-between cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ecfdf5] text-[#164e43] font-medium">
                              <IoCarOutline className="w-3.5 h-3.5" />
                              <span>Enviado</span>
                            </span>
                            {selectedOrder.status === 'Enviado' && (
                              <IoCheckmarkOutline className="w-4 h-4 text-[#164e43]" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                          COMPLETADO
                        </div>
                        <div className="rounded-2xl border border-slate-200 bg-white p-1.5 space-y-1">
                          <button
                            type="button"
                            onClick={() => {
                              handleUpdateOrderStatus(selectedOrder.id, 'Entregado', false);
                              setMobileOrderSubSheet('none');
                            }}
                            className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-50 flex items-center justify-between cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ecfdf5] text-[#164e43] font-medium">
                              <IoCheckmarkCircleOutline className="w-3.5 h-3.5" />
                              <span>Entregado</span>
                            </span>
                            {selectedOrder.status === 'Entregado' && (
                              <IoCheckmarkOutline className="w-4 h-4 text-[#164e43]" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              handleUpdateOrderStatus(selectedOrder.id, 'Entregado', false);
                              setMobileOrderSubSheet('none');
                            }}
                            className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-50 flex items-center justify-between cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#d1fae5]/60 text-[#164e43] font-medium">
                              <IoCheckmarkCircleOutline className="w-3.5 h-3.5" />
                              <span>Finalizado</span>
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* SUB-SHEET 2: PAGO CONDITION PICKER (Image 3: Pago) */}
              {mobileOrderSubSheet === 'payment' && (
                <div className="fixed inset-0 z-60 bg-black/40 flex flex-col justify-end animate-fade-in">
                  <div className="flex-1" onClick={() => setMobileOrderSubSheet('none')} />
                  <div className="bg-white w-full rounded-t-3xl shadow-2xl border-t border-slate-200 flex flex-col overflow-hidden">
                    <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />
                    <div className="px-5 pt-2 pb-4 flex items-center justify-between">
                      <h3 className="text-base font-bold text-slate-900">Pago</h3>
                      <button
                        type="button"
                        onClick={() => setMobileOrderSubSheet('none')}
                        className="w-9 h-9 rounded-xl bg-[#f4f4f5] text-slate-600 flex items-center justify-center cursor-pointer"
                      >
                        <IoCloseOutline className="w-5 h-5" />
                      </button>
                    </div>

                    <div className="px-5 pb-7 grid grid-cols-3 gap-2.5 text-xs">
                      {(
                        [
                          { id: 'completo', label: 'Completo' },
                          { id: 'parcial', label: 'Parcial' },
                          { id: 'contra_entrega', label: 'Contra entrega' },
                        ] as const
                      ).map((opt) => {
                        const active = currentPayCondition === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setDrawerPaymentConditionMap((prev) => ({
                                ...prev,
                                [selectedOrder.id]: opt.id,
                              }));
                              if (opt.id === 'completo' && selectedOrder.status === 'Pendiente') {
                                handleUpdateOrderStatus(selectedOrder.id, 'Cobrado', false);
                              }
                              setMobileOrderSubSheet('none');
                            }}
                            className={`py-3 px-2 rounded-xl border text-center transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#ecfdf5] border-[#164e43] text-[#164e43] font-semibold'
                                : 'bg-white border-slate-200 text-slate-800 font-medium hover:bg-slate-50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* SUB-SHEET 3: MÁS OPCIONES & NESTED VIEWS (Image 4) */}
              {['more', 'history', 'billing', 'customer', 'edit'].includes(mobileOrderSubSheet) && (
                <div className="fixed inset-0 z-60 bg-black/40 flex flex-col justify-end animate-fade-in">
                  <div className="flex-1" onClick={() => setMobileOrderSubSheet('none')} />
                  <div className="bg-white w-full max-h-[85dvh] rounded-t-3xl shadow-2xl border-t border-slate-200 flex flex-col overflow-hidden">
                    <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />
                    <div className="px-5 pt-2 pb-3 flex items-center justify-between shrink-0">
                      <div className="flex items-center gap-2">
                        {mobileOrderSubSheet !== 'more' && (
                          <button
                            type="button"
                            onClick={() => setMobileOrderSubSheet('more')}
                            className="w-9 h-9 rounded-xl bg-[#f4f4f5] text-slate-700 flex items-center justify-center cursor-pointer"
                          >
                            <IoChevronBackOutline className="w-4 h-4" />
                          </button>
                        )}
                        <h3 className="text-base font-bold text-slate-900">
                          {mobileOrderSubSheet === 'more'
                            ? 'Más opciones'
                            : mobileOrderSubSheet === 'history'
                              ? 'Historial'
                              : mobileOrderSubSheet === 'billing'
                                ? 'Datos de facturación'
                                : mobileOrderSubSheet === 'customer'
                                  ? 'Cliente'
                                  : 'Editar productos y envío'}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setMobileOrderSubSheet('none')}
                        className="w-9 h-9 rounded-xl bg-[#f4f4f5] text-slate-600 flex items-center justify-center cursor-pointer"
                      >
                        <IoCloseOutline className="w-5 h-5" />
                      </button>
                    </div>

                    {mobileOrderSubSheet === 'more' && (
                      <div className="px-5 pb-6 overflow-y-auto space-y-4 text-xs">
                        {/* Main Info Actions */}
                        <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setMobileOrderSubSheet('history')}
                            className="w-full px-4 py-3.5 flex items-center gap-3 text-left font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                          >
                            <IoTimeOutline className="w-4 h-4 text-slate-500 shrink-0" />
                            <span>Historial</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setMobileOrderSubSheet('billing')}
                            className="w-full px-4 py-3.5 flex items-center gap-3 text-left font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                          >
                            <IoReceiptOutline className="w-4 h-4 text-slate-500 shrink-0" />
                            <span>Datos de facturación</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setMobileOrderSubSheet('customer')}
                            className="w-full px-4 py-3.5 flex items-center gap-3 text-left font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                          >
                            <IoPersonOutline className="w-4 h-4 text-slate-500 shrink-0" />
                            <span>Cliente</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMobileEditDelivery(effectiveMobileDelivery);
                              setMobileEditAddress(selectedOrder.shippingAddress || '');
                              setMobileEditPhone(selectedOrder.customerPhone || '');
                              setMobileEditNotes(selectedOrder.notes || '');
                              setMobileOrderSubSheet('edit');
                            }}
                            className="w-full px-4 py-3.5 flex items-center gap-3 text-left font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                          >
                            <IoPencilOutline className="w-4 h-4 text-slate-500 shrink-0" />
                            <span>Editar productos y envío</span>
                          </button>
                        </div>

                        {/* IMPRIMIR */}
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                            IMPRIMIR
                          </div>
                          <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
                            <button
                              type="button"
                              onClick={async () => {
                                setMobileOrderSubSheet('none');
                                setIsDownloadingComanda(true);
                                try {
                                  await downloadComandaTicket(selectedOrder, settings);
                                } finally {
                                  setIsDownloadingComanda(false);
                                }
                              }}
                              className="w-full px-4 py-3.5 text-left hover:bg-slate-50 cursor-pointer"
                            >
                              <div className="font-semibold text-slate-900">Para despachar</div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                Cliente y dirección
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                setMobileOrderSubSheet('none');
                                setIsDownloadingComanda(true);
                                try {
                                  await downloadComandaA4(selectedOrder, settings);
                                } finally {
                                  setIsDownloadingComanda(false);
                                }
                              }}
                              className="w-full px-4 py-3.5 text-left hover:bg-slate-50 cursor-pointer"
                            >
                              <div className="font-semibold text-slate-900">Para separar</div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                Fotos de cada producto
                              </div>
                            </button>
                          </div>
                        </div>

                        {/* Cancelar pedido */}
                        <button
                          type="button"
                          onClick={() => {
                            handleUpdateOrderStatus(selectedOrder.id, 'Cancelado', false);
                            setMobileOrderSubSheet('none');
                            notifyAction('Pedido cancelado', 'info');
                          }}
                          className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 flex items-center gap-3 text-left font-semibold text-rose-600 hover:bg-rose-50/50 cursor-pointer"
                        >
                          <IoCloseOutline className="w-4 h-4 text-rose-600 shrink-0" />
                          <span>Cancelar pedido</span>
                        </button>
                      </div>
                    )}

                    {mobileOrderSubSheet === 'history' && (
                      <div className="px-5 pb-6 space-y-3 text-xs overflow-y-auto">
                        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500">Creado el</span>
                            <span className="font-semibold text-slate-900 tabular-nums">
                              {getMobileOrderTimeLabel()}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500">Estado actual</span>
                            <span className="font-semibold text-[#164e43]">{mobileStepLabel}</span>
                          </div>
                          {selectedOrder.notes && (
                            <div className="pt-2 border-t border-slate-100">
                              <div className="text-slate-500 mb-1">Notas</div>
                              <p className="text-slate-800 whitespace-pre-line">{selectedOrder.notes}</p>
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setMobileOrderSubSheet('none');
                            setOrderToDelete(selectedOrder);
                          }}
                          className="w-full py-3 rounded-xl border border-rose-200 text-rose-600 font-semibold hover:bg-rose-50 cursor-pointer"
                        >
                          Eliminar pedido permanentemente
                        </button>
                      </div>
                    )}

                    {mobileOrderSubSheet === 'billing' && (
                      <div className="px-5 pb-6 space-y-3 text-xs overflow-y-auto">
                        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
                          {filledBilling.length > 0 ? (
                            filledBilling.map((b, idx) => (
                              <div key={idx} className="flex items-center justify-between gap-3">
                                <span className="text-slate-500">{b.label}</span>
                                <span className="font-semibold text-slate-900 text-right">{b.value}</span>
                              </div>
                            ))
                          ) : (
                            <p className="text-slate-400 text-center py-4">Sin datos de facturación</p>
                          )}
                        </div>
                      </div>
                    )}

                    {mobileOrderSubSheet === 'customer' && (
                      <div className="px-5 pb-6 space-y-3 text-xs overflow-y-auto">
                        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-slate-500">Nombre</span>
                            <span className="font-semibold text-slate-900">
                              {selectedOrder.customerName || 'Sin nombre'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-slate-500">Teléfono</span>
                            <span className="font-semibold text-slate-900 tabular-nums">
                              {selectedOrder.customerPhone || '-'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-slate-500">Canal</span>
                            <span className="font-semibold text-slate-900">{channelLabel}</span>
                          </div>
                          {selectedOrder.shippingAddress && (
                            <div className="flex items-start justify-between gap-3 pt-1 border-t border-slate-100">
                              <span className="text-slate-500 shrink-0">Dirección</span>
                              <span className="font-medium text-slate-900 text-right">
                                {selectedOrder.shippingAddress}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {mobileOrderSubSheet === 'edit' && (
                      <div className="px-5 pb-6 space-y-3.5 text-xs overflow-y-auto">
                        <div className="space-y-1.5">
                          <label className="block font-semibold text-slate-800">Tipo de envío</label>
                          <select
                            value={mobileEditDelivery}
                            onChange={(e) => setMobileEditDelivery(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none focus:border-[#164e43]"
                          >
                            <option value="">Sin envío</option>
                            <option value="Shalom">Shalom</option>
                            <option value="Olva">Olva</option>
                            <option value="Motorizado">Motorizado</option>
                            <option value="Retiro en tienda">Retiro en tienda</option>
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <label className="block font-semibold text-slate-800">Teléfono</label>
                          <input
                            type="text"
                            value={mobileEditPhone}
                            onChange={(e) => setMobileEditPhone(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none focus:border-[#164e43]"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="block font-semibold text-slate-800">Dirección o agencia</label>
                          <input
                            type="text"
                            value={mobileEditAddress}
                            onChange={(e) => setMobileEditAddress(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none focus:border-[#164e43]"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="block font-semibold text-slate-800">Notas</label>
                          <textarea
                            rows={2}
                            value={mobileEditNotes}
                            onChange={(e) => setMobileEditNotes(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none focus:border-[#164e43]"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDeliveryOverridesMap((prev) => ({
                              ...prev,
                              [selectedOrder.id]: mobileEditDelivery,
                            }));
                            const updated: Order = {
                              ...selectedOrder,
                              deliveryMethod: mobileEditDelivery,
                              shippingAddress: mobileEditAddress,
                              customerPhone: mobileEditPhone,
                              notes: mobileEditNotes,
                            };
                            setOrders((prev) =>
                              prev.map((o) => (o.id === selectedOrder.id ? updated : o))
                            );
                            setSelectedOrder(updated);
                            setMobileOrderSubSheet('none');
                            notifyAction('Cambios guardados', 'success');
                          }}
                          className="w-full py-3 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white font-semibold cursor-pointer"
                        >
                          Guardar cambios
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* DESKTOP RIGHT SLIDE-OVER ORDER DETAIL DRAWER (>= md) */}
            <div className="hidden md:flex fixed inset-0 z-50 bg-black/35 backdrop-blur-[1px] justify-end animate-fade-in">
            <div
              className="flex-1"
              onClick={() => {
                setSelectedOrder(null);
                setShowComandaDropdown(false);
                setDrawerPrintMenuOpen(false);
                setShowModalStatusDropdown(false);
                setDrawerPaymentEditing(false);
              }}
            />
            <aside className="bg-white w-full max-w-[460px] h-full shadow-2xl border-l border-slate-200 flex flex-col relative z-10">
              {/* Top Bar */}
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedOrder(null);
                    setShowComandaDropdown(false);
                    setDrawerPrintMenuOpen(false);
                    setShowModalStatusDropdown(false);
                    setDrawerPaymentEditing(false);
                  }}
                  className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
                >
                  <IoArrowBackOutline className="w-4 h-4" />
                  <span>Cerrar</span>
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setDrawerPrintMenuOpen((v) => !v)}
                    disabled={isDownloadingPdf || isDownloadingComanda}
                    className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                    title="Imprimir o descargar comprobante"
                  >
                    {isDownloadingPdf || isDownloadingComanda ? (
                      <span className="w-4 h-4 border-2 border-[#164e43]/30 border-t-[#164e43] rounded-full animate-spin" />
                    ) : (
                      <IoPrintOutline className="w-4 h-4" />
                    )}
                  </button>

                  {drawerPrintMenuOpen && (
                    <div className="absolute right-0 top-full mt-1.5 w-52 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 z-50 text-xs">
                      <button
                        type="button"
                        onClick={async () => {
                          setDrawerPrintMenuOpen(false);
                          setIsDownloadingPdf(true);
                          try {
                            await downloadOrderPdf(selectedOrder, settings);
                          } finally {
                            setIsDownloadingPdf(false);
                          }
                        }}
                        className="w-full px-3.5 py-2 text-left hover:bg-slate-50 text-slate-800 flex items-center gap-2.5 cursor-pointer font-medium"
                      >
                        <IoDownloadOutline className="w-4 h-4 text-[#164e43]" />
                        <span>Descargar PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setDrawerPrintMenuOpen(false);
                          setIsDownloadingComanda(true);
                          try {
                            await downloadComandaTicket(selectedOrder, settings);
                          } finally {
                            setIsDownloadingComanda(false);
                          }
                        }}
                        className="w-full px-3.5 py-2 text-left hover:bg-slate-50 text-slate-800 flex items-center gap-2.5 cursor-pointer font-medium"
                      >
                        <IoPrintOutline className="w-4 h-4 text-slate-500" />
                        <span>Comanda 80mm (ticket)</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setDrawerPrintMenuOpen(false);
                          setIsDownloadingComanda(true);
                          try {
                            await downloadComandaA4(selectedOrder, settings);
                          } finally {
                            setIsDownloadingComanda(false);
                          }
                        }}
                        className="w-full px-3.5 py-2 text-left hover:bg-slate-50 text-slate-800 flex items-center gap-2.5 cursor-pointer font-medium"
                      >
                        <IoDocumentTextOutline className="w-4 h-4 text-slate-500" />
                        <span>Comanda A4</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Scrollable Content */}
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 text-xs">
                {/* Detalles del pedido */}
                <section className="space-y-3 pb-4 border-b border-slate-100">
                  <h3 className="text-sm font-bold text-slate-900">Detalles del pedido</h3>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-700 font-medium">Pedido</span>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 tabular-nums">
                        #{selectedOrder.id}
                      </span>
                      <span className="px-2 py-0.5 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-600">
                        {channelLabel}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 relative">
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-700 font-medium">Estado</span>
                      <button
                        type="button"
                        onClick={() => setShowModalTooltip((v) => !v)}
                        className="text-slate-400 hover:text-slate-600 cursor-pointer"
                        title="Ayuda sobre el estado"
                      >
                        <IoHelpCircleOutline className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setShowModalStatusDropdown((v) => !v)}
                        className={`px-2.5 py-1 rounded-lg font-medium text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors ${STATUS_BADGE_STYLES[selectedOrder.status] || 'bg-slate-100 text-slate-800'}`}
                      >
                        <span className={`w-2 h-2 rounded-full ${STATUS_DOT_COLORS[selectedOrder.status] || 'bg-slate-400'}`} />
                        <span>{selectedOrder.status}</span>
                        <IoChevronDownOutline className={`w-3 h-3 transition-transform ${showModalStatusDropdown ? 'rotate-180' : ''}`} />
                      </button>

                      {showModalStatusDropdown && (
                        <div className="absolute right-0 top-full mt-1 w-44 bg-white border border-slate-200 rounded-xl shadow-2xl py-1 z-50 text-xs">
                          {ALL_STATUS_OPTIONS.filter((s) => s !== selectedOrder.status).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => handleUpdateOrderStatus(selectedOrder.id, opt, false)}
                              className="w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-50 cursor-pointer flex items-center gap-2"
                            >
                              <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT_COLORS[opt]}`} />
                              <span>{opt}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {showModalTooltip && STATUS_DESCRIPTIONS[selectedOrder.status] && (
                    <div className="p-2.5 bg-slate-900 text-white text-[11px] rounded-lg leading-relaxed">
                      {STATUS_DESCRIPTIONS[selectedOrder.status]}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-700 font-medium">Creado el</span>
                    <span className="text-slate-800 font-medium tabular-nums">
                      {formatOrderTableDate(selectedOrder).replace(/-/g, '/')}
                    </span>
                  </div>
                </section>

                {/* Informaciones del cliente */}
                <section className="space-y-2.5 pb-4 border-b border-slate-100">
                  <h3 className="text-sm font-bold text-slate-900">Informaciones del cliente</h3>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-600 font-medium">Nombre</span>
                    <span className="text-slate-900 font-medium text-right">
                      {selectedOrder.customerName || 'Sin nombre'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-600 font-medium">Teléfono</span>
                    <span className="text-slate-900 font-medium text-right tabular-nums">
                      {selectedOrder.customerPhone || '-'}
                    </span>
                  </div>
                  {selectedOrder.deliveryMethod && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-600 font-medium">Envío</span>
                      <span className="text-slate-900 font-medium text-right">
                        {selectedOrder.deliveryMethod}
                      </span>
                    </div>
                  )}
                  {selectedOrder.shippingAddress && (
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-slate-600 font-medium shrink-0">Dirección</span>
                      <span className="text-slate-900 font-medium text-right">
                        {selectedOrder.shippingAddress}
                      </span>
                    </div>
                  )}
                  {extraShippingFields.map((field) => {
                    const val = getOrderFieldValue(field, selectedOrder);
                    if (!val || val === '-') return null;
                    return (
                      <div key={field.id} className="flex items-start justify-between gap-3">
                        <span className="text-slate-600 font-medium shrink-0">{field.name}</span>
                        <span className="text-slate-900 font-medium text-right">{val}</span>
                      </div>
                    );
                  })}
                </section>

                {/* Datos de facturación */}
                <section className="space-y-2 pb-4 border-b border-slate-100">
                  <h3 className="text-sm font-bold text-slate-900">Datos de facturación</h3>
                  {filledBilling.length > 0 ? (
                    filledBilling.map((b, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-3">
                        <span className="text-slate-600 font-medium">{b.label}</span>
                        <span className="text-slate-900 font-medium text-right">{b.value}</span>
                      </div>
                    ))
                  ) : (
                    <p className="text-slate-400">Sin datos de facturación</p>
                  )}
                </section>

                {/* Productos expandible */}
                <section className="space-y-3 pb-4 border-b border-slate-100">
                  <button
                    type="button"
                    onClick={() => setDrawerProductsExpanded((v) => !v)}
                    className="w-full flex items-center justify-between cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <IoChevronDownOutline
                        className={`w-4 h-4 text-slate-500 transition-transform ${drawerProductsExpanded ? '' : '-rotate-90'}`}
                      />
                      <span className="text-sm font-bold text-slate-900">Productos</span>
                      <span className="px-1.5 py-0.5 rounded-md bg-[#d1fae5] text-[#164e43] text-[11px] font-bold tabular-nums">
                        {drawerTotalUnits}
                      </span>
                    </div>
                    <span className="text-sm font-bold text-slate-900 tabular-nums">
                      Total S/ {selectedOrder.amount.toFixed(2)}
                    </span>
                  </button>

                  {drawerProductsExpanded && (
                    <div className="space-y-2">
                      {(selectedOrder.items || []).map((item) => {
                        const qty = item.quantity || 1;
                        return (
                          <div
                            key={item.id}
                            className="rounded-xl border border-slate-100 bg-white p-3 flex items-center justify-between gap-3 shadow-2xs"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-lg bg-[#f1f5f9] flex items-center justify-center shrink-0">
                                <IoCubeOutline className="w-5 h-5 text-slate-500" />
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 truncate">{item.name}</p>
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                  Cant.: {qty} × S/ {Number(item.price || 0).toFixed(2)}
                                </p>
                              </div>
                            </div>
                            <span className="font-semibold text-slate-900 shrink-0 tabular-nums">
                              S/ {(Number(item.price || 0) * qty).toFixed(2)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Informaciones de pago */}
                <section className="space-y-3 pb-4 border-b border-slate-100">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">Informaciones de pago</h3>
                    {selectedOrder.paymentMethod && (
                      <span className="text-[11px] font-medium text-slate-500">
                        {selectedOrder.paymentMethod}
                      </span>
                    )}
                  </div>

                  <div className="bg-[#f8fafc] border border-slate-100 rounded-xl p-3.5 space-y-2">
                    <p className="font-bold text-slate-900 text-xs mb-2">
                      Confirmar condición de pago
                    </p>

                    {(
                      [
                        { id: 'completo', label: 'Pago completado' },
                        { id: 'parcial', label: 'Pago parcial' },
                        { id: 'contra_entrega', label: 'Pago contra entrega' },
                      ] as const
                    ).map((opt) => {
                      const active = currentPayCondition === opt.id;
                      const interactive = drawerPaymentEditing || active;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            if (!drawerPaymentEditing) {
                              setDrawerPaymentEditing(true);
                            }
                            setDrawerPaymentConditionMap((prev) => ({
                              ...prev,
                              [selectedOrder.id]: opt.id,
                            }));
                            if (opt.id === 'completo' && selectedOrder.status === 'Pendiente') {
                              handleUpdateOrderStatus(selectedOrder.id, 'Cobrado', false);
                            }
                          }}
                          className={`w-full px-3 py-2.5 rounded-lg border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                            active
                              ? 'border-[#164e43]/40 bg-white text-slate-900 font-semibold'
                              : interactive
                                ? 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                                : 'border-slate-100 bg-white/70 text-slate-400 hover:border-slate-200 hover:text-slate-700'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center shrink-0 transition-colors ${
                              active
                                ? 'bg-[#164e43] text-white'
                                : 'border border-slate-200 bg-slate-50'
                            }`}
                          >
                            {active && <IoCheckmarkOutline className="w-3 h-3" />}
                          </span>
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => setDrawerPaymentEditing((v) => !v)}
                      className="w-full mt-2 py-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
                    >
                      {drawerPaymentEditing ? 'Guardar condición de pago' : 'Editar condición de pago'}
                    </button>
                  </div>
                </section>

                {/* Historial */}
                <section className="space-y-2 pb-2">
                  <h3 className="text-sm font-bold text-slate-900">Historial</h3>
                  {selectedOrder.notes ? (
                    <p className="text-slate-600">{selectedOrder.notes}</p>
                  ) : (
                    <p className="text-slate-400">No hay eventos disponibles</p>
                  )}

                  <div className="pt-2 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setOrderToDelete(selectedOrder)}
                      className="text-xs font-semibold text-rose-600 hover:text-rose-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <IoTrashOutline className="w-3.5 h-3.5" />
                      <span>Eliminar pedido</span>
                    </button>

                    {selectedOrder.status === 'Pendiente' && (
                      <button
                        type="button"
                        onClick={() => handleRejectOrder(selectedOrder.id)}
                        className="text-xs font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                      >
                        Rechazar pedido
                      </button>
                    )}
                  </div>
                </section>
              </div>

              {/* Sticky Bottom CTA */}
              <div className="p-4 border-t border-slate-200 bg-white shrink-0">
                {selectedOrder.status === 'Pendiente' ? (
                  <button
                    type="button"
                    onClick={() => handleUpdateOrderStatus(selectedOrder.id, 'Confirmado', true)}
                    className="w-full py-2.5 bg-[#164e43] hover:bg-[#123e35] text-white font-semibold text-sm rounded-lg transition-colors cursor-pointer shadow-xs"
                  >
                    Confirmar pedido
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOrder(null);
                      setShowComandaDropdown(false);
                      setDrawerPrintMenuOpen(false);
                      setShowModalStatusDropdown(false);
                      setDrawerPaymentEditing(false);
                    }}
                    className="w-full py-2.5 bg-[#164e43] hover:bg-[#123e35] text-white font-semibold text-sm rounded-lg transition-colors cursor-pointer shadow-xs"
                  >
                    Finalizar
                  </button>
                )}
              </div>
            </aside>
          </div>
          </>
        );
      })()}

      {/* Full-Width Bottom-Sheet Manual Order Modal (matching reference with LIDINI emerald palette) */}
      {showManualOrderDrawer && (() => {
        const itemsSubtotal = manualCartItems.reduce(
          (sum, it) => sum + Number(it.price || 0) * (it.quantity || 1),
          0
        );
        const parsedShippingCost = Math.max(0, Number(manualShippingCost || 0) || 0);
        const manualTotal = itemsSubtotal + parsedShippingCost;
        const searchQ = manualProductSearch.trim().toLowerCase();
        const visibleProducts = (products || [])
          .filter((p) => !p.isArchived)
          .filter((p) => !searchQ || p.name.toLowerCase().includes(searchQ) || (p.category || '').toLowerCase().includes(searchQ));

        const resetManualOrderModal = () => {
          setShowManualOrderDrawer(false);
          setManualCustomerName('');
          setManualCustomerPhone('');
          setManualChannel('');
          setManualPaymentMethod('');
          setManualPaymentCondition('pendiente');
          setManualDeliveryMethod('');
          setManualShippingCustomType('');
          setManualShippingDocType('DNI');
          setManualShippingDocNumber('');
          setManualShippingAddress('');
          setManualShippingCost('');
          setManualNotes('');
          setManualShippingOpen(false);
          setManualShowBilling(false);
          setManualBillingComprobante('');
          setManualBillingDocType('');
          setManualBillingDoc('');
          setManualBillingName('');
          setManualProductSearch('');
          setManualShowCustomItem(false);
          setManualCustomItemName('');
          setManualCustomItemPrice('');
          setManualCartItems([]);
        };

        const addOrStepCartItem = (entry: {
          key: string;
          productId?: string;
          variantOptionIds?: string[];
          name: string;
          price: number;
        }, delta: number) => {
          setManualCartItems((prev) => {
            const idx = prev.findIndex((x) => x.key === entry.key);
            if (idx === -1) {
              if (delta <= 0) return prev;
              return [...prev, { ...entry, quantity: delta }];
            }
            const nextQty = prev[idx].quantity + delta;
            if (nextQty <= 0) {
              return prev.filter((_, i) => i !== idx);
            }
            return prev.map((x, i) => (i === idx ? { ...x, quantity: nextQty } : x));
          });
        };

        const handleCreateManualOrderSubmit = async (e: React.FormEvent) => {
          e.preventDefault();
          if (isSavingManualOrder || manualCartItems.length === 0) return;
          const now = new Date();
          const newOrderId = String(Math.floor(100000 + Math.random() * 900000));
          const initialStatus: OrderStatus =
            manualPaymentCondition === 'completo' ? 'Cobrado' : 'Pendiente';
          const resolvedChannel = manualChannel || 'WhatsApp';
          const resolvedDelivery =
            manualDeliveryMethod === 'Otro...'
              ? manualShippingCustomType.trim() || 'Otro'
              : manualDeliveryMethod || undefined;
          const additionalFields: Record<string, string> = {
            Canal: resolvedChannel,
            Origen: 'Manual',
          };
          if (manualShippingDocNumber.trim()) {
            additionalFields[manualShippingDocType] = manualShippingDocNumber.trim();
          }
          if (parsedShippingCost > 0) {
            additionalFields['Costo de envío'] = `S/ ${parsedShippingCost.toFixed(2)}`;
          }
          if (manualBillingComprobante) {
            additionalFields['Comprobante'] = manualBillingComprobante;
          }
          if (manualBillingDoc.trim()) {
            additionalFields[manualBillingDocType || 'RUC / DNI'] = manualBillingDoc.trim();
          }
          if (manualBillingName.trim()) additionalFields['Razón social'] = manualBillingName.trim();

          const newOrder: Order = {
            id: newOrderId,
            dateStr: `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`,
            createdAt: now.toISOString(),
            amount: Number(manualTotal.toFixed(2)),
            currency: 'PEN',
            status: initialStatus,
            customerName: manualCustomerName.trim() || undefined,
            customerPhone: manualCustomerPhone.trim() || undefined,
            paymentMethod: manualPaymentMethod || undefined,
            deliveryMethod: resolvedDelivery,
            shippingAddress: manualShippingAddress.trim() || undefined,
            notes: [
              `Canal: ${resolvedChannel}`,
              'Origen: Manual',
              manualPaymentCondition === 'parcial'
                ? 'Pago parcial'
                : manualPaymentCondition === 'contra_entrega'
                  ? 'Contra entrega'
                  : '',
              manualNotes.trim(),
            ]
              .filter(Boolean)
              .join(' · '),
            additionalFieldValues: additionalFields,
            items: manualCartItems.map((it, idx) => ({
              id: `item_${Date.now()}_${idx}`,
              productId: it.productId,
              variantOptionIds: it.variantOptionIds,
              name: it.name,
              price: it.price,
              quantity: it.quantity,
            })),
          };

          setIsSavingManualOrder(true);
          try {
            if (onCreateOrder) {
              const res = await Promise.resolve(onCreateOrder(newOrder));
              if (res === false) return;
            } else {
              setOrders((prev) => [newOrder, ...prev]);
            }
            if (manualPaymentCondition === 'completo' || manualPaymentCondition === 'parcial' || manualPaymentCondition === 'contra_entrega') {
              setDrawerPaymentConditionMap((prev) => ({
                ...prev,
                [newOrderId]: manualPaymentCondition,
              }));
            }
            resetManualOrderModal();
          } finally {
            setIsSavingManualOrder(false);
          }
        };

        return (
          <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex flex-col justify-end animate-fade-in">
            <div
              className="flex-1"
              onClick={() => !isSavingManualOrder && resetManualOrderModal()}
            />
            <div className="bg-white w-full max-h-[92dvh] rounded-t-3xl shadow-2xl border-t border-slate-200 flex flex-col overflow-hidden">
              {/* Top Handle Pill */}
              <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />

              {/* Header */}
              <div className="px-5 sm:px-6 pt-2 pb-3.5 border-b border-slate-100 flex items-center justify-between shrink-0">
                <h3 className="text-base font-bold text-slate-900">Nuevo pedido</h3>
                <button
                  type="button"
                  onClick={() => !isSavingManualOrder && resetManualOrderModal()}
                  className="w-9 h-9 rounded-xl bg-slate-50 text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
                  title="Cerrar"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreateManualOrderSubmit} className="flex-1 flex flex-col min-h-0">
                {/* Scrollable Body */}
                <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-5 text-xs sm:text-[13px]">
                  {/* Cliente section (Channel + Phone + Name) */}
                  <div className="space-y-3.5">
                    <h4 className="font-bold text-slate-900 text-sm">Cliente</h4>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                      <div className="space-y-1.5">
                        <label className="block font-medium text-slate-800">Canal de venta</label>
                        <select
                          value={manualChannel}
                          onChange={(e) => setManualChannel(e.target.value)}
                          className={`w-full px-3.5 py-2.5 border rounded-xl bg-white outline-none transition-colors ${
                            manualChannel
                              ? 'border-slate-200 text-slate-800 focus:border-[#164e43]'
                              : 'border-[#164e43]/45 text-slate-500 focus:border-[#164e43]'
                          }`}
                        >
                          <option value="">Selecciona canal</option>
                          <option value="WhatsApp">WhatsApp</option>
                          <option value="Tienda física">Tienda física</option>
                          <option value="Teléfono">Teléfono</option>
                          <option value="Instagram">Instagram</option>
                          <option value="Otro canal">Otro canal</option>
                          <option value="Página web">Página web</option>
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block font-medium text-slate-800">Teléfono</label>
                        <input
                          type="text"
                          value={manualCustomerPhone}
                          onChange={(e) => setManualCustomerPhone(e.target.value)}
                          placeholder="Ej: +51 987 654 321"
                          className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl bg-white text-slate-800 placeholder-slate-400 outline-none focus:border-[#164e43]"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block font-medium text-slate-800">
                          Cliente <span className="font-normal text-slate-400">opcional</span>
                        </label>
                        <input
                          type="text"
                          value={manualCustomerName}
                          onChange={(e) => setManualCustomerName(e.target.value)}
                          placeholder="Cliente"
                          className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl bg-white text-slate-800 placeholder-slate-400 outline-none focus:border-[#164e43]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Envío y dirección opcional accordion */}
                  <div className="border-t border-b border-slate-100 py-3">
                    <button
                      type="button"
                      onClick={() => setManualShippingOpen((v) => !v)}
                      className="w-full flex items-center justify-between py-1 text-left cursor-pointer"
                    >
                      <span className="font-bold text-slate-900">
                        Envío y dirección{' '}
                        <span className="font-normal text-slate-400">opcional</span>
                      </span>
                      <IoChevronDownOutline
                        className={`w-4 h-4 text-slate-500 transition-transform ${
                          manualShippingOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {manualShippingOpen && (
                      <div className="pt-3.5 space-y-3.5">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                          <div className="space-y-1.5">
                            <label className="block font-medium text-slate-800">Tipo de envío</label>
                            <select
                              value={manualDeliveryMethod}
                              onChange={(e) => setManualDeliveryMethod(e.target.value)}
                              className={`w-full px-3.5 py-2.5 border rounded-xl bg-white outline-none transition-colors ${
                                manualDeliveryMethod
                                  ? 'border-slate-200 text-slate-800 focus:border-[#164e43]'
                                  : 'border-[#164e43]/45 text-slate-500 focus:border-[#164e43]'
                              }`}
                            >
                              <option value="">Tipo de envío</option>
                              <option value="Shalom">Shalom</option>
                              <option value="Olva">Olva</option>
                              <option value="Motorizado">Motorizado</option>
                              <option value="Otro...">Otro...</option>
                            </select>
                            {manualDeliveryMethod === 'Otro...' && (
                              <input
                                type="text"
                                value={manualShippingCustomType}
                                onChange={(e) => setManualShippingCustomType(e.target.value)}
                                placeholder="Especificar envío"
                                className="w-full mt-2 px-3.5 py-2.5 border border-slate-200 rounded-xl bg-white text-slate-800 outline-none focus:border-[#164e43]"
                              />
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <label className="block font-medium text-slate-800">Documento</label>
                            <div className="flex items-center gap-2">
                              <select
                                value={manualShippingDocType}
                                onChange={(e) =>
                                  setManualShippingDocType(e.target.value as 'DNI' | 'CE' | 'RUC')
                                }
                                className="w-24 px-3 py-2.5 border border-slate-200 rounded-xl bg-white text-slate-800 outline-none focus:border-[#164e43] shrink-0"
                              >
                                <option value="DNI">DNI</option>
                                <option value="CE">CE</option>
                                <option value="RUC">RUC</option>
                              </select>
                              <input
                                type="text"
                                value={manualShippingDocNumber}
                                onChange={(e) => setManualShippingDocNumber(e.target.value)}
                                placeholder="Número"
                                className="flex-1 min-w-0 px-3.5 py-2.5 border border-slate-200 rounded-xl bg-white text-slate-800 placeholder-slate-400 outline-none focus:border-[#164e43]"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                          <div className="space-y-1.5">
                            <label className="block font-medium text-slate-800">
                              Dirección o agencia destino
                            </label>
                            <input
                              type="text"
                              value={manualShippingAddress}
                              onChange={(e) => setManualShippingAddress(e.target.value)}
                              placeholder="Dirección de entrega o agencia"
                              className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl bg-white text-slate-800 placeholder-slate-400 outline-none focus:border-[#164e43]"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label className="block font-medium text-slate-800">Costo de envío</label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={manualShippingCost}
                              onChange={(e) => setManualShippingCost(e.target.value)}
                              placeholder="0.00"
                              className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl bg-white text-slate-800 placeholder-slate-400 outline-none focus:border-[#164e43] tabular-nums"
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="block font-medium text-slate-800">
                            Notas del pedido <span className="font-normal text-slate-400">opcional</span>
                          </label>
                          <input
                            type="text"
                            value={manualNotes}
                            onChange={(e) => setManualNotes(e.target.value)}
                            placeholder="Indicaciones especiales..."
                            className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl bg-white text-slate-800 placeholder-slate-400 outline-none focus:border-[#164e43]"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Productos Section */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-slate-900">Productos</label>
                      {manualCartItems.length > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11px] font-bold">
                          {manualCartItems.reduce((acc, it) => acc + it.quantity, 0)} seleccionado(s)
                        </span>
                      )}
                    </div>

                    {/* Search Bar */}
                    <div className="flex items-center bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 focus-within:border-[#164e43]">
                      <IoSearchOutline className="w-4 h-4 text-slate-400 mr-2.5 shrink-0" />
                      <input
                        type="text"
                        value={manualProductSearch}
                        onChange={(e) => setManualProductSearch(e.target.value)}
                        placeholder="Buscar producto..."
                        className="w-full bg-transparent text-slate-800 placeholder-slate-400 outline-none text-xs sm:text-[13px]"
                      />
                    </div>

                    {/* Added Cart Items Summary Cards (matching screenshot 10) */}
                    {manualCartItems.length > 0 && (
                      <div className="space-y-2">
                        {manualCartItems.map((c) => {
                          const matchedProd = (products || []).find((p) => p.id === c.productId);
                          const img = matchedProd?.imageUrl || (matchedProd?.images && matchedProd.images[0]) || '';
                          return (
                            <div
                              key={c.key}
                              className="rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-10 h-10 rounded-lg bg-[#f4f4f5] border border-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
                                  {img ? (
                                    <img src={img} alt={c.name} className="w-full h-full object-cover" />
                                  ) : (
                                    <span className="w-full h-full bg-[#f4f4f5]" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-slate-900 truncate">{c.name}</p>
                                  <p className="text-[11px] text-slate-400">
                                    {c.variantOptionIds?.length ? 'Variante' : 'Producto único'}
                                  </p>
                                  <p className="text-xs font-semibold text-slate-800 tabular-nums">
                                    S/ {c.price.toFixed(2)}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => addOrStepCartItem(c, -1)}
                                  className="w-7 h-7 rounded-lg bg-[#f4f4f5] hover:bg-slate-200 text-slate-700 font-bold flex items-center justify-center cursor-pointer"
                                >
                                  −
                                </button>
                                <span className="min-w-[18px] text-center font-bold text-slate-900 tabular-nums">
                                  {c.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => addOrStepCartItem(c, 1)}
                                  className="w-7 h-7 rounded-lg bg-[#f4f4f5] hover:bg-slate-200 text-slate-700 font-bold flex items-center justify-center cursor-pointer"
                                >
                                  +
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setManualCartItems((prev) => prev.filter((x) => x.key !== c.key))
                                  }
                                  className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer ml-0.5"
                                  title="Quitar"
                                >
                                  <IoTrashOutline className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Product Catalog Cards List */}
                    <div className="space-y-2.5 max-h-64 overflow-y-auto pr-0.5">
                      {visibleProducts.map((product) => {
                        const firstImage = product.imageUrl || (product.images && product.images[0]) || '';
                        const variantOptions = (product.variants || []).flatMap((v) =>
                          (v.options || [])
                            .filter((o) => o.visible !== false)
                            .map((o) => ({
                              optionId: o.id,
                              label: `${v.title}: ${o.name}`,
                              price: Number(o.price ?? product.price ?? 0),
                            }))
                        );
                        const rows =
                          variantOptions.length > 0
                            ? variantOptions
                            : [
                                {
                                  optionId: undefined as string | undefined,
                                  label: 'Producto único',
                                  price: Number(product.price || 0),
                                },
                              ];

                        return (
                          <div
                            key={product.id}
                            className="rounded-xl border border-slate-200/90 px-4 py-3 bg-white space-y-2.5"
                          >
                            <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                              {product.name}
                            </div>

                            <div className="space-y-2">
                              {rows.map((row) => {
                                const cartKey = row.optionId
                                  ? `${product.id}::${row.optionId}`
                                  : product.id;
                                const inCart = manualCartItems.find((x) => x.key === cartKey);
                                const displayName = row.optionId
                                  ? `${product.name} (${row.label})`
                                  : product.name;
                                return (
                                  <div
                                    key={cartKey}
                                    className="flex items-center justify-between gap-3"
                                  >
                                    <div className="flex items-center gap-3 min-w-0">
                                      <div className="w-10 h-10 rounded-lg bg-[#f4f4f5] border border-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
                                        {firstImage ? (
                                          <img
                                            src={firstImage}
                                            alt={product.name}
                                            className="w-full h-full object-cover"
                                          />
                                        ) : (
                                          <span className="w-full h-full bg-[#f4f4f5]" />
                                        )}
                                      </div>
                                      <div className="min-w-0">
                                        <p className="text-xs text-slate-600 truncate">
                                          {row.label}
                                        </p>
                                        <p className="text-xs font-medium text-slate-800 tabular-nums">
                                          S/ {row.price.toFixed(2)}
                                        </p>
                                      </div>
                                    </div>

                                    {inCart ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          addOrStepCartItem(
                                            {
                                              key: cartKey,
                                              productId: product.id,
                                              variantOptionIds: row.optionId ? [row.optionId] : undefined,
                                              name: displayName,
                                              price: row.price,
                                            },
                                            1
                                          )
                                        }
                                        className="px-3 py-1.5 rounded-xl bg-[#ecfdf5] border border-[#bbf7d0] text-[#164e43] text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                                      >
                                        <IoCheckmarkOutline className="w-3.5 h-3.5" />
                                        <span>Agregado</span>
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          addOrStepCartItem(
                                            {
                                              key: cartKey,
                                              productId: product.id,
                                              variantOptionIds: row.optionId ? [row.optionId] : undefined,
                                              name: displayName,
                                              price: row.price,
                                            },
                                            1
                                          )
                                        }
                                        className="px-3.5 py-2 rounded-xl bg-[#1c1c1e] hover:bg-[#2c2c2f] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                                      >
                                        <IoAddOutline className="w-3.5 h-3.5" />
                                        <span>Agregar</span>
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}

                      {visibleProducts.length === 0 && (
                        <div className="rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-xs text-slate-500">
                          No hay productos en el catálogo con ese nombre.
                        </div>
                      )}
                    </div>

                    {/* Optional custom item */}
                    <div>
                      <button
                        type="button"
                        onClick={() => setManualShowCustomItem((v) => !v)}
                        className="text-xs font-semibold text-[#164e43] hover:underline cursor-pointer"
                      >
                        {manualShowCustomItem ? 'Ocultar ítem personalizado' : '+ Agregar producto personalizado'}
                      </button>

                      {manualShowCustomItem && (
                        <div className="mt-2 grid grid-cols-1 sm:grid-cols-[1fr_110px_auto] gap-2">
                          <input
                            type="text"
                            value={manualCustomItemName}
                            onChange={(e) => setManualCustomItemName(e.target.value)}
                            placeholder="Nombre del producto"
                            className="px-3 py-2 border border-slate-200 rounded-xl bg-white outline-none focus:border-[#164e43]"
                          />
                          <input
                            type="number"
                            step="0.01"
                            min="0.1"
                            value={manualCustomItemPrice}
                            onChange={(e) => setManualCustomItemPrice(e.target.value)}
                            placeholder="S/ 0.00"
                            className="px-3 py-2 border border-slate-200 rounded-xl bg-white outline-none focus:border-[#164e43]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const n = manualCustomItemName.trim();
                              const p = Number(manualCustomItemPrice || 0);
                              if (!n || isNaN(p) || p <= 0) {
                                notifyAction('Ingresa nombre y precio válido', 'error');
                                return;
                              }
                              addOrStepCartItem(
                                { key: `custom::${Date.now()}`, name: n, price: p },
                                1
                              );
                              setManualCustomItemName('');
                              setManualCustomItemPrice('');
                            }}
                            className="px-3.5 py-2 rounded-xl bg-[#1c1c1e] hover:bg-[#2c2c2f] text-white text-xs font-semibold cursor-pointer"
                          >
                            + Agregar
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Método de pago & Condición de pago */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block font-semibold text-slate-800">Método de pago</label>
                      <select
                        value={manualPaymentMethod}
                        onChange={(e) => setManualPaymentMethod(e.target.value)}
                        className={`w-full px-3.5 py-2.5 border border-slate-200 rounded-xl bg-white outline-none focus:border-[#164e43] ${
                          manualPaymentMethod ? 'text-slate-800' : 'text-slate-400'
                        }`}
                      >
                        <option value="">Selecciona método</option>
                        <option value="Efectivo">Efectivo</option>
                        <option value="Yape / Plin">Yape / Plin</option>
                        <option value="Transferencia">Transferencia</option>
                        <option value="Tarjeta">Tarjeta</option>
                        <option value="A coordinar">A coordinar</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block font-semibold text-slate-800">Condición de pago</label>
                      <select
                        value={manualPaymentCondition}
                        onChange={(e) =>
                          setManualPaymentCondition(
                            e.target.value as 'pendiente' | 'completo' | 'parcial' | 'contra_entrega'
                          )
                        }
                        className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl bg-white text-slate-800 outline-none focus:border-[#164e43]"
                      >
                        <option value="pendiente">Pendiente</option>
                        <option value="completo">Pago completado</option>
                        <option value="parcial">Pago parcial</option>
                        <option value="contra_entrega">Pago contra entrega</option>
                      </select>
                    </div>
                  </div>

                  {/* Facturación row (matching screenshot 12) */}
                  <div className="pt-1 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-bold text-slate-900">Facturación</span>
                      <button
                        type="button"
                        onClick={() => setManualShowBilling((v) => !v)}
                        className="px-3.5 py-1.5 rounded-xl bg-[#f4f4f5] hover:bg-slate-200/80 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
                      >
                        {manualShowBilling ? 'Quitar' : 'Agregar datos de facturación'}
                      </button>
                    </div>

                    {manualShowBilling && (
                      <div className="space-y-3 pt-1">
                        <div className="space-y-1.5">
                          <label className="block font-medium text-slate-800">Comprobante</label>
                          <select
                            value={manualBillingComprobante}
                            onChange={(e) => setManualBillingComprobante(e.target.value)}
                            className={`w-full px-3.5 py-2.5 border border-slate-200 rounded-xl bg-white outline-none focus:border-[#164e43] ${
                              manualBillingComprobante ? 'text-slate-800' : 'text-slate-400'
                            }`}
                          >
                            <option value="">Seleccionar</option>
                            <option value="Boleta">Boleta</option>
                            <option value="Factura">Factura</option>
                            <option value="Nota de venta">Nota de venta</option>
                          </select>
                        </div>

                        <div className="space-y-0.5">
                          <div className="text-xs text-slate-500">País</div>
                          <div className="text-xs font-medium text-slate-900">Perú</div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="block font-medium text-slate-800">
                            Razón social o nombre
                          </label>
                          <input
                            type="text"
                            value={manualBillingName}
                            onChange={(e) => setManualBillingName(e.target.value)}
                            placeholder="Razón social o nombre"
                            className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl bg-white text-slate-800 placeholder-slate-400 outline-none focus:border-[#164e43]"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="block font-medium text-slate-800">Documento</label>
                          <div className="flex items-center gap-2">
                            <select
                              value={manualBillingDocType}
                              onChange={(e) => setManualBillingDocType(e.target.value)}
                              className={`w-24 px-3 py-2.5 border border-slate-200 rounded-xl bg-white outline-none focus:border-[#164e43] shrink-0 ${
                                manualBillingDocType ? 'text-slate-800' : 'text-slate-400'
                              }`}
                            >
                              <option value="">Tipo</option>
                              <option value="DNI">DNI</option>
                              <option value="RUC">RUC</option>
                              <option value="CE">CE</option>
                            </select>
                            <input
                              type="text"
                              value={manualBillingDoc}
                              onChange={(e) => setManualBillingDoc(e.target.value)}
                              placeholder="Número"
                              className="flex-1 min-w-0 px-3.5 py-2.5 border border-slate-200 rounded-xl bg-white text-slate-800 placeholder-slate-400 outline-none focus:border-[#164e43]"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Sticky Bottom Footer */}
                <div className="px-5 sm:px-6 py-4 border-t border-slate-100 bg-white flex items-center justify-between shrink-0">
                  <div>
                    <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                      TOTAL
                    </div>
                    <div className="flex items-baseline gap-1 mt-0.5">
                      <span className="text-[#164e43] font-bold text-base">S/</span>
                      <span className="text-xl font-extrabold text-slate-900 tabular-nums">
                        {manualTotal.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => !isSavingManualOrder && resetManualOrderModal()}
                      className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 transition-colors cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingManualOrder || manualCartItems.length === 0}
                      className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:bg-[#164e43]/40 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                    >
                      {isSavingManualOrder ? 'Creando...' : 'Crear pedido'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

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

                <button
                  type="button"
                  onClick={() => onNavigateToTab('planes')}
                  className="px-4 py-1.5 rounded-full bg-[#164e43] hover:bg-[#164034] text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
                >
                  {currentPlan === 'PLAN GRATUITO' ? 'Mejorar' : 'Cambiar'}
                </button>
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

              <button
                type="button"
                onClick={() => onNavigateToTab('reportes')}
                className="mt-4 w-full flex items-center justify-between text-xs sm:text-[13px] font-bold text-[#164e43] hover:text-[#10b981] transition-colors cursor-pointer"
              >
                <span>Ver estadísticas</span>
                <IoArrowForwardOutline className="w-4 h-4" />
              </button>
            </section>
          </div>
        </div>
      )}

      {/* =========================================
          SUBTAB 2: PEDIDOS (Mobile Exact UI + Desktop Full-Bleed Workspace, LIDINI emerald palette)
          ========================================= */}
      {subTab === 'pedidos' && (() => {
        const activeFilterCount =
          (orderFilterStatus !== 'Todos' ? 1 : 0) +
          (filterPayment !== 'Todos' ? 1 : 0) +
          (filterDelivery !== 'Todos' ? 1 : 0) +
          (filterChannel !== 'Todos' ? 1 : 0) +
          (filterOrigin !== 'Todos' ? 1 : 0) +
          (filterProduct !== 'Todos' ? 1 : 0) +
          (periodStart ? 1 : 0);

        const clearAllFilters = () => {
          setOrderFilterStatus('Todos');
          setFilterPayment('Todos');
          setFilterDelivery('Todos');
          setFilterChannel('Todos');
          setFilterOrigin('Todos');
          setFilterProduct('Todos');
          setPeriodStart(null);
          setPeriodEnd(null);
          setOrderSearchId('');
        };

        const formatMobileShortPeriod = () => {
          if (!periodStart) return '';
          const startShort = `${periodStart.slice(8, 10)}/${periodStart.slice(5, 7)}`;
          if (periodEnd && periodEnd !== periodStart) {
            const endShort = `${periodEnd.slice(8, 10)}/${periodEnd.slice(5, 7)}`;
            return `${startShort} – ${endShort}`;
          }
          return startShort;
        };

        const formatOrderTime = (o: Order) => {
          if (o.createdAt) {
            const d = o.createdAt instanceof Date ? o.createdAt : new Date(o.createdAt);
            if (!isNaN(d.getTime())) {
              return d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });
            }
          }
          const m = String(o.dateStr || '').match(/(\d{1,2}:\d{2})/);
          return m ? m[1] : '12:00';
        };

        const getDateGroupTitle = (o: Order) => {
          const ymd = toOrderYMD(o.createdAt || o.dateStr);
          const now = new Date();
          const todayYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
          const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
          const yesterdayYmd = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;
          if (ymd === todayYmd) return 'HOY';
          if (ymd === yesterdayYmd) return 'AYER';
          return formatOrderTableDate(o).replace(/-/g, '/');
        };

        // Group mobile orders according to stage tab (matching images 1 & 2)
        const mobileGroups: Array<{ title: string; items: Order[] }> = [];
        if (orderFilterStatus === 'Todos' && orderStageTab === 'en-curso') {
          const inPrep = filteredOrders.filter((o) => o.status === 'Confirmado' || o.status === 'Cobrado');
          const inTransit = filteredOrders.filter((o) => o.status === 'Enviado');
          if (inPrep.length > 0) mobileGroups.push({ title: `EN PREPARACIÓN · ${inPrep.length}`, items: inPrep });
          if (inTransit.length > 0) mobileGroups.push({ title: `EN CAMINO · ${inTransit.length}`, items: inTransit });
        } else {
          const map = new Map<string, Order[]>();
          filteredOrders.forEach((o) => {
            const key = getDateGroupTitle(o);
            const arr = map.get(key) || [];
            arr.push(o);
            map.set(key, arr);
          });
          map.forEach((items, title) => mobileGroups.push({ title, items }));
        }

        const mobileEmptyLabel =
          activeFilterCount > 0 || orderSearchId.trim()
            ? 'No se encontraron resultados'
            : orderStageTab === 'por-confirmar'
              ? 'Nada por confirmar'
              : orderStageTab === 'en-curso'
                ? 'Nada en curso'
                : 'No hay pedidos terminados';

        const renderMobileFilterPills = () =>
          activeFilterCount > 0 ? (
            <div className="flex flex-col items-start gap-2 pt-1">
              {orderFilterStatus !== 'Todos' && (
                <button
                  type="button"
                  onClick={() => setOrderFilterStatus('Todos')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-xs font-medium cursor-pointer"
                >
                  <span>Estado: {orderFilterStatus}</span>
                  <IoCloseOutline className="w-3.5 h-3.5" />
                </button>
              )}
              {filterPayment !== 'Todos' && (
                <button
                  type="button"
                  onClick={() => setFilterPayment('Todos')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-xs font-medium cursor-pointer"
                >
                  <span>Condición de pago: {filterPayment}</span>
                  <IoCloseOutline className="w-3.5 h-3.5" />
                </button>
              )}
              {filterDelivery !== 'Todos' && (
                <button
                  type="button"
                  onClick={() => setFilterDelivery('Todos')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-xs font-medium cursor-pointer"
                >
                  <span>Envío: {filterDelivery}</span>
                  <IoCloseOutline className="w-3.5 h-3.5" />
                </button>
              )}
              {filterChannel !== 'Todos' && (
                <button
                  type="button"
                  onClick={() => setFilterChannel('Todos')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-xs font-medium cursor-pointer"
                >
                  <span>Canal de venta: {filterChannel}</span>
                  <IoCloseOutline className="w-3.5 h-3.5" />
                </button>
              )}
              {filterOrigin !== 'Todos' && (
                <button
                  type="button"
                  onClick={() => setFilterOrigin('Todos')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-xs font-medium cursor-pointer"
                >
                  <span>Origen del pedido: {filterOrigin}</span>
                  <IoCloseOutline className="w-3.5 h-3.5" />
                </button>
              )}
              {filterProduct !== 'Todos' && (
                <button
                  type="button"
                  onClick={() => setFilterProduct('Todos')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-xs font-medium cursor-pointer"
                >
                  <span>Productos del pedido: {filterProduct}</span>
                  <IoCloseOutline className="w-3.5 h-3.5" />
                </button>
              )}
              {periodStart && (
                <button
                  type="button"
                  onClick={() => {
                    setPeriodStart(null);
                    setPeriodEnd(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-xs font-medium cursor-pointer"
                >
                  <span>{formatMobileShortPeriod()}</span>
                  <IoCloseOutline className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : null;

        return (
          <div ref={pedidosToolbarRef} className="flex-1 flex flex-col min-h-0 space-y-3">
            {/* =====================================================
                MOBILE PEDIDOS SEARCH SCREEN OR HEADER & CONTROLS (< md)
               ===================================================== */}
            {showMobileSearchBar ? (
              <div className="md:hidden flex-1 flex flex-col min-h-0 space-y-3">
                {/* Top Search Pill + Cancelar */}
                <div className="flex items-center gap-2.5 shrink-0 pt-0.5">
                  <div
                    className={`flex-1 min-w-0 flex items-center rounded-full px-4 py-2.5 transition-all ${
                      orderSearchId.trim()
                        ? 'bg-white border-2 border-[#164e43]/60'
                        : 'bg-[#f4f4f5] border-2 border-transparent focus-within:bg-white focus-within:border-[#164e43]/60'
                    }`}
                  >
                    <IoSearchOutline className="w-[18px] h-[18px] text-slate-400 mr-2.5 shrink-0" />
                    <input
                      type="text"
                      autoFocus
                      placeholder="Nombre, teléfono o #"
                      value={orderSearchId}
                      onChange={(e) => setOrderSearchId(e.target.value)}
                      className="text-sm bg-transparent text-slate-900 placeholder-slate-400 outline-none flex-1 min-w-0"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileSearchBar(false);
                      setOrderSearchId('');
                    }}
                    className="text-sm font-semibold text-slate-800 hover:text-slate-950 px-1 py-2 shrink-0 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>

                {/* Active filter pills stack (visible in search mode too) */}
                {renderMobileFilterPills()}

                {/* Search Results / Prompt / Empty States */}
                {!orderSearchId.trim() ? (
                  <div className="flex-1 min-h-[280px] flex flex-col items-center justify-center px-6 text-center pb-10">
                    <h2 className="text-[15px] font-bold text-slate-900">
                      Busca en todos tus pedidos
                    </h2>
                    <p className="text-[13px] text-slate-500 mt-1">
                      Por nombre, teléfono o número de pedido.
                    </p>
                  </div>
                ) : mobileSearchOrders.length === 0 ? (
                  <div className="flex-1 min-h-[280px] flex flex-col items-center justify-center px-6 text-center pb-10">
                    <IoCubeOutline className="w-10 h-10 text-slate-500 mb-3" />
                    <h2 className="text-[15px] font-bold text-slate-900">
                      Sin pedidos para «{orderSearchId.trim()}»
                    </h2>
                    <button
                      type="button"
                      onClick={() => setOrderSearchId('')}
                      className="mt-4 px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Limpiar búsqueda
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 pb-4">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                      {mobileSearchOrders.length}{' '}
                      {mobileSearchOrders.length === 1 ? 'RESULTADO' : 'RESULTADOS'}
                    </div>
                    <div className="rounded-2xl border border-slate-200/85 bg-white divide-y divide-slate-100 overflow-visible shadow-2xs">
                      {mobileSearchOrders.map((order) => {
                        const totalUnits = (order.items || []).reduce(
                          (acc, it) => acc + (it.quantity || 1),
                          0
                        );
                        const primaryItemName = order.items?.[0]?.name || '';
                        const effectiveDelivery =
                          deliveryOverridesMap[order.id] ?? order.deliveryMethod ?? '';
                        const orderTime = formatOrderTime(order);
                        const stageBadgeLabel =
                          order.status === 'Confirmado' || order.status === 'Cobrado'
                            ? 'En preparación'
                            : order.status === 'Pendiente'
                              ? 'Por confirmar'
                              : order.status === 'Enviado'
                                ? 'En camino'
                                : order.status;
                        const canChooseDelivery =
                          order.status === 'Confirmado' ||
                          order.status === 'Cobrado' ||
                          order.status === 'Enviado';

                        return (
                          <div
                            key={order.id}
                            onClick={() => openOrderModal(order)}
                            className="px-3.5 py-3 flex items-center gap-3 cursor-pointer active:bg-slate-50 transition-colors relative"
                          >
                            <div className="w-12 h-12 rounded-xl bg-[#f4f4f5] flex items-center justify-center shrink-0">
                              <IoCubeOutline className="w-5 h-5 text-slate-600" />
                            </div>

                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="text-[13.5px] font-bold text-slate-900 truncate leading-tight">
                                {order.customerName || primaryItemName || `#${order.id}`}
                              </p>
                              <p className="text-xs text-slate-500 truncate leading-tight tabular-nums">
                                #{order.id}
                                {primaryItemName ? ` ${primaryItemName}` : ''}
                              </p>

                              <div
                                className="flex items-center gap-2 flex-wrap pt-1 relative"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <span className="text-xs text-slate-500">
                                  {totalUnits} {totalUnits === 1 ? 'unidad' : 'unidades'}
                                </span>

                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                                    order.status === 'Pendiente'
                                      ? 'bg-[#fef5e4] text-amber-900'
                                      : ['Cancelado', 'Rechazado', 'Histórico'].includes(order.status)
                                        ? STATUS_BADGE_STYLES[order.status] || 'bg-slate-100 text-slate-700'
                                        : 'bg-[#ecfdf5] text-[#164e43]'
                                  }`}
                                >
                                  {order.status === 'Entregado' ? (
                                    <IoCheckmarkCircleOutline className="w-3.5 h-3.5 text-[#164e43]" />
                                  ) : !['Pendiente', 'Cancelado', 'Rechazado', 'Histórico'].includes(order.status) ? (
                                    <IoCubeOutline className="w-3 h-3 text-[#164e43]" />
                                  ) : null}
                                  <span>{stageBadgeLabel}</span>
                                </span>

                                {canChooseDelivery && (
                                  <div className="relative">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setActiveMobileDeliveryOrderId(
                                          activeMobileDeliveryOrderId === order.id ? null : order.id
                                        )
                                      }
                                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                                    >
                                      <span>{effectiveDelivery || 'Elegir envío'}</span>
                                      <IoChevronDownOutline className="w-3 h-3" />
                                    </button>

                                    {activeMobileDeliveryOrderId === order.id && (
                                      <div className="absolute left-0 top-full mt-1 w-40 bg-white border border-slate-200 rounded-xl shadow-2xl py-1 z-50 text-xs">
                                        {['Shalom', 'Olva', 'Motorizado', 'Retiro en tienda'].map((delOpt) => (
                                          <button
                                            key={delOpt}
                                            type="button"
                                            onClick={() => {
                                              setDeliveryOverridesMap((prev) => ({
                                                ...prev,
                                                [order.id]: delOpt,
                                              }));
                                              setActiveMobileDeliveryOrderId(null);
                                            }}
                                            className={`w-full px-3 py-1.5 text-left hover:bg-slate-50 cursor-pointer ${
                                              effectiveDelivery === delOpt
                                                ? 'font-bold text-[#164e43]'
                                                : 'text-slate-700'
                                            }`}
                                          >
                                            {delOpt}
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <div className="text-right">
                                <div className="text-[13.5px] font-bold text-slate-900 tabular-nums">
                                  S/ {order.amount.toFixed(2)}
                                </div>
                                <div className="text-xs text-slate-400 tabular-nums">
                                  {orderTime}
                                </div>
                              </div>
                              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="md:hidden space-y-2.5 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <h1 className="text-[22px] font-bold text-slate-900 tracking-tight">Pedidos</h1>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowMobileSearchBar(true)}
                      aria-label="Buscar pedidos"
                      className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                        orderSearchId
                          ? 'bg-[#ecfdf5] text-[#164e43] border border-[#bbf7d0]'
                          : 'bg-[#f4f4f5] text-slate-700 hover:bg-slate-200/70'
                      }`}
                    >
                      <IoSearchOutline className="w-[18px] h-[18px]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMobileFilterView('main');
                        setShowMobileFilterSheet(true);
                      }}
                      aria-label="Filtros"
                      className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                        activeFilterCount > 0
                          ? 'bg-[#ecfdf5] text-[#164e43] border border-[#bbf7d0]'
                          : 'bg-[#f4f4f5] text-slate-700 hover:bg-slate-200/70'
                      }`}
                    >
                      <IoOptionsOutline className="w-[19px] h-[19px]" />
                      {activeFilterCount > 0 && (
                        <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-[#164e43] text-white text-[10px] font-bold flex items-center justify-center leading-none tabular-nums">
                          {activeFilterCount}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowMobileMoreSheet(true)}
                      aria-label="Más opciones"
                      className="w-10 h-10 rounded-xl bg-[#f4f4f5] text-slate-700 hover:bg-slate-200/70 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <IoEllipsisHorizontal className="w-[19px] h-[19px]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowMobileNewChoiceSheet(true)}
                      aria-label="Nuevo pedido"
                      className="w-10 h-10 rounded-xl bg-[#f4f4f5] text-slate-800 hover:bg-slate-200/70 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <IoAddOutline className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {/* Mobile multi-select action strip */}
                {mobileSelectionMode && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#ecfdf5] border border-[#bbf7d0] text-xs">
                    <span className="font-semibold text-[#164e43]">
                      {selectedOrderIds.length} seleccionado(s)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleToggleSelectAll}
                        className="font-semibold text-[#164e43] hover:underline cursor-pointer"
                      >
                        {selectedOrderIds.length === filteredOrders.length ? 'Ninguno' : 'Todos'}
                      </button>
                      {selectedOrderIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleExportCSV(true)}
                          className="px-2.5 py-1 rounded-lg bg-[#164e43] text-white font-semibold cursor-pointer"
                        >
                          CSV
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setMobileSelectionMode(false);
                          setSelectedOrderIds([]);
                        }}
                        className="text-slate-600 font-medium cursor-pointer"
                      >
                        Cerrar
                      </button>
                    </div>
                  </div>
                )}

                {/* Mobile 3-Column Stage Tabs */}
                <div className="grid grid-cols-3 border-b border-slate-200 -mx-3 sm:-mx-4 px-3 sm:px-4">
                  {(
                    [
                      { id: 'por-confirmar', label: 'Por confirmar', count: porConfirmarCount },
                      { id: 'en-curso', label: 'En curso', count: enCursoCount },
                      { id: 'terminados', label: 'Terminados', count: null },
                    ] as const
                  ).map((stage) => {
                    const active = orderStageTab === stage.id && orderFilterStatus === 'Todos';
                    return (
                      <button
                        key={stage.id}
                        type="button"
                        onClick={() => {
                          setOrderStageTab(stage.id);
                          setOrderFilterStatus('Todos');
                        }}
                        className={`py-2.5 text-xs inline-flex items-center justify-center gap-1.5 border-b-2 transition-colors whitespace-nowrap cursor-pointer -mb-px ${
                          active
                            ? 'border-slate-900 text-slate-900 font-bold'
                            : 'border-transparent text-slate-500 font-medium'
                        }`}
                      >
                        <span>{stage.label}</span>
                        {stage.count !== null && stage.count > 0 && (
                          <span
                            className={`min-w-[18px] h-[18px] px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center leading-none tabular-nums ${
                              active
                                ? 'bg-[#164e43] text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {stage.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Back header if drilled into specific status */}
                {orderFilterStatus !== 'Todos' && (
                  <button
                    type="button"
                    onClick={() => setOrderFilterStatus('Todos')}
                    className="inline-flex items-center gap-2.5 py-1 text-sm font-bold text-slate-900 cursor-pointer"
                  >
                    <IoChevronBackOutline className="w-4 h-4 text-slate-600" />
                    <span>{orderFilterStatus}</span>
                    <span className="text-xs font-medium text-slate-400 tabular-nums">
                      {filteredOrders.length}
                    </span>
                  </button>
                )}

                {/* Mobile Active Filter Pills Stack */}
                {renderMobileFilterPills()}
              </div>
            )}

            {/* =====================================================
                DESKTOP PEDIDOS TOOLBAR & TABS (>= md)
               ===================================================== */}
            <div
              className={`hidden md:flex flex-wrap items-center gap-2.5 shrink-0 ${
                ordersViewMode === 'board' ? 'justify-end' : 'justify-between'
              }`}
            >
              {/* Search + Dual-Month Period Picker (Table mode) */}
              {ordersViewMode === 'table' && (
                <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
                  <div className="flex items-center bg-white border border-slate-200 rounded-xl px-3.5 py-2 flex-1 min-w-[200px] max-w-sm focus-within:border-[#164e43]/60 transition-colors">
                    <IoSearchOutline className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
                    <input
                      type="text"
                      placeholder="Buscar pedidos..."
                      value={orderSearchId}
                      onChange={(e) => setOrderSearchId(e.target.value)}
                      className="text-xs sm:text-[13px] bg-transparent text-slate-800 placeholder-slate-400 outline-none w-full"
                    />
                    {orderSearchId && (
                      <button
                        type="button"
                        onClick={() => setOrderSearchId('')}
                        className="text-slate-400 hover:text-slate-600 cursor-pointer ml-1"
                      >
                        <IoCloseOutline className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Período Button + Dual-Month Calendar Popover */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveFilterPopover(null);
                        setShowNewOrderMenu(false);
                        setShowPeriodPicker((v) => !v);
                      }}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs sm:text-[13px] font-medium transition-colors cursor-pointer ${
                        periodStart
                          ? 'bg-[#ecfdf5] border-[#164e43]/40 text-[#164e43]'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <IoCalendarOutline className="w-4 h-4 shrink-0" />
                      <span>
                        {periodStart
                          ? periodEnd && periodEnd !== periodStart
                            ? `${periodStart.slice(5).split('-').reverse().join('/')} – ${periodEnd.slice(5).split('-').reverse().join('/')}`
                            : periodStart.split('-').reverse().join('/')
                          : 'Período'}
                      </span>
                      {periodStart && (
                        <span
                          onClick={(e) => {
                            e.stopPropagation();
                            setPeriodStart(null);
                            setPeriodEnd(null);
                          }}
                          className="ml-0.5 text-[#164e43]/70 hover:text-[#164e43]"
                          title="Limpiar período"
                        >
                          ×
                        </span>
                      )}
                    </button>

                    {showPeriodPicker && (() => {
                      const leftMonth = new Date(periodAnchorMonth.getFullYear(), periodAnchorMonth.getMonth(), 1);
                      const rightMonth = new Date(periodAnchorMonth.getFullYear(), periodAnchorMonth.getMonth() + 1, 1);
                      const monthNames = [
                        'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
                        'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
                      ];
                      const weekdays = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

                      const buildMonthGrid = (baseDate: Date) => {
                        const year = baseDate.getFullYear();
                        const month = baseDate.getMonth();
                        const firstDay = new Date(year, month, 1).getDay();
                        const daysInMonth = new Date(year, month + 1, 0).getDate();
                        const prevMonthDays = new Date(year, month, 0).getDate();
                        const cells: Array<{ day: number; ymd: string; inMonth: boolean }> = [];
                        for (let i = firstDay - 1; i >= 0; i--) {
                          const d = prevMonthDays - i;
                          const pm = month === 0 ? 11 : month - 1;
                          const py = month === 0 ? year - 1 : year;
                          cells.push({
                            day: d,
                            ymd: `${py}-${String(pm + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
                            inMonth: false,
                          });
                        }
                        for (let d = 1; d <= daysInMonth; d++) {
                          cells.push({
                            day: d,
                            ymd: `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
                            inMonth: true,
                          });
                        }
                        while (cells.length % 7 !== 0) {
                          const d = cells.length - (firstDay + daysInMonth) + 1;
                          const nm = month === 11 ? 0 : month + 1;
                          const ny = month === 11 ? year + 1 : year;
                          cells.push({
                            day: d,
                            ymd: `${ny}-${String(nm + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
                            inMonth: false,
                          });
                        }
                        return cells;
                      };

                      const handleSelectDate = (ymd: string) => {
                        if (!periodStart || (periodStart && periodEnd)) {
                          setPeriodStart(ymd);
                          setPeriodEnd(null);
                        } else if (ymd < periodStart) {
                          setPeriodEnd(periodStart);
                          setPeriodStart(ymd);
                        } else {
                          setPeriodEnd(ymd);
                        }
                      };

                      return (
                        <div className="absolute left-0 top-full mt-2 bg-white border border-slate-200 rounded-2xl shadow-2xl p-4 z-50 w-[310px] sm:w-[540px] max-w-[92vw]">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                            {[leftMonth, rightMonth].map((mDate, idx) => {
                              const cells = buildMonthGrid(mDate);
                              return (
                                <div key={idx} className="space-y-2.5">
                                  <div className="flex items-center justify-between px-1">
                                    {idx === 0 ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPeriodAnchorMonth(
                                            new Date(periodAnchorMonth.getFullYear(), periodAnchorMonth.getMonth() - 1, 1)
                                          )
                                        }
                                        className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
                                      >
                                        <IoChevronBackOutline className="w-4 h-4" />
                                      </button>
                                    ) : (
                                      <span className="w-7" />
                                    )}
                                    <span className="text-xs font-bold text-slate-900">
                                      {monthNames[mDate.getMonth()]} de {mDate.getFullYear()}
                                    </span>
                                    {idx === 1 ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPeriodAnchorMonth(
                                            new Date(periodAnchorMonth.getFullYear(), periodAnchorMonth.getMonth() + 1, 1)
                                          )
                                        }
                                        className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
                                      >
                                        <IoChevronForwardOutline className="w-4 h-4" />
                                      </button>
                                    ) : (
                                      <span className="w-7" />
                                    )}
                                  </div>

                                  <div className="grid grid-cols-7 text-center text-[11px] font-medium text-slate-400">
                                    {weekdays.map((wd) => (
                                      <span key={wd} className="py-1">{wd}</span>
                                    ))}
                                  </div>

                                  <div className="grid grid-cols-7 gap-y-0.5 text-center text-xs">
                                    {cells.map((cell, ci) => {
                                      const isStart = periodStart === cell.ymd;
                                      const isEnd = periodEnd === cell.ymd;
                                      const inRange =
                                        Boolean(periodStart && periodEnd && cell.ymd > periodStart && cell.ymd < periodEnd);
                                      return (
                                        <button
                                          key={ci}
                                          type="button"
                                          onClick={() => handleSelectDate(cell.ymd)}
                                          className={`h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer tabular-nums ${
                                            isStart || isEnd
                                              ? 'bg-[#164e43] text-white font-bold'
                                              : inRange
                                                ? 'bg-[#d1fae5] text-[#164e43] font-semibold'
                                                : cell.inMonth
                                                  ? 'text-slate-800 hover:bg-slate-100'
                                                  : 'text-slate-300 hover:bg-slate-50'
                                          }`}
                                        >
                                          {cell.day}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {periodStart && (
                            <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  setPeriodStart(null);
                                  setPeriodEnd(null);
                                }}
                                className="text-slate-500 hover:text-slate-800 font-medium cursor-pointer"
                              >
                                Limpiar fechas
                              </button>
                              <button
                                type="button"
                                onClick={() => setShowPeriodPicker(false)}
                                className="px-3 py-1 bg-[#164e43] text-white font-semibold rounded-lg cursor-pointer"
                              >
                                Aplicar
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}

              {/* Right Quick Tools: Conectar Shalom (in table mode) + View Switcher [Table | Board] + Exportar (in board mode) + Nuevo pedido */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {ordersViewMode === 'table' && (
                  <button
                    type="button"
                    onClick={() => notifyAction('Conectar Shalom estará disponible pronto', 'pronto')}
                    className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#1c1c1e] hover:bg-[#2c2c2f] text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    title="Integración Shalom — Pronto"
                  >
                    <IoCubeOutline className="w-4 h-4 shrink-0" />
                    <span>Conectar Shalom</span>
                    <span className="px-1.5 py-0.5 rounded-full bg-white/15 text-[10px] font-semibold leading-none">
                      Pronto
                    </span>
                  </button>
                )}

                {/* Table View Switch Button */}
                <button
                  type="button"
                  onClick={() => {
                    setOrdersViewMode('table');
                    setShowBoardFilterPopover(false);
                    setShowBoardPeriodPicker(false);
                    setActiveBoardColMenuId(null);
                    setActiveBoardCardStatusId(null);
                  }}
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                    ordersViewMode === 'table'
                      ? 'bg-[#ecfdf5] border-[#bbf7d0] text-[#164e43]'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                  title="Vista en tabla"
                >
                  <IoTableRowsOutline className="w-[18px] h-[18px]" />
                </button>

                {/* Board (Kanban) View Switch Button */}
                <button
                  type="button"
                  onClick={() => {
                    setOrdersViewMode('board');
                    setShowPeriodPicker(false);
                    setActiveFilterPopover(null);
                  }}
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                    ordersViewMode === 'board'
                      ? 'bg-[#ecfdf5] border-[#bbf7d0] text-[#164e43]'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                  title="Vista en tablero"
                >
                  <IoViewColumnsOutline className="w-[18px] h-[18px]" />
                </button>

                {/* Exportar pedidos button in Board Top Bar (Image 7) */}
                {ordersViewMode === 'board' && (
                  <div className="relative">
                    <button
                      type="button"
                      disabled={isDownloadingCsv}
                      onClick={() => {
                        setShowNewOrderMenu(false);
                        setShowBoardFilterPopover(false);
                        setActiveFilterPopover(
                          activeFilterPopover === 'boardExport' ? null : 'boardExport'
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs sm:text-[13px] font-medium transition-colors cursor-pointer"
                    >
                      <IoDownloadOutline className="w-4 h-4 text-slate-600" />
                      <span>{isDownloadingCsv ? 'Exportando...' : 'Exportar pedidos'}</span>
                      <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-500" />
                    </button>

                    {activeFilterPopover === 'boardExport' && (
                      <div className="absolute right-0 top-full mt-2 w-64 bg-white border border-slate-200 rounded-2xl shadow-2xl p-1.5 z-50 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveFilterPopover(null);
                            notifyAction('Exportación a Excel estará disponible pronto', 'pronto');
                          }}
                          className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-50 flex items-center justify-between text-left cursor-pointer"
                        >
                          <span className="font-medium text-slate-700">Excel</span>
                          <span className="px-1.5 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[10px] font-semibold leading-none">
                            Pronto
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setActiveFilterPopover(null);
                            handleExportCSV(false);
                          }}
                          className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-50 text-left cursor-pointer"
                        >
                          <span className="block font-medium text-slate-800">CSV</span>
                          <span className="block text-[11px] text-slate-400 mt-1">
                            Máx. 3000 pedidos por reporte
                          </span>
                        </button>

                        <div className="my-1 border-t border-slate-100" />

                        <button
                          type="button"
                          onClick={() => {
                            setActiveFilterPopover(null);
                            const target =
                              selectedOrderIds.length > 0
                                ? orders.find((o) => o.id === selectedOrderIds[0])
                                : boardFilteredOrders[0];
                            if (target) {
                              void downloadOrderPdf(target, settings);
                            } else {
                              notifyAction('No hay pedidos disponibles para exportar en PDF', 'info');
                            }
                          }}
                          className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-50 text-left cursor-pointer"
                        >
                          <span className="block font-medium text-slate-800">Pedidos en PDF</span>
                          <span className="block text-[11px] text-slate-400 mt-0.5">
                            Elige los pedidos · hasta 100
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* + Nuevo pedido Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowPeriodPicker(false);
                      setActiveFilterPopover(null);
                      setShowBoardFilterPopover(false);
                      setShowNewOrderMenu((v) => !v);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#164e43] hover:bg-[#123e35] text-white rounded-xl text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer shadow-2xs"
                  >
                    <IoAddOutline className="w-4 h-4 shrink-0" />
                    <span>Nuevo pedido</span>
                    <IoChevronDownOutline className={`w-3.5 h-3.5 transition-transform ${showNewOrderMenu ? 'rotate-180' : ''}`} />
                  </button>

                  {showNewOrderMenu && (
                    <div className="absolute right-0 top-full mt-2 w-72 bg-white border border-slate-200 rounded-2xl shadow-2xl p-1.5 z-50 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShowNewOrderMenu(false);
                          notifyAction('Caja (POS) estará disponible pronto', 'pronto');
                        }}
                        className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-50 flex items-start gap-3 text-left transition-colors cursor-pointer"
                      >
                        <div className="w-7 h-7 rounded-lg bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0 mt-0.5">
                          <IoStorefrontOutline className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-900">Caja</span>
                            <span className="px-1.5 py-0.5 rounded-full bg-[#ecfdf5] border border-[#bbf7d0] text-[#164e43] text-[10px] font-semibold leading-none">
                              Pronto
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">La clienta está en la tienda</p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowNewOrderMenu(false);
                          setShowManualOrderDrawer(true);
                        }}
                        className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-50 flex items-start gap-3 text-left transition-colors cursor-pointer"
                      >
                        <div className="w-7 h-7 rounded-lg bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0 mt-0.5">
                          <IoDocumentTextOutline className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="text-xs font-bold text-slate-900 block">Pedido manual</span>
                          <p className="text-[11px] text-slate-500 mt-0.5">WhatsApp, Instagram o teléfono</p>
                        </div>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* BOARD MODE STAGE SEGMENTED TABS + SEARCH + FUNNEL FILTER POPOVER (>= md) */}
            {ordersViewMode === 'board' && (
              <div className="hidden md:flex flex-wrap items-center justify-between gap-3 shrink-0 pt-1">
                {/* 4 Stage Pill Tabs */}
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: 'por-confirmar', label: 'Por confirmar', count: porConfirmarCount },
                      { id: 'en-curso', label: 'En curso', count: enCursoCount },
                      { id: 'completados', label: 'Completados', count: completadosCount },
                      { id: 'cancelados', label: 'Cancelados', count: canceladosCount },
                    ] as const
                  ).map((st) => {
                    const active = boardStageTab === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setBoardStageTab(st.id)}
                        className={`px-3.5 py-2 rounded-xl text-xs sm:text-[13px] inline-flex items-center gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-transparent text-slate-900 font-bold'
                            : 'bg-[#f4f4f5] hover:bg-slate-200/70 text-slate-500 font-medium'
                        }`}
                      >
                        <span>{st.label}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold leading-none tabular-nums ${
                            active
                              ? 'bg-[#ecfdf5] text-[#164e43]'
                              : 'bg-white/80 text-slate-500'
                          }`}
                        >
                          {st.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Right Search + Funnel Filter Button + Floating Filter Panel */}
                <div className="flex items-center gap-2 relative">
                  <div className="flex items-center bg-white border border-slate-200 rounded-xl px-3.5 py-2 w-60 focus-within:border-[#164e43]/60 transition-colors">
                    <IoSearchOutline className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
                    <input
                      type="text"
                      placeholder="Buscar pedidos..."
                      value={orderSearchId}
                      onChange={(e) => setOrderSearchId(e.target.value)}
                      className="text-xs sm:text-[13px] bg-transparent text-slate-800 placeholder-slate-400 outline-none w-full"
                    />
                    {orderSearchId && (
                      <button
                        type="button"
                        onClick={() => setOrderSearchId('')}
                        className="text-slate-400 hover:text-slate-600 cursor-pointer ml-1"
                      >
                        <IoCloseOutline className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setShowNewOrderMenu(false);
                      setActiveFilterPopover(null);
                      setShowBoardFilterPopover((v) => !v);
                      if (showBoardFilterPopover) setShowBoardPeriodPicker(false);
                    }}
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-colors cursor-pointer relative ${
                      showBoardFilterPopover || activeFilterCount > 0 || !showTestOrders
                        ? 'bg-[#ecfdf5] border-[#bbf7d0] text-[#164e43]'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                    title="Filtros"
                  >
                    <IoFunnelOutline className="w-[18px] h-[18px]" />
                    {(activeFilterCount > 0 || !showTestOrders) && (
                      <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#164e43] ring-2 ring-white" />
                    )}
                  </button>

                  {/* Board Floating Filtros Popover (Images 18, 19, 20) */}
                  {showBoardFilterPopover && (
                    <div className="absolute right-0 top-full mt-2 w-[300px] bg-white border border-slate-200 rounded-2xl shadow-2xl p-4 z-50 space-y-3.5 text-xs">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                        <span className="text-[11px] font-semibold text-slate-400">Filtros</span>
                        {(activeFilterCount > 0 || !showTestOrders) && (
                          <button
                            type="button"
                            onClick={clearAllFilters}
                            className="text-[11px] font-semibold text-[#164e43] hover:underline cursor-pointer"
                          >
                            Limpiar
                          </button>
                        )}
                      </div>

                      {/* Mostrar pedidos de prueba */}
                      <label className="flex items-center justify-between gap-3 cursor-pointer select-none py-0.5">
                        <span className="text-xs font-medium text-slate-800">
                          Mostrar pedidos de prueba
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={showTestOrders}
                          onClick={() => setShowTestOrders((v) => !v)}
                          className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer shrink-0 ${
                            showTestOrders ? 'bg-[#164e43]' : 'bg-slate-200'
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                              showTestOrders ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </label>

                      {/* Condición de pago */}
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-500">
                          Condición de pago
                        </label>
                        <select
                          value={filterPayment}
                          onChange={(e) => setFilterPayment(e.target.value as any)}
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-medium outline-none focus:border-[#164e43] cursor-pointer"
                        >
                          <option value="Todos">Seleccionar una opción</option>
                          <option value="Pendiente">Pendiente</option>
                          <option value="Parcial">Parcial</option>
                          <option value="Completo">Completo</option>
                          <option value="Pago por validar">Pago por validar</option>
                          <option value="Contra entrega">Contra entrega</option>
                        </select>
                      </div>

                      {/* Tipo envío */}
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-500">
                          Tipo envío
                        </label>
                        <select
                          value={filterDelivery}
                          onChange={(e) => setFilterDelivery(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-medium outline-none focus:border-[#164e43] cursor-pointer"
                        >
                          <option value="Todos">Seleccionar una opción</option>
                          <option value="Shalom">Shalom</option>
                          <option value="Otro">Otro</option>
                          {distinctDeliveryMethods
                            .filter((d) => d !== 'Shalom')
                            .map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                        </select>
                      </div>

                      {/* Canal de venta */}
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-500">
                          Canal de venta
                        </label>
                        <select
                          value={filterChannel}
                          onChange={(e) => setFilterChannel(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-medium outline-none focus:border-[#164e43] cursor-pointer"
                        >
                          <option value="Todos">Todos</option>
                          {(distinctChannels.length
                            ? distinctChannels
                            : ['Catálogo web', 'WhatsApp', 'Tienda física']
                          ).map((ch) => (
                            <option key={ch} value={ch}>
                              {ch}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Origen del pedido */}
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-500">
                          Origen del pedido
                        </label>
                        <select
                          value={filterOrigin}
                          onChange={(e) => setFilterOrigin(e.target.value as any)}
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-medium outline-none focus:border-[#164e43] cursor-pointer"
                        >
                          <option value="Todos">Todos</option>
                          <option value="Comprobante">Comprobante</option>
                          <option value="Atención de IA">Atención de IA</option>
                          <option value="Manual">Manual</option>
                        </select>
                      </div>

                      {/* Período */}
                      <div className="pt-2 border-t border-slate-100 space-y-1.5 relative">
                        <label className="block text-[11px] font-medium text-slate-500">
                          Período
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowBoardPeriodPicker((v) => !v)}
                          className={`w-full px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                            periodStart
                              ? 'bg-[#ecfdf5] border-[#bbf7d0] text-[#164e43] font-medium'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <span className="truncate">
                            {periodStart
                              ? periodEnd && periodEnd !== periodStart
                                ? `${periodStart.split('-').reverse().join('/')} – ${periodEnd.split('-').reverse().join('/')}`
                                : periodStart.split('-').reverse().join('/')
                              : 'Seleccionar rango de fechas'}
                          </span>
                          <IoCalendarOutline className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>

                        {/* Dual-month Calendar popped out to the LEFT (Image 20) */}
                        {showBoardPeriodPicker && (() => {
                          const leftMonth = new Date(periodAnchorMonth.getFullYear(), periodAnchorMonth.getMonth(), 1);
                          const rightMonth = new Date(periodAnchorMonth.getFullYear(), periodAnchorMonth.getMonth() + 1, 1);
                          const monthNames = [
                            'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
                            'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
                          ];
                          const weekdays = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

                          const buildMonthGrid = (baseDate: Date) => {
                            const year = baseDate.getFullYear();
                            const month = baseDate.getMonth();
                            const firstDay = new Date(year, month, 1).getDay();
                            const daysInMonth = new Date(year, month + 1, 0).getDate();
                            const prevMonthDays = new Date(year, month, 0).getDate();
                            const cells: Array<{ day: number; ymd: string; inMonth: boolean }> = [];
                            for (let i = firstDay - 1; i >= 0; i--) {
                              const d = prevMonthDays - i;
                              const pm = month === 0 ? 11 : month - 1;
                              const py = month === 0 ? year - 1 : year;
                              cells.push({
                                day: d,
                                ymd: `${py}-${String(pm + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
                                inMonth: false,
                              });
                            }
                            for (let d = 1; d <= daysInMonth; d++) {
                              cells.push({
                                day: d,
                                ymd: `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
                                inMonth: true,
                              });
                            }
                            while (cells.length % 7 !== 0) {
                              const d = cells.length - (firstDay + daysInMonth) + 1;
                              const nm = month === 11 ? 0 : month + 1;
                              const ny = month === 11 ? year + 1 : year;
                              cells.push({
                                day: d,
                                ymd: `${ny}-${String(nm + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
                                inMonth: false,
                              });
                            }
                            return cells;
                          };

                          const handleSelectBoardDate = (ymd: string) => {
                            if (!periodStart || (periodStart && periodEnd)) {
                              setPeriodStart(ymd);
                              setPeriodEnd(null);
                            } else if (ymd < periodStart) {
                              setPeriodEnd(periodStart);
                              setPeriodStart(ymd);
                            } else {
                              setPeriodEnd(ymd);
                            }
                          };

                          return (
                            <div className="absolute right-full mr-3 bottom-0 bg-white border border-slate-200 rounded-2xl shadow-2xl p-4 z-50 w-[520px]">
                              <div className="grid grid-cols-2 gap-5">
                                {[leftMonth, rightMonth].map((mDate, idx) => {
                                  const cells = buildMonthGrid(mDate);
                                  return (
                                    <div key={idx} className="space-y-2.5">
                                      <div className="flex items-center justify-between px-1">
                                        {idx === 0 ? (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setPeriodAnchorMonth(
                                                new Date(periodAnchorMonth.getFullYear(), periodAnchorMonth.getMonth() - 1, 1)
                                              )
                                            }
                                            className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
                                          >
                                            <IoChevronBackOutline className="w-4 h-4" />
                                          </button>
                                        ) : (
                                          <span className="w-7" />
                                        )}
                                        <span className="text-xs font-bold text-slate-900">
                                          {monthNames[mDate.getMonth()]} de {mDate.getFullYear()}
                                        </span>
                                        {idx === 1 ? (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setPeriodAnchorMonth(
                                                new Date(periodAnchorMonth.getFullYear(), periodAnchorMonth.getMonth() + 1, 1)
                                              )
                                            }
                                            className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
                                          >
                                            <IoChevronForwardOutline className="w-4 h-4" />
                                          </button>
                                        ) : (
                                          <span className="w-7" />
                                        )}
                                      </div>

                                      <div className="grid grid-cols-7 text-center text-[11px] font-medium text-slate-400">
                                        {weekdays.map((wd) => (
                                          <span key={wd} className="py-1">{wd}</span>
                                        ))}
                                      </div>

                                      <div className="grid grid-cols-7 gap-y-0.5 text-center text-xs">
                                        {cells.map((cell, ci) => {
                                          const isStart = periodStart === cell.ymd;
                                          const isEnd = periodEnd === cell.ymd;
                                          const inRange =
                                            Boolean(periodStart && periodEnd && cell.ymd > periodStart && cell.ymd < periodEnd);
                                          return (
                                            <button
                                              key={ci}
                                              type="button"
                                              onClick={() => handleSelectBoardDate(cell.ymd)}
                                              className={`h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer tabular-nums ${
                                                isStart || isEnd
                                                  ? 'bg-[#164e43] text-white font-bold'
                                                  : inRange
                                                    ? 'bg-[#d1fae5] text-[#164e43] font-semibold'
                                                    : cell.inMonth
                                                      ? 'text-slate-800 hover:bg-slate-100'
                                                      : 'text-slate-300 hover:bg-slate-50'
                                              }`}
                                            >
                                              {cell.day}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>

                              {periodStart && (
                                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPeriodStart(null);
                                      setPeriodEnd(null);
                                    }}
                                    className="text-slate-500 hover:text-slate-800 font-medium cursor-pointer"
                                  >
                                    Limpiar fechas
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setShowBoardPeriodPicker(false)}
                                    className="px-3 py-1 bg-[#164e43] text-white font-semibold rounded-lg cursor-pointer"
                                  >
                                    Aplicar
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Desktop Underline Stage Tabs (Table mode only) */}
            {ordersViewMode === 'table' && (
              <div className="hidden md:flex items-center gap-6 border-b border-slate-200 shrink-0 overflow-x-auto">
                {(
                  [
                    { id: 'por-confirmar', label: 'Por confirmar', count: porConfirmarCount },
                    { id: 'en-curso', label: 'En curso', count: enCursoCount },
                    { id: 'terminados', label: 'Terminados', count: null },
                  ] as const
                ).map((stage) => {
                  const active = orderStageTab === stage.id && orderFilterStatus === 'Todos';
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      onClick={() => {
                        setOrderStageTab(stage.id);
                        setOrderFilterStatus('Todos');
                      }}
                      className={`py-2.5 text-xs sm:text-[13px] inline-flex items-center gap-2 border-b-2 transition-colors whitespace-nowrap cursor-pointer -mb-px ${
                        active
                          ? 'border-[#164e43] text-slate-900 font-semibold'
                          : 'border-transparent text-slate-500 hover:text-slate-800 font-medium'
                      }`}
                    >
                      <span>{stage.label}</span>
                      {stage.count !== null && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11px] font-bold leading-none tabular-nums">
                          {stage.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Desktop Horizontal Filter Pills Bar (Table mode only) */}
            {ordersViewMode === 'table' && (
              <div className="hidden md:flex flex-wrap items-center gap-1.5 shrink-0">
                {/* Estado del pedido */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setActiveFilterPopover(activeFilterPopover === 'estado' ? null : 'estado')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      orderFilterStatus !== 'Todos'
                        ? 'bg-[#ecfdf5] text-[#164e43] border border-[#bbf7d0]'
                        : 'bg-[#f1f5f9] hover:bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    <span>
                      {orderFilterStatus === 'Todos' ? 'Estado del pedido' : `Estado: ${orderFilterStatus}`}
                    </span>
                    <IoChevronDownOutline className="w-3 h-3" />
                  </button>
                  {activeFilterPopover === 'estado' && (
                    <div className="absolute left-0 top-full mt-1.5 w-44 bg-white border border-slate-200 rounded-xl shadow-xl py-1 z-50 text-xs">
                      {(orderStageTab === 'en-curso'
                        ? ['Todos', 'En preparación', 'Listo para envío', 'Enviado']
                        : [
                            'Todos',
                            'Pendientes',
                            'Confirmados',
                            'Cobrados',
                            'Enviados',
                            'Entregados',
                            'Cancelados',
                            'Rechazados',
                            'Históricos',
                          ]
                      ).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => {
                            setOrderFilterStatus(st);
                            setActiveFilterPopover(null);
                          }}
                          className={`w-full px-3 py-1.5 text-left hover:bg-slate-50 cursor-pointer flex items-center justify-between ${
                            orderFilterStatus === st ? 'font-bold text-[#164e43]' : 'text-slate-700'
                          }`}
                        >
                          <span>{st}</span>
                          {orderFilterStatus === st && <IoCheckmarkOutline className="w-3.5 h-3.5" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Condición de pago */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setActiveFilterPopover(activeFilterPopover === 'pago' ? null : 'pago')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      filterPayment !== 'Todos'
                        ? 'bg-[#ecfdf5] text-[#164e43] border border-[#bbf7d0]'
                        : 'bg-[#f1f5f9] hover:bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    <span>{filterPayment === 'Todos' ? 'Condición de pago' : `Pago: ${filterPayment}`}</span>
                    <IoChevronDownOutline className="w-3 h-3" />
                  </button>
                  {activeFilterPopover === 'pago' && (
                    <div className="absolute left-0 top-full mt-1.5 w-44 bg-white border border-slate-200 rounded-xl shadow-xl py-1 z-50 text-xs">
                      {(['Todos', 'Pendiente', 'Parcial', 'Completo', 'Pago por validar', 'Contra entrega'] as const).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            setFilterPayment(opt);
                            setActiveFilterPopover(null);
                          }}
                          className={`w-full px-3 py-1.5 text-left hover:bg-slate-50 cursor-pointer flex items-center justify-between ${
                            filterPayment === opt ? 'font-bold text-[#164e43]' : 'text-slate-700'
                          }`}
                        >
                          <span>{opt}</span>
                          {filterPayment === opt && <IoCheckmarkOutline className="w-3.5 h-3.5" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Envío */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setActiveFilterPopover(activeFilterPopover === 'envio' ? null : 'envio')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      filterDelivery !== 'Todos'
                        ? 'bg-[#ecfdf5] text-[#164e43] border border-[#bbf7d0]'
                        : 'bg-[#f1f5f9] hover:bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    <span>{filterDelivery === 'Todos' ? 'Envío' : `Envío: ${filterDelivery}`}</span>
                    <IoChevronDownOutline className="w-3 h-3" />
                  </button>
                  {activeFilterPopover === 'envio' && (
                    <div className="absolute left-0 top-full mt-1.5 w-48 bg-white border border-slate-200 rounded-xl shadow-xl py-1 z-50 text-xs max-h-60 overflow-y-auto">
                      {['Todos', 'Shalom', 'Otro', ...distinctDeliveryMethods.filter((d) => d !== 'Shalom')].map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            setFilterDelivery(opt);
                            setActiveFilterPopover(null);
                          }}
                          className={`w-full px-3 py-1.5 text-left hover:bg-slate-50 cursor-pointer flex items-center justify-between ${
                            filterDelivery === opt ? 'font-bold text-[#164e43]' : 'text-slate-700'
                          }`}
                        >
                          <span className="truncate">{opt}</span>
                          {filterDelivery === opt && <IoCheckmarkOutline className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Rastreo (Pronto) */}
                <button
                  type="button"
                  onClick={() => notifyAction('Rastreo de envíos estará disponible pronto', 'pronto')}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 bg-[#f1f5f9] text-slate-400 hover:text-slate-600 cursor-pointer transition-colors"
                  title="Rastreo de envíos — Pronto"
                >
                  <span>Rastreo</span>
                  <span className="text-[10px] font-semibold text-[#164e43] bg-[#ecfdf5] px-1.5 py-0.5 rounded-full leading-none">
                    Pronto
                  </span>
                </button>

                {/* Canal de venta */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setActiveFilterPopover(activeFilterPopover === 'canal' ? null : 'canal')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      filterChannel !== 'Todos'
                        ? 'bg-[#ecfdf5] text-[#164e43] border border-[#bbf7d0]'
                        : 'bg-[#f1f5f9] hover:bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    <span>{filterChannel === 'Todos' ? 'Canal de venta' : `Canal: ${filterChannel}`}</span>
                    <IoChevronDownOutline className="w-3 h-3" />
                  </button>
                  {activeFilterPopover === 'canal' && (
                    <div className="absolute left-0 top-full mt-1.5 w-44 bg-white border border-slate-200 rounded-xl shadow-xl py-1 z-50 text-xs">
                      {['Todos', ...(distinctChannels.length ? distinctChannels : ['Catálogo web', 'WhatsApp', 'Tienda física'])].map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            setFilterChannel(opt);
                            setActiveFilterPopover(null);
                          }}
                          className={`w-full px-3 py-1.5 text-left hover:bg-slate-50 cursor-pointer flex items-center justify-between ${
                            filterChannel === opt ? 'font-bold text-[#164e43]' : 'text-slate-700'
                          }`}
                        >
                          <span>{opt}</span>
                          {filterChannel === opt && <IoCheckmarkOutline className="w-3.5 h-3.5" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Origen del pedido */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setActiveFilterPopover(activeFilterPopover === 'origen' ? null : 'origen')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      filterOrigin !== 'Todos'
                        ? 'bg-[#ecfdf5] text-[#164e43] border border-[#bbf7d0]'
                        : 'bg-[#f1f5f9] hover:bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    <span>{filterOrigin === 'Todos' ? 'Origen del pedido' : `Origen: ${filterOrigin}`}</span>
                    <IoChevronDownOutline className="w-3 h-3" />
                  </button>
                  {activeFilterPopover === 'origen' && (
                    <div className="absolute left-0 top-full mt-1.5 w-44 bg-white border border-slate-200 rounded-xl shadow-xl py-1 z-50 text-xs">
                      {(['Todos', 'Comprobante', 'Atención de IA', 'Manual'] as const).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            setFilterOrigin(opt);
                            setActiveFilterPopover(null);
                          }}
                          className={`w-full px-3 py-1.5 text-left hover:bg-slate-50 cursor-pointer flex items-center justify-between ${
                            filterOrigin === opt ? 'font-bold text-[#164e43]' : 'text-slate-700'
                          }`}
                        >
                          <span>{opt}</span>
                          {filterOrigin === opt && <IoCheckmarkOutline className="w-3.5 h-3.5" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Productos del pedido */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setActiveFilterPopover(activeFilterPopover === 'productos' ? null : 'productos')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      filterProduct !== 'Todos'
                        ? 'bg-[#ecfdf5] text-[#164e43] border border-[#bbf7d0]'
                        : 'bg-[#f1f5f9] hover:bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    <span className="max-w-[140px] truncate">
                      {filterProduct === 'Todos' ? 'Productos del pedido' : filterProduct}
                    </span>
                    <IoChevronDownOutline className="w-3 h-3 shrink-0" />
                  </button>
                  {activeFilterPopover === 'productos' && (
                    <div className="absolute left-0 top-full mt-1.5 w-52 bg-white border border-slate-200 rounded-xl shadow-xl py-1 z-50 text-xs max-h-60 overflow-y-auto">
                      {['Todos', 'Sin productos', ...distinctOrderedProducts].map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            setFilterProduct(opt);
                            setActiveFilterPopover(null);
                          }}
                          className={`w-full px-3 py-1.5 text-left hover:bg-slate-50 cursor-pointer flex items-center justify-between ${
                            filterProduct === opt ? 'font-bold text-[#164e43]' : 'text-slate-700'
                          }`}
                        >
                          <span className="truncate">{opt}</span>
                          {filterProduct === opt && <IoCheckmarkOutline className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Mostrar pedidos de prueba switch */}
                <label className="inline-flex items-center gap-2 ml-1 text-xs font-medium text-slate-700 cursor-pointer select-none">
                  <span>Mostrar pedidos de prueba</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showTestOrders}
                    onClick={() => setShowTestOrders((v) => !v)}
                    className={`relative w-8 h-[18px] rounded-full transition-colors cursor-pointer ${
                      showTestOrders ? 'bg-[#164e43]' : 'bg-slate-200'
                    }`}
                  >
                    <span
                      className={`absolute top-[2px] left-[2px] w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform ${
                        showTestOrders ? 'translate-x-[14px]' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </label>
              </div>
            )}

            {/* Desktop Exportar pedidos button (Table mode only) */}
            {ordersViewMode === 'table' && (
              <div className="hidden md:flex items-center gap-2 shrink-0">
                <div className="relative">
                  <button
                    type="button"
                    disabled={isDownloadingCsv}
                    onClick={() => setActiveFilterPopover(activeFilterPopover === 'exportar' ? null : 'exportar')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#f1f5f9] hover:bg-slate-200/80 text-slate-800 text-xs font-medium transition-colors cursor-pointer"
                  >
                    <IoDownloadOutline className="w-3.5 h-3.5 text-slate-600" />
                    <span>{isDownloadingCsv ? 'Exportando...' : 'Exportar pedidos'}</span>
                    <IoChevronDownOutline className="w-3 h-3 text-slate-500" />
                  </button>

                  {activeFilterPopover === 'exportar' && (
                    <div className="absolute left-0 top-full mt-1.5 w-48 bg-white border border-slate-200 rounded-xl shadow-xl py-1 z-50 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveFilterPopover(null);
                          handleExportCSV(true);
                        }}
                        className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 cursor-pointer font-medium"
                      >
                        Exportar filtrados (CSV)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveFilterPopover(null);
                          handleExportCSV(false);
                        }}
                        className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 cursor-pointer font-medium"
                      >
                        Exportar todos (CSV)
                      </button>
                    </div>
                  )}
                </div>

                {(activeFilterCount > 0 || orderSearchId) && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="text-xs font-semibold text-[#164e43] hover:underline cursor-pointer px-2"
                  >
                    Limpiar filtros
                  </button>
                )}
              </div>
            )}

            {/* =====================================================
                MOBILE ORDERS LIST & EMPTY STATES (< md, hidden when search view open)
               ===================================================== */}
            {!showMobileSearchBar && (
              <div className="md:hidden flex-1 flex flex-col min-h-0">
              {filteredOrders.length > 0 ? (
                <div className="space-y-4 pb-2">
                  {mobileGroups.map((group) => (
                    <section key={group.title} className="space-y-1.5">
                      <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                        {group.title}
                      </h2>

                      <div className="rounded-2xl border border-slate-200/85 bg-white divide-y divide-slate-100 overflow-visible shadow-2xs">
                        {group.items.map((order) => {
                          const totalUnits = (order.items || []).reduce(
                            (acc, it) => acc + (it.quantity || 1),
                            0
                          );
                          const primaryItemName = order.items?.[0]?.name || '';
                          const effectiveDelivery = deliveryOverridesMap[order.id] ?? order.deliveryMethod ?? '';
                          const orderTime = formatOrderTime(order);
                          const isTerminadoStage =
                            orderStageTab === 'terminados' ||
                            ['Entregado', 'Cancelado', 'Rechazado', 'Histórico'].includes(order.status);

                          return (
                            <div
                              key={order.id}
                              onClick={() => {
                                if (mobileSelectionMode) {
                                  handleToggleSelectOrder(order.id);
                                } else {
                                  openOrderModal(order);
                                }
                              }}
                              className="px-3.5 py-3 flex items-center gap-3 cursor-pointer active:bg-slate-50 transition-colors relative"
                            >
                              {mobileSelectionMode && (
                                <input
                                  type="checkbox"
                                  checked={selectedOrderIds.includes(order.id)}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={() => handleToggleSelectOrder(order.id)}
                                  className="rounded accent-[#164e43] shrink-0 cursor-pointer"
                                />
                              )}

                              {/* Left Thumbnail Cube */}
                              <div className="w-12 h-12 rounded-xl bg-[#f4f4f5] flex items-center justify-center shrink-0">
                                <IoCubeOutline className="w-5 h-5 text-slate-600" />
                              </div>

                              {/* Center Text Column */}
                              <div className="min-w-0 flex-1 space-y-0.5">
                                {isTerminadoStage ? (
                                  <>
                                    <p className="text-[13.5px] font-medium text-slate-900 truncate">
                                      {order.customerName || primaryItemName || `#${order.id}`}
                                    </p>
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="text-xs text-slate-500">
                                        {totalUnits} {totalUnits === 1 ? 'unidad' : 'unidades'}
                                      </span>
                                      <span
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                                          order.status === 'Entregado'
                                            ? 'bg-[#ecfdf5] text-[#164e43]'
                                            : STATUS_BADGE_STYLES[order.status] || 'bg-slate-100 text-slate-700'
                                        }`}
                                      >
                                        {order.status === 'Entregado' && (
                                          <IoCheckmarkCircleOutline className="w-3.5 h-3.5 text-[#164e43]" />
                                        )}
                                        <span>{order.status}</span>
                                      </span>
                                    </div>
                                  </>
                                ) : (
                                  <>
                                    {order.customerName && (
                                      <p className="text-[13.5px] font-bold text-slate-900 truncate leading-tight">
                                        {order.customerName}
                                      </p>
                                    )}
                                    <p className="text-xs text-slate-600 truncate leading-tight">
                                      {primaryItemName || order.customerPhone || `#${order.id}`}
                                    </p>
                                    <div
                                      className="flex items-center gap-2 pt-0.5 relative"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <span className="text-xs text-slate-400">
                                        {totalUnits} {totalUnits === 1 ? 'unidad' : 'unidades'}
                                      </span>

                                      {orderStageTab === 'en-curso' ? (
                                        <div className="relative">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setActiveMobileDeliveryOrderId(
                                                activeMobileDeliveryOrderId === order.id ? null : order.id
                                              )
                                            }
                                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                                          >
                                            <span>{effectiveDelivery || 'Elegir envío'}</span>
                                            <IoChevronDownOutline className="w-3 h-3" />
                                          </button>

                                          {activeMobileDeliveryOrderId === order.id && (
                                            <div className="absolute left-0 top-full mt-1 w-40 bg-white border border-slate-200 rounded-xl shadow-2xl py-1 z-50 text-xs">
                                              {['Shalom', 'Olva', 'Motorizado', 'Retiro en tienda'].map((delOpt) => (
                                                <button
                                                  key={delOpt}
                                                  type="button"
                                                  onClick={() => {
                                                    setDeliveryOverridesMap((prev) => ({
                                                      ...prev,
                                                      [order.id]: delOpt,
                                                    }));
                                                    setActiveMobileDeliveryOrderId(null);
                                                  }}
                                                  className={`w-full px-3 py-1.5 text-left hover:bg-slate-50 cursor-pointer ${
                                                    effectiveDelivery === delOpt
                                                      ? 'font-bold text-[#164e43]'
                                                      : 'text-slate-700'
                                                  }`}
                                                >
                                                  {delOpt}
                                                </button>
                                              ))}
                                            </div>
                                          )}
                                        </div>
                                      ) : (
                                        <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-[#fef5e4] text-slate-800">
                                          {order.status}
                                        </span>
                                      )}
                                    </div>
                                  </>
                                )}
                              </div>

                              {/* Right Price + Time + Chevron */}
                              <div className="flex items-center gap-2 shrink-0">
                                <div className="text-right">
                                  <div className="text-[13.5px] font-bold text-slate-900 tabular-nums">
                                    S/ {order.amount.toFixed(2)}
                                  </div>
                                  <div className="text-xs text-slate-400 tabular-nums">
                                    {orderTime}
                                  </div>
                                </div>
                                <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <div className="flex-1 min-h-[280px] flex flex-col items-center justify-center p-8 text-center">
                  <IoCubeOutline className="w-9 h-9 text-slate-600 mb-3" />
                  <h4 className="text-sm font-bold text-slate-900">{mobileEmptyLabel}</h4>
                  {(activeFilterCount > 0 || orderSearchId.trim()) && (
                    <p className="text-xs text-slate-500 mt-1">
                      Intenta ajustar los filtros de búsqueda.
                    </p>
                  )}
                </div>
              )}
              </div>
            )}

            {/* =====================================================
                DESKTOP KANBAN BOARD VIEW (>= md)
               ===================================================== */}
            {ordersViewMode === 'board' && (() => {
              type BoardColDef = {
                id: string;
                title: string;
                icon: 'menu' | 'hourglass' | 'cube' | 'car' | 'checkbox' | 'close';
                badgeClass: string;
                match: (o: Order) => boolean;
              };

              const columnsByStage: Record<
                'por-confirmar' | 'en-curso' | 'completados' | 'cancelados',
                BoardColDef[]
              > = {
                'por-confirmar': [
                  {
                    id: 'validacion',
                    title: 'En validación',
                    icon: 'menu',
                    badgeClass: 'bg-[#164e43] text-white',
                    match: (o) => o.status === 'Pendiente',
                  },
                ],
                'en-curso': [
                  {
                    id: 'preparacion',
                    title: 'En preparación',
                    icon: 'hourglass',
                    badgeClass: 'bg-[#ecfdf5] text-[#164e43]',
                    match: (o) => (o.status === 'Confirmado' || o.status === 'Cobrado') && !readyToShipMap[o.id],
                  },
                  {
                    id: 'listo',
                    title: 'Listo para envío',
                    icon: 'cube',
                    badgeClass: 'bg-[#fff7ed] text-amber-800',
                    match: (o) => (o.status === 'Confirmado' || o.status === 'Cobrado') && Boolean(readyToShipMap[o.id]),
                  },
                  {
                    id: 'enviado',
                    title: 'Enviado',
                    icon: 'car',
                    badgeClass: 'bg-[#d1fae5] text-[#123e35]',
                    match: (o) => o.status === 'Enviado',
                  },
                ],
                completados: [
                  {
                    id: 'entregado',
                    title: 'Entregado',
                    icon: 'cube',
                    badgeClass: 'bg-[#d1fae5] text-[#164e43]',
                    match: (o) => o.status === 'Entregado' && !finalizedMap[o.id],
                  },
                  {
                    id: 'finalizado',
                    title: 'Finalizado',
                    icon: 'checkbox',
                    badgeClass: 'bg-[#bbf7d0] text-[#123e35]',
                    match: (o) => o.status === 'Entregado' && Boolean(finalizedMap[o.id]),
                  },
                ],
                cancelados: [
                  {
                    id: 'rechazado',
                    title: 'Rechazado',
                    icon: 'close',
                    badgeClass: 'bg-rose-100 text-rose-700',
                    match: (o) => o.status === 'Rechazado',
                  },
                  {
                    id: 'cancelado',
                    title: 'Cancelado',
                    icon: 'close',
                    badgeClass: 'bg-rose-100 text-rose-700',
                    match: (o) => o.status === 'Cancelado' || o.status === 'Histórico',
                  },
                ],
              };

              const cols = columnsByStage[boardStageTab];

              const renderColIcon = (icon: BoardColDef['icon']) => {
                if (icon === 'hourglass') return <IoTimeOutline className="w-4 h-4 text-slate-600 shrink-0" />;
                if (icon === 'car') return <IoCarOutline className="w-4 h-4 text-slate-600 shrink-0" />;
                if (icon === 'checkbox') return <IoCheckboxOutline className="w-4 h-4 text-slate-600 shrink-0" />;
                if (icon === 'close') return <IoCloseOutline className="w-4 h-4 text-slate-600 shrink-0" />;
                if (icon === 'menu') return <IoOptionsOutline className="w-4 h-4 text-slate-600 shrink-0" />;
                return <IoCubeOutline className="w-4 h-4 text-slate-600 shrink-0" />;
              };

              const sortOrdersForCol = (list: Order[], colId: string) => {
                const mode = boardColSortMap[colId] || 'recent';
                return [...list].sort((a, b) => {
                  if (mode === 'highest') return b.amount - a.amount;
                  if (mode === 'lowest') return a.amount - b.amount;
                  const da = toOrderYMD(a.createdAt || a.dateStr) || '';
                  const db = toOrderYMD(b.createdAt || b.dateStr) || '';
                  if (mode === 'oldest') return da.localeCompare(db);
                  return db.localeCompare(da);
                });
              };

              return (
                <div className="hidden md:flex flex-1 min-h-0 overflow-x-auto pb-2 gap-4 items-stretch">
                  {cols.map((col) => {
                    const colOrders = sortOrdersForCol(boardFilteredOrders.filter(col.match), col.id);
                    const isSingle = cols.length === 1;
                    const isOver = dragOverBoardColId === col.id;
                    const isSelectingCol = Boolean(boardSelectionColsMap[col.id]);
                    const colSortMode = boardColSortMap[col.id] || 'recent';

                    return (
                      <div
                        key={col.id}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (draggedBoardOrderId && dragOverBoardColId !== col.id) {
                            setDragOverBoardColId(col.id);
                          }
                        }}
                        onDragLeave={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                            setDragOverBoardColId(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const droppedId = e.dataTransfer.getData('text/plain') || draggedBoardOrderId;
                          setDragOverBoardColId(null);
                          setDraggedBoardOrderId(null);
                          if (droppedId) {
                            assignOrderBoardStage(droppedId, col.id);
                          }
                        }}
                        className={`${
                          isSingle ? 'w-full' : 'min-w-[330px] max-w-[385px] flex-1'
                        } bg-[#f8f8f9] rounded-2xl p-3 border border-slate-200/70 flex flex-col min-h-[450px] transition-colors ${
                          isOver ? 'ring-2 ring-[#164e43]/40' : ''
                        }`}
                      >
                        {/* White Header Bar inside Column */}
                        <div
                          className={`bg-white rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 mb-3 relative shadow-2xs transition-colors ${
                            isOver ? 'border-[#164e43]/60 bg-[#ecfdf5]/30' : 'border-slate-200/80'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {renderColIcon(col.icon)}
                            <h3 className="text-[13px] font-bold text-slate-900 truncate">
                              {col.title}
                            </h3>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold leading-none tabular-nums ${col.badgeClass}`}
                            >
                              {colOrders.length}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setBoardColSortMenuOpenId(null);
                              setActiveBoardColMenuId(activeBoardColMenuId === col.id ? null : col.id);
                            }}
                            className="w-8 h-8 rounded-lg bg-[#f4f4f5] hover:bg-slate-200/80 text-slate-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                            title="Opciones de columna"
                          >
                            <IoEllipsisHorizontal className="w-4 h-4" />
                          </button>

                          {/* Column ... Context Menu (Image 3) */}
                          {activeBoardColMenuId === col.id && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-0 top-full mt-1.5 w-48 bg-white border border-slate-200 rounded-2xl shadow-2xl p-1.5 z-50 text-xs space-y-0.5"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setBoardSelectionColsMap((prev) => ({
                                    ...prev,
                                    [col.id]: !prev[col.id],
                                  }));
                                  setActiveBoardColMenuId(null);
                                }}
                                className="w-full px-3 py-2 rounded-xl hover:bg-slate-50 text-slate-700 font-medium flex items-center gap-2.5 cursor-pointer"
                              >
                                <IoCheckboxOutline className="w-4 h-4 text-slate-500" />
                                <span>{isSelectingCol ? 'Salir de selección' : 'Seleccionar'}</span>
                              </button>

                              <div className="relative">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setBoardColSortMenuOpenId(
                                      boardColSortMenuOpenId === col.id ? null : col.id
                                    )
                                  }
                                  className="w-full px-3 py-2 rounded-xl hover:bg-slate-50 text-slate-700 font-medium flex items-center justify-between cursor-pointer"
                                >
                                  <span className="flex items-center gap-2.5">
                                    <IoSwapVerticalOutline className="w-4 h-4 text-slate-500" />
                                    <span>Ordenar por</span>
                                  </span>
                                  <IoChevronForwardOutline className="w-3.5 h-3.5 text-slate-400" />
                                </button>

                                {boardColSortMenuOpenId === col.id && (
                                  <div className="mt-1 pt-1 border-t border-slate-100 space-y-0.5 pl-2">
                                    {(
                                      [
                                        { id: 'recent', label: 'Más recientes' },
                                        { id: 'oldest', label: 'Más antiguos' },
                                        { id: 'highest', label: 'Mayor monto' },
                                        { id: 'lowest', label: 'Menor monto' },
                                      ] as const
                                    ).map((sOpt) => (
                                      <button
                                        key={sOpt.id}
                                        type="button"
                                        onClick={() => {
                                          setBoardColSortMap((prev) => ({ ...prev, [col.id]: sOpt.id }));
                                          setBoardColSortMenuOpenId(null);
                                          setActiveBoardColMenuId(null);
                                        }}
                                        className={`w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between cursor-pointer ${
                                          colSortMode === sOpt.id
                                            ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                                            : 'text-slate-600 hover:bg-slate-50'
                                        }`}
                                      >
                                        <span>{sOpt.label}</span>
                                        {colSortMode === sOpt.id && <IoCheckmarkOutline className="w-3.5 h-3.5" />}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Drop Zone Highlight or Empty State or Card Stack */}
                        {isOver && draggedBoardOrderId && !col.match(orders.find((o) => o.id === draggedBoardOrderId)!) ? (
                          <div className="flex-1 min-h-[280px] rounded-2xl border-2 border-dashed border-[#164e43]/60 bg-[#ecfdf5]/75 flex items-center justify-center p-4 text-xs font-semibold text-[#164e43] transition-all">
                            Soltar aquí
                          </div>
                        ) : colOrders.length === 0 ? (
                          <div className="flex-1 min-h-[280px] rounded-2xl border border-dashed border-slate-200/90 flex items-center justify-center p-4 text-xs text-slate-400">
                            Sin pedidos
                          </div>
                        ) : (
                          <div className="space-y-3 overflow-y-auto flex-1 pr-0.5">
                            {colOrders.map((order) => {
                              const totalUnits = (order.items || []).reduce(
                                (acc, it) => acc + (it.quantity || 1),
                                0
                              );
                              const effectiveDelivery =
                                deliveryOverridesMap[order.id] ?? order.deliveryMethod ?? '';
                              const paid = isOrderPaid(order);
                              const cardDateYmd = toOrderYMD(order.createdAt || order.dateStr);
                              const cardDateFormatted = cardDateYmd
                                ? `${cardDateYmd.slice(8, 10)}/${cardDateYmd.slice(5, 7)}/${cardDateYmd.slice(0, 4)}`
                                : order.dateStr || '';
                              const statusMenuOpen = activeBoardCardStatusId === order.id;

                              return (
                                <div
                                  key={order.id}
                                  draggable
                                  onDragStart={(e) => {
                                    setDraggedBoardOrderId(order.id);
                                    e.dataTransfer.setData('text/plain', order.id);
                                    e.dataTransfer.effectAllowed = 'move';
                                  }}
                                  onDragEnd={() => {
                                    setDraggedBoardOrderId(null);
                                    setDragOverBoardColId(null);
                                  }}
                                  onClick={() => {
                                    if (isSelectingCol) {
                                      handleToggleSelectOrder(order.id);
                                    } else {
                                      openOrderModal(order);
                                    }
                                  }}
                                  className={`bg-white rounded-2xl border p-3.5 shadow-2xs transition-all cursor-pointer relative ${
                                    selectedOrderIds.includes(order.id) && isSelectingCol
                                      ? 'border-[#164e43] ring-1 ring-[#164e43]'
                                      : 'border-slate-200/80 hover:border-[#164e43]/40'
                                  } ${draggedBoardOrderId === order.id ? 'opacity-60' : ''}`}
                                >
                                  {/* Card Header: Status Pill Dropdown + #OrderID */}
                                  <div
                                    className="flex items-center justify-between gap-2 relative"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <div className="flex items-center gap-2">
                                      {isSelectingCol && (
                                        <input
                                          type="checkbox"
                                          checked={selectedOrderIds.includes(order.id)}
                                          onChange={() => handleToggleSelectOrder(order.id)}
                                          className="rounded accent-[#164e43] cursor-pointer"
                                        />
                                      )}

                                      <div className="relative">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setActiveBoardCardStatusId(statusMenuOpen ? null : order.id)
                                          }
                                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-medium cursor-pointer transition-colors ${getBoardStatusPillClass(
                                            order
                                          )}`}
                                        >
                                          <IoCubeOutline className="w-3.5 h-3.5 shrink-0" />
                                          <span>{getBoardStatusLabel(order)}</span>
                                          <IoChevronDownOutline className="w-3 h-3 opacity-75" />
                                        </button>

                                        {/* Grouped Status Popover (Images 8 & 9) */}
                                        {statusMenuOpen && (
                                          <div className="absolute left-0 top-full mt-1.5 w-52 bg-white border border-slate-200 rounded-2xl shadow-2xl p-2 z-50 text-xs space-y-2">
                                            <div className="space-y-1">
                                              <div className="px-2 pt-1 text-[11px] font-medium text-slate-400">
                                                En curso
                                              </div>
                                              <button
                                                type="button"
                                                onClick={() => assignOrderBoardStage(order.id, 'preparacion')}
                                                className="w-full px-2.5 py-1.5 rounded-xl bg-[#ecfdf5] text-[#164e43] hover:bg-[#d1fae5] font-medium flex items-center gap-2 text-left cursor-pointer"
                                              >
                                                <IoCubeOutline className="w-3.5 h-3.5 shrink-0" />
                                                <span>En preparación</span>
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => assignOrderBoardStage(order.id, 'listo')}
                                                className="w-full px-2.5 py-1.5 rounded-xl bg-[#fff7ed] text-amber-800 hover:bg-[#ffedd5] font-medium flex items-center gap-2 text-left cursor-pointer"
                                              >
                                                <IoCubeOutline className="w-3.5 h-3.5 shrink-0" />
                                                <span>Listo para envío</span>
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => assignOrderBoardStage(order.id, 'enviado')}
                                                className="w-full px-2.5 py-1.5 rounded-xl bg-[#d1fae5]/70 text-[#123e35] hover:bg-[#d1fae5] font-medium flex items-center gap-2 text-left cursor-pointer"
                                              >
                                                <IoCarOutline className="w-3.5 h-3.5 shrink-0" />
                                                <span>Enviado</span>
                                              </button>
                                            </div>

                                            <div className="border-t border-slate-100 pt-1.5 space-y-1">
                                              <div className="px-2 text-[11px] font-medium text-slate-400">
                                                Completado
                                              </div>
                                              <button
                                                type="button"
                                                onClick={() => assignOrderBoardStage(order.id, 'entregado')}
                                                className="w-full px-2.5 py-1.5 rounded-xl bg-[#d1fae5] text-[#164e43] hover:bg-[#bbf7d0] font-medium flex items-center gap-2 text-left cursor-pointer"
                                              >
                                                <IoCheckmarkCircleOutline className="w-3.5 h-3.5 shrink-0" />
                                                <span>Entregado</span>
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => assignOrderBoardStage(order.id, 'finalizado')}
                                                className="w-full px-2.5 py-1.5 rounded-xl bg-[#bbf7d0]/80 text-[#123e35] hover:bg-[#bbf7d0] font-medium flex items-center gap-2 text-left cursor-pointer"
                                              >
                                                <IoCheckmarkCircleOutline className="w-3.5 h-3.5 shrink-0" />
                                                <span>Finalizado</span>
                                              </button>
                                            </div>

                                            <div className="border-t border-slate-100 pt-2">
                                              <button
                                                type="button"
                                                onClick={() => assignOrderBoardStage(order.id, 'cancelado')}
                                                className="w-full px-3 py-2 rounded-xl border border-rose-300 text-rose-700 hover:bg-rose-50 font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                                              >
                                                <IoCloseOutline className="w-3.5 h-3.5" />
                                                <span>Cancelar pedido</span>
                                              </button>
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    <span className="text-xs font-medium text-slate-500 tabular-nums shrink-0">
                                      #{order.id}
                                    </span>
                                  </div>

                                  {/* Customer Name, Phone, Created Date */}
                                  <div className="mt-2.5 space-y-0.5">
                                    {order.customerName && (
                                      <p className="text-[13.5px] font-bold text-slate-900 truncate leading-tight">
                                        {order.customerName}
                                      </p>
                                    )}
                                    {order.customerPhone && (
                                      <p className="text-xs text-slate-500 tabular-nums truncate">
                                        {order.customerPhone}
                                      </p>
                                    )}
                                    {cardDateFormatted && (
                                      <p className="text-xs text-slate-400 tabular-nums">
                                        Creado el {cardDateFormatted}
                                      </p>
                                    )}
                                  </div>

                                  {/* Footer Key/Value Metadata */}
                                  <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-2 text-xs">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-slate-500">
                                        {totalUnits} {totalUnits === 1 ? 'producto' : 'productos'}
                                      </span>
                                      <span className="font-bold text-[13.5px] text-slate-900 tabular-nums">
                                        S/ {order.amount.toFixed(2)}
                                      </span>
                                    </div>

                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-slate-500">Envío</span>
                                      <span className="text-slate-700 font-medium truncate max-w-[160px]">
                                        {effectiveDelivery || '—'}
                                      </span>
                                    </div>

                                    <div
                                      className="flex items-center justify-between gap-2"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <span className="text-slate-500">Pago</span>
                                      {paid ? (
                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#f4f4f5] text-slate-700 text-[11.5px] font-medium">
                                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                                          <span>Completo</span>
                                        </span>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setDrawerPaymentConditionMap((prev) => ({
                                              ...prev,
                                              [order.id]: 'completo',
                                            }));
                                            if (order.status === 'Pendiente') {
                                              handleUpdateOrderStatus(order.id, 'Cobrado', false);
                                            }
                                            notifyAction('Pago confirmado como Completo', 'success');
                                          }}
                                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#ecfdf5] border border-[#bbf7d0] hover:bg-[#d1fae5] text-[#164e43] text-[11.5px] font-medium transition-colors cursor-pointer"
                                        >
                                          <IoReceiptOutline className="w-3.5 h-3.5" />
                                          <span>Confirmar pago</span>
                                          <IoPencilOutline className="w-3 h-3" />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            {/* =====================================================
                DESKTOP ORDERS TABLE / EMPTY STATE (>= md)
               ===================================================== */}
            {ordersViewMode === 'table' && (
              <div className="hidden md:flex flex-1 flex-col min-h-0">
                {filteredOrders.length > 0 ? (
                  <div className="flex-1 flex flex-col min-h-[420px] bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="flex-1 overflow-auto">
                      <table className="w-full text-left text-xs text-slate-700 border-collapse">
                        <thead className="bg-white text-slate-500 font-semibold border-b border-slate-200 sticky top-0 z-20">
                          <tr>
                            <th className="py-3 pl-4 pr-2 w-10">
                              <input
                                type="checkbox"
                                checked={selectedOrderIds.length > 0 && selectedOrderIds.length === filteredOrders.length}
                                onChange={handleToggleSelectAll}
                                className="rounded accent-[#164e43] cursor-pointer"
                              />
                            </th>
                            <th className="py-3 px-3 font-medium">ID</th>
                            <th className="py-3 px-3 font-medium">Cliente</th>
                            <th className="py-3 px-3 font-medium">Fecha</th>
                            <th className="py-3 px-3 font-medium">Productos</th>
                            <th className="py-3 px-3 font-medium">Total</th>
                            <th className="py-3 px-3 font-medium">Pago</th>
                            <th className="py-3 px-3 font-medium">Envío</th>
                            <th className="py-3 px-4 font-medium bg-[#f4f4f5] border-l border-slate-200/80 w-44 sticky right-0">
                              Estado
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredOrders.map((order) => {
                            const totalUnits = (order.items || []).reduce(
                              (acc, it) => acc + (it.quantity || 1),
                              0
                            );
                            const paid = isOrderPaid(order);
                            const channel = getOrderChannelLabel(order);
                            const effectiveDelivery = deliveryOverridesMap[order.id] ?? order.deliveryMethod ?? '';
                            return (
                              <tr
                                key={order.id}
                                onClick={() => openOrderModal(order)}
                                className="hover:bg-slate-50/70 transition-colors cursor-pointer group"
                              >
                                <td className="py-3.5 pl-4 pr-2" onClick={(e) => e.stopPropagation()}>
                                  <input
                                    type="checkbox"
                                    checked={selectedOrderIds.includes(order.id)}
                                    onChange={() => handleToggleSelectOrder(order.id)}
                                    className="rounded accent-[#164e43] cursor-pointer"
                                  />
                                </td>

                                <td className="py-3.5 px-3 font-bold text-slate-900 whitespace-nowrap tabular-nums">
                                  #{order.id}
                                </td>

                                <td className="py-3.5 px-3">
                                  <div className="space-y-0.5">
                                    {order.customerName && (
                                      <p className="font-semibold text-slate-900 leading-tight">{order.customerName}</p>
                                    )}
                                    {order.customerPhone && (
                                      <p className="text-[11px] text-slate-500 tabular-nums leading-tight">{order.customerPhone}</p>
                                    )}
                                    <span className="inline-block px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200/70 text-[10.5px] font-medium text-slate-600 mt-0.5">
                                      {channel}
                                    </span>
                                  </div>
                                </td>

                                <td className="py-3.5 px-3 text-slate-700 font-medium whitespace-nowrap tabular-nums">
                                  {formatOrderTableDate(order)}
                                </td>

                                <td className="py-3.5 px-3 whitespace-nowrap">
                                  <div className="inline-flex items-center gap-2.5">
                                    <span className="w-8 h-8 rounded-lg bg-[#f1f5f9] flex items-center justify-center shrink-0">
                                      <IoCubeOutline className="w-4 h-4 text-slate-500" />
                                    </span>
                                    <span className="text-slate-600 font-medium">
                                      {totalUnits} {totalUnits === 1 ? 'unidad' : 'unidades'}
                                    </span>
                                  </div>
                                </td>

                                <td className="py-3.5 px-3 font-bold text-slate-900 whitespace-nowrap tabular-nums">
                                  S/ {order.amount.toFixed(2)}
                                </td>

                                <td
                                  className="py-3.5 px-3 relative whitespace-nowrap"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setActivePaymentMenuOrderId(
                                        activePaymentMenuOrderId === order.id ? null : order.id
                                      )
                                    }
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer border transition-colors ${
                                      paid
                                        ? 'bg-[#ecfdf5] border-[#bbf7d0] text-[#164e43]'
                                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                    }`}
                                  >
                                    <span className={`w-1.5 h-1.5 rounded-full ${paid ? 'bg-emerald-600' : 'bg-amber-500'}`} />
                                    <span>{paid ? 'Completo' : 'Pendiente'}</span>
                                    <IoChevronDownOutline className="w-3 h-3 opacity-60" />
                                  </button>

                                  {activePaymentMenuOrderId === order.id && (
                                    <div className="absolute left-3 top-full mt-1 w-44 bg-white border border-slate-200 rounded-xl shadow-xl py-1 z-50 text-xs">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDrawerPaymentConditionMap((prev) => ({
                                            ...prev,
                                            [order.id]: 'completo',
                                          }));
                                          setActivePaymentMenuOrderId(null);
                                          if (order.status === 'Pendiente') {
                                            handleUpdateOrderStatus(order.id, 'Cobrado', true);
                                          }
                                        }}
                                        className="w-full px-3 py-1.5 text-left hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                      >
                                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                        <span>Completo</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDrawerPaymentConditionMap((prev) => ({
                                            ...prev,
                                            [order.id]: 'contra_entrega',
                                          }));
                                          setActivePaymentMenuOrderId(null);
                                        }}
                                        className="w-full px-3 py-1.5 text-left hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                      >
                                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                                        <span>Pendiente</span>
                                      </button>
                                    </div>
                                  )}
                                </td>

                                <td className="py-3.5 px-3 text-slate-600 max-w-[140px] truncate">
                                  {effectiveDelivery}
                                </td>

                                <td
                                  className={`py-3.5 px-4 bg-[#f4f4f5] border-l border-slate-200/80 sticky right-0 cursor-default ${
                                    activeTableStatusOrderId === order.id ? 'z-40' : 'z-10'
                                  }`}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="relative inline-block">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setActiveTableStatusOrderId(
                                          activeTableStatusOrderId === order.id ? null : order.id
                                        )
                                      }
                                      className={`px-2.5 py-1 rounded-lg font-medium text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                        getBoardStatusPillClass(order)
                                      }`}
                                    >
                                      <IoCubeOutline className="w-3.5 h-3.5 shrink-0" />
                                      <span>{getBoardStatusLabel(order)}</span>
                                      <IoChevronDownOutline
                                        className={`w-3 h-3 opacity-75 transition-transform ${
                                          activeTableStatusOrderId === order.id ? 'rotate-180' : ''
                                        }`}
                                      />
                                    </button>

                                    {activeTableStatusOrderId === order.id && (
                                      <div className="absolute right-0 top-full mt-1 w-52 bg-white border border-slate-200 rounded-2xl shadow-2xl p-2 z-50 text-xs space-y-2">
                                        <div className="space-y-1">
                                          <div className="px-2 pt-1 text-[11px] font-medium text-slate-400">
                                            En curso
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              assignOrderBoardStage(order.id, 'preparacion');
                                              setActiveTableStatusOrderId(null);
                                            }}
                                            className="w-full px-2.5 py-1.5 rounded-xl bg-[#ecfdf5] text-[#164e43] hover:bg-[#d1fae5] font-medium flex items-center gap-2 text-left cursor-pointer"
                                          >
                                            <IoCubeOutline className="w-3.5 h-3.5 shrink-0" />
                                            <span>En preparación</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              assignOrderBoardStage(order.id, 'listo');
                                              setActiveTableStatusOrderId(null);
                                            }}
                                            className="w-full px-2.5 py-1.5 rounded-xl bg-[#fff7ed] text-amber-800 hover:bg-[#ffedd5] font-medium flex items-center gap-2 text-left cursor-pointer"
                                          >
                                            <IoCubeOutline className="w-3.5 h-3.5 shrink-0" />
                                            <span>Listo para envío</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              assignOrderBoardStage(order.id, 'enviado');
                                              setActiveTableStatusOrderId(null);
                                            }}
                                            className="w-full px-2.5 py-1.5 rounded-xl bg-[#d1fae5]/70 text-[#123e35] hover:bg-[#d1fae5] font-medium flex items-center gap-2 text-left cursor-pointer"
                                          >
                                            <IoCarOutline className="w-3.5 h-3.5 shrink-0" />
                                            <span>Enviado</span>
                                          </button>
                                        </div>

                                        <div className="border-t border-slate-100 pt-1.5 space-y-1">
                                          <div className="px-2 text-[11px] font-medium text-slate-400">
                                            Completado
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              assignOrderBoardStage(order.id, 'entregado');
                                              setActiveTableStatusOrderId(null);
                                            }}
                                            className="w-full px-2.5 py-1.5 rounded-xl bg-[#d1fae5] text-[#164e43] hover:bg-[#bbf7d0] font-medium flex items-center gap-2 text-left cursor-pointer"
                                          >
                                            <IoCheckmarkCircleOutline className="w-3.5 h-3.5 shrink-0" />
                                            <span>Entregado</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              assignOrderBoardStage(order.id, 'finalizado');
                                              setActiveTableStatusOrderId(null);
                                            }}
                                            className="w-full px-2.5 py-1.5 rounded-xl bg-[#bbf7d0]/80 text-[#123e35] hover:bg-[#bbf7d0] font-medium flex items-center gap-2 text-left cursor-pointer"
                                          >
                                            <IoCheckmarkCircleOutline className="w-3.5 h-3.5 shrink-0" />
                                            <span>Finalizado</span>
                                          </button>
                                        </div>

                                        <div className="border-t border-slate-100 pt-2">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              assignOrderBoardStage(order.id, 'cancelado');
                                              setActiveTableStatusOrderId(null);
                                            }}
                                            className="w-full px-3 py-2 rounded-xl border border-rose-300 text-rose-700 hover:bg-rose-50 font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                                          >
                                            <IoCloseOutline className="w-3.5 h-3.5" />
                                            <span>Cancelar pedido</span>
                                          </button>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 min-h-[420px] bg-white border border-slate-200 rounded-xl flex flex-col items-center justify-center p-8 text-center">
                    <div className="w-12 h-12 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-center mb-3">
                      <IoCubeOutline className="w-6 h-6 text-slate-500" />
                    </div>
                    <h4 className="text-sm font-bold text-slate-900">
                      No se encontraron resultados
                    </h4>
                    <p className="text-xs text-slate-500 mt-1">
                      Intenta ajustar los filtros de búsqueda.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* =====================================================
                MOBILE BOTTOM SHEET 1: FILTROS & PERÍODO (Images 4 & 5)
               ===================================================== */}
            {showMobileFilterSheet && (
              <div className="md:hidden fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex flex-col justify-end animate-fade-in">
                <div className="flex-1" onClick={() => setShowMobileFilterSheet(false)} />
                <div className="bg-white w-full max-h-[92dvh] rounded-t-3xl shadow-2xl border-t border-slate-200 flex flex-col overflow-hidden">
                  <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />

                  {/* Sheet Header */}
                  <div className="px-5 pt-2 pb-3 border-b border-slate-100 flex items-center justify-between shrink-0">
                    {mobileFilterView === 'periodo' ? (
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setMobileFilterView('main')}
                          className="w-9 h-9 rounded-xl bg-[#f4f4f5] text-slate-700 flex items-center justify-center cursor-pointer"
                          aria-label="Volver a filtros"
                        >
                          <IoChevronBackOutline className="w-4 h-4" />
                        </button>
                        <h3 className="text-base font-bold text-slate-900">Período</h3>
                      </div>
                    ) : (
                      <h3 className="text-base font-bold text-slate-900">Filtros</h3>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowMobileFilterSheet(false)}
                      className="w-9 h-9 rounded-xl bg-[#f4f4f5] text-slate-600 flex items-center justify-center cursor-pointer"
                      aria-label="Cerrar filtros"
                    >
                      <IoCloseOutline className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Sheet Body */}
                  {mobileFilterView === 'main' ? (
                    <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 text-xs">
                      {/* CONDICIÓN DE PAGO */}
                      <div className="space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          CONDICIÓN DE PAGO
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {(['Todos', 'Pendiente', 'Parcial', 'Completo', 'Pago por validar', 'Contra entrega'] as const).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setFilterPayment(opt)}
                              className={`px-3.5 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                                filterPayment === opt
                                  ? 'bg-[#164e43] text-white font-semibold'
                                  : 'bg-white border border-slate-200 text-slate-800'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* ENVÍO */}
                      <div className="space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          ENVÍO
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {['Todos', 'Shalom', 'Otro'].map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setFilterDelivery(opt)}
                              className={`px-3.5 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                                filterDelivery === opt
                                  ? 'bg-[#164e43] text-white font-semibold'
                                  : 'bg-white border border-slate-200 text-slate-800'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* CANAL DE VENTA */}
                      <div className="space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          CANAL DE VENTA
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {['Todos', 'WhatsApp', 'Tienda física', 'Teléfono', 'Instagram', 'Otro canal', 'Página web'].map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setFilterChannel(opt)}
                              className={`px-3.5 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                                filterChannel === opt
                                  ? 'bg-[#164e43] text-white font-semibold'
                                  : 'bg-white border border-slate-200 text-slate-800'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* ORIGEN DEL PEDIDO */}
                      <div className="space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          ORIGEN DEL PEDIDO
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {(['Todos', 'Comprobante', 'Atención de IA', 'Manual'] as const).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setFilterOrigin(opt)}
                              className={`px-3.5 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                                filterOrigin === opt
                                  ? 'bg-[#164e43] text-white font-semibold'
                                  : 'bg-white border border-slate-200 text-slate-800'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* PRODUCTOS DEL PEDIDO */}
                      <div className="space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          PRODUCTOS DEL PEDIDO
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {['Todos', 'Sin productos'].map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setFilterProduct(opt)}
                              className={`px-3.5 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                                filterProduct === opt
                                  ? 'bg-[#164e43] text-white font-semibold'
                                  : 'bg-white border border-slate-200 text-slate-800'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* PERÍODO row */}
                      <div className="space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          PERÍODO
                        </div>
                        <button
                          type="button"
                          onClick={() => setMobileFilterView('periodo')}
                          className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5 text-slate-600 font-medium">
                            <IoCalendarOutline className="w-4 h-4 text-slate-400" />
                            <span>
                              {periodStart
                                ? formatMobileShortPeriod()
                                : 'Seleccionar rango de fechas'}
                            </span>
                          </span>
                          <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                        </button>
                      </div>

                      {/* Mostrar pedidos de prueba switch */}
                      <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 flex items-center justify-between gap-3">
                        <span className="text-xs font-medium text-slate-800">
                          Mostrar pedidos de prueba
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={showTestOrders}
                          onClick={() => setShowTestOrders((v) => !v)}
                          className={`relative w-10 h-6 rounded-full transition-colors cursor-pointer ${
                            showTestOrders ? 'bg-[#164e43]' : 'bg-slate-200'
                          }`}
                        >
                          <span
                            className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                              showTestOrders ? 'translate-x-4' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Sub-view: Período Single-Month Calendar (Image 5) */
                    (() => {
                      const monthNames = [
                        'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
                        'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
                      ];
                      const weekdays = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
                      const year = periodAnchorMonth.getFullYear();
                      const month = periodAnchorMonth.getMonth();
                      const firstDay = new Date(year, month, 1).getDay();
                      const daysInMonth = new Date(year, month + 1, 0).getDate();
                      const prevMonthDays = new Date(year, month, 0).getDate();
                      const cells: Array<{ day: number; ymd: string; inMonth: boolean }> = [];
                      for (let i = firstDay - 1; i >= 0; i--) {
                        const d = prevMonthDays - i;
                        const pm = month === 0 ? 11 : month - 1;
                        const py = month === 0 ? year - 1 : year;
                        cells.push({
                          day: d,
                          ymd: `${py}-${String(pm + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
                          inMonth: false,
                        });
                      }
                      for (let d = 1; d <= daysInMonth; d++) {
                        cells.push({
                          day: d,
                          ymd: `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
                          inMonth: true,
                        });
                      }
                      while (cells.length % 7 !== 0) {
                        const d = cells.length - (firstDay + daysInMonth) + 1;
                        const nm = month === 11 ? 0 : month + 1;
                        const ny = month === 11 ? year + 1 : year;
                        cells.push({
                          day: d,
                          ymd: `${ny}-${String(nm + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
                          inMonth: false,
                        });
                      }
                      const now = new Date();
                      const todayYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

                      const handlePickMobileDate = (ymd: string) => {
                        if (!periodStart || (periodStart && periodEnd)) {
                          setPeriodStart(ymd);
                          setPeriodEnd(null);
                        } else if (ymd < periodStart) {
                          setPeriodEnd(periodStart);
                          setPeriodStart(ymd);
                        } else {
                          setPeriodEnd(ymd);
                        }
                      };

                      return (
                        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-xs">
                          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                            <div className="flex items-center justify-between px-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setPeriodAnchorMonth(
                                    new Date(periodAnchorMonth.getFullYear(), periodAnchorMonth.getMonth() - 1, 1)
                                  )
                                }
                                className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
                              >
                                <IoChevronBackOutline className="w-4 h-4" />
                              </button>
                              <span className="text-sm font-bold text-slate-900">
                                {monthNames[month]} de {year}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setPeriodAnchorMonth(
                                    new Date(periodAnchorMonth.getFullYear(), periodAnchorMonth.getMonth() + 1, 1)
                                  )
                                }
                                className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
                              >
                                <IoChevronForwardOutline className="w-4 h-4" />
                              </button>
                            </div>

                            <div className="grid grid-cols-7 text-center text-[11px] font-medium text-slate-400">
                              {weekdays.map((wd) => (
                                <span key={wd} className="py-1">{wd}</span>
                              ))}
                            </div>

                            <div className="grid grid-cols-7 gap-y-1 text-center text-xs">
                              {cells.map((cell, ci) => {
                                const isStart = periodStart === cell.ymd;
                                const isEnd = periodEnd === cell.ymd;
                                const inRange = Boolean(
                                  periodStart && periodEnd && cell.ymd > periodStart && cell.ymd < periodEnd
                                );
                                const isToday = cell.ymd === todayYmd;
                                return (
                                  <button
                                    key={ci}
                                    type="button"
                                    onClick={() => handlePickMobileDate(cell.ymd)}
                                    className={`h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer tabular-nums ${
                                      isStart || isEnd
                                        ? 'bg-[#164e43] text-white font-bold'
                                        : inRange
                                          ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                                          : isToday
                                            ? 'bg-[#ecfdf5] text-[#164e43] font-bold'
                                            : cell.inMonth
                                              ? 'text-slate-800 hover:bg-slate-100'
                                              : 'text-slate-300'
                                    }`}
                                  >
                                    {cell.day}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
                            <div className="px-4 py-3.5 flex items-center justify-between">
                              <span className="font-semibold text-slate-800">Fecha inicial</span>
                              <span className="text-slate-500 tabular-nums">
                                {periodStart ? periodStart.split('-').reverse().join('/') : '—'}
                              </span>
                            </div>
                            <div className="px-4 py-3.5 flex items-center justify-between">
                              <span className="font-semibold text-slate-800">Fecha final</span>
                              <span className="text-slate-500 tabular-nums">
                                {periodEnd ? periodEnd.split('-').reverse().join('/') : '—'}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })()
                  )}

                  {/* Sticky Footer */}
                  <div className="px-5 py-3.5 border-t border-slate-100 bg-white flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="flex-1 py-3 rounded-2xl bg-[#f4f4f5] hover:bg-slate-200/80 text-slate-800 text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Limpiar filtros
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowMobileFilterSheet(false)}
                      className="flex-[1.3] py-3 rounded-2xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Ver {filteredOrders.length} {filteredOrders.length === 1 ? 'pedido' : 'pedidos'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* =====================================================
                MOBILE BOTTOM SHEET 2: MÁS OPCIONES (Image 6)
               ===================================================== */}
            {showMobileMoreSheet && (
              <div className="md:hidden fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex flex-col justify-end animate-fade-in">
                <div className="flex-1" onClick={() => setShowMobileMoreSheet(false)} />
                <div className="bg-white w-full rounded-t-3xl shadow-2xl border-t border-slate-200 flex flex-col overflow-hidden">
                  <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />
                  <div className="px-5 pt-2 pb-3 flex items-center justify-between">
                    <h3 className="text-base font-bold text-slate-900">Más opciones</h3>
                    <button
                      type="button"
                      onClick={() => setShowMobileMoreSheet(false)}
                      className="w-9 h-9 rounded-xl bg-[#f4f4f5] text-slate-600 flex items-center justify-center cursor-pointer"
                    >
                      <IoCloseOutline className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="px-5 pb-6 space-y-4 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileSelectionMode((v) => !v);
                        setShowMobileMoreSheet(false);
                      }}
                      className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 flex items-center gap-3 text-left font-medium text-slate-800 cursor-pointer hover:bg-slate-50"
                    >
                      <IoCheckboxOutline className="w-4 h-4 text-slate-500 shrink-0" />
                      <span>{mobileSelectionMode ? 'Salir de selección' : 'Seleccionar'}</span>
                    </button>

                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                        ENVÍO
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowMobileMoreSheet(false);
                          notifyAction('Conectar Shalom estará disponible pronto', 'pronto');
                        }}
                        className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 flex items-center justify-between gap-3 text-left font-medium text-slate-800 cursor-pointer hover:bg-slate-50"
                      >
                        <span className="flex items-center gap-3">
                          <IoCubeOutline className="w-4 h-4 text-slate-500 shrink-0" />
                          <span>Conectar Shalom</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[10px] font-semibold">
                          Pronto
                        </span>
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                        EXPORTAR PEDIDOS
                      </div>
                      <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => {
                            setShowMobileMoreSheet(false);
                            notifyAction('Exportación a Excel estará disponible pronto (usa CSV mientras tanto)', 'pronto');
                          }}
                          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left font-medium text-slate-800 cursor-pointer hover:bg-slate-50"
                        >
                          <span className="flex items-center gap-3">
                            <IoDownloadOutline className="w-4 h-4 text-slate-500 shrink-0" />
                            <span>Excel</span>
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[10px] font-semibold">
                            Pronto
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowMobileMoreSheet(false);
                            handleExportCSV(true);
                          }}
                          className="w-full px-4 py-3.5 flex items-center gap-3 text-left font-medium text-slate-800 cursor-pointer hover:bg-slate-50"
                        >
                          <IoDownloadOutline className="w-4 h-4 text-slate-500 shrink-0" />
                          <span>CSV</span>
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-400 px-1">Máx. 3000 pedidos por reporte</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setShowMobileMoreSheet(false);
                        setMobileSelectionMode(true);
                        notifyAction('Selecciona los pedidos que deseas exportar o toca uno para descargar su PDF', 'info');
                      }}
                      className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer hover:bg-slate-50"
                    >
                      <IoDownloadOutline className="w-4 h-4 text-slate-500 shrink-0" />
                      <div>
                        <div className="font-semibold text-slate-800">Pedidos en PDF</div>
                        <div className="text-[11px] text-slate-400">Elige los pedidos · hasta 100</div>
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* =====================================================
                MOBILE BOTTOM SHEET 3: + NUEVO PEDIDO CHOICE (Image 7)
               ===================================================== */}
            {showMobileNewChoiceSheet && (
              <div className="md:hidden fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex flex-col justify-end animate-fade-in">
                <div className="flex-1" onClick={() => setShowMobileNewChoiceSheet(false)} />
                <div className="bg-white w-full rounded-t-3xl shadow-2xl border-t border-slate-200 flex flex-col overflow-hidden">
                  <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />
                  <div className="px-5 pt-2 pb-3 flex items-center justify-between">
                    <h3 className="text-base font-bold text-slate-900">Nuevo pedido</h3>
                    <button
                      type="button"
                      onClick={() => setShowMobileNewChoiceSheet(false)}
                      className="w-9 h-9 rounded-xl bg-[#f4f4f5] text-slate-600 flex items-center justify-center cursor-pointer"
                    >
                      <IoCloseOutline className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="px-5 pb-6 space-y-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowMobileNewChoiceSheet(false);
                        notifyAction('Caja (POS) estará disponible pronto', 'pronto');
                      }}
                      className="w-full rounded-2xl bg-[#ecfdf5]/80 border border-[#164e43]/30 px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-[#164e43] text-white flex items-center justify-center shrink-0">
                          <IoStorefrontOutline className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">Caja</span>
                            <span className="px-2 py-0.5 rounded-full bg-white border border-[#bbf7d0] text-[#164e43] text-[10px] font-semibold leading-none">
                              Pronto
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">La cliente está en la tienda</p>
                        </div>
                      </div>
                      <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowMobileNewChoiceSheet(false);
                        setShowManualOrderDrawer(true);
                      }}
                      className="w-full rounded-2xl bg-white border border-slate-200 px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-[#f4f4f5] text-slate-700 flex items-center justify-center shrink-0">
                          <IoDocumentTextOutline className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-sm font-bold text-slate-900 block">Pedido manual</span>
                          <p className="text-xs text-slate-500 mt-0.5">WhatsApp, Instagram o teléfono</p>
                        </div>
                      </div>
                      <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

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