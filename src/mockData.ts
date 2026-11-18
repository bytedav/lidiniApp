import { 
  Product, 
  StoreSettings, 
  OrderField, 
  OrderFieldSystemKey,
  Coupon, 
  PaymentMethodsConfig, 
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

export const DEFAULT_DELIVERY_OPTIONS = ['Retiro en el comercio', 'Envío a domicilio'];

/**
 * Mantiene ambas opciones de entrega y coloca primero la elegida por defecto
 * (la tienda pública toma `options[0]` como selección inicial).
 */
export const resolveDeliveryOptionsOrder = (options?: string[] | null): string[] => {
  const [retiro, envio] = DEFAULT_DELIVERY_OPTIONS;
  const first = (options?.[0] || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (first.includes('envio') || first.includes('domicilio')) {
    return [envio, retiro];
  }
  return [retiro, envio];
};

/** Textos fijos que se muestran bajo el título de cada campo base. */
export const SYSTEM_FIELD_DESCRIPTIONS: Record<string, string> = {
  nombre: 'Permite a tus clientes escribir su nombre en el pedido',
  pago: 'Esta opción podrás modificarla desde - métodos de pago -.',
  direccion: 'Permite a tus clientes indicar donde desean recibir el pedido',
  aclaraciones: 'Permite a tus clientes escribir alguna aclaración en su pedido',
};

const SYSTEM_KEYS = new Set<OrderFieldSystemKey>(['nombre', 'pago', 'entrega', 'direccion', 'aclaraciones']);

const normalizeOrderFieldName = (value?: string | null): string =>
  (value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export const resolveSystemKey = (f: { name?: string; id?: string; systemKey?: string | null }): OrderFieldSystemKey | null => {
  if (f.systemKey && SYSTEM_KEYS.has(f.systemKey as OrderFieldSystemKey)) {
    return f.systemKey as OrderFieldSystemKey;
  }
  if (f.id === 'f1') return 'nombre';
  if (f.id === 'f2') return 'pago';
  if (f.id === 'f3') return 'entrega';
  if (f.id === 'f4') return 'direccion';
  if (f.id === 'f5') return 'aclaraciones';
  const norm = normalizeOrderFieldName(f.name);
  if (norm === 'nombre completo') return 'nombre';
  if (norm === 'forma de pago' || norm === 'metodo de pago') return 'pago';
  if (norm === 'metodo de entrega') return 'entrega';
  if (norm === 'direccion de envio') return 'direccion';
  if (norm === 'aclaraciones del pedido') return 'aclaraciones';
  return null;
};

export const isDeliveryField = (f: { name?: string; id?: string; systemKey?: string | null }): boolean =>
  resolveSystemKey(f) === 'entrega';

/**
 * Campo "Forma de pago": está ligado a los métodos de pago de la tienda, por eso no se puede
 * editar (nombre, formato, nota ni eliminar); solo se puede activar y marcar como obligatorio.
 * También reconoce filas antiguas que quedaron guardadas sin systemKey pero con ese nombre.
 */
export const isPaymentField = (f: { name?: string; id?: string; systemKey?: string | null }): boolean =>
  resolveSystemKey(f) === 'pago';

export const isSystemOrderField = (f: { name?: string; id?: string; systemKey?: string | null }): boolean =>
  Boolean(resolveSystemKey(f));

/** Opciones que se guardan en BD para un campo del pedido (el de entrega nunca queda vacío). */
export const resolveOrderFieldOptions = (f: { name?: string; id?: string; systemKey?: string | null; options?: string[] }): string[] => {
  if (isDeliveryField(f)) return resolveDeliveryOptionsOrder(f.options);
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

export const ensureDefaultOrderFields = (fields?: OrderField[] | null): OrderField[] => {
  if (!fields || fields.length === 0) {
    return JSON.parse(JSON.stringify(initialOrderFields));
  }
  const seenKeys = new Set<OrderFieldSystemKey>();
  const normalized: OrderField[] = [];
  for (const raw of fields) {
    const sysKey = resolveSystemKey(raw);
    if (sysKey) {
      if (seenKeys.has(sysKey)) continue;
      seenKeys.add(sysKey);
      const def = initialOrderFields.find((d) => d.systemKey === sysKey);
      normalized.push({
        ...raw,
        systemKey: sysKey,
        name: raw.name?.trim() || def?.name || '',
        type: sysKey === 'pago' || sysKey === 'entrega' ? 'radio' : sysKey === 'aclaraciones' ? 'textarea' : 'text',
        description: SYSTEM_FIELD_DESCRIPTIONS[sysKey] ?? raw.description ?? '',
        options: sysKey === 'entrega' ? resolveDeliveryOptionsOrder(raw.options) : raw.options || [],
        shippingService: sysKey === 'entrega' ? (raw.shippingService || 'costo-fijo') : raw.shippingService,
      });
    } else {
      normalized.push({ ...raw, systemKey: null });
    }
  }
  const result = [...normalized];
  for (let idx = 0; idx < initialOrderFields.length; idx++) {
    const def = initialOrderFields[idx];
    if (!def.systemKey || seenKeys.has(def.systemKey)) continue;
    const item: OrderField = { ...def, options: def.options ? [...def.options] : [] };
    // Insert right after the closest preceding default field present in result,
    // or right before the closest following default field present in result.
    let insertAt = -1;
    for (let prev = idx - 1; prev >= 0; prev--) {
      const prevKey = initialOrderFields[prev].systemKey;
      const pos = result.findIndex((r) => r.systemKey === prevKey);
      if (pos >= 0) {
        insertAt = pos + 1;
        break;
      }
    }
    if (insertAt < 0) {
      for (let next = idx + 1; next < initialOrderFields.length; next++) {
        const nextKey = initialOrderFields[next].systemKey;
        const pos = result.findIndex((r) => r.systemKey === nextKey);
        if (pos >= 0) {
          insertAt = pos;
          break;
        }
      }
    }
    if (insertAt >= 0) {
      result.splice(insertAt, 0, item);
    } else {
      result.push(item);
    }
  }
  return result;
};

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

export const createDefaultDeliveryType = (template: ShippingDeliveryTemplate = 'motorizado'): ShippingDeliveryType => {
  const id = `dt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const defaultSchedules = [
    { id: `sp-${id}-1`, from: '00:00', to: '13:00', promise: 'Llega hoy antes de las 6pm' },
    { id: `sp-${id}-2`, from: '13:00', to: '00:00', promise: 'Llega al día siguiente' },
  ];

  if (template === 'recojo_tienda') {
    return {
      id,
      template: 'recojo_tienda',
      isReady: false,
      costMode: 'gratis',
      deliveryDaysMode: 'Todos los días',
      deliverySchedules: defaultSchedules,
      pickupPointName: '',
      pickupAddress: '',
      pickupMapsUrl: '',
      pickupHours: JSON.parse(JSON.stringify(DEFAULT_PICKUP_HOURS)),
      pickupReadyValue: '2',
      pickupReadyUnit: 'horas',
      pickupCutoffTime: 'Sin hora de corte',
      pickupPromiseText: 'Tu pedido queda listo en 2 horas dentro de nuestro horario de atención.',
      pickupPromiseAuto: true,
      paymentAhead: true,
      paymentOnDelivery: false,
      allowPartialPayments: false,
      partialPaymentUnit: '%',
      partialPaymentMin: '',
      requiredFields: ['nombre', 'telefono'],
      customGuideField: '',
      additionalRules: '',
    };
  }

  if (template === 'shalom') {
    return {
      id,
      template: 'shalom',
      isReady: false,
      costMode: 'transportista',
      fixedCost: '',
      minCost: '',
      maxCost: '',
      freeShippingFrom: '',
      carrierReference: '',
      deliveryDaysMode: 'Todos los días',
      deliverySchedules: defaultSchedules,
      otherSchedulesNote: '',
      paymentAhead: true,
      paymentOnDelivery: false,
      allowPartialPayments: false,
      partialPaymentUnit: '%',
      partialPaymentMin: '',
      requiredFields: ['nombre', 'telefono', 'dni', 'ciudad_departamento', 'agencia_recojo'],
      customGuideField: '',
      additionalRules: '',
    };
  }

  if (template === 'olva') {
    return {
      id,
      template: 'olva',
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
      paymentAhead: true,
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
    paymentOnDelivery: true,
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
        ...createDefaultDeliveryType('shalom'),
        id: 'dt-prov-shalom',
        isReady: true,
      },
    ],
  },
];

export const createDefaultPaymentPageConfig = (pm?: PaymentMethodsConfig): PaymentPageConfig => {
  const manualMethods: ManualPaymentMethod[] = [];

  const yapePhone = pm?.yapePlin?.phone?.trim() || '';
  const yapeHolder = (pm?.yapePlin?.accountHolder || pm?.yapePlin?.holderName || '').trim();
  const yapeInstructions = yapePhone
    ? `Yape al número ${yapePhone}${yapeHolder ? ` a nombre de ${yapeHolder}` : ''}.`
    : '';

  manualMethods.push({
    id: 'pm-yape-default',
    name: 'YAPE',
    instructions: yapeInstructions,
    category: 'Billetera digital',
    isActive: Boolean(pm?.yapePlin?.isActive),
  });

  if (pm?.transfer?.isActive || pm?.transfer?.accountNumber) {
    const parts = [
      pm.transfer.accountNumber ? `Cuenta: ${pm.transfer.accountNumber}` : '',
      pm.transfer.cciOrAlias ? `CCI: ${pm.transfer.cciOrAlias}` : '',
      pm.transfer.accountHolder ? `Titular: ${pm.transfer.accountHolder}` : '',
    ].filter(Boolean);
    manualMethods.push({
      id: 'pm-transfer-default',
      name: pm.transfer.bankName?.trim() || 'Transferencia',
      instructions: parts.join(' · '),
      category: 'Transferencia bancaria',
      isActive: Boolean(pm.transfer.isActive),
    });
  }

  if (pm?.cash?.isActive) {
    manualMethods.push({
      id: 'pm-cash-default',
      name: 'Efectivo',
      instructions: pm.cash.instructions || 'Pago en efectivo al recibir el pedido.',
      category: 'Efectivo',
      isActive: true,
    });
  }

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
  shippingZones: createDefaultShippingZones(),
  shalomIntegration: { isConnected: false, accountUser: '', originAgency: '', connectedAt: null },
  paymentConfig: createDefaultPaymentPageConfig(initialPaymentMethods),
  primaryColor: '#1e5144',
  isDarkMode: false,
  hideDecimals: false,
  groupingMode: 'fluida',
  layoutBlock: 'horizontal',
  bannerUrl: '',
  mobileBannerUrl: '',
  logoUrl: '',
  orderFields: initialOrderFields,
  paymentMethods: initialPaymentMethods,
  coupons: [],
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
