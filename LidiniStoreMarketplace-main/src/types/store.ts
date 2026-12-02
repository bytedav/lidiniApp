export interface VariantOption {
  id: string;
  variantId: string;
  name: string;
  price: string | number;
  hasStock?: boolean;
  stockQuantity?: number | null;
  manageStock?: boolean;
  visible?: boolean;
  sortOrder?: number;
  sku?: string | null;
  barcode?: string | null;
  imageUrl?: string | null;
}

export interface ProductWholesaleTier {
  id: string;
  productId: string;
  minQuantity: number;
  unitPrice: string | number;
  sortOrder?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductVariant {
  id: string;
  productId: string;
  title: string;
  isRequired: boolean;
  selectionType: 'una' | 'ilimitadas' | 'definir' | 'multiple';
  minSelections?: number | null;
  maxSelections?: number | null;
  sortOrder?: number;
  options: VariantOption[];
}

export interface Product {
  id: string;
  storeId: string;
  categoryId?: string | null;
  name: string;
  price: string | number;
  categoryName?: string;
  description?: string | null;
  images?: string[];
  productType?: string | null;
  isAvailable?: boolean;
  hasStock?: boolean;
  stockQuantity?: number | null;
  manageStock?: boolean | null;
  previousPrice?: string | number | null;
  isFeatured?: boolean;
  badges?: string[];
  isArchived?: boolean;
  sortOrder?: number;
  variants?: ProductVariant[];
  weight?: string | null;
  depth?: string | null;
  height?: string | null;
  width?: string | null;
  sku?: string | null;
  barcode?: string | null;
  wholesaleMinQuantity?: number;
  wholesaleMinMessage?: string | null;
  wholesaleSumVariants?: boolean;
  wholesaleTiers?: ProductWholesaleTier[];
}

export interface Category {
  id: string;
  storeId: string;
  name: string;
  sortOrder?: number;
  isVisible?: boolean;
  imageUrl?: string | null;
}

export interface ScheduleTimeRange {
  id?: string;
  scheduleId?: string;
  open?: string;
  close?: string;
  openTime?: string;
  closeTime?: string;
}

export interface DaySchedule {
  id: string;
  storeId: string;
  day?: string;
  dayOfWeek?: number;
  isOpen?: boolean;
  mode?: 'con_horarios' | 'abierto_24h' | 'cerrado';
  ranges: ScheduleTimeRange[];
}

export interface StorePaymentConfig {
  id: string;
  storeId: string;
  onlinePaymentEnabled: boolean;
  mercadoPagoConnected: boolean;
  mercadoPagoAccountLabel?: string;
  mercadoPagoConnectedAt?: string | null;
  paymentTiming: 'al_confirmar' | 'antes_enviar' | 'contraentrega';
  qrAttachmentEnabled: boolean;
  qrImages: string[];
  notifyNewReceipts?: boolean;
  notifyBuyerRejection?: boolean;
}

export interface StoreManualPaymentMethod {
  id: string;
  storeId: string;
  paymentConfigId?: string | null;
  name: string;
  instructions: string;
  category: string;
  isActive: boolean;
  qrAttachmentEnabled?: boolean;
  qrImages?: string[];
  sortOrder: number;
}

export interface ShippingSchedulePromise {
  id: string;
  deliveryTypeId: string;
  from: string;
  to: string;
  promise: string;
  sortOrder: number;
}

export interface ShippingPickupTimeSlot {
  id: string;
  pickupDayId: string;
  open: string;
  close: string;
  sortOrder: number;
}

export interface ShippingPickupDaySchedule {
  id: string;
  deliveryTypeId: string;
  day: string;
  isOpen: boolean;
  sortOrder: number;
  slots: ShippingPickupTimeSlot[];
}

export type ShippingDeliveryTemplate =
  | 'motorizado'
  | 'olva'
  | 'shalom'
  | 'recojo_tienda'
  | 'personalizado';

export type OrderStatus =
  | 'Pendiente'
  | 'Confirmado'
  | 'Cobrado'
  | 'Enviado'
  | 'Entregado'
  | 'Cancelado'
  | 'Rechazado'
  | 'Historico';

export type OrderWorkflowStage =
  | 'en_validacion'
  | 'en_preparacion'
  | 'listo_para_envio'
  | 'enviado'
  | 'entregado'
  | 'finalizado'
  | 'rechazado'
  | 'cancelado';

export type OrderPaymentCondition =
  | 'pendiente'
  | 'parcial'
  | 'completo'
  | 'por_validar'
  | 'contra_entrega';

export type OnlinePaymentStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'refunded'
  | 'cancelled'
  | 'expired';

export interface OrderOnlinePayment {
  id: string;
  storeId?: string;
  orderId?: string;
  provider: string;
  mpOrderId?: string | null;
  checkoutUrl?: string | null;
  providerPaymentId?: string | null;
  status: OnlinePaymentStatus;
  amount: number | string;
  feeAmount?: number | string | null;
  statusDetail?: string | null;
  idempotencyKey?: string;
  paidAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export type StoreDomainType = 'subdominio' | 'personalizado';

export type StoreDomainStatus = 'pendiente' | 'activo' | 'error';

export type StoreDomainSslStatus = 'pendiente' | 'validando' | 'activo' | 'error';

export interface StoreDomain {
  id: string;
  storeId: string;
  tipo: StoreDomainType;
  hostname: string;
  estado: StoreDomainStatus;
  sslEstado: StoreDomainSslStatus;
  canonicalRedirect: boolean;
  creadoEn?: string;
  verificadoEn?: string | null;
  updatedAt?: string;
}

export type StoreSuspensionReason =
  | 'owner_pause'
  | 'admin_suspension'
  | 'admin_deleted';

export type ShippingCostMode =
  | 'gratis'
  | 'fijo'
  | 'rango'
  | 'transportista';

export interface ShippingDeliveryType {
  id: string;
  zoneId: string;
  template: ShippingDeliveryTemplate;
  customName?: string | null;
  isReady: boolean;
  costMode: ShippingCostMode;
  fixedCost?: string | null;
  minCost?: string | null;
  maxCost?: string | null;
  freeShippingFrom?: string | null;
  carrierReference?: string | null;
  deliveryDaysMode: string;
  otherSchedulesNote?: string | null;
  pickupPointName?: string | null;
  pickupAddress?: string | null;
  pickupMapsUrl?: string | null;
  pickupReadyValue?: string | null;
  pickupReadyUnit?: string | null;
  pickupCutoffTime?: string | null;
  pickupPromiseText?: string | null;
  pickupPromiseAuto?: boolean | null;
  paymentAhead: boolean;
  paymentOnDelivery: boolean;
  allowPartialPayments: boolean;
  partialPaymentUnit: string;
  partialPaymentMin?: string | null;
  requiredFields: string[];
  customGuideField?: string | null;
  additionalRules?: string | null;
  sortOrder: number;
  deliverySchedules?: ShippingSchedulePromise[];
  pickupHours?: ShippingPickupDaySchedule[];
}

export interface ShippingZone {
  id: string;
  storeId: string;
  name: string;
  isActive: boolean;
  regions: string[];
  sortOrder: number;
  deliveryTypes: ShippingDeliveryType[];
}

export interface PromotionProduct {
  id: string;
  promotionId: string;
  productId: string;
  isExcluded: boolean;
}

export interface PromotionCategory {
  id: string;
  promotionId: string;
  categoryId: string;
}

export interface Promotion {
  id: string;
  storeId: string;
  name: string;
  type: string;
  discountMode?: string | null;
  discountValue?: string | number | null;
  minPurchase?: string | number | null;
  maxDiscountCap?: string | number | null;
  buyQuantity?: number | null;
  payQuantity?: number | null;
  giftDescription?: string | null;
  scope: string;
  tagFilterMode?: string;
  firstPurchaseOnly?: boolean;
  code?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  maxTotalUses?: number | null;
  maxUsesPerCustomer?: number | null;
  isActive: boolean;
  promotionProducts?: PromotionProduct[];
  promotionCategories?: PromotionCategory[];
}

export interface AdditionalCheckoutField {
  id: string;
  type: 'text' | 'textarea' | 'select' | 'number' | string;
  label: string;
  isActive: boolean;
  required: boolean;
  systemKey?: string | null;
  placeholder?: string | null;
  options?: string[];
}

export interface WebBuilderBlock {
  id: string;
  type: string;
  label?: string;
  props?: Record<string, any>;
  enabled: boolean;
}

export interface WebBuilderPublished {
  blocks?: WebBuilderBlock[];
  design?: {
    logoUrl?: string;
    bannerUrl?: string;
    mobileBannerUrl?: string;
    colorMode?: string;
    hideDecimals?: boolean;
    primaryColor?: string;
  };
  display?: {
    cardSize?: string;
    titleCase?: string;
    photoRatio?: string;
    layoutBlock?: 'horizontal' | 'vertical';
    productSort?: string;
    categorySort?: string;
    groupingMode?: 'fluida' | 'colapsada';
    categoryDisplay?: string;
    groupBySubcategory?: boolean;
  };
  channels?: {
    whatsapp?: boolean;
    instagram?: boolean;
    facebook?: boolean;
    tiktok?: boolean;
    twitter?: boolean;
    website?: boolean;
    web?: boolean;
  };
  checkout?: {
    additionalFields?: AdditionalCheckoutField[];
    minShippingAmount?: number | string | null;
    askDeliveryInStore?: boolean;
    minShippingOrderEnabled?: boolean;
  };
  sections?: {
    catalog?: {
      title?: string;
      searchPlaceholder?: string;
    };
    announcement?: {
      text?: string;
      badge?: string;
      visible?: boolean;
    };
  };
  storefrontFields?: {
    showBadges?: boolean;
    showLocation?: boolean;
    showDestacado?: boolean;
    desktopColumns?: number;
    showDescription?: boolean;
    showStatusBadge?: boolean;
    showStockWarning?: boolean;
    showCategoryThumb?: boolean;
    showPreviousPrice?: boolean;
    allowCouponsInCart?: boolean;
    showDarkModeToggle?: boolean;
    showWhatsappButton?: boolean;
    showShortDescription?: boolean;
  };
  marketplaceEnabled?: boolean;
}

export interface Store {
  id: string;
  userId?: string;
  username: string;
  businessName: string;
  description?: string;
  category?: string;
  whatsappNumber: string;
  isWhatsappVerified?: boolean;
  country?: string;
  currency?: string;
  email?: string;
  address?: string;
  highlightMessage?: string;
  keywords?: string;
  targetAudience?: string;
  websiteUrl?: string;
  hasBusinessHours: boolean;
  businessHoursTimezone: string;
  facebookPage?: string;
  instagramUser?: string;
  twitterUser?: string;
  tiktokUser?: string;
  primaryColor?: string;
  isDarkMode?: boolean;
  hideDecimals?: boolean;
  groupingMode?: 'fluida' | 'colapsada';
  layoutBlock?: 'horizontal' | 'vertical';
  logoUrl?: string;
  bannerUrl?: string;
  mobileBannerUrl?: string;
  minOrderGeneral?: string | number | null;
  minOrderPickup?: string | number | null;
  minOrderDelivery?: string | number | null;
  additionalCheckoutFields?: AdditionalCheckoutField[];
  webBuilderPublished?: WebBuilderPublished | null;
  cajaAskName?: boolean;
  cajaAskEmail?: boolean;
  cajaAskNote?: boolean;
  isDisabled?: boolean;
  disabledReason?: string | null;
  deletedAt?: string | null;
  suspensionReason?: StoreSuspensionReason | null;
  businessCategoryId?: string | null;
  lastPublishedAt?: string | null;
  showMiWebModule?: boolean;
  moduleMayoristas?: boolean;
  moduleAsesores?: boolean;
  createdAt?: string;
  updatedAt?: string;
  products: Product[];
  categories: Category[];
  schedules?: DaySchedule[];
  paymentConfig?: StorePaymentConfig | null;
  manualPaymentMethods?: StoreManualPaymentMethod[];
  shippingZones?: ShippingZone[];
  promotions?: Promotion[];
}

export interface SelectedOptionDetail {
  variantId: string;
  variantTitle: string;
  optionId: string;
  optionName: string;
  price: number;
  imageUrl?: string | null;
}

export interface CartItem {
  id: string;
  productId: string;
  product: Product;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  selectedOptions: SelectedOptionDetail[];
  notes?: string;
}

export interface StoreVisit {
  id: string;
  storeId: string;
  sessionKey?: string | null;
  visitedAt: string;
}
