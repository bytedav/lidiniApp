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
  | 'welcome';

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
  expirationDate?: string;
  isActive: boolean;
}

export interface PaymentMethodAdjustment {
  type: 'none' | 'discount_pct' | 'surcharge_pct' | 'discount_fixed' | 'surcharge_fixed';
  value?: number;
  clientNote?: string;
}

export type PaymentAdjustmentOption = 'Ninguna opción' | 'Descuento' | 'Recargo';
export type PaymentAdjustmentUnit = '$' | '%';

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
  isWhatsappVerified?: boolean;
  isPersonalPhoneVerified?: boolean;
}

export interface BalanceTransaction {
  id: string;
  type: 'recarga_yape' | 'recarga_transferencia' | 'pago_plan';
  title: string;
  amount: number;
  bonusAmount?: number;
  totalCredit?: number;
  date: string;
  status: 'completado' | 'pendiente_verificacion' | 'rechazado';
  receiptUrl?: string;
  receiptName?: string;
  operationCode?: string;
  planName?: string;
  approvedAt?: string;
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
  name: string;
  price: number;
  quantity: number;
}

export interface Order {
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
