export type MainTab = 
  | 'inicio' 
  | 'productos' 
  | 'reportes' 
  | 'configuracion' 
  | 'promocionar';

export type AppScreen = 
  | 'dashboard' 
  | 'login'
  | 'signup'
  | 'welcome'
  | 'auth-result'
  | 'admin';

export type InicioSubTab = 'general' | 'pedidos';

export type ReportesSubTab = 
  | 'resumen' 
  | 'productos' 
  | 'categorias' 
  | 'metodos-pago' 
  | 'metodos-envio';

export type ConfiguracionSubTab = 
  | 'informacion-general' 
  | 'cuenta' 
  | 'personalizacion' 
  | 'campos-adicionales' 
  | 'metodos-pago' 
  | 'cupones';

export type PromocionarSubTab = 
  | 'compartir' 
  | 'disenos-impresos';

export interface ProductVariantOption {
  id: string;
  name: string;
  price: number;
  hasStock: boolean;
  stockQuantity?: number;
  visible: boolean;
}

export interface ProductVariant {
  id: string;
  title: string;
  isRequired: boolean;
  selectionType: 'una' | 'ilimitadas' | 'definir';
  minSelections?: number;
  maxSelections?: number;
  options: ProductVariantOption[];
}

export interface Product {
  id: string;
  name: string;
  price: number;
  category: string;
  description?: string;
  imageUrl?: string;
  images?: string[];
  productType?: 'Disponible:' | 'Sin stock:' | 'Promocional:' | 'A consultar:' | 'Variante:' | 'Oculto:' | string;
  isAvailable: boolean;
  hasStock: boolean;
  stockQuantity?: number;
  manageStock?: boolean;
  previousPrice?: number;
  baseProduct?: string;
  isFeatured: boolean;
  badges: string[];
  isArchived?: boolean;
  variants: ProductVariant[];
  weight?: string;
  depth?: string;
  height?: string;
  width?: string;
}

export interface OrderFieldOption {
  label: string;
  note?: string;
}

export interface OrderField {
  id: string;
  name: string;
  isActive: boolean;
  isRequired: boolean;
  description?: string;
  clientNote?: string;
  type?: 'text' | 'textarea' | 'radio' | 'note';
  options?: string[];
  optionsWithNotes?: OrderFieldOption[];
  shippingService?: 'sin-cargo' | 'coordinar' | 'costo-fijo';
  fixedShippingCost?: number;
}

export interface Coupon {
  id: string;
  code: string;
  title?: string;
  description?: string;
  type: 'percentage' | 'fixed';
  value: number;
  minPurchase?: number;
  expirationDate?: string | Date | null;
  isActive: boolean;
}

export interface PaymentMethodAdjustment {
  type: 'none' | 'discount_pct' | 'surcharge_pct' | 'discount_fixed' | 'surcharge_fixed';
  value?: number;
  clientNote?: string;
}

export type PaymentAdjustmentOption = 'Ninguna opción' | 'Descuento' | 'Recargo';
export type PaymentAdjustmentUnit = 'S/' | '%' | '$';

export interface PaymentOptionAdjustment {
  option: PaymentAdjustmentOption;
  unit: PaymentAdjustmentUnit;
  amount: string;
  clientNote: string;
}

export interface PaymentMethodsConfig {
  cash: {
    isActive: boolean;
    instructions?: string;
    adjustment?: PaymentMethodAdjustment;
    fieldConfig?: PaymentOptionAdjustment;
  };
  transfer: {
    isActive: boolean;
    bankName?: string;
    accountHolder?: string;
    accountNumber?: string;
    cciOrAlias?: string;
    adjustment?: PaymentMethodAdjustment;
    fieldConfig?: PaymentOptionAdjustment;
  };
  coordinate: {
    isActive: boolean;
    instructions?: string;
    adjustment?: PaymentMethodAdjustment;
    fieldConfig?: PaymentOptionAdjustment;
  };
  yapePlin?: {
    isActive: boolean;
    phone?: string;
    holderName?: string;
    adjustment?: PaymentMethodAdjustment;
    fieldConfig?: PaymentOptionAdjustment;
  };
}

export interface MinimumOrderConfig {
  general: number;
  pickup?: number;
  delivery?: number;
}

export interface CustomLink {
  id: string;
  title: string;
  url: string;
}

export type DayScheduleMode = 'con-horarios' | 'abierto-24h' | 'cerrado';

export interface TimeRange {
  id: string;
  open: string;
  close: string;
}

export type DayOfWeek = 'Lunes' | 'Martes' | 'Miércoles' | 'Jueves' | 'Viernes' | 'Sábado' | 'Domingo';

export interface DaySchedule {
  day: DayOfWeek;
  mode: DayScheduleMode;
  ranges: TimeRange[];
}

export type GroupingMode = 'fluida' | 'colapsada';
export type LayoutBlock = 'vertical' | 'horizontal';

export interface StoreSettings {
  id?: string;
  businessName: string;
  username: string;
  description: string;
  category: string;
  whatsappNumber: string;
  personalPhone: string;
  country: string;
  email: string;
  address: string;
  highlightMessage: string;
  keywords: string;
  hasBusinessHours: boolean;
  businessHoursTimezone?: string;
  businessHoursSchedule?: DaySchedule[];
  facebookPage: string;
  instagramUser: string;
  twitterUser: string;
  tiktokUser: string;
  primaryColor: string;
  isDarkMode: boolean;
  hideDecimals: boolean;
  groupingMode: GroupingMode;
  layoutBlock: LayoutBlock;
  logoUrl?: string;
  bannerUrl?: string;
  mobileBannerUrl?: string;
  orderFields: OrderField[];
  paymentMethods: PaymentMethodsConfig;
  coupons: Coupon[];
  minOrder: MinimumOrderConfig;
  deliveryCost?: number;
  links?: CustomLink[];
  balance?: number;
  transactions?: BalanceTransaction[];
  isDisabled?: boolean;
  disabledReason?: string;
  isWhatsappVerified?: boolean;
  isPersonalPhoneVerified?: boolean;
}

export interface BalanceTransaction {
  id: string;
  storeId?: string;
  type: 'recarga_yape' | 'recarga_transferencia' | 'pago_plan' | 'recarga_manual_admin' | 'ajuste_admin';
  title: string;
  amount: number;
  bonusAmount?: number;
  totalCredit?: number;
  date: string | Date;
  status: 'completado' | 'pendiente_verificacion' | 'rechazado';
  receiptUrl?: string;
  receiptName?: string;
  operationCode?: string;
  planName?: string;
  approvedAt?: string | Date | null;
  adminNotes?: string | null;
  adminUserId?: string | null;
}

export type OrderStatus = 
  | 'Pendiente' 
  | 'Confirmado' 
  | 'Cobrado' 
  | 'Enviado' 
  | 'Entregado' 
  | 'Cancelado' 
  | 'Rechazado' 
  | 'Histórico';

export interface OrderItem {
  id: string;
  orderId?: string;
  productId?: string | null;
  name: string;
  price: number;
  quantity: number;
  /** IDs de las opciones de variante elegidas (para descontar su stock por pedido) */
  variantOptionIds?: string[];
}

export interface Order {
  id: string;
  dateStr: string | Date;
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

export type Role = 'user' | 'admin' | 'superadmin';
export type NewsTargetAudience = 'todos' | 'inicial' | 'comercial' | 'premium';
export type NewsBadge =
  | 'NUEVO'
  | 'MEJORA'
  | 'ACTUALIZACION'
  | 'AVISO'
  | 'IMPORTANTE'
  | 'MANTENIMIENTO'
  | 'PROMO';
export type AdminAuditAction = 
  | 'AGREGAR_SALDO'
  | 'AGREGAR_SALDO_MANUAL'
  | 'EDITAR_PLAN'
  | 'DESACTIVAR_EMPRESA'
  | 'ACTIVAR_EMPRESA'
  | 'ELIMINAR_EMPRESA'
  | 'CREAR_NOVEDAD'
  | 'PUBLICAR_NOVEDAD'
  | 'EDITAR_NOVEDAD'
  | 'ELIMINAR_NOVEDAD'
  | 'APROBAR_RECARGA'
  | 'RECHAZAR_RECARGA';

export type AdminAuditTargetEntity =
  | 'Store'
  | 'Plan'
  | 'PlanConfig'
  | 'News'
  | 'NewsItem'
  | 'User'
  | 'BalanceTransaction';

export interface PlanPricingDetail {
  monthlyRatePEN: number;
  monthlyRateCents: number;
  totalPricePEN: number;
  totalPriceCents: number;
  originalPricePEN: number;
  originalPriceCents: number;
  discountPercent: number;
}

export interface PlanDefinition {
  id: 'inicial' | 'comercial' | 'premium';
  name: 'PLAN INICIAL' | 'PLAN COMERCIAL' | 'PLAN PREMIUM';
  maxProducts: string;
  badgeBg: string;
  badgeText: string;
  pricing: {
    mensual: PlanPricingDetail;
    trimestral: PlanPricingDetail;
    anual: PlanPricingDetail;
  };
}

export const PLANS_CONFIG: Record<'inicial' | 'comercial' | 'premium', PlanDefinition> = {
  inicial: {
    id: 'inicial',
    name: 'PLAN INICIAL',
    maxProducts: 'Hasta 25 productos.',
    badgeBg: 'bg-[#86efac]',
    badgeText: 'text-slate-800',
    pricing: {
      mensual: {
        monthlyRatePEN: 15.00,
        monthlyRateCents: 1500,
        totalPricePEN: 15.00,
        totalPriceCents: 1500,
        originalPricePEN: 15.00,
        originalPriceCents: 1500,
        discountPercent: 0,
      },
      trimestral: {
        monthlyRatePEN: 15.00,
        monthlyRateCents: 1500,
        totalPricePEN: 45.00,
        totalPriceCents: 4500,
        originalPricePEN: 57.00,
        originalPriceCents: 5700,
        discountPercent: 21,
      },
      anual: {
        monthlyRatePEN: 14.00,
        monthlyRateCents: 1400,
        totalPricePEN: 168.00,
        totalPriceCents: 16800,
        originalPricePEN: 228.00,
        originalPriceCents: 22800,
        discountPercent: 26,
      },
    },
  },
  comercial: {
    id: 'comercial',
    name: 'PLAN COMERCIAL',
    maxProducts: 'Hasta 50 productos.',
    badgeBg: 'bg-[#ff7b72]',
    badgeText: 'text-white',
    pricing: {
      mensual: {
        monthlyRatePEN: 30.00,
        monthlyRateCents: 3000,
        totalPricePEN: 30.00,
        totalPriceCents: 3000,
        originalPricePEN: 30.00,
        originalPriceCents: 3000,
        discountPercent: 0,
      },
      trimestral: {
        monthlyRatePEN: 25.50,
        monthlyRateCents: 2550,
        totalPricePEN: 76.50,
        totalPriceCents: 7650,
        originalPricePEN: 90.00,
        originalPriceCents: 9000,
        discountPercent: 15,
      },
      anual: {
        monthlyRatePEN: 22.50,
        monthlyRateCents: 2250,
        totalPricePEN: 270.00,
        totalPriceCents: 27000,
        originalPricePEN: 360.00,
        originalPriceCents: 36000,
        discountPercent: 25,
      },
    },
  },
  premium: {
    id: 'premium',
    name: 'PLAN PREMIUM',
    maxProducts: 'Sin límite.',
    badgeBg: 'bg-[#a855f7]',
    badgeText: 'text-white',
    pricing: {
      mensual: {
        monthlyRatePEN: 60.00,
        monthlyRateCents: 6000,
        totalPricePEN: 60.00,
        totalPriceCents: 6000,
        originalPricePEN: 60.00,
        originalPriceCents: 6000,
        discountPercent: 0,
      },
      trimestral: {
        monthlyRatePEN: 51.00,
        monthlyRateCents: 5100,
        totalPricePEN: 153.00,
        totalPriceCents: 15300,
        originalPricePEN: 180.00,
        originalPriceCents: 18000,
        discountPercent: 15,
      },
      anual: {
        monthlyRatePEN: 45.00,
        monthlyRateCents: 4500,
        totalPricePEN: 540.00,
        totalPriceCents: 54000,
        originalPricePEN: 720.00,
        originalPriceCents: 72000,
        discountPercent: 25,
      },
    },
  },
};

