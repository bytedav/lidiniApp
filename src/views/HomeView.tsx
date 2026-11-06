import React, { useState } from 'react';
import { 
  InicioSubTab, 
  StoreSettings,
  BalanceTransaction
} from '../types';
import { SubTabsNav } from '../components/SubTabsNav';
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
  IoCheckmarkCircle,
  IoWalletOutline,
  IoCloudUploadOutline,
  IoBusinessOutline,
  IoImageOutline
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
  paymentMethod?: string;
  deliveryMethod?: string;
  shippingAddress?: string;
  notes?: string;
  additionalFieldValues?: Record<string, string>;
}

interface HomeViewProps {
  settings: StoreSettings;
  onNavigateToTab: (tab: any, subtab?: string) => void;
  userBalance?: number;
  onAddTransaction?: (tx: BalanceTransaction) => void;
  onDeductBalance?: (amount: number) => void;
  onOpenBalanceModal?: () => void;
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
  userBalance = 29.60,
  onAddTransaction,
  onDeductBalance,
  onOpenBalanceModal,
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
  const [planBillingCycle, setPlanBillingCycle] = useState<'mensual' | 'trimestral' | 'anual'>('trimestral');
  const [selectedMobilePlan, setSelectedMobilePlan] = useState<'inicial' | 'comercial' | 'premium'>('inicial');
  const [showMobileFeatures, setShowMobileFeatures] = useState(false);

  // Checkout & Payment State (Yape / Transferencia / Saldo with Voucher)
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

  const [paymentMethod, setPaymentMethod] = useState<'yape' | 'transferencia' | 'saldo'>('yape');
  const [operationCode, setOperationCode] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [receiptError, setReceiptError] = useState('');
  const [copiedBankField, setCopiedBankField] = useState<string | null>(null);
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
        monthlyRate = 4.00;
        totalPrice = 12.00;
        originalPrice = 15.00;
        discountPercent = 20;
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
    setOperationCode('');
    setReceiptFile(null);
    setReceiptPreview(null);
    setReceiptError('');
    setPaymentMethod('yape');
  };

  const handleReceiptFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setReceiptFile(file);
      setReceiptError('');
      const reader = new FileReader();
      reader.onload = () => {
        setReceiptPreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemoveReceipt = () => {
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

    const totalPEN = checkoutPlan.totalPrice * 3.75;

    // Direct balance payment flow
    if (paymentMethod === 'saldo') {
      if (userBalance < totalPEN) {
        setReceiptError(`Saldo insuficiente. Tu saldo es S/ ${userBalance.toFixed(2)} y el plan cuesta S/ ${totalPEN.toFixed(2)}.`);
        return;
      }
      setIsProcessingPayment(true);
      setTimeout(() => {
        setIsProcessingPayment(false);
        setPaymentSuccess(true);
        const randomCode = 'SALDO-' + Math.floor(100000 + Math.random() * 900000);
        setPaymentTxnId(randomCode);

        if (onDeductBalance) {
          onDeductBalance(totalPEN);
        }
        if (onAddTransaction) {
          onAddTransaction({
            id: 'TX-' + Date.now(),
            date: 'Hoy, ' + new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }),
            type: 'pago_plan',
            title: `Pago ${checkoutPlan.name} (Saldo)`,
            amount: -totalPEN,
            status: 'completado',
            planName: checkoutPlan.name
          });
        }
      }, 700);
      return;
    }

    // Manual payment validation (Yape or Transferencia)
    if (!receiptPreview && !operationCode.trim()) {
      setReceiptError('Por favor ingresa el número de operación o sube el comprobante de pago.');
      return;
    }

    setIsProcessingPayment(true);
    setTimeout(() => {
      setIsProcessingPayment(false);
      setPaymentSuccess(true);
      const prefix = paymentMethod === 'yape' ? 'YAP-' : 'TRF-';
      const randomCode = prefix + (operationCode.trim() || Math.floor(100000 + Math.random() * 900000));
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
    }, 1000);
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

  // Orders State matching screenshots image_d7e9919f.png and Captura_de_pantalla_2026-11-06_082349_c26ea971.png
  const [orders, setOrders] = useState<Order[]>([
    {
      id: 'DEM-3Z8ZF',
      dateStr: '06 Nov - 08:23hs',
      amount: 444.0,
      currency: 'PEN',
      status: 'Confirmado',
      customerName: 'hols',
      customerPhone: '+51 987 654 321',
      paymentMethod: 'Efectivo',
      deliveryMethod: 'Retiro en el comercio',
      items: [
        {
          id: 'item-1',
          name: 'demon dsjasjjdj djajdjdjjajjd kdak',
          price: 444.0,
          quantity: 1,
        },
      ],
      additionalFieldValues: {
        'Nombre completo': 'hols',
        'Forma de pago': 'Efectivo',
        'Método de entrega': 'Retiro en el comercio',
      },
    },
    {
      id: 'DEM-SE9AN',
      dateStr: '06 Nov - 03:55hs',
      amount: 444.0,
      currency: 'PEN',
      status: 'Entregado',
      customerName: 'Cliente Demo',
      customerPhone: '+51 987 654 321',
      paymentMethod: 'Efectivo',
      deliveryMethod: 'Retiro en el comercio',
      items: [
        {
          id: 'item-2',
          name: 'demon',
          price: 444.0,
          quantity: 1,
        },
      ],
      additionalFieldValues: {
        'Nombre completo': 'Cliente Demo',
        'Forma de pago': 'Efectivo',
        'Método de entrega': 'Retiro en el comercio',
      },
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

  // Active fields from store settings
  const activeOrderFields = (settings.orderFields || []).filter((f) => f.isActive);

  const getOrderFieldValue = (field: any, order: Order): string | null => {
    if (order.additionalFieldValues) {
      if (order.additionalFieldValues[field.name]) return order.additionalFieldValues[field.name];
      if (order.additionalFieldValues[field.id]) return order.additionalFieldValues[field.id];
    }
    const norm = (field.name || '').toLowerCase().trim();
    if (norm.includes('nombre')) {
      return order.customerName || order.additionalFieldValues?.['Nombre completo'] || 'hols';
    }
    if (norm.includes('pago')) {
      return order.paymentMethod || order.additionalFieldValues?.['Forma de pago'] || 'Efectivo';
    }
    if (norm.includes('entrega')) {
      return order.deliveryMethod || order.additionalFieldValues?.['Método de entrega'] || 'Retiro en el comercio';
    }
    if (norm.includes('direcci')) {
      return order.shippingAddress || order.additionalFieldValues?.['Dirección de envío'] || 'Av. Larco 450, Miraflores';
    }
    if (norm.includes('aclaraci')) {
      return order.notes || order.additionalFieldValues?.['Aclaraciones del pedido'] || 'Sin aclaraciones';
    }
    return order.additionalFieldValues?.[field.id] || order.additionalFieldValues?.[field.name] || 'Completado';
  };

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
              className="absolute top-2.5 right-2.5 z-30 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/90 sm:bg-black/20 hover:bg-white sm:hover:bg-black/35 text-slate-700 sm:text-white flex items-center justify-center transition-colors cursor-pointer shadow-xs"
              title="Cerrar"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>

            {!checkoutPlan ? (
              /* VIEW 1: PLAN SELECTION & PRICING (Exact match to image_cb822576.png on mobile & image_36d4a79d.png on desktop) */
              <div>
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
                      <h2 className="text-lg sm:text-2xl md:text-3xl font-extrabold tracking-tight text-white leading-tight">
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
                    className={`w-full py-2 rounded-lg text-center font-extrabold text-sm mb-4 shadow-xs text-white transition-colors ${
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
                          <span className="text-[11px] text-slate-600">MENSUAL</span>
                        </label>

                        <label className="relative flex items-center gap-1.5 cursor-pointer hover:text-slate-900">
                          <span className="absolute -top-3.5 right-0 bg-[#86efac] text-[#064e3b] text-[9px] font-extrabold px-1.5 py-0.2 rounded-full shadow-xs">
                            -15%
                          </span>
                          <input
                            type="radio"
                            name="mobileBillingCycle"
                            checked={planBillingCycle === 'trimestral'}
                            onChange={() => setPlanBillingCycle('trimestral')}
                            className="w-4 h-4 text-[#1b4d3e] accent-[#1b4d3e] cursor-pointer"
                          />
                          <span className="text-[11px] text-slate-700 font-bold">TRIMESTRAL</span>
                        </label>

                        <label className="relative flex items-center gap-1.5 cursor-pointer hover:text-slate-900">
                          <span className="absolute -top-3.5 right-0 bg-[#86efac] text-[#064e3b] text-[9px] font-extrabold px-1.5 py-0.2 rounded-full shadow-xs">
                            -25%
                          </span>
                          <input
                            type="radio"
                            name="mobileBillingCycle"
                            checked={planBillingCycle === 'anual'}
                            onChange={() => setPlanBillingCycle('anual')}
                            className="w-4 h-4 text-[#1b4d3e] accent-[#1b4d3e] cursor-pointer"
                          />
                          <span className="text-[11px] text-slate-600">ANUAL</span>
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Active Plan Pricing & Details Card */}
                  <div className="text-center pt-2 pb-1 space-y-3">
                    <div>
                      <div className="flex items-baseline justify-center gap-1">
                        <span className="text-3xl font-black text-[#1b4d3e] tracking-tight">
                          {selectedMobilePlan === 'inicial'
                            ? planBillingCycle === 'mensual' ? '5.00' : planBillingCycle === 'trimestral' ? '4.00' : '3.75'
                            : selectedMobilePlan === 'comercial'
                            ? planBillingCycle === 'mensual' ? '8.00' : planBillingCycle === 'trimestral' ? '6.80' : '6.00'
                            : planBillingCycle === 'mensual' ? '16.00' : planBillingCycle === 'trimestral' ? '13.60' : '12.00'} USD
                        </span>
                        <span className="text-xs text-slate-500 font-medium ml-1">/Mes</span>
                      </div>
                      <div className="text-xs text-slate-600 mt-1">
                        Total a pagar {selectedMobilePlan === 'inicial'
                          ? planBillingCycle === 'mensual' ? '5.00' : planBillingCycle === 'trimestral' ? '12.00' : '45.00'
                          : selectedMobilePlan === 'comercial'
                          ? planBillingCycle === 'mensual' ? '8.00' : planBillingCycle === 'trimestral' ? '20.40' : '72.00'
                          : planBillingCycle === 'mensual' ? '16.00' : planBillingCycle === 'trimestral' ? '40.80' : '144.00'} USD
                      </div>
                    </div>

                    <p className="text-xs text-slate-700 leading-relaxed text-left px-2">
                      {selectedMobilePlan === 'inicial' ? (
                        <>
                          <strong className="font-bold text-slate-900">Administra tu propia tienda online</strong> y aumenta las ventas de tu negocio tomando pedidos ilimitados por WhatsApp.{' '}
                          <u className="underline font-semibold text-slate-900">Incluye hasta 50 productos.</u>
                        </>
                      ) : selectedMobilePlan === 'comercial' ? (
                        <>
                          <strong className="font-bold text-slate-900">¡Ahorra tiempo administrando tu negocio!</strong> Gestiona tus productos, precios y stock con nuevas herramientas.{' '}
                          <u className="underline font-semibold text-slate-900">Incluye hasta 100 productos.</u>
                        </>
                      ) : (
                        <>
                          <strong className="font-bold text-slate-900">Despega tus ventas con Facebook e Instagram Shop</strong>, controla tus pedidos en tiempo real y conoce mejor a tus clientes.{' '}
                          <u className="underline font-semibold text-slate-900">Incluye productos ilimitados.</u>
                        </>
                      )}
                    </p>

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
                        className="w-full py-2 px-3 bg-slate-100 hover:bg-slate-200/80 rounded-md text-xs font-medium text-slate-600 flex items-center justify-between cursor-pointer transition-colors"
                      >
                        <span>Ver funcionalidades</span>
                        <IoChevronDownOutline className={`w-3.5 h-3.5 text-slate-500 transition-transform ${showMobileFeatures ? 'rotate-180' : ''}`} />
                      </button>

                      {showMobileFeatures && (
                        <div className="mt-2 text-left bg-slate-50 border border-slate-200/80 rounded-md p-3 text-xs space-y-2 animate-fade-in">
                          {(selectedMobilePlan === 'inicial'
                            ? [
                                'Pedidos ilimitados por WhatsApp',
                                'Incluye hasta 50 productos',
                                'Catálogo online y carrito de compras',
                                'Subdominio personalizado lidini.com/tunegocio',
                                'Diseños impresos y código QR',
                              ]
                            : selectedMobilePlan === 'comercial'
                            ? [
                                'Todo lo incluido en Plan Inicial',
                                'Incluye hasta 100 productos',
                                'Control de stock y variantes',
                                'Edición masiva de productos por Excel',
                                'Reportes de ventas y estadísticas',
                              ]
                            : [
                                'Todo lo incluido en Plan Comercial',
                                'Productos ilimitados',
                                'Integración con Facebook & Instagram Shop',
                                'Múltiples métodos de pago automáticos',
                                'Soporte prioritario 24/7',
                              ]
                          ).map((feat, idx) => (
                            <div key={idx} className="flex items-center gap-2 text-slate-700">
                              <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span>{feat}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Footer Disclaimer */}
                  <div className="border-t border-slate-200 pt-3 mt-4">
                    <p className="text-[11px] text-slate-500 text-center leading-relaxed">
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
                            name="desktopBillingCycle"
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
                            name="desktopBillingCycle"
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
                          <span className="text-2xl sm:text-3xl font-black text-[#1b4d3e] tracking-tight">
                            {planBillingCycle === 'mensual' ? '5.00' : planBillingCycle === 'trimestral' ? '4.00' : '3.75'} USD
                          </span>
                          <span className="text-xs sm:text-sm text-slate-500 font-medium ml-1">/Mes</span>
                        </div>
                        <div className="text-[11px] sm:text-xs text-slate-600 mb-4">
                          Total a pagar {planBillingCycle === 'mensual' ? '5.00' : planBillingCycle === 'trimestral' ? '12.00' : '45.00'} USD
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

                  {/* Desktop Footer Disclaimer */}
                  <div className="border-t border-slate-200 px-8 py-3.5 bg-slate-50/50">
                    <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                      Recuerda que puedes cancelar o modificar tu plan cuando quieras :).
                    </p>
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
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => { setPaymentMethod('yape'); setReceiptError(''); }}
                          className={`p-2.5 rounded-lg border text-left cursor-pointer transition-all flex flex-col items-center justify-center text-center gap-1.5 ${
                            paymentMethod === 'yape'
                              ? 'border-[#1b4d3e] bg-emerald-50/60 text-[#1b4d3e] ring-2 ring-[#1b4d3e]'
                              : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                          }`}
                        >
                          <IoQrCodeOutline className="w-5 h-5 text-purple-700" />
                          <span className="text-[11px] font-bold">Yape / Plin</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => { setPaymentMethod('transferencia'); setReceiptError(''); }}
                          className={`p-2.5 rounded-lg border text-left cursor-pointer transition-all flex flex-col items-center justify-center text-center gap-1.5 ${
                            paymentMethod === 'transferencia'
                              ? 'border-[#1b4d3e] bg-emerald-50/60 text-[#1b4d3e] ring-2 ring-[#1b4d3e]'
                              : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                          }`}
                        >
                          <IoBusinessOutline className="w-5 h-5 text-blue-700" />
                          <span className="text-[11px] font-bold">Transferencia</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => { setPaymentMethod('saldo'); setReceiptError(''); }}
                          className={`p-2.5 rounded-lg border text-left cursor-pointer transition-all flex flex-col items-center justify-center text-center gap-1.5 ${
                            paymentMethod === 'saldo'
                              ? 'border-[#1b4d3e] bg-emerald-50/60 text-[#1b4d3e] ring-2 ring-[#1b4d3e]'
                              : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                          }`}
                        >
                          <IoWalletOutline className="w-5 h-5 text-emerald-700" />
                          <span className="text-[11px] font-bold">Mi Saldo</span>
                          <span className="text-[10px] text-emerald-800 font-extrabold bg-emerald-100 px-1.5 py-0.5 rounded">
                            S/ {userBalance.toFixed(2)}
                          </span>
                        </button>
                      </div>
                    </div>

                    <form onSubmit={handleConfirmPayment} className="space-y-4 bg-slate-50/80 p-4 sm:p-5 rounded-xl border border-slate-200">
                      {/* OPTION 1: YAPE / PLIN */}
                      {paymentMethod === 'yape' && (
                        <div className="space-y-3.5">
                          <div className="bg-white p-3.5 rounded-lg border border-purple-200 flex items-center gap-4 shadow-xs">
                            <div className="w-20 h-20 bg-purple-50 rounded-md border border-purple-200 flex flex-col items-center justify-center p-1 text-purple-900 shrink-0">
                              <IoQrCodeOutline className="w-12 h-12 text-purple-700" />
                              <span className="text-[9px] font-bold">QR OFICIAL</span>
                            </div>
                            <div className="text-xs space-y-1 flex-1 min-w-0">
                              <p className="font-bold text-purple-950">Yape / Plin al número:</p>
                              <div className="flex items-center gap-2">
                                <p className="text-sm font-extrabold text-purple-800 tracking-wider">+51 987 654 321</p>
                                <button
                                  type="button"
                                  onClick={() => copyBankToClipboard('+51987654321', 'yapePhone')}
                                  className="text-[10px] text-purple-700 bg-purple-100 hover:bg-purple-200 px-1.5 py-0.5 rounded flex items-center gap-1 cursor-pointer font-semibold"
                                >
                                  {copiedBankField === 'yapePhone' ? '¡Copiado!' : 'Copiar'}
                                </button>
                              </div>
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
                              onChange={(e) => { setOperationCode(e.target.value); setReceiptError(''); }}
                              className="w-full px-3 py-2 text-xs bg-white rounded-md border border-slate-300 focus:border-[#1b4d3e] focus:ring-1 focus:ring-[#1b4d3e] outline-none text-slate-900 font-mono"
                            />
                            <p className="text-[10px] text-slate-500 mt-1">
                              Ingresa los 6 u 8 dígitos que aparecen en el comprobante de tu aplicación móvil.
                            </p>
                          </div>

                          {/* Voucher upload area */}
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                              Adjuntar comprobante de pago (captura de pantalla)
                            </label>
                            {receiptPreview ? (
                              <div className="flex items-center gap-3 p-3 bg-white rounded-lg border border-emerald-200">
                                <img
                                  src={receiptPreview}
                                  alt="Comprobante"
                                  className="w-16 h-16 object-cover rounded border border-slate-200"
                                />
                                <div className="flex-1 min-w-0 text-xs">
                                  <p className="font-bold text-emerald-800 flex items-center gap-1">
                                    <IoCheckmarkCircle className="w-4 h-4 text-emerald-600" />
                                    Comprobante adjuntado
                                  </p>
                                  <p className="text-[11px] text-slate-500 truncate">{receiptFile?.name || 'comprobante.jpg'}</p>
                                </div>
                                <button
                                  type="button"
                                  onClick={handleRemoveReceipt}
                                  className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                                  title="Quitar comprobante"
                                >
                                  <IoTrashOutline className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <label className="border-2 border-dashed border-slate-300 hover:border-[#1b4d3e] rounded-lg p-4 flex flex-col items-center justify-center cursor-pointer bg-white transition-colors">
                                <input
                                  type="file"
                                  accept="image/*"
                                  onChange={handleReceiptFileChange}
                                  className="hidden"
                                />
                                <IoCloudUploadOutline className="w-7 h-7 text-slate-400 mb-1" />
                                <span className="text-xs font-semibold text-slate-700">Haz clic para subir la captura</span>
                                <span className="text-[10px] text-slate-400 mt-0.5">JPG, PNG o foto del voucher (máx 5MB)</span>
                              </label>
                            )}
                          </div>
                        </div>
                      )}

                      {/* OPTION 2: TRANSFERENCIA BANCARIA */}
                      {paymentMethod === 'transferencia' && (
                        <div className="space-y-3.5">
                          <div className="bg-white p-3.5 rounded-lg border border-blue-200 shadow-xs space-y-2 text-xs">
                            <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                              <span className="font-bold text-blue-950 flex items-center gap-1.5">
                                <IoBusinessOutline className="w-4 h-4 text-blue-700" />
                                Banco de Crédito BCP (Soles)
                              </span>
                              <span className="text-[11px] font-bold text-emerald-800">
                                Total: S/ {(checkoutPlan.totalPrice * 3.75).toFixed(2)}
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                              <div>
                                <span className="text-slate-500 block">Cta. Corriente BCP:</span>
                                <div className="flex items-center gap-1 mt-0.5">
                                  <span className="font-mono font-bold text-slate-800">193-94827102-0-44</span>
                                  <button
                                    type="button"
                                    onClick={() => copyBankToClipboard('193-94827102-0-44', 'bcpCta')}
                                    className="text-[10px] text-blue-700 bg-blue-50 hover:bg-blue-100 px-1.5 py-0.5 rounded cursor-pointer font-semibold"
                                  >
                                    {copiedBankField === 'bcpCta' ? '¡Copiado!' : 'Copiar'}
                                  </button>
                                </div>
                              </div>
                              <div>
                                <span className="text-slate-500 block">CCI Interbancario:</span>
                                <div className="flex items-center gap-1 mt-0.5">
                                  <span className="font-mono font-bold text-slate-800">0021930094827102044</span>
                                  <button
                                    type="button"
                                    onClick={() => copyBankToClipboard('0021930094827102044', 'bcpCci')}
                                    className="text-[10px] text-blue-700 bg-blue-50 hover:bg-blue-100 px-1.5 py-0.5 rounded cursor-pointer font-semibold"
                                  >
                                    {copiedBankField === 'bcpCci' ? '¡Copiado!' : 'Copiar'}
                                  </button>
                                </div>
                              </div>
                            </div>
                            <div className="pt-1 text-[11px] text-slate-600 flex justify-between">
                              <span>Titular: <strong>LIDINI PAGOS S.A.C.</strong></span>
                              <span>RUC: <strong>20608945123</strong></span>
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Número de operación o constancia bancaria
                            </label>
                            <input
                              type="text"
                              placeholder="Ej. 094821"
                              value={operationCode}
                              onChange={(e) => { setOperationCode(e.target.value); setReceiptError(''); }}
                              className="w-full px-3 py-2 text-xs bg-white rounded-md border border-slate-300 focus:border-[#1b4d3e] focus:ring-1 focus:ring-[#1b4d3e] outline-none text-slate-900 font-mono"
                            />
                          </div>

                          {/* Voucher upload area */}
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                              Adjuntar constancia / voucher de transferencia
                            </label>
                            {receiptPreview ? (
                              <div className="flex items-center gap-3 p-3 bg-white rounded-lg border border-emerald-200">
                                <img
                                  src={receiptPreview}
                                  alt="Voucher"
                                  className="w-16 h-16 object-cover rounded border border-slate-200"
                                />
                                <div className="flex-1 min-w-0 text-xs">
                                  <p className="font-bold text-emerald-800 flex items-center gap-1">
                                    <IoCheckmarkCircle className="w-4 h-4 text-emerald-600" />
                                    Voucher adjuntado con éxito
                                  </p>
                                  <p className="text-[11px] text-slate-500 truncate">{receiptFile?.name || 'voucher.jpg'}</p>
                                </div>
                                <button
                                  type="button"
                                  onClick={handleRemoveReceipt}
                                  className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                                  title="Quitar comprobante"
                                >
                                  <IoTrashOutline className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <label className="border-2 border-dashed border-slate-300 hover:border-[#1b4d3e] rounded-lg p-4 flex flex-col items-center justify-center cursor-pointer bg-white transition-colors">
                                <input
                                  type="file"
                                  accept="image/*"
                                  onChange={handleReceiptFileChange}
                                  className="hidden"
                                />
                                <IoCloudUploadOutline className="w-7 h-7 text-slate-400 mb-1" />
                                <span className="text-xs font-semibold text-slate-700">Haz clic para subir el voucher</span>
                                <span className="text-[10px] text-slate-400 mt-0.5">Captura bancaria, PDF renderizado o imagen</span>
                              </label>
                            )}
                          </div>
                        </div>
                      )}

                      {/* OPTION 3: MI SALDO EN CUENTA */}
                      {paymentMethod === 'saldo' && (
                        <div className="space-y-3.5">
                          <div className="bg-white p-4 rounded-xl border border-emerald-200 shadow-xs space-y-3">
                            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                              <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                                <IoWalletOutline className="w-4 h-4 text-emerald-700" />
                                Saldo disponible en tu cuenta
                              </span>
                              <span className="text-base font-extrabold text-emerald-800">
                                S/ {userBalance.toFixed(2)}
                              </span>
                            </div>

                            <div className="space-y-1.5 text-xs">
                              <div className="flex justify-between text-slate-600">
                                <span>Costo de suscripción ({checkoutPlan.name}):</span>
                                <span className="font-bold text-slate-800">S/ {(checkoutPlan.totalPrice * 3.75).toFixed(2)}</span>
                              </div>
                              <div className="flex justify-between text-slate-600">
                                <span>Saldo restante estimado:</span>
                                <span className={`font-bold ${userBalance >= (checkoutPlan.totalPrice * 3.75) ? 'text-slate-900' : 'text-red-600'}`}>
                                  S/ {(userBalance - (checkoutPlan.totalPrice * 3.75)).toFixed(2)}
                                </span>
                              </div>
                            </div>

                            {userBalance >= (checkoutPlan.totalPrice * 3.75) ? (
                              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
                                <p className="font-bold flex items-center gap-1">
                                  <IoCheckmarkCircle className="w-4 h-4 text-emerald-600" />
                                  Saldo suficiente disponible
                                </p>
                                <p className="text-[11px] text-emerald-800 mt-0.5">
                                  El pago se descuenta al instante de tu saldo y el plan se activa inmediatamente sin comisiones de pasarela.
                                </p>
                              </div>
                            ) : (
                              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-2">
                                <p className="font-bold text-amber-950">
                                  Saldo insuficiente para esta compra
                                </p>
                                <p className="text-[11px] text-amber-800 leading-relaxed">
                                  Te faltan <strong>S/ {((checkoutPlan.totalPrice * 3.75) - userBalance).toFixed(2)}</strong>. Puedes recargar saldo mediante Yape o transferencia bancaria en cualquier momento.
                                </p>
                                {onOpenBalanceModal && (
                                  <button
                                    type="button"
                                    onClick={onOpenBalanceModal}
                                    className="px-3 py-1.5 bg-[#1b4d3e] text-white text-[11px] font-bold rounded-md hover:bg-[#153e32] transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
                                  >
                                    <IoWalletOutline className="w-3.5 h-3.5" />
                                    <span>Recargar mi saldo ahora</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {receiptError && (
                        <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-md text-xs font-semibold">
                          {receiptError}
                        </div>
                      )}

                      <div className="flex items-center gap-2 pt-1 text-[10px] text-slate-500">
                        <IoShieldCheckmarkOutline className="w-4 h-4 text-emerald-700 flex-shrink-0" />
                        <span>Pagos directos por recarga y saldo sin intermediarios ni comisiones abusivas.</span>
                      </div>

                      {paymentMethod === 'saldo' ? (
                        <button
                          type="submit"
                          disabled={isProcessingPayment || userBalance < (checkoutPlan.totalPrice * 3.75)}
                          className="w-full py-3 bg-[#1b4d3e] hover:bg-[#153e32] text-white font-extrabold text-sm rounded-lg transition-colors cursor-pointer shadow-md flex items-center justify-center gap-2 mt-2 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {isProcessingPayment ? (
                            <>
                              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                              <span>Debitando saldo y activando plan...</span>
                            </>
                          ) : (
                            <>
                              <IoWalletOutline className="w-4 h-4" />
                              <span>Pagar S/ {(checkoutPlan.totalPrice * 3.75).toFixed(2)} con mi Saldo y Activar Plan</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          type="submit"
                          disabled={isProcessingPayment}
                          className="w-full py-3 bg-[#1b4d3e] hover:bg-[#153e32] text-white font-extrabold text-sm rounded-lg transition-colors cursor-pointer shadow-md flex items-center justify-center gap-2 mt-2 disabled:opacity-60"
                        >
                          {isProcessingPayment ? (
                            <>
                              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                              <span>Registrando comprobante...</span>
                            </>
                          ) : (
                            <>
                              <IoLockClosedOutline className="w-4 h-4" />
                              <span>Enviar comprobante (S/ {(checkoutPlan.totalPrice * 3.75).toFixed(2)}) y Activar Plan</span>
                            </>
                          )}
                        </button>
                      )}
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
                    <span className="text-slate-500">Método de pago:</span>
                    <span className="font-bold text-slate-800">
                      {paymentMethod === 'saldo' ? 'Mi Saldo en Cuenta' : paymentMethod === 'yape' ? 'Yape / Plin' : 'Transferencia Bancaria'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Importe pagado:</span>
                    <span className="font-black text-[#1b4d3e]">
                      S/ {((checkoutPlan?.totalPrice || 0) * 3.75).toFixed(2)} PEN ({checkoutPlan?.totalPrice.toFixed(2)} USD)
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
      <SubTabsNav<InicioSubTab>
        className="mb-6"
        activeTab={subTab}
        onChange={setSubTab}
        tabs={[
          { id: 'general', label: 'General' },
          {
            id: 'pedidos',
            label: 'Pedidos',
            badge: pendingCount > 0 ? (
              <span className="w-2 h-2 rounded-full bg-orange-500 inline-block" />
            ) : undefined,
          },
        ]}
        rightAction={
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
        }
      />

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

                <div className="flex items-center justify-between">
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

