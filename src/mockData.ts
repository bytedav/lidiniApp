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
    mode: 'abierto-24h',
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

export const DEFAULT_DELIVERY_OPTIONS = ['Retiro en el comercio', 'Envío a domicilio'];

/** Textos fijos que se muestran bajo el título de cada campo base. */
export const SYSTEM_FIELD_DESCRIPTIONS: Record<string, string> = {
  nombre: 'Permite a tus clientes escribir su nombre en el pedido',
  pago: 'Esta opción podrás modificarla desde - métodos de pago -.',
  direccion: 'Permite a tus clientes indicar donde desean recibir el pedido',
  aclaraciones: 'Permite a tus clientes escribir alguna aclaración en su pedido',
};

const isDeliveryField = (f: { name?: string; id?: string; systemKey?: string | null }) =>
  f.systemKey === 'entrega' || (f.name || '').trim().toLowerCase() === 'método de entrega' || f.id === 'f3';

/**
 * Campo "Forma de pago": está ligado a los métodos de pago de la tienda, por eso no se puede
 * editar (nombre, formato, nota ni eliminar); solo se puede activar y marcar como obligatorio.
 * También reconoce filas antiguas que quedaron guardadas sin systemKey pero con ese nombre.
 */
export const isPaymentField = (f: { name?: string; id?: string; systemKey?: string | null }): boolean =>
  f.systemKey === 'pago' ||
  (!f.systemKey && ['forma de pago', 'método de pago', 'metodo de pago'].includes((f.name || '').trim().toLowerCase())) ||
  f.id === 'f2';

/** Opciones que se guardan en BD para un campo del pedido (el de entrega nunca queda vacío). */
export const resolveOrderFieldOptions = (f: { name?: string; id?: string; systemKey?: string | null; options?: string[] }): string[] => {
  if (isDeliveryField(f)) return [...DEFAULT_DELIVERY_OPTIONS];
  return f.options || [];
};

export const initialOrderFields: OrderField[] = [
  { id: 'f1', systemKey: 'nombre', name: 'Nombre completo', isActive: true, isRequired: true, type: 'text', description: SYSTEM_FIELD_DESCRIPTIONS.nombre },
  { id: 'f2', systemKey: 'pago', name: 'Forma de pago', isActive: true, isRequired: true, type: 'radio', description: SYSTEM_FIELD_DESCRIPTIONS.pago },
  {
    id: 'f3', systemKey: 'entrega', name: 'Método de entrega', isActive: true, isRequired: false, type: 'radio',
    options: [...DEFAULT_DELIVERY_OPTIONS], shippingService: 'costo-fijo', description: '',
  },
  { id: 'f4', systemKey: 'direccion', name: 'Dirección de envío', isActive: false, isRequired: false, type: 'text', description: SYSTEM_FIELD_DESCRIPTIONS.direccion },
  { id: 'f5', systemKey: 'aclaraciones', name: 'Aclaraciones del pedido', isActive: false, isRequired: false, type: 'textarea', description: SYSTEM_FIELD_DESCRIPTIONS.aclaraciones },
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
    accountHolder: '',
    holderName: '',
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
};

export const initialMinOrder: MinimumOrderConfig = {
  general: 0,
  pickup: 0,
  delivery: 0,
};

export const initialTransactions: BalanceTransaction[] = [];

export const initialOrders: Order[] = [];

export const initialSubscriptionData = {
  planName: 'PLAN_GRATUITO',
  billingCycle: 'mensual',
  planExpiryDate: null as string | null,
  planIsActive: true,
  isCancelled: false,
  productLimit: 25,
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

export const getStoreDataBySlug = (_rawSlug: string): StoreSettings | null => {
  // Los datos siempre deben cargarse frescos desde la base de datos (PostgreSQL / Supabase).
  // No se utiliza localStorage para evitar mostrar productos o configuraciones desactualizados.
  return null;
};
