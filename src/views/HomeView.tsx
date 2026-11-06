import React, { useState } from 'react';
import { 
  InicioSubTab, 
  StoreSettings 
} from '../types';
import { 
  IoNotificationsOutline, 
  IoHelpCircleOutline, 
  IoCheckmarkCircleOutline, 
  IoColorPaletteOutline, 
  IoCubeOutline, 
  IoShareSocialOutline, 
  IoCopyOutline, 
  IoCheckmarkOutline, 
  IoSearchOutline, 
  IoDownloadOutline, 
  IoChevronForwardOutline, 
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
  IoCheckmarkCircle
} from 'react-icons/io5';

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
}

interface HomeViewProps {
  settings: StoreSettings;
  onNavigateToTab: (tab: any, subtab?: string) => void;
}

const STATUS_DESCRIPTIONS: Record<OrderStatus, string> = {
  Pendiente: 'Requiere la aprobación del administrador del comercio.',
  Confirmado: 'Indica que el pedido fue aceptado y está en proceso de preparación.',
  Cobrado: 'El pago del pedido fue recibido y acreditado.',
  Enviado: 'El pedido ha sido despachado y está en camino al cliente.',
  Entregado: 'El cliente ha recibido satisfactoriamente su pedido.',
  Cancelado: 'El pedido fue cancelado antes de su entrega.',
  Rechazado: 'El pedido fue rechazado por el comercio.',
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

export const HomeView: React.FC<HomeViewProps> = ({
  settings,
  onNavigateToTab,
}) => {
  const [subTab, setSubTab] = useState<InicioSubTab>('general');
  const [reportPeriod, setReportPeriod] = useState('Ayer');
  const [orderFilterStatus, setOrderFilterStatus] = useState<string>('Todos');
  const [orderSearchId, setOrderSearchId] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [showWelcomeModal, setShowWelcomeModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [showNewsModal, setShowNewsModal] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);

  // Subscription Plan & Payment State
  const [currentPlan, setCurrentPlan] = useState<'PRUEBA GRATUITA' | 'PLAN INICIAL' | 'PLAN COMERCIAL' | 'PLAN PREMIUM'>('PRUEBA GRATUITA');
  const [planMaxProducts, setPlanMaxProducts] = useState('Sin límite.');
  const [planExpiryDate, setPlanExpiryDate] = useState('12/11/2026');
  const [planIsActive, setPlanIsActive] = useState(false);
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [planBillingCycle, setPlanBillingCycle] = useState<'mensual' | 'trimestral' | 'anual'>('mensual');

  // Checkout & Payment State
  const [checkoutPlan, setCheckoutPlan] = useState<{
    id: 'inicial' | 'comercial' | 'premium';
    name: 'PLAN INICIAL' | 'PLAN COMERCIAL' | 'PLAN PREMIUM';
    monthlyRate: number;
    totalPrice: number;
    originalPrice: number;
    discountPercent: number;
    billingCycle: 'mensual' | 'trimestral' | 'anual';
    maxProducts: string;
    badgeBg: string;
    badgeText: string;
  } | null>(null);

  const [paymentMethod, setPaymentMethod] = useState<'card' | 'yape' | 'mercadopago' | 'paypal'>('card');
  const [cardNumber, setCardNumber] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [saveCard, setSaveCard] = useState(true);
  const [operationCode, setOperationCode] = useState('');
  const [payerEmail, setPayerEmail] = useState('');
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [paymentTxnId, setPaymentTxnId] = useState('');

  const handleStartCheckout = (planId: 'inicial' | 'comercial' | 'premium') => {
    let monthlyRate = 5.00;
    let totalPrice = 5.00;
    let originalPrice = 5.00;
    let discountPercent = 0;
    let name: 'PLAN INICIAL' | 'PLAN COMERCIAL' | 'PLAN PREMIUM' = 'PLAN INICIAL';
    let maxProducts = 'Hasta 50 productos.';
    let badgeBg = 'bg-[#86efac]';
    let badgeText = 'text-slate-800';

    if (planId === 'inicial') {
      name = 'PLAN INICIAL';
      badgeBg = 'bg-[#86efac]';
      badgeText = 'text-slate-800';
      maxProducts = 'Hasta 50 productos.';
      if (planBillingCycle === 'mensual') {
        monthlyRate = 5.00;
        totalPrice = 5.00;
        originalPrice = 5.00;
        discountPercent = 0;
      } else if (planBillingCycle === 'trimestral') {
        monthlyRate = 4.25;
        totalPrice = 12.75;
        originalPrice = 15.00;
        discountPercent = 15;
      } else {
        monthlyRate = 3.75;
        totalPrice = 45.00;
        originalPrice = 60.00;
        discountPercent = 25;
      }
    } else if (planId === 'comercial') {
      name = 'PLAN COMERCIAL';
      badgeBg = 'bg-[#ff7b72]';
      badgeText = 'text-white';
      maxProducts = 'Hasta 100 productos.';
      if (planBillingCycle === 'mensual') {
        monthlyRate = 8.00;
        totalPrice = 8.00;
        originalPrice = 8.00;
        discountPercent = 0;
      } else if (planBillingCycle === 'trimestral') {
        monthlyRate = 6.80;
        totalPrice = 20.40;
        originalPrice = 24.00;
        discountPercent = 15;
      } else {
        monthlyRate = 6.00;
        totalPrice = 72.00;
        originalPrice = 96.00;
        discountPercent = 25;
      }
    } else {
      name = 'PLAN PREMIUM';
      badgeBg = 'bg-[#a855f7]';
      badgeText = 'text-white';
      maxProducts = 'Sin límite.';
      if (planBillingCycle === 'mensual') {
        monthlyRate = 16.00;
        totalPrice = 16.00;
        originalPrice = 16.00;
        discountPercent = 0;
      } else if (planBillingCycle === 'trimestral') {
        monthlyRate = 13.60;
        totalPrice = 40.80;
        originalPrice = 48.00;
        discountPercent = 15;
      } else {
        monthlyRate = 12.00;
        totalPrice = 144.00;
        originalPrice = 192.00;
        discountPercent = 25;
      }
    }

    setCheckoutPlan({
      id: planId,
      name,
      monthlyRate,
      totalPrice,
      originalPrice,
      discountPercent,
      billingCycle: planBillingCycle,
      maxProducts,
      badgeBg,
      badgeText
    });
    setPaymentSuccess(false);
  };

  const handleCardNumberChange = (val: string) => {
    const raw = val.replace(/\D/g, '').slice(0, 16);
    const parts = raw.match(/.{1,4}/g);
    setCardNumber(parts ? parts.join(' ') : raw);
  };

  const handleExpiryChange = (val: string) => {
    const raw = val.replace(/\D/g, '').slice(0, 4);
    if (raw.length >= 3) {
      setCardExpiry(`${raw.slice(0, 2)}/${raw.slice(2)}`);
    } else {
      setCardExpiry(raw);
    }
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutPlan) return;
    setIsProcessingPayment(true);
    setTimeout(() => {
      setIsProcessingPayment(false);
      setPaymentSuccess(true);
      const randomCode = 'LID-' + Math.floor(10000000 + Math.random() * 90000000);
      setPaymentTxnId(randomCode);
    }, 1100);
  };

  const handleFinishUpgrade = () => {
    if (checkoutPlan) {
      setCurrentPlan(checkoutPlan.name);
      setPlanMaxProducts(checkoutPlan.maxProducts);
      setPlanIsActive(true);
      const d = new Date();
      if (checkoutPlan.billingCycle === 'mensual') d.setMonth(d.getMonth() + 1);
      else if (checkoutPlan.billingCycle === 'trimestral') d.setMonth(d.getMonth() + 3);
      else d.setFullYear(d.getFullYear() + 1);
      const formattedDate = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
      setPlanExpiryDate(formattedDate);
    }
    setShowPlanModal(false);
    setCheckoutPlan(null);
    setPaymentSuccess(false);
  };

  // Orders State matching screenshots image_d7e9919f.png and image_60ea9dd1.png
  const [orders, setOrders] = useState<Order[]>([
    {
      id: 'DEM-SE9AN',
      dateStr: '06 Nov - 03:55hs',
      amount: 444.0,
      currency: 'PEN',
      status: 'Entregado',
      customerName: 'Cliente Demo',
      customerPhone: '+51 987 654 321',
      items: [
        {
          id: 'item-1',
          name: 'demon',
          price: 444.0,
          quantity: 1,
        },
      ],
    },
  ]);

  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [activeMenuOrderId, setActiveMenuOrderId] = useState<string | null>(null);
  const [activeTableStatusOrderId, setActiveTableStatusOrderId] = useState<string | null>(null);
  const [showTableTooltipOrderId, setShowTableTooltipOrderId] = useState<string | null>(null);
  const [showModalStatusDropdown, setShowModalStatusDropdown] = useState(false);
  const [showModalTooltip, setShowModalTooltip] = useState(false);
  const [showComandaDropdown, setShowComandaDropdown] = useState(false);

  const storeUrl = `https://lidini.com/${settings.username || 'demon1'}`;

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(storeUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleSendFeedback = (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackText.trim()) return;
    setFeedbackSent(true);
    setTimeout(() => {
      setFeedbackSent(false);
      setShowFeedbackModal(false);
      setFeedbackText('');
    }, 1500);
  };

  const handleUpdateOrderStatus = (orderId: string, newStatus: OrderStatus) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o))
    );
    if (selectedOrder && selectedOrder.id === orderId) {
      setSelectedOrder((prev) => prev ? { ...prev, status: newStatus } : null);
    }
    setActiveTableStatusOrderId(null);
    setShowModalStatusDropdown(false);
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


  // Real announcements extracted from the uploaded screenshot sequence
  const novedadesList = [
    {
      badge: 'NUEVO',
      badgeColor: 'bg-emerald-100 text-emerald-800',
      date: '04 nov 2026',
      title: 'Ordená las variantes de tus productos',
      desc: 'Ahora podés elegir en qué orden se muestran las variantes de cada producto en tu tienda. Abrí el producto, arrastrá cada variante desde el ícono ⠿ hasta el lugar que quieras y guardá los cambios. Tus clientes las van a ver en ese mismo orden, tanto en la tienda como al pedir por WhatsApp.',
    },
    {
      badge: 'MEJORA',
      badgeColor: 'bg-sky-100 text-sky-800',
      date: '04 nov 2026',
      title: 'Borrá tu búsqueda con un solo toque',
      desc: 'Ahora el buscador de productos de tu tienda tiene una ✕ a la derecha. Tus clientes pueden tocarla para borrar todo lo que escribieron y empezar una búsqueda nueva, sin tener que borrar letra por letra. Además, el buscador ahora ocupa todo el ancho de la barra en cualquier pantalla. No tenés que configurar nada: ya está activo en todas las tiendas',
    },
    {
      badge: 'NUEVO',
      badgeColor: 'bg-emerald-100 text-emerald-800',
      date: '28 oct 2026',
      title: 'Nuevas banderitas para tus productos',
      desc: 'Marcá tus productos como Nuevo, Vegano, Sin TACC y más. Elegí hasta 3 por producto y se van a ver arriba del nombre en tu tienda.',
    },
    {
      badge: 'NUEVO',
      badgeColor: 'bg-emerald-100 text-emerald-800',
      date: '21 oct 2026',
      title: 'Ahora podés mostrar tus precios sin decimales',
      desc: 'Activá "Ocultar decimales" en Personalización → Diseño y tus clientes van a ver los precios sin centavos. Solo disponible si ningún producto tiene precios con decimales.',
    },
    {
      badge: 'NUEVO',
      badgeColor: 'bg-emerald-100 text-emerald-800',
      date: '30 sep 2026',
      title: '¡Tenemos Modo oscuro!',
      desc: 'En la tienda, sus clientes van a poder elegir entre navegar en modo claro y modo oscuro. Además, ustedes podrán elegir el modo default en el cual cargue la tienda para sus clientes. Este modo lo pueden elegir en: Configuración → Personalización.',
    },
    {
      badge: 'MEJORA',
      badgeColor: 'bg-sky-100 text-sky-800',
      date: '18 sep 2026',
      title: '¡Mejoramos el formulario de tus productos!',
      desc: 'Ahora la sección de "Peso y dimensiones" viene colapsada en el formulario de tus productos, quitando ruido visual en el mismo.',
    },
    {
      badge: 'MEJORA',
      badgeColor: 'bg-sky-100 text-sky-800',
      date: '14 sep 2026',
      title: '¡Mejoramos la subida de imágenes de tus productos!',
      desc: 'Ya podes subir de a varias imagenes al mismo tiempo, evitando seleccionar una a una. Por otro lado, hemos estado mejorando el sistema de carga eliminando errores que producía el mismo.',
    },
    {
      badge: 'NUEVO',
      badgeColor: 'bg-emerald-100 text-emerald-800',
      date: '02 sep 2026',
      title: '¡Ordena las categorías por orden alfabético con solo un botón!',
      desc: 'Agregamos un botón en la sección de Productos para ordenarlos alfabeticamente en cada categoría sin tener que ordenarlos uno a uno.',
    },
    {
      badge: 'NUEVO',
      badgeColor: 'bg-emerald-100 text-emerald-800',
      date: '26 ago 2026',
      title: '¡Tenemos seguimiento de pedidos!',
      desc: 'En el envío de mensaje por WhatsApp con los detalles del pedido, se agregó una URL donde sus clientes podrán seguir los estados de sus ordenes y sus actualizaciones. Exclusivo para tiendas con plan pago.',
    },
    {
      badge: 'NUEVO',
      badgeColor: 'bg-emerald-100 text-emerald-800',
      date: '10 ago 2026',
      title: '¡Ya se pueden editar los nombres de las categorías!',
      desc: 'En la sección de Productos, al lado del nombre de la categoría, tenés la posibilidad de editar el nombre de la categoría en caso de que quieras modificarlo.',
    },
    {
      badge: 'NUEVO',
      badgeColor: 'bg-emerald-100 text-emerald-800',
      date: '10 ago 2026',
      title: '¡Ahora podes mirar más facil tus productos sin stock!',
      desc: 'En la sección de Productos, en caso de tener algún producto sin stock, este será avisado y podrá ser visualizado de forma más rápida, aplicando filtro sobre estos.',
    },
    {
      badge: 'NUEVO',
      badgeColor: 'bg-emerald-100 text-emerald-800',
      date: '01 jul 2026',
      title: '¡Los carritos de tus usuarios son guardados!',
      desc: 'A partir de hoy, al recargar la página, el carrito se guarda sin perder todos los productos agregados. Por otro lado, hemos agregado una capa de verificación para las ordenes y evitar que los usuarios compren con precios viejos.',
    },
    {
      badge: 'NUEVO',
      badgeColor: 'bg-emerald-100 text-emerald-800',
      date: '01 jul 2026',
      title: '¡Ordena las imágenes dentro de un producto como quieras!',
      desc: 'A partir de hoy, podes ordenar las imágenes de un producto y elegir de que forma se van a visualizar en tu tienda.',
    },
    {
      badge: 'NUEVO',
      badgeColor: 'bg-emerald-100 text-emerald-800',
      date: '24 jun 2026',
      title: '¡Todos los reportes de tu tienda en un mismo lugar!',
      desc: 'En la sección de Reportes, podes encontrar distintas estadisticas y métricas sobre tu tienda, relacionado a visitas, recaudaciones y ordenes, todo en un mismo lugar.',
    },
    {
      badge: 'MEJORA',
      badgeColor: 'bg-sky-100 text-sky-800',
      date: '14 may 2026',
      title: 'Edición masiva por planilla más completa',
      desc: 'Ya no es solo para precios. Desde la planilla Excel ahora podés actualizar también el precio anterior, el stock, si gestionás stock y la disponibilidad de cada producto. Las celdas que no aplican a un ítem quedan bloqueadas.',
    },
    {
      badge: 'NUEVO',
      badgeColor: 'bg-emerald-100 text-emerald-800',
      date: '06 may 2026',
      title: 'Horarios de atención',
      desc: 'Ahora podés configurar los horarios en que tu tienda recibe pedidos, definir rangos por día o marcar atención 24 hs.',
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      {/* Plan Upgrade & Payment Modal (Matching image_36d4a79d.png and full payment checkout flow) */}
      {showPlanModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full overflow-hidden border border-slate-200 animate-scale-in relative my-6">
            
            {/* Top Close Button */}
            <button
              onClick={() => {
                setShowPlanModal(false);
                setCheckoutPlan(null);
                setPaymentSuccess(false);
              }}
              className="absolute top-3 right-3 z-30 p-1.5 rounded-full bg-black/20 hover:bg-black/35 text-white transition-colors cursor-pointer"
              title="Cerrar"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>

            {!checkoutPlan ? (
              /* VIEW 1: PLAN SELECTION & PRICING (Exact match to image_36d4a79d.png) */
              <div>
                {/* Header Banner */}
                <div className="bg-[#1a4d3a] relative overflow-hidden px-6 py-6 md:px-10 md:py-7 text-white">
                  {/* Subtle Grid overlay */}
                  <div 
                    className="absolute inset-0 opacity-10 pointer-events-none" 
                    style={{ backgroundImage: 'radial-gradient(#ffffff 1px, transparent 1px)', backgroundSize: '16px 16px' }}
                  />

                  {/* Playful ribbon loop & decorative shapes on right */}
                  <div className="absolute right-0 top-0 bottom-0 w-56 md:w-80 pointer-events-none overflow-hidden">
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

                  <div className="relative z-10 flex items-center gap-4 md:gap-6">
                    {/* Smiley Green Badge */}
                    <div className="relative flex-shrink-0">
                      <div className="w-14 h-14 md:w-16 md:h-16 rounded-full bg-[#153e2f] border-2 border-[#2b6851] flex items-center justify-center relative shadow-inner">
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
                        <IoHappyOutline className="w-7 h-7 text-white relative z-10" />
                      </div>

                      {/* Sparkle badge overlapping */}
                      <div className="absolute -bottom-2 -right-3 w-10 h-10 rounded-full bg-[#d9f99d] text-[#1a4d3a] flex items-center justify-center shadow-lg border-2 border-[#1a4d3a]">
                        <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                          <path d="M12 0 L14.5 9.5 L24 12 L14.5 14.5 L12 24 L9.5 14.5 L0 12 L9.5 9.5 Z" />
                        </svg>
                      </div>
                    </div>

                    {/* Curved arrow pointing to title */}
                    <div className="hidden sm:block flex-shrink-0 ml-2">
                      <svg width="48" height="36" viewBox="0 0 48 36" fill="none">
                        <path d="M 4 28 C 16 28, 32 20, 42 6" stroke="#4ade80" strokeWidth="2.5" strokeLinecap="round" />
                        <path d="M 32 4 L 43 5 L 41 16" stroke="#4ade80" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </div>

                    {/* Headline */}
                    <div className="relative">
                      <h2 className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-tight text-white leading-tight">
                        ¡Mejorá tu plan y vendé más!
                      </h2>
                      {/* Curved green underline accent */}
                      <svg className="w-48 sm:w-64 h-3 text-[#4ade80] mt-1" viewBox="0 0 240 12" fill="none">
                        <path d="M 4 7 C 60 11, 160 3, 236 8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                      </svg>
                    </div>
                  </div>
                </div>

                {/* Plan Header Pills (Initial, Comercial, Premium) */}
                <div className="grid grid-cols-3 gap-2.5 sm:gap-4 px-4 sm:px-8 pt-5 sm:pt-6">
                  <div className="bg-[#86efac] text-slate-800 font-extrabold text-[11px] sm:text-xs py-2 rounded-md tracking-wider uppercase text-center shadow-xs">
                    PLAN INICIAL
                  </div>
                  <div className="bg-[#ff7b72] text-white font-extrabold text-[11px] sm:text-xs py-2 rounded-md tracking-wider uppercase text-center shadow-xs">
                    PLAN COMERCIAL
                  </div>
                  <div className="bg-[#a855f7] text-white font-extrabold text-[11px] sm:text-xs py-2 rounded-md tracking-wider uppercase text-center shadow-xs">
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
                          name="billingCycle"
                          checked={planBillingCycle === 'mensual'}
                          onChange={() => setPlanBillingCycle('mensual')}
                          className="w-4 h-4 text-[#1b4d3e] focus:ring-[#1b4d3e] accent-[#1b4d3e] cursor-pointer"
                        />
                        <span>MENSUAL</span>
                      </label>

                      <label className="relative flex items-center gap-1.5 cursor-pointer text-xs font-bold text-slate-700 hover:text-slate-900">
                        <span className="absolute -top-3.5 right-0 bg-[#86efac] text-[#0f3b2e] text-[9.5px] font-extrabold px-1.5 py-0.2 rounded-full shadow-xs">
                          -15%
                        </span>
                        <input
                          type="radio"
                          name="billingCycle"
                          checked={planBillingCycle === 'trimestral'}
                          onChange={() => setPlanBillingCycle('trimestral')}
                          className="w-4 h-4 text-[#1b4d3e] focus:ring-[#1b4d3e] accent-[#1b4d3e] cursor-pointer"
                        />
                        <span>TRIMESTRAL</span>
                      </label>

                      <label className="relative flex items-center gap-1.5 cursor-pointer text-xs font-bold text-slate-700 hover:text-slate-900">
                        <span className="absolute -top-3.5 right-0 bg-[#86efac] text-[#0f3b2e] text-[9.5px] font-extrabold px-1.5 py-0.2 rounded-full shadow-xs">
                          -25%
                        </span>
                        <input
                          type="radio"
                          name="billingCycle"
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
                        <span className="text-2xl sm:text-3xl font-black text-[#1b4d3e] tracking-tight">
                          {planBillingCycle === 'mensual' ? '5.00' : planBillingCycle === 'trimestral' ? '4.25' : '3.75'} USD
                        </span>
                        <span className="text-xs sm:text-sm text-slate-500 font-medium ml-1">/Mes</span>
                      </div>
                      <div className="text-[11px] sm:text-xs text-slate-600 mb-4">
                        Total a pagar {planBillingCycle === 'mensual' ? '5.00' : planBillingCycle === 'trimestral' ? '12.75' : '45.00'} USD
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed mb-6">
                        <strong className="font-bold text-slate-900">Administra tu propia tienda online</strong> y aumenta las ventas de tu negocio tomando pedidos ilimitados por WhatsApp.{' '}
                        <u className="underline font-semibold text-slate-900">Incluye hasta 50 productos.</u>
                      </p>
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
                        <span className="text-2xl sm:text-3xl font-black text-[#1b4d3e] tracking-tight">
                          {planBillingCycle === 'mensual' ? '8.00' : planBillingCycle === 'trimestral' ? '6.80' : '6.00'} USD
                        </span>
                        <span className="text-xs sm:text-sm text-slate-500 font-medium ml-1">/Mes</span>
                      </div>
                      <div className="text-[11px] sm:text-xs text-slate-600 mb-4">
                        Total a pagar {planBillingCycle === 'mensual' ? '8.00' : planBillingCycle === 'trimestral' ? '20.40' : '72.00'} USD
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed mb-6">
                        <strong className="font-bold text-slate-900">¡Ahorra tiempo administrando tu negocio!</strong> Gestiona tus productos, precios y stock con nuevas herramientas.{' '}
                        <u className="underline font-semibold text-slate-900">Incluye hasta 100 productos.</u>
                      </p>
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
                        <span className="text-2xl sm:text-3xl font-black text-[#1b4d3e] tracking-tight">
                          {planBillingCycle === 'mensual' ? '16.00' : planBillingCycle === 'trimestral' ? '13.60' : '12.00'} USD
                        </span>
                        <span className="text-xs sm:text-sm text-slate-500 font-medium ml-1">/Mes</span>
                      </div>
                      <div className="text-[11px] sm:text-xs text-slate-600 mb-4">
                        Total a pagar {planBillingCycle === 'mensual' ? '16.00' : planBillingCycle === 'trimestral' ? '40.80' : '144.00'} USD
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed mb-6">
                        <strong className="font-bold text-slate-900">Despega tus ventas con Facebook e Instagram Shop</strong>, controla tus pedidos en tiempo real y conoce mejor a tus clientes.{' '}
                        <u className="underline font-semibold text-slate-900">Incluye productos ilimitados.</u>
                      </p>
                    </div>
                    <button
                      onClick={() => handleStartCheckout('premium')}
                      className="w-full py-2.5 bg-[#1b4d3e] hover:bg-[#153e32] text-white font-bold text-sm rounded-md transition-colors cursor-pointer shadow-xs active:scale-[0.99]"
                    >
                      Pagar
                    </button>
                  </div>
                </div>
              </div>
            ) : !paymentSuccess ? (
              /* VIEW 2: CHECKOUT & PAYMENT FLOW ("crear para el pago") */
              <div className="p-5 sm:p-7">
                {/* Header with back button */}
                <div className="flex items-center justify-between pb-4 mb-5 border-b border-slate-200">
                  <button
                    onClick={() => setCheckoutPlan(null)}
                    className="flex items-center gap-2 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    <IoArrowBackOutline className="w-4 h-4" />
                    <span>Volver a los planes</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-700">Completar suscripción</span>
                    <span className={`px-2 py-0.5 text-[10px] font-bold rounded ${checkoutPlan.badgeBg} ${checkoutPlan.badgeText}`}>
                      {checkoutPlan.name}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Left Column: Payment Methods & Form */}
                  <div className="lg:col-span-7 space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-800 mb-2">
                        Selecciona tu método de pago
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('card')}
                          className={`p-2.5 rounded-lg border text-left cursor-pointer transition-all flex flex-col items-center justify-center text-center gap-1.5 ${
                            paymentMethod === 'card'
                              ? 'border-[#1b4d3e] bg-emerald-50/50 text-[#1b4d3e] ring-1 ring-[#1b4d3e]'
                              : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                          }`}
                        >
                          <IoCardOutline className="w-5 h-5" />
                          <span className="text-[11px] font-bold">Tarjeta</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setPaymentMethod('yape')}
                          className={`p-2.5 rounded-lg border text-left cursor-pointer transition-all flex flex-col items-center justify-center text-center gap-1.5 ${
                            paymentMethod === 'yape'
                              ? 'border-[#1b4d3e] bg-emerald-50/50 text-[#1b4d3e] ring-1 ring-[#1b4d3e]'
                              : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                          }`}
                        >
                          <IoQrCodeOutline className="w-5 h-5" />
                          <span className="text-[11px] font-bold">Yape / Plin</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setPaymentMethod('mercadopago')}
                          className={`p-2.5 rounded-lg border text-left cursor-pointer transition-all flex flex-col items-center justify-center text-center gap-1.5 ${
                            paymentMethod === 'mercadopago'
                              ? 'border-[#1b4d3e] bg-emerald-50/50 text-[#1b4d3e] ring-1 ring-[#1b4d3e]'
                              : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                          }`}
                        >
                          <IoShieldCheckmarkOutline className="w-5 h-5" />
                          <span className="text-[11px] font-bold">Mercado Pago</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setPaymentMethod('paypal')}
                          className={`p-2.5 rounded-lg border text-left cursor-pointer transition-all flex flex-col items-center justify-center text-center gap-1.5 ${
                            paymentMethod === 'paypal'
                              ? 'border-[#1b4d3e] bg-emerald-50/50 text-[#1b4d3e] ring-1 ring-[#1b4d3e]'
                              : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                          }`}
                        >
                          <IoLockClosedOutline className="w-5 h-5" />
                          <span className="text-[11px] font-bold">PayPal</span>
                        </button>
                      </div>
                    </div>

                    <form onSubmit={handleConfirmPayment} className="space-y-3.5 bg-slate-50/60 p-4 rounded-xl border border-slate-200">
                      {paymentMethod === 'card' && (
                        <>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Número de tarjeta (Crédito o Débito)
                            </label>
                            <div className="relative">
                              <input
                                type="text"
                                placeholder="4532 •••• •••• 8921"
                                value={cardNumber}
                                onChange={(e) => handleCardNumberChange(e.target.value)}
                                maxLength={19}
                                required
                                className="w-full px-3 py-2 text-xs bg-white rounded-md border border-slate-300 focus:border-[#1b4d3e] focus:ring-1 focus:ring-[#1b4d3e] outline-none text-slate-900 font-mono"
                              />
                              <div className="absolute right-2.5 top-2.5 flex items-center gap-1 text-slate-400">
                                <IoCardOutline className="w-4 h-4" />
                              </div>
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Nombre impreso en la tarjeta
                            </label>
                            <input
                              type="text"
                              placeholder="Ej. JUAN PEREZ"
                              value={cardHolder}
                              onChange={(e) => setCardHolder(e.target.value)}
                              required
                              className="w-full px-3 py-2 text-xs bg-white rounded-md border border-slate-300 focus:border-[#1b4d3e] focus:ring-1 focus:ring-[#1b4d3e] outline-none text-slate-900 uppercase"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                Vencimiento (MM/AA)
                              </label>
                              <input
                                type="text"
                                placeholder="12/28"
                                value={cardExpiry}
                                onChange={(e) => handleExpiryChange(e.target.value)}
                                maxLength={5}
                                required
                                className="w-full px-3 py-2 text-xs bg-white rounded-md border border-slate-300 focus:border-[#1b4d3e] focus:ring-1 focus:ring-[#1b4d3e] outline-none text-slate-900 font-mono"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                Código de seguridad (CVV)
                              </label>
                              <input
                                type="password"
                                placeholder="•••"
                                value={cardCvv}
                                onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                                maxLength={4}
                                required
                                className="w-full px-3 py-2 text-xs bg-white rounded-md border border-slate-300 focus:border-[#1b4d3e] focus:ring-1 focus:ring-[#1b4d3e] outline-none text-slate-900 font-mono"
                              />
                            </div>
                          </div>

                          <label className="flex items-center gap-2 pt-1 text-[11px] text-slate-600 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={saveCard}
                              onChange={(e) => setSaveCard(e.target.checked)}
                              className="w-3.5 h-3.5 text-[#1b4d3e] focus:ring-[#1b4d3e] accent-[#1b4d3e] rounded"
                            />
                            <span>Guardar este método para renovaciones automáticas</span>
                          </label>
                        </>
                      )}

                      {paymentMethod === 'yape' && (
                        <div className="space-y-3">
                          <div className="bg-white p-3.5 rounded-lg border border-purple-200 flex items-center gap-4">
                            <div className="w-20 h-20 bg-purple-50 rounded-md border border-purple-200 flex flex-col items-center justify-center p-1 text-purple-900">
                              <IoQrCodeOutline className="w-12 h-12 text-purple-700" />
                              <span className="text-[9px] font-bold">QR OFICIAL</span>
                            </div>
                            <div className="text-xs space-y-1">
                              <p className="font-bold text-purple-950">Yape / Plin al número:</p>
                              <p className="text-sm font-extrabold text-purple-800 tracking-wider">+51 987 654 321</p>
                              <p className="text-[11px] text-slate-600">Titular: Lidini Pagos S.A.C.</p>
                              <p className="text-[11px] text-emerald-800 font-bold">
                                Monto referencial en soles: S/ {(checkoutPlan.totalPrice * 3.75).toFixed(2)}
                              </p>
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Código o número de operación de Yape / Plin
                            </label>
                            <input
                              type="text"
                              placeholder="Ej. 849201"
                              value={operationCode}
                              onChange={(e) => setOperationCode(e.target.value)}
                              required
                              className="w-full px-3 py-2 text-xs bg-white rounded-md border border-slate-300 focus:border-[#1b4d3e] focus:ring-1 focus:ring-[#1b4d3e] outline-none text-slate-900 font-mono"
                            />
                            <p className="text-[10px] text-slate-500 mt-1">
                              Ingresa los 6 u 8 dígitos que aparecen en el comprobante de tu aplicación móvil.
                            </p>
                          </div>
                        </div>
                      )}

                      {paymentMethod === 'mercadopago' && (
                        <div className="space-y-3">
                          <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg text-xs text-sky-900">
                            <p className="font-bold mb-1">Pasarela Mercado Pago</p>
                            <p className="text-[11px] text-sky-800 leading-relaxed">
                              Al confirmar, se procesará el pago con dinero en cuenta de Mercado Pago o tarjetas locales en cuotas.
                            </p>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Correo electrónico asociado a Mercado Pago
                            </label>
                            <input
                              type="email"
                              placeholder="tu-email@gmail.com"
                              value={payerEmail}
                              onChange={(e) => setPayerEmail(e.target.value)}
                              required
                              className="w-full px-3 py-2 text-xs bg-white rounded-md border border-slate-300 focus:border-[#1b4d3e] focus:ring-1 focus:ring-[#1b4d3e] outline-none text-slate-900"
                            />
                          </div>
                        </div>
                      )}

                      {paymentMethod === 'paypal' && (
                        <div className="space-y-3">
                          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                            <p className="font-bold mb-1">Checkout Internacional PayPal (USD)</p>
                            <p className="text-[11px] text-amber-800 leading-relaxed">
                              Pago seguro en dólares estadounidenses con protección al comprador de PayPal.
                            </p>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Correo electrónico de PayPal
                            </label>
                            <input
                              type="email"
                              placeholder="tu-cuenta@paypal.com"
                              value={payerEmail}
                              onChange={(e) => setPayerEmail(e.target.value)}
                              required
                              className="w-full px-3 py-2 text-xs bg-white rounded-md border border-slate-300 focus:border-[#1b4d3e] focus:ring-1 focus:ring-[#1b4d3e] outline-none text-slate-900"
                            />
                          </div>
                        </div>
                      )}

                      <div className="flex items-center gap-2 pt-2 text-[10px] text-slate-500">
                        <IoShieldCheckmarkOutline className="w-4 h-4 text-emerald-700 flex-shrink-0" />
                        <span>Transacción protegida con cifrado bancario SSL de 256 bits y PCI-DSS.</span>
                      </div>

                      <button
                        type="submit"
                        disabled={isProcessingPayment}
                        className="w-full py-3 bg-[#1b4d3e] hover:bg-[#153e32] text-white font-extrabold text-sm rounded-lg transition-colors cursor-pointer shadow-md flex items-center justify-center gap-2 mt-2 disabled:opacity-60"
                      >
                        {isProcessingPayment ? (
                          <>
                            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                            <span>Procesando pago seguro...</span>
                          </>
                        ) : (
                          <>
                            <IoLockClosedOutline className="w-4 h-4" />
                            <span>Pagar {checkoutPlan.totalPrice.toFixed(2)} USD y Activar Plan</span>
                          </>
                        )}
                      </button>
                    </form>
                  </div>

                  {/* Right Column: Order Summary */}
                  <div className="lg:col-span-5">
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4.5 space-y-4">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                        Resumen del pedido
                      </h4>

                      <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className={`px-2 py-0.5 text-[10px] font-extrabold rounded ${checkoutPlan.badgeBg} ${checkoutPlan.badgeText}`}>
                            {checkoutPlan.name}
                          </span>
                          <span className="text-xs font-bold text-slate-800 uppercase">
                            Facturación {checkoutPlan.billingCycle}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600">
                          {checkoutPlan.maxProducts}
                        </p>
                      </div>

                      <div className="space-y-2 text-xs border-t border-slate-200 pt-3">
                        <div className="flex justify-between text-slate-600">
                          <span>Precio regular ({checkoutPlan.billingCycle}):</span>
                          <span>{checkoutPlan.originalPrice.toFixed(2)} USD</span>
                        </div>
                        {checkoutPlan.discountPercent > 0 && (
                          <div className="flex justify-between text-emerald-700 font-semibold">
                            <span>Descuento aplicado ({checkoutPlan.discountPercent}%):</span>
                            <span>-{(checkoutPlan.originalPrice - checkoutPlan.totalPrice).toFixed(2)} USD</span>
                          </div>
                        )}
                        <div className="flex justify-between text-slate-600">
                          <span>Tarifa mensual equivalente:</span>
                          <span className="font-medium">{checkoutPlan.monthlyRate.toFixed(2)} USD / mes</span>
                        </div>
                        <div className="flex justify-between items-baseline pt-2 border-t border-slate-200 text-slate-900 font-extrabold">
                          <span className="text-sm">Total a pagar hoy:</span>
                          <span className="text-2xl text-[#1b4d3e]">
                            {checkoutPlan.totalPrice.toFixed(2)} USD
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-500 text-right">
                          (Aprox. S/ {(checkoutPlan.totalPrice * 3.75).toFixed(2)} PEN)
                        </p>
                      </div>

                      <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-lg space-y-1.5 text-[11px] text-emerald-900">
                        <div className="font-bold flex items-center gap-1.5">
                          <IoCheckmarkOutline className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Beneficios inmediatos:</span>
                        </div>
                        <p className="text-slate-600 pl-5">✓ Pedidos ilimitados por WhatsApp</p>
                        <p className="text-slate-600 pl-5">✓ Catálogo online 24/7 sin comisiones</p>
                        <p className="text-slate-600 pl-5">✓ Activación automática instantánea</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* VIEW 3: PAYMENT CONFIRMED / SUCCESS SCREEN */
              <div className="p-8 text-center max-w-md mx-auto space-y-4 py-12">
                <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-inner">
                  <IoCheckmarkCircle className="w-10 h-10" />
                </div>

                <div>
                  <h3 className="text-xl font-black text-slate-900">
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
                    <span className="text-slate-500">Importe pagado:</span>
                    <span className="font-black text-[#1b4d3e]">{checkoutPlan?.totalPrice.toFixed(2)} USD</span>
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
                className="w-full p-3 text-xs bg-white rounded-md border border-slate-300 focus:border-[#1b4d3e] focus:ring-1 focus:ring-[#1b4d3e] outline-none resize-y text-slate-900"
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
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-[#8ea89d] hover:bg-[#1b4d3e] rounded transition-colors cursor-pointer flex items-center gap-1.5"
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
                <h3 className="text-xl font-bold text-slate-900">
                  Novedades
                </h3>
                <IoHelpCircleOutline className="w-4 h-4 text-slate-400" />
              </div>
              <button
                onClick={() => setShowNewsModal(false)}
                className="w-8 h-8 rounded-md border border-slate-300 text-slate-600 hover:text-slate-900 flex items-center justify-center cursor-pointer transition-colors"
                title="Cerrar novedades"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            {/* Announcements List */}
            <div className="overflow-y-auto flex-1 p-6 space-y-6 text-xs text-slate-700 divide-y divide-slate-100">
              {novedadesList.map((item, idx) => (
                <div key={idx} className={idx > 0 ? 'pt-5 space-y-2' : 'space-y-2'}>
                  <div className="flex items-center gap-2">
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded tracking-wide ${item.badgeColor}`}>
                      {item.badge}
                    </span>
                    <span className="text-[11px] text-slate-400 font-medium">
                      {item.date}
                    </span>
                  </div>
                  <h4 className="font-bold text-slate-900 text-xs sm:text-sm leading-snug">
                    {item.title}
                  </h4>
                  <p className="text-slate-600 text-xs leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              ))}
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
                    className="px-3 py-1.5 bg-[#edf2f7] hover:bg-slate-200 text-slate-800 rounded-md font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <span>{selectedOrder.status}</span>
                    <IoChevronDownOutline className={`w-3.5 h-3.5 text-slate-500 transition-transform ${showModalStatusDropdown ? 'rotate-180' : ''}`} />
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
                {showModalTooltip && (
                  <div className="mt-1.5 p-2 bg-[#1e293b] text-white text-[11px] rounded-md shadow-md animate-fade-in leading-relaxed">
                    {STATUS_DESCRIPTIONS[selectedOrder.status]}
                  </div>
                )}

                {/* Status Dropdown Menu matching image_9c77b467.png */}
                {showModalStatusDropdown && (
                  <div className="absolute left-0 top-full mt-1 w-40 bg-white border border-slate-200 rounded-lg shadow-xl py-1 z-30 text-xs animate-scale-in">
                    {ALL_STATUS_OPTIONS
                      .filter((s) => s !== selectedOrder.status)
                      .map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => handleUpdateOrderStatus(selectedOrder.id, opt)}
                          className="w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-100 cursor-pointer text-xs"
                        >
                          {opt}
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
            <div className="py-3 border-t border-slate-100 text-xs font-semibold text-slate-900 mb-4">
              Total: S/ {selectedOrder.amount.toFixed(2)} {selectedOrder.currency}
            </div>

            {/* Download Buttons matching screenshots */}
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  alert(`Descargando comprobante PDF para el pedido ${selectedOrder.id}...`);
                }}
                className="w-full py-2.5 bg-[#457364] hover:bg-[#386053] text-white font-bold rounded-md text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
              >
                <IoDownloadOutline className="w-4 h-4" />
                <span>Descargar PDF</span>
              </button>

              {/* Descargar Comanda dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowComandaDropdown(!showComandaDropdown)}
                  className="w-full py-2.5 border border-[#1b4d3e] text-[#1b4d3e] hover:bg-emerald-50/40 font-semibold rounded-md text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <IoDownloadOutline className="w-4 h-4" />
                  <span>Descargar Comanda</span>
                  <IoChevronDownOutline className={`w-3.5 h-3.5 transition-transform ${showComandaDropdown ? 'rotate-180' : ''}`} />
                </button>

                {showComandaDropdown && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-30 animate-fade-in text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setShowComandaDropdown(false);
                        alert(`Imprimiendo Comanda formato 80mm (ticket) para pedido ${selectedOrder.id}...`);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-slate-100 text-slate-800 flex items-center gap-2 cursor-pointer"
                    >
                      <IoPrintOutline className="w-3.5 h-3.5 text-slate-500" />
                      <span>Comanda 80mm (ticket)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowComandaDropdown(false);
                        alert(`Imprimiendo Comanda formato A4 para pedido ${selectedOrder.id}...`);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-slate-100 text-slate-800 flex items-center gap-2 cursor-pointer"
                    >
                      <IoDocumentTextOutline className="w-3.5 h-3.5 text-slate-500" />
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
                  if (confirm(`¿Estás seguro de eliminar el pedido ${selectedOrder.id}?`)) {
                    handleDeleteOrder(selectedOrder.id);
                  }
                }}
                className="text-xs text-[#1b4d3e] hover:underline font-semibold cursor-pointer"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtab Header row */}
      <div className="flex items-center justify-between border-b border-slate-200 mb-6">
        <div className="flex space-x-6 sm:space-x-8">
          <button
            onClick={() => setSubTab('general')}
            className={`py-2.5 text-sm sm:text-base font-bold transition-all relative cursor-pointer whitespace-nowrap ${
              subTab === 'general'
                ? 'text-[#164e43]'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            General
            {subTab === 'general' && (
              <span className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-[#164e43] rounded-full" />
            )}
          </button>

          <button
            onClick={() => setSubTab('pedidos')}
            className={`py-2.5 text-sm sm:text-base font-bold transition-all relative cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              subTab === 'pedidos'
                ? 'text-[#164e43]'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Pedidos</span>
            {pendingCount > 0 && (
              <span className="w-2 h-2 rounded-full bg-orange-500 inline-block" />
            )}
            {subTab === 'pedidos' && (
              <span className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-[#164e43] rounded-full" />
            )}
          </button>
        </div>

        {/* Novedades notification pill */}
        <button
          type="button"
          onClick={() => setShowNewsModal(true)}
          className="flex items-center gap-1.5 text-sm sm:text-base font-bold text-slate-700 cursor-pointer hover:text-slate-900 transition-colors"
        >
          <span>Novedades</span>
          <div className="relative">
            <IoNotificationsOutline className="w-4.5 h-4.5 text-emerald-800" />
            <span className="absolute -top-1.5 -right-2 bg-red-500 text-white text-[9px] font-bold px-1 rounded-full">
              37
            </span>
          </div>
        </button>
      </div>

      {/* =========================================
          SUBTAB 1: GENERAL
          ========================================= */}
      {subTab === 'general' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column (Stats & Completion) */}
          <div className="lg:col-span-7 space-y-6">
            {/* Card: Reporte (matching image_95b55e11.png) */}
            <div className="bg-[#f0fdf4]/50 border border-emerald-100 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-slate-900">Reporte</h3>
                <select
                  value={reportPeriod}
                  onChange={(e) => setReportPeriod(e.target.value)}
                  className="text-xs bg-white border border-slate-200 rounded px-2.5 py-1 text-slate-700 outline-none cursor-pointer"
                >
                  <option value="Ayer">Ayer</option>
                  <option value="Hoy">Hoy</option>
                  <option value="Últimos 7 días">Últimos 7 días</option>
                  <option value="Últimos 30 días">Últimos 30 días</option>
                </select>
              </div>

              <div className="space-y-3.5 text-xs text-slate-700">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
                  <span className="flex items-center gap-1 text-slate-600">
                    Visitas <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
                  </span>
                  <div className="text-right">
                    <span className="font-bold text-sm text-slate-900">
                      {reportPeriod === 'Ayer' ? '0' : '2'}
                    </span>
                    <span className="block text-[10px] text-slate-400">0%</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
                  <span className="flex items-center gap-1 text-slate-600">
                    Cantidad de ventas <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
                  </span>
                  <div className="text-right">
                    <span className="font-bold text-sm text-slate-900">
                      {reportPeriod === 'Ayer' ? '0' : '1'}
                    </span>
                    <span className="block text-[10px] text-slate-400">
                      {reportPeriod === 'Ayer' ? '0%' : '100%'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
                  <span className="flex items-center gap-1 text-slate-600">
                    Ticket promedio <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
                  </span>
                  <div className="text-right">
                    <span className="font-bold text-sm text-slate-900">
                      {reportPeriod === 'Ayer' ? 'S/ 0.00' : 'S/ 444.00'}
                    </span>
                    <span className="block text-[10px] text-slate-400">0%</span>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1 text-slate-600">
                    Ventas/visitas <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
                  </span>
                  <div className="text-right">
                    <span className="font-bold text-sm text-slate-900">
                      {reportPeriod === 'Ayer' ? '0%' : '50%'}
                    </span>
                    <span className="block text-[10px] text-slate-400">
                      {reportPeriod === 'Ayer' ? '0%' : '+50%'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Card: Productos más vendidos (matching image_95b55e11.png) */}
            <div className="bg-[#f0fdf4]/50 border border-emerald-100 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-slate-900">Productos más vendidos</h3>
                <select
                  value={reportPeriod}
                  onChange={(e) => setReportPeriod(e.target.value)}
                  className="text-xs bg-white border border-slate-200 rounded px-2.5 py-1 text-slate-700 outline-none cursor-pointer"
                >
                  <option value="Ayer">Ayer</option>
                  <option value="Hoy">Hoy</option>
                  <option value="Últimos 7 días">Últimos 7 días</option>
                </select>
              </div>
              {reportPeriod === 'Ayer' ? (
                <div className="py-2 text-xs text-slate-500">
                  No se registraron ventas en este período.
                </div>
              ) : (
                <div className="flex items-center justify-between py-2 text-xs border-b border-slate-100">
                  <span className="font-semibold text-slate-800">demon</span>
                  <span className="font-bold text-slate-900">1 venta (S/ 444.00)</span>
                </div>
              )}
            </div>

            {/* Card: Completa tu cuenta Lidini */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs">
              <h3 className="text-base font-bold text-slate-900 mb-3">
                Completa tu cuenta Lidini
              </h3>

              {/* Progress Bar */}
              <div className="mb-4">
                <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden border border-slate-200">
                  <div
                    className="bg-[#1b4d3e] h-full rounded-full transition-all duration-500"
                    style={{ width: reportPeriod === 'Ayer' ? '33%' : '66%' }}
                  />
                </div>
                <div className="text-[11px] font-semibold text-slate-600 mt-1.5">
                  Un {reportPeriod === 'Ayer' ? '33%' : '66%'} Completa
                </div>
              </div>

              {/* Steps Checklist */}
              <div className="divide-y divide-slate-100">
                {/* Step 1 */}
                <div 
                  onClick={() => onNavigateToTab('configuracion', 'informacion-general')}
                  className="py-3 flex items-start gap-3 hover:bg-slate-50 rounded-lg p-2 transition-colors cursor-pointer"
                >
                  <div className="w-6 h-6 rounded-full bg-[#1b4d3e] text-white flex items-center justify-center shrink-0 mt-0.5">
                    <IoCheckmarkOutline className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                  <div className="flex-1">
                    <div className="text-xs font-bold text-slate-800">
                      Completa la información de tu negocio
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Nombre, rubro, una descripción y el número de WhatsApp de tu negocio.
                    </div>
                  </div>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400 mt-1" />
                </div>

                {/* Step 2 */}
                <div 
                  onClick={() => onNavigateToTab('configuracion', 'personalizacion')}
                  className="py-3 flex items-start gap-3 hover:bg-slate-50 rounded-lg p-2 transition-colors cursor-pointer"
                >
                  <div className="w-6 h-6 rounded-full bg-[#1b4d3e] text-white flex items-center justify-center shrink-0 mt-0.5">
                    <IoCheckmarkOutline className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                  <div className="flex-1">
                    <div className="text-xs font-bold text-slate-800">
                      Personaliza tu catálogo
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Sube tu logo, una imagen de cabecera y elige el color y diseño para tu cuenta.
                    </div>
                  </div>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400 mt-1" />
                </div>

                {/* Step 3 */}
                <div 
                  onClick={() => onNavigateToTab('productos')}
                  className="py-3 flex items-start gap-3 hover:bg-slate-50 rounded-lg p-2 transition-colors cursor-pointer"
                >
                  <div className="w-6 h-6 rounded-full bg-slate-100 border border-slate-300 text-slate-600 flex items-center justify-center shrink-0 mt-0.5">
                    <IoCubeOutline className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex-1">
                    <div className="text-xs font-bold text-slate-800">
                      Carga tus productos
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Créalos con todas sus variantes y asígnales una categoría.
                    </div>
                  </div>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400 mt-1" />
                </div>

                {/* Step 4 */}
                <div className="py-3 flex items-start gap-3 p-2">
                  <div className="w-6 h-6 rounded-full bg-slate-100 border border-slate-300 text-slate-600 flex items-center justify-center shrink-0 mt-0.5">
                    <IoShareSocialOutline className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex-1">
                    <div className="text-xs font-bold text-slate-800">
                      Promociona tu sitio
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Compartir el link de tu sitio en tus redes sociales te ayudará a recibir más pedidos y potenciar tu canal de ventas.
                    </div>
                    <div className="mt-2 flex items-center justify-between p-2 bg-[#edf2f7] rounded border border-slate-200">
                      <span className="text-xs font-semibold text-slate-800 truncate">
                        {storeUrl}
                      </span>
                      <button
                        onClick={handleCopyLink}
                        className="text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                        title="Copiar link"
                      >
                        {copiedLink ? <IoCheckmarkOutline className="w-4 h-4 text-emerald-600" /> : <IoCopyOutline className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column (Plan, Feedback, News, Support) */}
          <div className="lg:col-span-5 space-y-6">
            {/* Card: Tu plan */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700">Tu plan:</span>
                  <span className={`px-2 py-0.5 text-[11px] font-extrabold rounded ${
                    currentPlan === 'PLAN INICIAL'
                      ? 'bg-emerald-100 text-emerald-800'
                      : currentPlan === 'PLAN COMERCIAL'
                      ? 'bg-rose-100 text-rose-800'
                      : currentPlan === 'PLAN PREMIUM'
                      ? 'bg-purple-100 text-purple-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}>
                    {currentPlan}
                  </span>
                </div>
                <button
                  onClick={() => {
                    setCheckoutPlan(null);
                    setPaymentSuccess(false);
                    setShowPlanModal(true);
                  }}
                  className="px-3.5 py-1.5 bg-[#1b4d3e] hover:bg-[#164034] text-white text-xs font-bold rounded transition-colors cursor-pointer"
                >
                  Mejorar
                </button>
              </div>

              <div className="text-xs text-slate-700 mb-3">
                Cantidad máxima de productos: <strong className="font-bold">{planMaxProducts}</strong>
              </div>

              <div className="pt-2 border-t border-slate-100">
                {!planIsActive ? (
                  <>
                    <button 
                      onClick={() => {
                        setCheckoutPlan(null);
                        setPaymentSuccess(false);
                        setShowPlanModal(true);
                      }}
                      className="px-2.5 py-1 text-[11px] text-slate-600 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded transition-colors cursor-pointer mb-2"
                    >
                      Reactivar plan
                    </button>
                    <p className="text-[11px] text-slate-500">
                      ¡Tu plan fue cancelado! Tu plan actual vence el {planExpiryDate}
                    </p>
                  </>
                ) : (
                  <>
                    <button 
                      onClick={() => setPlanIsActive(false)}
                      className="px-2.5 py-1 text-[11px] text-slate-600 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded transition-colors cursor-pointer mb-2"
                    >
                      Dar de baja
                    </button>
                    <p className="text-[11px] text-emerald-700 font-medium">
                      Plan activo con renovación automática. Próximo cobro: {planExpiryDate}
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* Card: Feedback */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-sm font-bold text-slate-900">Feedback</h4>
                <button
                  onClick={() => setShowFeedbackModal(true)}
                  className="px-3 py-1.5 bg-[#1b4d3e] hover:bg-[#164034] text-white text-xs font-bold rounded transition-colors cursor-pointer"
                >
                  Comentar
                </button>
              </div>
              <p className="text-xs text-slate-600">
                Comparte tus ideas para mejorar nuestra plataforma
              </p>
            </div>

            {/* Promo Card: Conoce la nueva sección de reportes */}
            <div 
              onClick={() => onNavigateToTab('reportes')}
              className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs hover:border-emerald-300 transition-all cursor-pointer group"
            >
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">
                  NUEVO
                </span>
                <span className="text-xs font-bold text-slate-900">
                  Conocé la nueva sección de Reportes
                </span>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed mb-3">
                Consultá las estadísticas de tu tienda en el tiempo que quieras con filtros de fecha y desglose de pedidos.
              </p>
              <div className="flex items-center justify-between text-xs font-bold text-[#1b4d3e] group-hover:underline">
                <span>Ver estadísticas</span>
                <IoArrowForwardOutline className="w-3.5 h-3.5" />
              </div>
            </div>

            {/* Promo Card: Habilita métodos de pago */}
            <div 
              onClick={() => onNavigateToTab('configuracion', 'metodos-pago')}
              className="bg-gradient-to-r from-rose-500 to-rose-600 rounded-xl p-5 text-white shadow-xs cursor-pointer hover:opacity-95 transition-opacity"
            >
              <div className="inline-block bg-white/20 text-white text-[10px] font-bold px-2 py-0.5 rounded-full mb-2">
                ¡Nueva herramienta!
              </div>
              <h4 className="text-base font-extrabold leading-tight mb-2">
                Habilita métodos de pago en tu tienda
              </h4>
              <p className="text-xs text-white/90 mb-3">
                Acepta pagos con Mercado Pago, transferencias bancarias y efectivo contra entrega.
              </p>
              <div className="flex items-center gap-2 text-xs font-bold underline">
                <span>Configurar métodos</span>
                <IoChevronForwardOutline className="w-4 h-4" />
              </div>
            </div>

            {/* Card: Comunidad Lidini */}
            <div className="bg-[#f0f4f8] rounded-xl p-5 border border-slate-200/80">
              <h4 className="text-xs font-bold text-slate-900 mb-3">
                Comunidad Lidini
              </h4>
              <div className="space-y-2.5 text-xs text-slate-700">
                <a
                  href="#telegram"
                  onClick={(e) => e.preventDefault()}
                  className="flex items-center gap-2 hover:text-slate-900 transition-colors"
                >
                  <IoChatbubbleOutline className="w-4 h-4 text-blue-500" />
                  <span>Conoce todas las novedades en Telegram</span>
                </a>
                <a
                  href="#blog"
                  onClick={(e) => e.preventDefault()}
                  className="flex items-center gap-2 hover:text-slate-900 transition-colors"
                >
                  <IoSendOutline className="w-4 h-4 text-emerald-600" />
                  <span>Consejos para vender online en nuestro blog</span>
                </a>
              </div>
            </div>

            {/* Card: ¿Necesitas ayuda? */}
            <div className="bg-[#f0f4f8] rounded-xl p-5 border border-slate-200/80">
              <h4 className="text-xs font-bold text-slate-900 mb-3">
                ¿Necesitas ayuda?
              </h4>
              <a
                href="#tutoriales"
                onClick={(e) => e.preventDefault()}
                className="flex items-center gap-2 text-xs text-slate-700 hover:text-slate-900 transition-colors"
              >
                <span className="w-5 h-4 bg-red-600 rounded flex items-center justify-center text-white text-[9px] font-bold">
                  ▶
                </span>
                <span>Mira los Videotutoriales</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* =========================================
          SUBTAB 2: PEDIDOS (matching image_d7e9919f.png on mobile and 09c5fc93 on desktop)
          ========================================= */}
      {subTab === 'pedidos' && (
        <div className="space-y-6">
          {/* Mobile Controls (matching image_d7e9919f.png) */}
          <div className="md:hidden space-y-3">
            {/* Centered filter */}
            <div className="flex justify-center">
              <div className="relative inline-block">
                <select
                  value={orderFilterStatus}
                  onChange={(e) => setOrderFilterStatus(e.target.value)}
                  className="bg-transparent text-xs font-bold text-slate-800 outline-none cursor-pointer pr-5 appearance-none text-center"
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
                  className="text-xs bg-transparent text-slate-800 outline-none w-full"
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

          {/* Desktop Controls Bar (matching desktop view) */}
          <div className="hidden md:flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              {/* Status Select matching image_6a665e72.png and 60ea9dd1.png */}
              <div className="relative">
                <select
                  value={orderFilterStatus}
                  onChange={(e) => setOrderFilterStatus(e.target.value)}
                  className="px-3.5 py-2 bg-white border border-slate-300 rounded-md text-xs font-semibold text-slate-800 outline-none cursor-pointer pr-8 appearance-none shadow-2xs hover:border-slate-400"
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

              {/* Search by ID */}
              <div className="flex items-center bg-white border border-slate-300 rounded-md px-3 py-1.5 focus-within:border-slate-500 shadow-2xs">
                <IoSearchOutline className="w-3.5 h-3.5 text-slate-400 mr-2" />
                <input
                  type="text"
                  placeholder="Buscar por ID de pedido"
                  value={orderSearchId}
                  onChange={(e) => setOrderSearchId(e.target.value)}
                  className="text-xs bg-transparent text-slate-800 outline-none w-44"
                />
              </div>

              <button
                type="button"
                className="px-4 py-2 bg-[#1b4d3e] text-white text-xs font-bold rounded-md hover:bg-[#164034] transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs"
              >
                <IoSearchOutline className="w-3.5 h-3.5" />
                <span>Buscar</span>
              </button>
            </div>

            {/* Download CSV button matching image_cae9de89.png */}
            <button
              type="button"
              onClick={handleExportCSV}
              className="flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white text-slate-700 hover:text-slate-900 rounded-md text-xs font-semibold cursor-pointer transition-colors shadow-2xs"
            >
              <IoDownloadOutline className="w-4 h-4 text-slate-600" />
              <span>Descargar CSV</span>
            </button>
          </div>

          {/* Orders Table or Mobile Cards */}
          {filteredOrders.length > 0 ? (
            <div className="space-y-4">
              {/* Mobile Card representation (matching image_d7e9919f.png) */}
              <div className="md:hidden space-y-4">
                {filteredOrders.map((order) => (
                  <div key={order.id} className="py-3 border-b border-slate-100 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={selectedOrderIds.includes(order.id)}
                          onChange={() => handleToggleSelectOrder(order.id)}
                          className="rounded text-[#1b4d3e] focus:ring-[#1b4d3e] cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => setSelectedOrder(order)}
                          className="font-bold text-xs text-slate-900 hover:text-[#1b4d3e] cursor-pointer"
                        >
                          {order.id}
                        </button>
                      </div>
                      <span className="text-[11px] text-slate-600 font-medium">
                        {order.dateStr}
                      </span>
                    </div>

                    <div className="text-xs font-semibold text-slate-900 pl-7">
                      S/ {order.amount.toFixed(2)} {order.currency}
                    </div>

                    <div className="pl-7">
                      <div className="relative inline-block">
                        <button
                          type="button"
                          onClick={() =>
                            setActiveTableStatusOrderId(
                              activeTableStatusOrderId === order.id ? null : order.id
                            )
                          }
                          className="px-3 py-1 bg-[#edf2f7] hover:bg-slate-200 text-slate-800 rounded-md font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <span>{order.status}</span>
                          <IoChevronDownOutline className={`w-3.5 h-3.5 text-slate-500 transition-transform ${activeTableStatusOrderId === order.id ? 'rotate-180' : ''}`} />
                        </button>

                        {activeTableStatusOrderId === order.id && (
                          <div className="absolute left-0 top-full mt-1 w-36 bg-white border border-slate-200 rounded-lg shadow-xl py-1 z-30 text-xs animate-scale-in">
                            {ALL_STATUS_OPTIONS
                              .filter((s) => s !== order.status)
                              .map((opt) => (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => handleUpdateOrderStatus(order.id, opt)}
                                  className="w-full px-3 py-1.5 text-left text-slate-700 hover:bg-slate-100 cursor-pointer text-xs"
                                >
                                  {opt}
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
              <div className="hidden md:block bg-white border border-slate-200 rounded-lg overflow-visible shadow-2xs">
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
                      <tr key={order.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-4 px-4">
                          <input
                            type="checkbox"
                            checked={selectedOrderIds.includes(order.id)}
                            onChange={() => handleToggleSelectOrder(order.id)}
                            className="rounded text-[#1b4d3e] focus:ring-[#1b4d3e] cursor-pointer"
                          />
                        </td>
                        <td className="py-4 px-4 font-bold text-slate-900">
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(order)}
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
                        <td className="py-4 px-4">
                          {order.status === 'Pendiente' ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleAcceptOrder(order.id)}
                                className="px-3.5 py-1.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-md text-xs transition-colors cursor-pointer shadow-2xs"
                              >
                                Aceptar
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRejectOrder(order.id)}
                                className="px-3.5 py-1.5 border border-[#1b4d3e] text-[#1b4d3e] hover:bg-emerald-50 rounded-md text-xs font-semibold transition-colors cursor-pointer"
                              >
                                Rechazar
                              </button>
                            </div>
                          ) : (
                            <div className="relative inline-block">
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveTableStatusOrderId(
                                    activeTableStatusOrderId === order.id ? null : order.id
                                  )
                                }
                                onMouseEnter={() => setShowTableTooltipOrderId(order.id)}
                                onMouseLeave={() => setShowTableTooltipOrderId(null)}
                                className="px-3 py-1.5 bg-[#edf2f7] hover:bg-slate-200 text-slate-800 rounded-md font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                              >
                                <span>{order.status}</span>
                                <IoChevronDownOutline className={`w-3.5 h-3.5 text-slate-500 transition-transform ${activeTableStatusOrderId === order.id ? 'rotate-180' : ''}`} />
                              </button>

                              {/* Tooltip bubble matching screenshot 60ea9dd1 */}
                              {(showTableTooltipOrderId === order.id || activeTableStatusOrderId === order.id) && (
                                <div className="absolute right-full top-0 mr-2 bg-[#1e293b] text-white text-[11px] p-2.5 rounded-md shadow-xl w-52 z-40 whitespace-normal leading-relaxed border border-slate-700 pointer-events-none animate-fade-in">
                                  {STATUS_DESCRIPTIONS[order.status]}
                                </div>
                              )}

                              {/* Dropdown Options matching screenshot 60ea9dd1 */}
                              {activeTableStatusOrderId === order.id && (
                                <div className="absolute left-0 top-full mt-1 w-36 bg-white border border-slate-200 rounded-lg shadow-xl py-1 z-30 text-xs animate-scale-in">
                                  {ALL_STATUS_OPTIONS
                                    .filter((s) => s !== order.status)
                                    .map((opt) => (
                                      <button
                                        key={opt}
                                        type="button"
                                        onClick={() => handleUpdateOrderStatus(order.id, opt)}
                                        className="w-full px-3 py-1.5 text-left text-slate-700 hover:bg-slate-100 cursor-pointer text-xs"
                                      >
                                        {opt}
                                      </button>
                                    ))}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-4 px-4 text-center relative">
                          <button
                            type="button"
                            onClick={() =>
                              setActiveMenuOrderId(
                                activeMenuOrderId === order.id ? null : order.id
                              )
                            }
                            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-md hover:bg-slate-100 cursor-pointer"
                          >
                            <IoEllipsisHorizontal className="w-4 h-4" />
                          </button>

                          {activeMenuOrderId === order.id && (
                            <div className="absolute right-4 top-10 w-36 bg-white border border-slate-200 rounded-lg shadow-xl py-1 z-30 text-left text-xs animate-scale-in">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedOrder(order);
                                  setActiveMenuOrderId(null);
                                }}
                                className="w-full px-3 py-2 text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer font-medium"
                              >
                                <IoEyeOutline className="w-3.5 h-3.5 text-slate-500" />
                                <span>Ver detalles</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (confirm(`¿Eliminar el pedido ${order.id}?`)) {
                                    handleDeleteOrder(order.id);
                                  }
                                }}
                                className="w-full px-3 py-2 text-rose-600 hover:bg-rose-50 flex items-center gap-2 cursor-pointer font-medium"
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
                  className="w-8 h-8 rounded bg-slate-300 text-slate-500 flex items-center justify-center text-xs opacity-60 cursor-not-allowed"
                >
                  &lt;
                </button>
                <span className="text-xs text-slate-700 px-2 font-medium">
                  Pagina 1 de 1
                </span>
                <button
                  type="button"
                  disabled
                  className="w-8 h-8 rounded bg-slate-300 text-slate-500 flex items-center justify-center text-xs opacity-60 cursor-not-allowed"
                >
                  &gt;
                </button>
              </div>
            </div>
          ) : (
            /* Empty Orders Box (matching screenshot 8/9) */
            <div className="max-w-2xl mx-auto my-12 bg-[#eff7f3] border border-[#d6ebe0] rounded-xl p-8 flex flex-col md:flex-row items-center gap-6">
              {/* Illustrated Browser box */}
              <div className="w-28 h-20 bg-white border-2 border-slate-700 rounded-md p-1 shadow-sm shrink-0 flex flex-col">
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
                    className="px-6 py-2 bg-[#1b4d3e] text-white text-xs font-bold rounded-md hover:bg-[#164034] transition-colors cursor-pointer"
                  >
                    Ver pedidos
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

    </div>
  );
};

