export type MainTab =
  | 'inicio'
  | 'caja'
  | 'productos'
  | 'promociones'
  | 'contactos'
  | 'mi-web'
  | 'planes'
  | 'reportes'
  | 'configuracion'
  | 'promocionar'
  | 'chatbot'
  | 'integraciones'
  | 'tutoriales'
  | 'blog';

export type AppScreen = 
  | 'dashboard' 
  | 'login'
  | 'signup'
  | 'capture-phone'
  | 'welcome-form'
  | 'create-organization'
  | 'businesses'
  | 'create-store'
  | 'welcome'
  | 'auth-result'
  | 'invite'
  | 'oauth-authorize'
  | 'mcp-oauth-authorize'
  | 'admin';

export interface UserOnboardingProfileDTO {
  salesChannels: string[];
  dailyOrdersRange: string;
  businessModel: string;
  catalogSizeRange: string;
  monthlyAdSpendRange: string;
  acquisitionSource: string;
  acquisitionOtherDetail?: string | null;
  whatsappOnboardingOptIn: boolean;
  completedSteps: number;
  completedAt?: string | null;
}

export interface AccessibleBusinessSummary {
  id: string;
  username: string;
  businessName: string;
  category: string;
  logoUrl: string | null;
  isDisabled: boolean;
  suspensionReason: string | null;
  accessType?: 'owner' | 'member';
  accessRole?: 'Propietario' | 'Admin' | 'Usuario';
  membershipStatus?: 'active' | 'pending';
  memberId?: string;
}

export interface StoreCreationQuota {
  canCreateStore: boolean;
  ownedStoreCount: number;
  maxStores: number | null;
  activePlanKey: string;
  reason: 'FREE_PLAN_LIMIT' | null;
}

export type InicioSubTab = 'general' | 'pedidos';

export type ReportesSubTab = 
  | 'resumen' 
  | 'productos' 
  | 'categorias' 
  | 'metodos-pago' 
  | 'metodos-envio';

export type ConfiguracionSubTab = 
  | 'vendedor-resumen'
  | 'informacion-general' 
  | 'envios-plazos'
  | 'cuenta'
  | 'cuenta-api-keys'
  | 'metodos-pago'
  | 'agente-personalidad'
  | 'agente-mensajes'
  | 'agente-flujos'
  | 'vendedor-recordatorios'
  | 'vendedor-faq';

export type PromocionarSubTab = 
  | 'compartir' 
  | 'disenos-impresos';

export interface ProductVariantOption {
  id: string;
  name: string;
  price: number;
  hasStock: boolean;
  manageStock?: boolean;
  stockQuantity?: number;
  visible: boolean;
  sku?: string;
  barcode?: string;
  imageUrl?: string;
  images?: string[];
}

export interface ProductVariant {
  id: string;
  title: string;
  isRequired: boolean;
  isCombinable?: boolean;
  selectionType: 'una' | 'ilimitadas' | 'definir';
  minSelections?: number;
  maxSelections?: number;
  options: ProductVariantOption[];
}

export type WholesaleDiscountType = 'fixed' | 'percent';

export interface ProductWholesaleTier {
  id: string;
  minQuantity: number;
  discountType?: WholesaleDiscountType;
  unitPrice: number;
  discountPercent?: number | null;
  sortOrder?: number;
}

export interface ProductSku {
  id: string;
  combinationKey: string;
  optionIds: string[];
  label?: string;
  price: number;
  hasStock: boolean;
  manageStock?: boolean;
  stockQuantity?: number;
  visible: boolean;
  sku?: string;
  barcode?: string;
  imageUrl?: string;
  images?: string[];
  sortOrder?: number;
  wholesaleTiers?: ProductWholesaleTier[];
}

export interface Product {
  id: string;
  name: string;
  price: number;
  category: string;
  categoryId?: string | null;
  categoryIds?: string[];
  categories?: string[];
  brand?: string | null;
  brandId?: string | null;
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
  skus?: ProductSku[];
  wholesaleMinQuantity?: number;
  wholesaleStepQuantity?: number;
  wholesaleMinMessage?: string;
  wholesaleSumVariants?: boolean;
  wholesaleTiers?: ProductWholesaleTier[];
  weight?: string;
  depth?: string;
  height?: string;
  width?: string;
  sku?: string;
  barcode?: string;
  sortOrder?: number;
}

export type ManualPaymentCategory =
  | 'Efectivo'
  | 'Billetera digital'
  | 'Transferencia bancaria'
  | 'Tarjeta de crédito'
  | 'Criptomoneda'
  | 'Otro';

export interface ManualPaymentMethod {
  id: string;
  name: string;
  instructions: string;
  category: ManualPaymentCategory;
  isActive: boolean;
  qrAttachmentEnabled?: boolean;
  qrImages?: string[];
}

export interface PaymentPageConfig {
  onlinePaymentEnabled: boolean;
  mercadoPagoConnected: boolean;
  mercadoPagoAccountLabel?: string;
  mercadoPagoConnectedAt?: string | null;
  manualMethods: ManualPaymentMethod[];
  qrAttachmentEnabled: boolean;
  qrImages: string[];
  notifyNewReceipts: boolean;
  notifyBuyerRejection: boolean;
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
  minOrder: MinimumOrderConfig;
  links?: CustomLink[];
  balance?: number;
  transactions?: BalanceTransaction[];
  isDisabled?: boolean;
  disabledReason?: string;
  suspensionReason?: string | null;
  showMiWebModule?: boolean;
  moduleMayoristas?: boolean;
  moduleAsesores?: boolean;
  notifySoundEnabled?: boolean;
  notifyEmailNewOrder?: boolean;
  notifyEmailLowStock?: boolean;
  notifyEmailDailySummary?: boolean;
  notifyRecipientEmails?: string[];
  metricsConfigJson?: Record<string, any> | null;
  lastSeenNewsAt?: string | null;
  isWhatsappVerified?: boolean;
  isPersonalPhoneVerified?: boolean;
  cajaAskName?: boolean;
  cajaAskEmail?: boolean;
  cajaAskNote?: boolean;
  targetAudience?: string;
  websiteUrl?: string;
  lastPublishedAt?: string;
  currency?: string;
  shippingZones?: ShippingZone[];
  paymentConfig?: PaymentPageConfig;
  webBuilderDraft?: MiWebConfig | null;
  webBuilderPublished?: MiWebConfig | null;
  categoriesFull?: StoreCategoryItem[];
  brandsFull?: StoreBrandItem[];
  promotions?: Promotion[];
  currentUserAccessRole?: 'Propietario' | 'Admin' | 'Usuario';
  members?: Array<{
    id: string;
    name: string;
    email: string;
    phone?: string;
    role: string;
    status: string;
    isOwner: boolean;
    invitedAt?: string;
    createdAt?: string;
    inviteToken?: string;
  }>;
  mayaNumbers?: Array<{
    id: string;
    label: string;
    phone: string;
    permissions: string[];
    active: boolean;
  }>;
  billingCards?: Array<{
    id: string;
    brand: string;
    last4: string;
    expiry: string;
    holderName: string;
    isDefault: boolean;
  }>;
  apiKeys?: Array<{
    id: string;
    name: string;
    prefix: string;
    secretPreview: string;
    keyType?: 'secret' | 'publishable';
    publicKey?: string | null;
    allowedOrigins?: string[];
    scope: string;
    active: boolean;
    lastUsedAt?: string | null;
    createdAt?: string;
  }>;
  integrations?: Array<{
    id: string;
    providerKey: string;
    isConnected: boolean;
    externalLabel?: string | null;
    configJson?: Record<string, any> | null;
    connectedAt?: string | null;
  }>;
  domains?: Array<{
    id: string;
    tipo: string;
    hostname: string;
    estado: string;
    sslEstado?: string;
    canonicalRedirect?: boolean;
  }>;
}

export type MiWebColorMode = 'automatico' | 'claro' | 'oscuro';
export type MiWebCategorySort = 'mas_productos' | 'az' | 'manual';
export type MiWebCategoryDisplay = 'circulos' | 'sellos' | 'tarjetas';
export type MiWebPhotoRatio = 'estandar' | 'vertical';
export type MiWebTitleCase = 'normales' | 'mayusculas';
export type MiWebCardSize = 'estandar' | 'compacta' | 'grande';

export interface StoreCategoryItem {
  id: string;
  name: string;
  sortOrder: number;
  isVisible: boolean;
  imageUrl?: string | null;
  parentId?: string | null;
}

export interface StoreBrandItem {
  id: string;
  name: string;
  sortOrder: number;
  isVisible: boolean;
  imageUrl?: string | null;
}

export type MiWebBlockType =
  | 'store_header'
  | 'announcement_bar'
  | 'promo_banner'
  | 'featured_carousel'
  | 'catalog_grid'
  | 'shipping_payments_info'
  | 'social_channels'
  | 'custom_hero';

export type MiWebDbSource =
  | 'store'
  | 'featured_products'
  | 'products'
  | 'categories'
  | 'promotions'
  | 'shipping_zones'
  | 'payment_methods'
  | 'schedules'
  | 'custom';

export type MiWebDbCondition =
  | 'always'
  | 'has_records'
  | 'if_featured_products'
  | 'if_promotions_active'
  | 'if_store_open'
  | 'if_shipping_active';

export interface MiWebBlockProps {
  title?: string;
  subtitle?: string;
  ctaText?: string;
  badge?: string;
  imageUrl?: string;
  columnsDesktop?: 2 | 3 | 4;
  showStatusBadge?: boolean;
  showDescription?: boolean;
  showLocation?: boolean;
  showWhatsappButton?: boolean;
  showDarkModeToggle?: boolean;
  showSearchBar?: boolean;
  showCategoryFilter?: boolean;
  showBadges?: boolean;
  showPreviousPrice?: boolean;
  showStockWarning?: boolean;
  showCategoryHeaderImage?: boolean;
  allowCouponsInCart?: boolean;
}

export interface MiWebBlock {
  id: string;
  type: MiWebBlockType;
  label: string;
  enabled: boolean;
  dbBinding: {
    source: MiWebDbSource;
    autoHideIfEmpty: boolean;
    condition?: MiWebDbCondition;
    filterCategory?: string;
    onlyDiscounted?: boolean;
    maxItems?: number;
  };
  props?: MiWebBlockProps;
}

export interface MiWebStorefrontFields {
  showStatusBadge: boolean;
  showDescription: boolean;
  showLocation: boolean;
  showWhatsappButton: boolean;
  showDarkModeToggle: boolean;
  showDestacado: boolean;
  showBadges: boolean;
  showPreviousPrice: boolean;
  showStockWarning: boolean;
  showShortDescription: boolean;
  showCategoryThumb: boolean;
  allowCouponsInCart: boolean;
  desktopColumns: 2 | 3 | 4;
}

export interface MiWebLiveDbContext {
  storeId: string;
  username: string;
  products: {
    total: number;
    available: number;
    featured: number;
    discounted: number;
    outOfStock: number;
    consult: number;
  };
  categories: {
    total: number;
    visible: number;
  };
  promotions: {
    activeCount: number;
    codes: string[];
    items: Array<{ id: string; name: string; code?: string; discountType?: string; discountValue?: number }>;
  };
  shipping: {
    zonesCount: number;
    deliveryTypesCount: number;
  };
  payments: {
    manualCount: number;
    activeMethodsCount: number;
    mercadoPagoConnected: boolean;
  };
  schedules: {
    hasBusinessHours: boolean;
    isOpenNow: boolean;
    statusLabel: string;
  };
  channels: {
    hasWhatsapp: boolean;
    hasInstagram: boolean;
    hasTiktok: boolean;
    hasFacebook: boolean;
    hasTwitter: boolean;
  };
}

export interface MiWebConfig {
  sections: {
    announcement: {
      visible: boolean;
      text: string;
      badge?: string;
    };
    catalog: {
      title: string;
      searchPlaceholder: string;
    };
  };
  design: {
    logoUrl: string;
    bannerUrl: string;
    mobileBannerUrl?: string;
    primaryColor: string;
    colorMode: MiWebColorMode;
    hideDecimals: boolean;
  };
  channels: {
    whatsapp: boolean;
    instagram: boolean;
    tiktok: boolean;
    facebook: boolean;
    twitter: boolean;
  };
  checkout: {
    minShippingOrderEnabled: boolean;
    minShippingAmount: number | null;
  };
  display: {
    categorySort: MiWebCategorySort;
    categoryDisplay: MiWebCategoryDisplay;
    photoRatio: MiWebPhotoRatio;
    titleCase: MiWebTitleCase;
    cardSize: MiWebCardSize;
    groupBySubcategory: boolean;
    groupingMode?: GroupingMode;
    layoutBlock?: LayoutBlock;
  };
  blocks?: MiWebBlock[];
  storefrontFields?: MiWebStorefrontFields;
  marketplaceEnabled?: boolean;
}

export type ShippingDeliveryTemplate =
  | 'motorizado'
  | 'olva'
  | 'shalom'
  | 'recojo_tienda'
  | 'personalizado';

export type ShippingCostMode = 'gratis' | 'fijo' | 'rango' | 'transportista';

export type ShippingDeliveryDaysMode =
  | 'Todos los días'
  | 'Lunes a Viernes'
  | 'Lunes a Sábado'
  | 'Personalizado'
  | (string & {});

export interface ShippingSchedulePromise {
  id: string;
  from: string;
  to: string;
  promise: string;
}

export interface PickupTimeSlot {
  id: string;
  open: string;
  close: string;
}

export interface PickupDaySchedule {
  day: 'Lun' | 'Mar' | 'Mié' | 'Jue' | 'Vie' | 'Sáb' | 'Dom';
  isOpen: boolean;
  slots: PickupTimeSlot[];
}

export type ShippingRequiredFieldKey =
  | 'nombre'
  | 'telefono'
  | 'correo'
  | 'dni'
  | 'direccion'
  | 'ciudad_departamento'
  | 'ubicacion'
  | 'agencia_recojo';

export interface ShippingDeliveryType {
  id: string;
  template: ShippingDeliveryTemplate;
  customName?: string;
  isReady?: boolean;
  costMode: ShippingCostMode;
  fixedCost?: string;
  minCost?: string;
  maxCost?: string;
  freeShippingFrom?: string;
  carrierReference?: string;
  deliveryDaysMode: ShippingDeliveryDaysMode;
  deliverySchedules: ShippingSchedulePromise[];
  otherSchedulesNote?: string;
  pickupPointName?: string;
  pickupAddress?: string;
  pickupMapsUrl?: string;
  pickupHours?: PickupDaySchedule[];
  pickupReadyValue?: string;
  pickupReadyUnit?: 'minutos' | 'horas' | 'días';
  pickupCutoffTime?: string;
  pickupPromiseText?: string;
  pickupPromiseAuto?: boolean;
  paymentAhead: boolean;
  paymentOnDelivery: boolean;
  allowPartialPayments: boolean;
  partialPaymentUnit: '%' | 'S/';
  partialPaymentMin?: string;
  requiredFields: ShippingRequiredFieldKey[];
  customGuideField?: string;
  additionalRules?: string;
}

export interface ShippingZone {
  id: string;
  name: string;
  isActive: boolean;
  regions: string[];
  deliveryTypes: ShippingDeliveryType[];
}

export interface CajaOrderFieldsConfig {
  nombre: boolean;
  correo: boolean;
  observacion: boolean;
}

export type ContactOptInStatus = 'sin_confirmar' | 'confirmado' | 'de_baja';

export interface ContactTagDTO {
  id: string;
  storeId: string;
  name: string;
  color: string;
}

export interface ContactEventDTO {
  id: string;
  eventType: string;
  title: string;
  details?: string;
  occurredAt: string;
}

export interface ContactCustomFieldDTO {
  id: string;
  storeId: string;
  key: string;
  label: string;
  fieldType: 'text' | 'number' | 'date';
  isVisible: boolean;
  sortOrder: number;
}

export type ContactLogicOp = 'AND' | 'OR';

export interface ContactFilterCondition {
  id: string;
  fieldKey: string;
  operator: string;
  value: string;
  logicOp: ContactLogicOp;
}

export interface ContactFilterGroup {
  id: string;
  logicOp: ContactLogicOp;
  conditions: ContactFilterCondition[];
}

export interface ContactSegmentDTO {
  id: string;
  storeId: string;
  name: string;
  groupOperator: ContactLogicOp;
  createdAt: string;
  groups: ContactFilterGroup[];
}

export interface ContactRecentOrderItemDTO {
  name: string;
  quantity: number;
  price: number;
}

export interface ContactRecentOrderDTO {
  id: string;
  orderNumber: string;
  amount: number;
  currency: string;
  status: string;
  workflowStage: string;
  createdAt: string;
  items: ContactRecentOrderItemDTO[];
}

export interface ContactFavoriteProductDTO {
  name: string;
  count: number;
}

export interface StoreCustomer {
  id: string;
  storeId?: string;
  name: string;
  phone: string;
  countryCode: string;
  email?: string;
  docType?: string;
  docNumber?: string;
  notes?: string;
  channel?: string;
  country?: string;
  language?: string;
  optInStatus?: ContactOptInStatus;
  optInSource?: string;
  optInAt?: string | null;
  lastActivityAt?: string | Date | null;
  repurchaseCycleDays?: number | null;
  nextRepurchaseAt?: string | Date | null;
  ordersCount: number;
  totalSpent?: number;
  lastOrderAt?: string | Date | null;
  createdAt?: string | Date;
}

export interface CrmContact extends StoreCustomer {
  channel: string;
  optInStatus: ContactOptInStatus;
  avgTicket: number;
  tagIds: string[];
  tags: ContactTagDTO[];
  events: ContactEventDTO[];
  fieldValues: Record<string, string>;
  favoriteProducts: ContactFavoriteProductDTO[];
  conversationId: string | null;
  conversationPhone: string | null;
  recentOrders: ContactRecentOrderDTO[];
  updatedAt?: string;
}

export interface ContactsWhatsappStatusDTO {
  connectionStatus: string;
  connectedPhone: string | null;
  isEnabled: boolean;
  hasConnectedBefore: boolean;
}

export interface ContactsBootstrapPayload {
  contacts: CrmContact[];
  tags: ContactTagDTO[];
  customFields: ContactCustomFieldDTO[];
  segments: ContactSegmentDTO[];
  whatsappStatus: ContactsWhatsappStatusDTO;
  balance: number;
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

export interface OrderHistoryEntry {
  id: string;
  orderId: string;
  action: string;
  fromStage?: string;
  toStage?: string;
  title: string;
  details?: string;
  actor: string;
  createdAt: string | Date;
}

export interface OrderItem {
  id: string;
  orderId?: string;
  productId?: string | null;
  name: string;
  price: number;
  quantity: number;
  imageUrl?: string | null;
  /** IDs de las opciones de variante elegidas (para descontar su stock por pedido) */
  variantOptionIds?: string[];
  /** ID del SKU plano combinado elegido (si el producto usa combinaciones Híbrido Modular) */
  skuId?: string | null;
}

export type OnlinePaymentStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'refunded'
  | 'cancelled'
  | 'expired';

export interface OrderOnlinePaymentSummary {
  id: string;
  provider: string;
  mpOrderId: string;
  checkoutUrl: string;
  providerPaymentId?: string | null;
  status: OnlinePaymentStatus;
  amount: number;
  statusDetail?: string | null;
  paidAt?: string | Date | null;
  createdAt: string | Date;
  updatedAt?: string | Date;
}

export interface Order {
  id: string;
  orderNumber?: string;
  dateStr: string | Date;
  amount: number;
  currency: string;
  status: OrderStatus;
  workflowStage?: OrderWorkflowStage;
  paymentCondition?: OrderPaymentCondition;
  pendingPaymentAmount?: number | null;
  paidAmount?: number | null;
  salesChannel?: string;
  orderOrigin?: string;
  isTestOrder?: boolean;
  items: OrderItem[];
  history?: OrderHistoryEntry[];
  onlinePayments?: OrderOnlinePaymentSummary[];
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  customerDocType?: string;
  customerDocNumber?: string;
  paymentMethod?: string;
  deliveryMethod?: string;
  shippingCarrier?: string;
  shippingCost?: number;
  trackingCode?: string;
  trackingStatus?: string;
  trackingUrl?: string;
  shippingAddress?: string;
  shippingDistrict?: string;
  shippingCity?: string;
  shippingRegion?: string;
  deliveryInstructions?: string;
  billingType?: string;
  billingCountry?: string;
  billingName?: string;
  billingDocType?: string;
  billingDocNumber?: string;
  promotionId?: string;
  promotionName?: string;
  discountAmount?: number;
  rejectionReason?: string;
  rejectionComment?: string;
  notes?: string;
  additionalFieldValues?: Record<string, string>;
  createdAt?: string | Date;
  updatedAt?: string | Date;
}

export interface StoreVisit {
  id: string;
  day?: string;
  visitedAt: string | Date;
  count?: number;
}

export type Role = 'user' | 'admin' | 'superadmin';
export type NewsTargetAudience = string;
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
  | 'News'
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
  name: 'PLAN GRATUITO' | 'PLAN INICIAL' | 'PLAN COMERCIAL' | 'PLAN PREMIUM';
  maxProducts: string;
  productLimit?: number | null;
  storeLimit?: number | null;
  badgeBg: string;
  badgeText: string;
  features?: string[];
  pricing: {
    mensual: PlanPricingDetail;
    trimestral: PlanPricingDetail;
    anual: PlanPricingDetail;
  };
}

const DEFAULT_SAAS_FEATURES = [
  'Chatbot de WhatsApp con IA incluido',
  'Pedidos ilimitados por WhatsApp',
  'Catálogo online y carrito de compras',
  'Variantes, control de stock y edición masiva',
  'Métricas, reportes, promociones y métodos de pago',
];

export const PLANS_CONFIG: Record<'inicial' | 'comercial' | 'premium', PlanDefinition> = {
  inicial: {
    id: 'inicial',
    name: 'PLAN INICIAL',
    maxProducts: 'Hasta 50 productos.',
    productLimit: 50,
    badgeBg: 'bg-[#86efac]',
    badgeText: 'text-slate-800',
    features: DEFAULT_SAAS_FEATURES,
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
    maxProducts: 'Hasta 100 productos.',
    productLimit: 100,
    badgeBg: 'bg-[#ff7b72]',
    badgeText: 'text-white',
    features: DEFAULT_SAAS_FEATURES,
    pricing: {
      mensual: {
        monthlyRatePEN: 29.00,
        monthlyRateCents: 2900,
        totalPricePEN: 29.00,
        totalPriceCents: 2900,
        originalPricePEN: 29.00,
        originalPriceCents: 2900,
        discountPercent: 0,
      },
      trimestral: {
        monthlyRatePEN: 25.50,
        monthlyRateCents: 2550,
        totalPricePEN: 76.50,
        totalPriceCents: 7650,
        originalPricePEN: 87.00,
        originalPriceCents: 8700,
        discountPercent: 12,
      },
      anual: {
        monthlyRatePEN: 22.50,
        monthlyRateCents: 2250,
        totalPricePEN: 270.00,
        totalPriceCents: 27000,
        originalPricePEN: 348.00,
        originalPriceCents: 34800,
        discountPercent: 22,
      },
    },
  },
  premium: {
    id: 'premium',
    name: 'PLAN PREMIUM',
    maxProducts: 'Sin límite.',
    productLimit: null,
    badgeBg: 'bg-[#a855f7]',
    badgeText: 'text-white',
    features: DEFAULT_SAAS_FEATURES,
    pricing: {
      mensual: {
        monthlyRatePEN: 49.00,
        monthlyRateCents: 4900,
        totalPricePEN: 49.00,
        totalPriceCents: 4900,
        originalPricePEN: 49.00,
        originalPriceCents: 4900,
        discountPercent: 0,
      },
      trimestral: {
        monthlyRatePEN: 42.00,
        monthlyRateCents: 4200,
        totalPricePEN: 126.00,
        totalPriceCents: 12600,
        originalPricePEN: 147.00,
        originalPriceCents: 14700,
        discountPercent: 14,
      },
      anual: {
        monthlyRatePEN: 38.00,
        monthlyRateCents: 3800,
        totalPricePEN: 456.00,
        totalPriceCents: 45600,
        originalPricePEN: 588.00,
        originalPriceCents: 58800,
        discountPercent: 22,
      },
    },
  },
};

export type PromotionType =
  | 'descuento'
  | 'por_cantidad'
  | 'regalo_compra'
  | 'pack'
  | 'envio_gratis';

export type PromotionDiscountMode = 'porcentaje' | 'monto_fijo';

export type PromotionScope = 'todo_catalogo' | 'productos_especificos';

export type PromotionTagFilter = 'todos' | 'por_categoria' | 'excluir_productos';

export interface Promotion {
  id: string;
  storeId?: string;
  name: string;
  type: PromotionType;
  discountMode?: PromotionDiscountMode;
  discountValue?: number;
  minPurchase?: number | null;
  maxDiscountCap?: number | null;
  buyQuantity?: number;
  payQuantity?: number;
  giftDescription?: string;
  scope: PromotionScope;
  productIds: string[];
  tagFilterMode: PromotionTagFilter;
  categoryNames: string[];
  excludedProductIds: string[];
  firstPurchaseOnly: boolean;
  code?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  maxTotalUses?: number | null;
  maxUsesPerCustomer?: number | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PromotionHistoryEntry {
  id: string;
  action: 'create' | 'update' | 'toggle' | 'duplicate' | 'delete';
  summary: string;
  actorLabel: string;
  createdAt: string;
  previousPromotion?: Promotion | null;
  targetPromotionId: string;
}

export interface TeamModulesConfig {
  sellerActive: boolean;
  showMiWebModule: boolean;
}

export type StoreDomainType = 'subdominio' | 'personalizado';
export type StoreDomainStatus = 'pendiente' | 'activo' | 'error';
export type StoreDomainSslStatus = 'pendiente' | 'validando' | 'activo' | 'error';

export interface StoreDomainDnsRecord {
  id: string;
  type: 'CNAME' | 'TXT' | 'HTTP';
  host: string;
  value: string;
  purpose: string;
}

export interface CustomDomainRecord {
  id: string;
  hostname: string;
  tipo: 'personalizado';
  cfCustomHostnameId: string | null;
  estado: StoreDomainStatus;
  sslEstado: StoreDomainSslStatus;
  verificacionDetalle: StoreDomainDnsRecord[];
  errorMensaje: string | null;
  creadoEn: string;
  verificadoEn: string | null;
  lastCheckedAt?: string | null;
}

export interface StoreDomainsWorkspaceConfig {
  subdomainEnabled: boolean;
  subdomain: string;
  subdomainUpdatedAt?: string | null;
  canonicalRedirect: boolean;
  customDomains: CustomDomainRecord[];
}

