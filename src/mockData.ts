import { Product, StoreSettings, OrderField, Coupon, PaymentMethodsConfig, MinimumOrderConfig, DaySchedule, BalanceTransaction } from './types';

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
    description: 'Esta opción podrás modificarla desde - métodos de pago -.',
  },
  { 
    id: 'f3', 
    name: 'Método de entrega', 
    isActive: true, 
    isRequired: false, 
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
      type: 'none',
      value: 0,
      clientNote: '',
    },
    fieldConfig: {
      option: 'Descuento',
      unit: '$',
      amount: '',
      clientNote: '',
    },
  },
  transfer: {
    isActive: true,
    bankName: 'BCP / Interbank',
    accountHolder: 'DEMON1 TIENDA S.A.C.',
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
    phone: '+51 963 793 190',
    holderName: 'DEMON1 STORE',
    adjustment: {
      type: 'none',
      value: 0,
      clientNote: '',
    },
  },
};

export const initialMinOrder: MinimumOrderConfig = {
  general: 0,
  pickup: undefined,
  delivery: undefined,
};

export const initialTransactions: BalanceTransaction[] = [
  {
    id: 'tx-101',
    type: 'recarga_yape',
    title: 'Recarga por Yape / Plin',
    amount: 50.00,
    bonusAmount: 3.00,
    totalCredit: 53.00,
    date: '04 Nov 2026, 14:32',
    status: 'completado',
    operationCode: '849201',
    receiptName: 'voucher_yape_50.png',
    approvedAt: '04 Nov 2026, 14:35',
  },
  {
    id: 'tx-102',
    type: 'pago_plan',
    title: 'Pago Plan Comercial (Trimestral)',
    amount: -20.40,
    date: '04 Nov 2026, 14:40',
    status: 'completado',
    planName: 'PLAN COMERCIAL',
  },
];

export const initialSettings: StoreSettings = {
  businessName: 'demon11',
  username: 'demon1',
  description: 'Armá tu tienda y recibí los pedidos via WhatsApp',
  category: 'Moda y accesorios',
  whatsappNumber: '+51963793190',
  personalPhone: '+51963793190',
  country: 'Perú',
  email: 'asoranaperu@gmail.com',
  address: 'Av. Eduardo Madero 470',
  highlightMessage: 'Despachamos pedidos de lunes a viernes entre las 9 y las 18hs',
  keywords: 'lidini, tienda, online, whatsapp, pedidos',
  hasBusinessHours: false,
  businessHoursTimezone: 'America/Lima',
  businessHoursSchedule: initialSchedule,
  facebookPage: 'lidini',
  instagramUser: 'lidini',
  twitterUser: 'lidini',
  tiktokUser: 'lidini',
  primaryColor: '#2a9d8f',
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
  deliveryCost: 10,
  balance: 29.60,
  transactions: initialTransactions,
  links: [
    { id: 'l1', title: 'Mi sitio web', url: 'https://lidini.com/demon1' },
    { id: 'l2', title: 'Instagram Oficial', url: 'https://instagram.com/lidini' }
  ],
};

export const colorPalette = [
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
    id: 'prod-1',
    name: 'Chaqueta de Cuero Vegetal demon',
    price: 444.0,
    category: 'Chaquetas',
    description: 'Chaqueta de cuero vegetal premium con apliques metálicos y forro térmico suave.',
    isAvailable: true,
    hasStock: true,
    isFeatured: true,
    badges: ['Nuevo', 'Más vendido'],
    variants: [
      {
        id: 'var-1',
        title: 'Talla',
        isRequired: true,
        selectionType: 'una',
        options: [
          { id: 'opt-t1', name: 'Talla S', price: 0, hasStock: true, visible: true },
          { id: 'opt-t2', name: 'Talla M', price: 0, hasStock: true, visible: true },
          { id: 'opt-t3', name: 'Talla L', price: 0, hasStock: true, visible: true },
          { id: 'opt-t4', name: 'Talla XL (+S/ 15)', price: 15, hasStock: true, visible: true },
        ],
      },
    ],
  },
  {
    id: 'prod-2',
    name: 'Campera Oversize Denim Vintage',
    price: 189.0,
    category: 'Chaquetas',
    description: 'Denim rígido 100% algodón lavado a la piedra con botones de metal reforzados.',
    isAvailable: true,
    hasStock: true,
    isFeatured: false,
    badges: ['Edición limitada'],
    variants: [
      {
        id: 'var-2',
        title: 'Color',
        isRequired: false,
        selectionType: 'una',
        options: [
          { id: 'opt-c1', name: 'Azul Clásico', price: 0, hasStock: true, visible: true },
          { id: 'opt-c2', name: 'Negro Desgastado', price: 10, hasStock: true, visible: true },
        ],
      },
    ],
  },
  {
    id: 'prod-3',
    name: 'Polo Heavy Cotton Boxy Fit',
    price: 79.0,
    category: 'Polos y Remeras',
    description: 'Algodón peinado 240g con cuello redondo acanalado y corte boxy moderno.',
    isAvailable: true,
    hasStock: true,
    isFeatured: true,
    badges: ['Recomendado'],
    variants: [
      {
        id: 'var-3',
        title: 'Talla',
        isRequired: true,
        selectionType: 'una',
        options: [
          { id: 'opt-p1', name: 'M', price: 0, hasStock: true, visible: true },
          { id: 'opt-p2', name: 'L', price: 0, hasStock: true, visible: true },
          { id: 'opt-p3', name: 'XL', price: 0, hasStock: true, visible: true },
        ],
      },
    ],
  },
  {
    id: 'prod-4',
    name: 'Gorra Trucker Bordada Edición demon',
    price: 55.0,
    category: 'Accesorios',
    description: 'Malla respirable trasera, visera curva y parche bordado en relieve frontal.',
    isAvailable: true,
    hasStock: true,
    isFeatured: false,
    badges: ['Artesanal'],
    variants: [],
  },
  {
    id: 'prod-5',
    name: 'Billetera Minimalista Cuero Vegano',
    price: 49.0,
    category: 'Accesorios',
    description: 'Protección RFID, capacidad para 8 tarjetas y compartimento para billetes.',
    isAvailable: true,
    hasStock: true,
    isFeatured: false,
    badges: ['Vegano'],
    variants: [],
  },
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
    businessName: 'Tienda Pepe',
    email: 'pepe@tiendapepe.com',
    category: 'Calzado y Ropa Urbana',
    avatarChar: 'P',
    primaryColor: '#2f855a',
    phone: '+51912345678',
    description: 'Ropa urbana, calzado deportivo y accesorios de moda con entrega rápida.',
  },
  {
    slug: 'belisario',
    businessName: 'Belisario',
    email: 'contacto@belisario.pe',
    category: 'Gastronomía & Pollos a la Brasa',
    avatarChar: 'B',
    primaryColor: '#e76f24',
    phone: '+51987654321',
    description: 'El mejor sabor tradicional a la brasa, guarniciones y delivery directo.',
  },
  {
    slug: 'demon1',
    businessName: 'demon11',
    email: 'asoranaperu@gmail.com',
    category: 'Moda y accesorios',
    avatarChar: 'D',
    primaryColor: '#2a9d8f',
    phone: '+51963793190',
    description: 'Armá tu tienda y recibí los pedidos via WhatsApp.',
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
        // Construir StoreSettings completo fusionando base limpia con localData
        const baseClone: StoreSettings = JSON.parse(JSON.stringify(initialSettings));
        return {
          ...baseClone,
          ...localData,
          username: localData.username || effectiveSlug,
          orderFields: localData.orderFields ? JSON.parse(JSON.stringify(localData.orderFields)) : baseClone.orderFields,
          paymentMethods: localData.paymentMethods ? JSON.parse(JSON.stringify(localData.paymentMethods)) : baseClone.paymentMethods,
          coupons: localData.coupons ? JSON.parse(JSON.stringify(localData.coupons)) : baseClone.coupons,
          minOrder: localData.minOrder ? { ...baseClone.minOrder, ...localData.minOrder } : baseClone.minOrder,
          businessHoursSchedule: localData.businessHoursSchedule ? JSON.parse(JSON.stringify(localData.businessHoursSchedule)) : baseClone.businessHoursSchedule,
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
      balance: 0,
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

  // 4. Si es un slug dinámico pero existe en lista de tiendas registradas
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

