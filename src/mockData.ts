import { 
  Product, 
  StoreSettings, 
  OrderField, 
  Coupon, 
  PaymentMethodsConfig, 
  MinimumOrderConfig, 
  DaySchedule, 
  BalanceTransaction,
  Order
} from './types';

export const initialSchedule: DaySchedule[] = [
  {
    day: 'Lunes',
    mode: 'con-horarios',
    ranges: [{ id: 'r-lunes-1', open: '09:00', close: '18:00' }],
  },
  {
    day: 'Martes',
    mode: 'abierto-24h',
    ranges: [{ id: 'r-martes-1', open: '09:00', close: '18:00' }],
  },
  {
    day: 'Miércoles',
    mode: 'abierto-24h',
    ranges: [{ id: 'r-miercoles-1', open: '09:00', close: '18:00' }],
  },
  {
    day: 'Jueves',
    mode: 'abierto-24h',
    ranges: [{ id: 'r-jueves-1', open: '09:00', close: '18:00' }],
  },
  {
    day: 'Viernes',
    mode: 'abierto-24h',
    ranges: [{ id: 'r-viernes-1', open: '09:00', close: '18:00' }],
  },
  {
    day: 'Sábado',
    mode: 'abierto-24h',
    ranges: [{ id: 'r-sabado-1', open: '09:00', close: '18:00' }],
  },
  {
    day: 'Domingo',
    mode: 'abierto-24h',
    ranges: [{ id: 'r-domingo-1', open: '09:00', close: '18:00' }],
  },
];

export const initialOrderFields: OrderField[] = [
  { 
    id: 'f1', 
    name: 'Nombre completo', 
    isActive: true, 
    isRequired: true, 
    type: 'text', 
    description: '',
  },
  { 
    id: 'f2', 
    name: 'Forma de pago', 
    isActive: true, 
    isRequired: true, 
    type: 'radio',
    description: 'Esta opción podrás modificarla desde - métodos de pago -.',
  },
  { 
    id: 'f3', 
    name: 'Método de entrega', 
    isActive: true, 
    isRequired: false, 
    type: 'radio',
    options: ['Retiro en el comercio', 'Envío a domicilio'],
    description: '',
  },
  { 
    id: 'f4', 
    name: 'Dirección de envío', 
    isActive: false, 
    isRequired: false, 
    type: 'text', 
    description: '',
  },
  { 
    id: 'f5', 
    name: 'Aclaraciones del pedido', 
    isActive: false, 
    isRequired: false, 
    type: 'textarea',
    description: '',
  },
];

export const initialCoupons: Coupon[] = [
  { 
    id: 'c1', 
    code: 'DEEDE',
    title: 'de',
    description: 'dsds', 
    type: 'percentage', 
    value: 50, 
    minPurchase: 0, 
    expirationDate: '',
    isActive: true 
  },
];

export const initialPaymentMethods: PaymentMethodsConfig = {
  cash: {
    isActive: true,
    instructions: 'Pago en efectivo al recibir el pedido.',
    adjustment: {
      type: 'discount_pct',
      value: 0,
      clientNote: 'Abonar exacto si es posible',
    },
    fieldConfig: {
      option: 'Descuento',
      unit: '$',
      amount: '',
      clientNote: 'Abonar exacto si es posible',
    },
  },
  transfer: {
    isActive: true,
    bankName: 'BCP',
    accountHolder: 'jhon Doen james (BCP)',
    accountNumber: '193-94827102-0-44',
    cciOrAlias: '0021930094827102044',
    adjustment: {
      type: 'none',
      value: 0,
      clientNote: '',
    },
    fieldConfig: {
      option: 'Ninguna opción',
      unit: '$',
      amount: '',
      clientNote: '',
    },
  },
  coordinate: {
    isActive: true,
    instructions: 'A coordinar.',
    adjustment: {
      type: 'none',
      value: 0,
      clientNote: '',
    },
    fieldConfig: {
      option: 'Ninguna opción',
      unit: '$',
      amount: '',
      clientNote: '',
    },
  },
  yapePlin: {
    isActive: true,
    phone: '+51 987 654 321',
    holderName: 'Lidini Pagos S.A.C.',
    adjustment: {
      type: 'none',
      value: 0,
      clientNote: '',
    },
  },
};

export const initialMinOrder: MinimumOrderConfig = {
  general: 20,
  pickup: 10,
  delivery: 25,
};

export const initialTransactions: BalanceTransaction[] = [
  {
    id: 'tx_recarga_1',
    type: 'recarga_transferencia',
    title: 'Recarga por Transferencia Bancaria',
    amount: 50.00,
    bonusAmount: 3.00,
    totalCredit: 53.00,
    date: '07 nov. 2026, 03:36 a. m.',
    status: 'pendiente_verificacion',
    operationCode: 'o',
  },
  {
    id: 'tx_recarga_2',
    type: 'recarga_yape',
    title: 'Recarga por Yape / Plin',
    amount: 50.00,
    bonusAmount: 3.00,
    totalCredit: 53.00,
    date: '04 Nov 2026, 14:32',
    status: 'completado',
    operationCode: '849201',
    approvedAt: '04 Nov 2026, 14:35',
  },
  {
    id: 'tx_plan_3',
    type: 'pago_plan',
    title: 'Pago Plan Comercial (Trimestral)',
    amount: -20.40,
    totalCredit: 20.40,
    date: '04 Nov 2026, 14:40',
    status: 'completado',
    planName: 'PLAN_COMERCIAL',
  },
];

export const initialOrders: Order[] = [
  {
    id: 'DEM-3Z8ZF',
    dateStr: '06 Nov - 08:23hs',
    amount: 444.00,
    currency: 'PEN',
    status: 'Confirmado',
    customerName: 'hols',
    customerPhone: '+51 987 654 321',
    paymentMethod: 'Efectivo',
    deliveryMethod: 'Retiro en el comercio',
    shippingAddress: 'Av. Larco 456, Miraflores',
    notes: 'Entregar en portería',
    additionalFieldValues: {
      'Nombre completo': 'hols',
      'Forma de pago': 'Efectivo',
      'Método de entrega': 'Retiro en el comercio',
    },
    items: [
      {
        id: 'it-1',
        name: 'demon dsjasjjdj djajdjdjjajjd kdak',
        price: 444.00,
        quantity: 1,
      },
    ],
  },
];

export const initialSubscriptionData = {
  planName: 'PRUEBA_GRATUITA',
  billingCycle: 'trimestral',
  planExpiryDate: '12/11/2026',
  planIsActive: true,
  isCancelled: true,
  productLimit: null,
};

export const initialSettings: StoreSettings = {
  businessName: 'DEMON1 STORE',
  username: 'demon1',
  description: 'Tu tienda en línea favorita con los mejores productos de moda y calzado.',
  category: 'Moda y accesorios',
  whatsappNumber: '+51 987 654 321',
  isWhatsappVerified: true,
  personalPhone: '+51 987 654 321',
  isPersonalPhoneVerified: true,
  country: 'Perú',
  email: 'demon1@lidini.com',
  address: 'Av. Larco 456, Miraflores, Lima',
  highlightMessage: '¡Envíos gratis por compras mayores a S/ 150!',
  keywords: 'ropa, zapatillas, moda, ofertas, calzado',
  hasBusinessHours: true,
  businessHoursTimezone: 'America/Lima',
  businessHoursSchedule: initialSchedule,
  facebookPage: 'demon1store',
  instagramUser: 'demon1store',
  twitterUser: 'demon1store',
  tiktokUser: 'demon1store',
  primaryColor: '#1e5144',
  isDarkMode: false,
  hideDecimals: false,
  groupingMode: 'colapsada',
  layoutBlock: 'horizontal',
  bannerUrl: '',
  mobileBannerUrl: '',
  logoUrl: '',
  orderFields: initialOrderFields,
  paymentMethods: initialPaymentMethods,
  coupons: initialCoupons,
  minOrder: initialMinOrder,
  deliveryCost: 15,
  balance: 29.60,
  transactions: initialTransactions,
  links: [
    { id: 'l1', title: 'Mi sitio web', url: 'https://lidini.com/demon1' },
    { id: 'l2', title: 'Instagram Oficial', url: 'https://instagram.com/demon1store' }
  ],
};

export const colorPalette = [
  { name: 'Verde Pino Institucional', hex: '#1e5144' },
  { name: 'Ocre / Mostaza', hex: '#d99b26' },
  { name: 'Azul', hex: '#3182ce' },
  { name: 'Celeste / Cyan', hex: '#00b4d8' },
  { name: 'Gris Pizarra', hex: '#64748b' },
  { name: 'Naranja', hex: '#e76f24' },
  { name: 'Púrpura', hex: '#805ad5' },
  { name: 'Rojo', hex: '#e53e3e' },
  { name: 'Magenta', hex: '#d53f8c' },
  { name: 'Verde Azulado', hex: '#2a9d8f' },
  { name: 'Verde Esmeralda', hex: '#2f855a' },
];

export const initialProducts: Product[] = [
  {
    id: 'prod_demon_1',
    name: 'demon dsjasjjdj djajdjdjjajjd kdak',
    price: 444.00,
    previousPrice: 500.00,
    category: 'Calzado',
    description: 'Zapatilla urbana exclusiva modelo Demon 2026 con suela de alto impacto y acabados reforzados.',
    imageUrl: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=600&auto=format&fit=crop&q=80',
    images: ['https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=600&auto=format&fit=crop&q=80'],
    productType: 'Disponible:',
    isAvailable: true,
    hasStock: true,
    stockQuantity: 10,
    manageStock: true,
    isFeatured: true,
    badges: ['Nuevo', 'Más vendido'],
    weight: '0.8',
    depth: '30',
    height: '12',
    width: '20',
    variants: [
      {
        id: 'var-talle',
        title: 'Talle',
        isRequired: true,
        selectionType: 'una',
        options: [
          { id: 'opt-m', name: 'M', price: 0, hasStock: true, stockQuantity: 5, visible: true },
          { id: 'opt-l', name: 'L', price: 10, hasStock: true, stockQuantity: 3, visible: true },
          { id: 'opt-xl', name: 'XL', price: 20, hasStock: true, stockQuantity: 2, visible: true },
        ],
      },
    ],
  },
  {
    id: 'prod_demon_2',
    name: 'demon',
    price: 444.00,
    category: 'Ropa',
    description: 'Camiseta deportiva corte premium confeccionada en algodón pima peruano.',
    imageUrl: 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=600&auto=format&fit=crop&q=80',
    images: ['https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=600&auto=format&fit=crop&q=80'],
    productType: 'Disponible:',
    isAvailable: true,
    hasStock: true,
    stockQuantity: 25,
    manageStock: false,
    isFeatured: false,
    badges: [],
    weight: '0.2',
    depth: '25',
    height: '2',
    width: '20',
    variants: [],
  },
  {
    id: 'prod_demo_3',
    name: 'demo',
    price: 55.00,
    category: 'Polos',
    description: 'Polo urbano clásico 100% algodón.',
    productType: 'Disponible:',
    isAvailable: true,
    hasStock: true,
    stockQuantity: 15,
    manageStock: false,
    isFeatured: false,
    badges: ['Nuevo'],
    variants: [],
  },
  {
    id: 'prod_test_4',
    name: 'Producto Test Categoria Nueva',
    price: 99.00,
    category: 'Zapatillas Urbanas',
    description: 'Zapatillas casuales de edición especial con tecnología de amortiguación.',
    productType: 'Disponible:',
    isAvailable: true,
    hasStock: true,
    stockQuantity: 8,
    manageStock: false,
    isFeatured: false,
    badges: [],
    variants: [],
  },
];

export const initialCategories: string[] = [
  'Calzado',
  'Ropa',
  'Polos',
  'Zapatillas Urbanas',
];

export const availableBadges = [
  { id: 'nuevo', label: 'Nuevo', emoji: '🆕' },
  { id: 'mas-vendido', label: 'Más vendido', emoji: '🔥' },
  { id: 'recomendado', label: 'Recomendado', emoji: '⭐' },
  { id: 'vegano', label: 'Vegano', emoji: '🌱' },
  { id: 'vegetariano', label: 'Vegetariano', emoji: '🥗' },
  { id: 'sin-gluten', label: 'Sin gluten', emoji: '🌾' },
  { id: 'sin-lactosa', label: 'Sin lactosa', emoji: '🥛' },
  { id: 'sin-azucar', label: 'Sin azúcar', emoji: '🍓' },
  { id: 'picante', label: 'Picante', emoji: '🌶' },
  { id: 'organico', label: 'Orgánico', emoji: '🍃' },
  { id: 'artesanal', label: 'Artesanal', emoji: '🤲' },
  { id: 'edicion-limitada', label: 'Edición limitada', emoji: '⏳' },
  { id: 'congelado', label: 'Congelado', emoji: '❄️' },
];

export interface StoreProfile {
  slug: string;
  businessName: string;
  email: string;
  category: string;
  avatarChar: string;
  primaryColor: string;
  phone: string;
  description: string;
}

export const availableStores: StoreProfile[] = [
  {
    slug: 'tiendapepe',
    businessName: 'Pepe Store',
    email: 'pepe@tiendapepe.com',
    category: 'Moda y accesorios',
    avatarChar: 'P',
    primaryColor: '#2a9d8f',
    phone: '+51 912 345 678',
    description: 'Calidad y buenos precios en ropa y accesorios.',
  },
  {
    slug: 'belisario',
    businessName: 'Bodega Belisario',
    email: 'belisario@tienda.com',
    category: 'Gastronomía y Bebidas',
    avatarChar: 'B',
    primaryColor: '#e76f51',
    phone: '+51 998 877 665',
    description: 'Abarrotes y víveres frescos todos los días.',
  },
  {
    slug: 'demon1',
    businessName: 'DEMON1 STORE',
    email: 'demon1@lidini.com',
    category: 'Moda y accesorios',
    avatarChar: 'D',
    primaryColor: '#1e5144',
    phone: '+51 987 654 321',
    description: 'Tu tienda en línea favorita con los mejores productos de moda y calzado.',
  },
];

export const getStoreDataBySlug = (rawSlug: string): StoreSettings | null => {
  const cleanSlug = rawSlug.toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!cleanSlug) return null;

  // 1. Verificar si existe alias registrado en el navegador
  let effectiveSlug = cleanSlug;
  if (typeof window !== 'undefined') {
    try {
      const alias = localStorage.getItem('lidini_alias_' + cleanSlug);
      if (alias) {
        effectiveSlug = alias;
      }
    } catch (e) {
      // Ignorar errores de localStorage
    }
  }

  // 2. Verificar si hay datos persistidos localmente para este slug
  if (typeof window !== 'undefined') {
    try {
      const localStoreStr = localStorage.getItem('lidini_store_' + effectiveSlug) || localStorage.getItem('lidini_store_' + cleanSlug);
      if (localStoreStr) {
        const localData = JSON.parse(localStoreStr);
        const baseClone: StoreSettings = JSON.parse(JSON.stringify(initialSettings));
        return {
          ...baseClone,
          ...localData,
          username: localData.username || effectiveSlug,
          orderFields: (localData.orderFields && Array.isArray(localData.orderFields) && localData.orderFields.length > 0) 
            ? JSON.parse(JSON.stringify(localData.orderFields)) 
            : baseClone.orderFields,
          paymentMethods: localData.paymentMethods 
            ? JSON.parse(JSON.stringify(localData.paymentMethods)) 
            : baseClone.paymentMethods,
          coupons: (localData.coupons && Array.isArray(localData.coupons)) 
            ? JSON.parse(JSON.stringify(localData.coupons)) 
            : baseClone.coupons,
          minOrder: localData.minOrder 
            ? { ...baseClone.minOrder, ...localData.minOrder } 
            : baseClone.minOrder,
          businessHoursSchedule: (localData.businessHoursSchedule && Array.isArray(localData.businessHoursSchedule) && localData.businessHoursSchedule.length > 0) 
            ? JSON.parse(JSON.stringify(localData.businessHoursSchedule)) 
            : baseClone.businessHoursSchedule,
        };
      }
    } catch (e) {
      console.warn('Error leyendo localStore en getStoreDataBySlug:', e);
    }
  }

  // 3. Buscar en tiendas semilla preconfiguradas
  const matched = availableStores.find((s) => s.slug === effectiveSlug || s.slug === cleanSlug);

  if (matched) {
    const baseClone: StoreSettings = JSON.parse(JSON.stringify(initialSettings));
    if (matched.slug === 'demon1') {
      return {
        ...baseClone,
        username: matched.slug,
        businessName: matched.businessName,
        email: matched.email,
        category: matched.category,
        primaryColor: matched.primaryColor,
        whatsappNumber: matched.phone,
        personalPhone: matched.phone,
        description: matched.description,
      };
    }

    return {
      ...baseClone,
      username: matched.slug,
      businessName: matched.businessName,
      email: matched.email,
      category: matched.category,
      primaryColor: matched.primaryColor,
      whatsappNumber: matched.phone,
      personalPhone: matched.phone,
      description: matched.description,
      balance: matched.slug === 'tiendapepe' ? 50 : 15,
      transactions: [],
      coupons: [],
      links: [],
      paymentMethods: {
        cash: {
          isActive: true,
          instructions: 'Pago en efectivo al recibir el pedido.',
          fieldConfig: { option: 'Ninguna opción', unit: '$', amount: '', clientNote: '' },
        },
        transfer: {
          isActive: false,
          bankName: '',
          accountHolder: '',
          accountNumber: '',
          cciOrAlias: '',
          fieldConfig: { option: 'Ninguna opción', unit: '$', amount: '', clientNote: '' },
        },
        coordinate: {
          isActive: true,
          instructions: 'A coordinar.',
          fieldConfig: { option: 'Ninguna opción', unit: '$', amount: '', clientNote: '' },
        },
        yapePlin: {
          isActive: false,
          phone: matched.phone,
          holderName: matched.businessName,
        },
      },
    };
  }

  // 4. Si es un slug dinámico registrado
  if (typeof window !== 'undefined') {
    try {
      const allStoresStr = localStorage.getItem('lidini_all_stores');
      if (allStoresStr) {
        const allStores: string[] = JSON.parse(allStoresStr);
        if (allStores.includes(effectiveSlug) || allStores.includes(cleanSlug)) {
          const baseClone: StoreSettings = JSON.parse(JSON.stringify(initialSettings));
          return {
            ...baseClone,
            username: effectiveSlug,
            businessName: effectiveSlug,
          };
        }
      }
    } catch (e) {
      // Ignorar
    }
  }

  return null;
};
