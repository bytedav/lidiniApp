import { 
  Product, 
  StoreSettings, 
  PaymentPageConfig,
  ManualPaymentMethod,
  MinimumOrderConfig, 
  DaySchedule, 
  BalanceTransaction,
  Order,
  PickupDaySchedule,
  ShippingDeliveryTemplate,
  ShippingDeliveryType,
  ShippingZone
} from './types';
import { LIMA_METROPOLITANA_DISTRICTS, LIMA_PROVINCIAS, PROVINCIAS_DEPARTAMENTOS } from './data/peruRegions';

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

const normalizeDayKey = (value?: string | null): string =>
  (value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export const normalizeBusinessHoursSchedule = (rawSchedules?: any[] | null): DaySchedule[] => {
  const byDay = new Map<string, any>();
  if (Array.isArray(rawSchedules)) {
    for (const s of rawSchedules) {
      if (!s || !s.day) continue;
      const key = normalizeDayKey(String(s.day));
      if (key && !byDay.has(key)) {
        byDay.set(key, s);
      }
    }
  }

  return initialSchedule.map((def) => {
    const match = byDay.get(normalizeDayKey(def.day));
    if (!match) {
      return {
        day: def.day,
        mode: 'abierto-24h',
        ranges: def.ranges.map((r) => ({ ...r })),
      };
    }

    const rawMode = String(match.mode || '').trim().toLowerCase();
    const mode =
      rawMode === 'con_horarios' || rawMode === 'con-horarios'
        ? 'con-horarios'
        : rawMode === 'cerrado'
          ? 'cerrado'
          : 'abierto-24h';

    const rawRanges = Array.isArray(match.ranges)
      ? match.ranges
      : Array.isArray(match.timeRanges)
        ? match.timeRanges
        : Array.isArray(match.time_ranges)
          ? match.time_ranges
          : [];

    const mappedRanges = rawRanges
      .filter((r: any) => r && (r.open || r.close))
      .map((r: any, idx: number) => ({
        id: String(r.id || `r-${normalizeDayKey(def.day)}-${idx + 1}`),
        open: String(r.open || '09:00'),
        close: String(r.close || '18:00'),
      }));

    return {
      day: def.day,
      mode,
      ranges: mappedRanges.length > 0 ? mappedRanges : def.ranges.map((r) => ({ ...r })),
    };
  });
};

export const initialMinOrder: MinimumOrderConfig = {
  general: 0,
  pickup: 0,
  delivery: 0,
};

export const initialTransactions: BalanceTransaction[] = [];

export const initialOrders: Order[] = [];

export const DEFAULT_BUSINESS_CATEGORIES: string[] = [
  'Moda y accesorios',
  'Calzado y Marroquinería',
  'Gastronomía y Bebidas',
  'Panadería y Pastelería',
  'Supermercado y Almacén',
  'Licorería y Bebidas',
  'Tecnología',
  'Tecnología y Electrónica',
  'Automotriz y Motos',
  'Construcción',
  'Ferretería y Materiales',
  'Hogar y Decoración',
  'Muebles y Carpintería',
  'Belleza y Cuidado Personal',
  'Salud y Farmacia',
  'Óptica y Accesorios',
  'Deportes y Fitness',
  'Mascotas y Veterinaria',
  'Juguetes y Bebés',
  'Librería y Papelería',
  'Flores y Regalos',
  'Joyería y Relojería',
  'Arte y Artesanías',
  'Agropecuario y Jardinería',
  'Educación y Cursos',
  'Turismo y Eventos',
  'Servicios',
  'Otro rubro',
];

export const initialSubscriptionData = {
  planName: 'PLAN_GRATUITO',
  billingCycle: 'mensual',
  planExpiryDate: null as string | null,
  planIsActive: true,
  isCancelled: false,
  productLimit: 25,
};

export const DEFAULT_PICKUP_HOURS: PickupDaySchedule[] = [
  { day: 'Lun', isOpen: true, slots: [{ id: 'pk-lun-1', open: '09:00', close: '18:00' }] },
  { day: 'Mar', isOpen: true, slots: [{ id: 'pk-mar-1', open: '09:00', close: '18:00' }] },
  { day: 'Mié', isOpen: true, slots: [{ id: 'pk-mie-1', open: '09:00', close: '18:00' }] },
  { day: 'Jue', isOpen: true, slots: [{ id: 'pk-jue-1', open: '09:00', close: '18:00' }] },
  { day: 'Vie', isOpen: true, slots: [{ id: 'pk-vie-1', open: '09:00', close: '18:00' }] },
  { day: 'Sáb', isOpen: true, slots: [{ id: 'pk-sab-1', open: '09:00', close: '18:00' }] },
  { day: 'Dom', isOpen: false, slots: [{ id: 'pk-dom-1', open: '09:00', close: '18:00' }] },
];

const PICKUP_DAY_ORDER: Array<PickupDaySchedule['day']> = [
  'Lun',
  'Mar',
  'Mié',
  'Jue',
  'Vie',
  'Sáb',
  'Dom',
];

const normalizePickupDayKey = (rawDay: string): PickupDaySchedule['day'] | string => {
  const low = rawDay.trim().toLowerCase();
  if (low.startsWith('lun')) return 'Lun';
  if (low.startsWith('mar')) return 'Mar';
  if (low.startsWith('mi')) return 'Mié';
  if (low.startsWith('jue')) return 'Jue';
  if (low.startsWith('vie')) return 'Vie';
  if (low.startsWith('s')) return 'Sáb';
  if (low.startsWith('dom')) return 'Dom';
  return rawDay.trim();
};

export const derivePickupDaysMode = (
  pickupHours?: Array<{ day?: string; isOpen?: boolean }>
): string => {
  if (!Array.isArray(pickupHours) || pickupHours.length === 0) return '';
  const openSet = new Set(
    pickupHours
      .filter((ph) => ph && ph.isOpen !== false && ph.day)
      .map((ph) => normalizePickupDayKey(String(ph.day)))
  );
  const openDays = PICKUP_DAY_ORDER.filter((d) => openSet.has(d));
  if (openDays.length === 0) return '';
  if (openDays.length === 7) return 'Todos los días';
  if (openDays.join(',') === 'Lun,Mar,Mié,Jue,Vie') return 'Lunes a Viernes';
  if (openDays.join(',') === 'Lun,Mar,Mié,Jue,Vie,Sáb') return 'Lunes a Sábado';
  const indices = openDays.map((d) => PICKUP_DAY_ORDER.indexOf(d));
  const isContiguous = indices.every((idx, i) => i === 0 || idx === indices[i - 1] + 1);
  if (isContiguous && openDays.length >= 3) {
    return `${openDays[0]} - ${openDays[openDays.length - 1]}`;
  }
  return openDays.join(', ');
};

export const DEFAULT_COURIER_NAMES: Partial<Record<ShippingDeliveryTemplate, string>> = {
  olva: 'Olva Courier',
  shalom: 'Shalom',
};

export const normalizeDeliveryTypeForClient = (dt: ShippingDeliveryType): ShippingDeliveryType => {
  const isPickup = dt.template === 'recojo_tienda';
  const defaultCourierName = DEFAULT_COURIER_NAMES[dt.template];
  const cleanCustomName = (dt.customName || '').trim();
  const paymentAhead = Boolean(dt.paymentAhead);
  const paymentOnDelivery = paymentAhead ? false : Boolean(dt.paymentOnDelivery);
  const allowPartialPayments = paymentAhead ? Boolean(dt.allowPartialPayments) : false;

  return {
    ...dt,
    customName:
      cleanCustomName || (defaultCourierName ? defaultCourierName : dt.customName),
    deliveryDaysMode: isPickup
      ? derivePickupDaysMode(dt.pickupHours)
      : dt.deliveryDaysMode || 'Todos los días',
    deliverySchedules: isPickup
      ? []
      : Array.isArray(dt.deliverySchedules)
        ? dt.deliverySchedules
        : [],
    otherSchedulesNote: isPickup ? '' : dt.otherSchedulesNote,
    paymentAhead,
    paymentOnDelivery,
    allowPartialPayments,
    partialPaymentMin: allowPartialPayments ? dt.partialPaymentMin || '' : '',
  };
};

export const createDefaultDeliveryType = (template: ShippingDeliveryTemplate = 'motorizado'): ShippingDeliveryType => {
  const id = `dt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const defaultSchedules = [
    { id: `sp-${id}-1`, from: '00:00', to: '13:00', promise: 'Llega hoy antes de las 6pm' },
    { id: `sp-${id}-2`, from: '13:00', to: '00:00', promise: 'Llega al día siguiente' },
  ];

  if (template === 'recojo_tienda') {
    const defaultHours: PickupDaySchedule[] = JSON.parse(JSON.stringify(DEFAULT_PICKUP_HOURS));
    return {
      id,
      template: 'recojo_tienda',
      isReady: false,
      costMode: 'gratis',
      deliveryDaysMode: derivePickupDaysMode(defaultHours),
      deliverySchedules: [],
      pickupPointName: '',
      pickupAddress: '',
      pickupMapsUrl: '',
      pickupHours: defaultHours,
      pickupReadyValue: '2',
      pickupReadyUnit: 'horas',
      pickupCutoffTime: 'Sin hora de corte',
      pickupPromiseText: 'Tu pedido queda listo en 2 horas dentro de nuestro horario de atención.',
      pickupPromiseAuto: true,
      paymentAhead: false,
      paymentOnDelivery: false,
      allowPartialPayments: false,
      partialPaymentUnit: '%',
      partialPaymentMin: '',
      requiredFields: ['nombre', 'telefono'],
      customGuideField: '',
      additionalRules: '',
    };
  }

  if (template === 'olva' || template === 'shalom') {
    return {
      id,
      template,
      customName: template === 'olva' ? 'Olva Courier' : 'Shalom',
      isReady: false,
      costMode: 'fijo',
      fixedCost: '15',
      minCost: '',
      maxCost: '',
      freeShippingFrom: '',
      carrierReference: '',
      deliveryDaysMode: 'Todos los días',
      deliverySchedules: defaultSchedules,
      otherSchedulesNote: '',
      paymentAhead: false,
      paymentOnDelivery: false,
      allowPartialPayments: false,
      partialPaymentUnit: '%',
      partialPaymentMin: '',
      requiredFields: ['nombre', 'telefono', 'dni', 'direccion', 'ciudad_departamento'],
      customGuideField: '',
      additionalRules: '',
    };
  }

  return {
    id,
    template,
    customName: template === 'personalizado' ? '' : undefined,
    isReady: false,
    costMode: 'fijo',
    fixedCost: '10',
    minCost: '',
    maxCost: '',
    freeShippingFrom: '',
    carrierReference: '',
    deliveryDaysMode: 'Todos los días',
    deliverySchedules: defaultSchedules,
    otherSchedulesNote: '',
    paymentAhead: false,
    paymentOnDelivery: false,
    allowPartialPayments: false,
    partialPaymentUnit: '%',
    partialPaymentMin: '',
    requiredFields: ['nombre', 'telefono', 'direccion', 'ubicacion'],
    customGuideField: '',
    additionalRules: '',
  };
};

export const createDefaultShippingZones = (): ShippingZone[] => [
  {
    id: 'zone-lima-default',
    name: 'Lima',
    isActive: true,
    regions: [...LIMA_METROPOLITANA_DISTRICTS],
    deliveryTypes: [
      {
        ...createDefaultDeliveryType('motorizado'),
        id: 'dt-lima-motorizado',
        isReady: true,
      },
    ],
  },
  {
    id: 'zone-provincias-default',
    name: 'Provincias',
    isActive: true,
    regions: [...LIMA_PROVINCIAS, ...PROVINCIAS_DEPARTAMENTOS],
    deliveryTypes: [
      {
        ...createDefaultDeliveryType('olva'),
        id: 'dt-prov-olva',
        isReady: true,
      },
    ],
  },
];

export const createDefaultPaymentPageConfig = (): PaymentPageConfig => {
  const manualMethods: ManualPaymentMethod[] = [
    {
      id: 'pm-yape-default',
      name: 'YAPE',
      instructions: '',
      category: 'Billetera digital',
      isActive: false,
      qrAttachmentEnabled: false,
      qrImages: [],
    },
  ];

  return {
    onlinePaymentEnabled: false,
    mercadoPagoConnected: false,
    mercadoPagoAccountLabel: '',
    mercadoPagoConnectedAt: null,
    paymentTiming: 'al_confirmar',
    manualMethods,
    qrAttachmentEnabled: false,
    qrImages: [],
    notifyNewReceipts: false,
    notifyBuyerRejection: true,
  };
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
  targetAudience: '',
  websiteUrl: '',
  lastPublishedAt: '',
  currency: 'PEN',
  shippingZones: createDefaultShippingZones(),
  paymentConfig: createDefaultPaymentPageConfig(),
  primaryColor: '#1e5144',
  isDarkMode: false,
  hideDecimals: false,
  groupingMode: 'fluida',
  layoutBlock: 'horizontal',
  bannerUrl: '',
  mobileBannerUrl: '',
  logoUrl: '',
  minOrder: initialMinOrder,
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
  { id: 'combo', label: 'Combo', emoji: '📦' },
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
