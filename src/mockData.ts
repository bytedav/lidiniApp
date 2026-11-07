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

export const initialCoupons: Coupon[] = [];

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
      option: 'Ninguna opción',
      unit: 'S/',
      amount: '',
      clientNote: '',
    },
  },
  transfer: {
    isActive: false,
    bankName: '',
    accountHolder: '',
    accountNumber: '',
    cciOrAlias: '',
    adjustment: {
      type: 'none',
      value: 0,
      clientNote: '',
    },
    fieldConfig: {
      option: 'Ninguna opción',
      unit: 'S/',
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
      unit: 'S/',
      amount: '',
      clientNote: '',
    },
  },
  yapePlin: {
    isActive: false,
    phone: '',
    holderName: '',
    adjustment: {
      type: 'none',
      value: 0,
      clientNote: '',
    },
  },
};

export const initialMinOrder: MinimumOrderConfig = {
  general: 0,
  pickup: 0,
  delivery: 0,
};

export const initialTransactions: BalanceTransaction[] = [];

export const initialOrders: Order[] = [];

export const initialSubscriptionData = {
  planName: 'PRUEBA_GRATUITA',
  billingCycle: 'trimestral',
  planExpiryDate: '',
  planIsActive: true,
  isCancelled: false,
  productLimit: null,
};

export const initialSettings: StoreSettings = {
  businessName: '',
  username: '',
  description: '',
  category: 'Moda y accesorios',
  whatsappNumber: '',
  isWhatsappVerified: false,
  personalPhone: '',
  isPersonalPhoneVerified: false,
  country: 'Perú',
  email: '',
  address: '',
  highlightMessage: '',
  keywords: '',
  hasBusinessHours: false,
  businessHoursTimezone: 'America/Lima',
  businessHoursSchedule: initialSchedule,
  facebookPage: '',
  instagramUser: '',
  twitterUser: '',
  tiktokUser: '',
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
  coupons: [],
  minOrder: initialMinOrder,
  deliveryCost: 0,
  balance: 0,
  transactions: [],
  links: [],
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

export const initialProducts: Product[] = [];

export const initialCategories: string[] = [];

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

export const availableStores: StoreProfile[] = [];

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

      // Si es un comercio registrado en la lista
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
      console.warn('Error leyendo localStore en getStoreDataBySlug:', e);
    }
  }

  return null;
};
