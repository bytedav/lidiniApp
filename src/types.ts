export type MainTab = 
  | 'inicio' 
  | 'caja'
  | 'productos' 
  | 'promociones'
  | 'contactos'
  | 'campanas'
  | 'mi-web'
  | 'planes'
  | 'reportes' 
  | 'configuracion' 
  | 'promocionar'
  | 'chatbot';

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
  | 'envios-plazos'
  | 'cuenta' 
  | 'metodos-pago';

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
  sku?: string;
  barcode?: string;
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
  sku?: string;
  barcode?: string;
  sortOrder?: number;
}

export interface OrderFieldOption {
  label: string;
  note?: string;
}

export type OrderFieldSystemKey = 'nombre' | 'pago' | 'entrega' | 'direccion' | 'aclaraciones';

export interface OrderField {
  id: string;
  /** Campos base del sistema (no se pueden eliminar). Los personalizados no tienen systemKey. */
  systemKey?: OrderFieldSystemKey | null;
  name: string;
  isActive: boolean;
  isRequired: boolean;
  description?: string;
  clientNote?: string;
  type?: 'text' | 'textarea' | 'radio' | 'note';
  options?: string[];
  /** Nota de cada opción (misma posición que en `options`). */
  optionNotes?: string[];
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
    accountHolder?: string;
    holderName?: string;
    adjustment?: PaymentMethodAdjustment;
    fieldConfig?: PaymentOptionAdjustment;
  };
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
}

export type OnlinePaymentTiming = 'al_confirmar' | 'antes_enviar' | 'contraentrega';

export interface PaymentPageConfig {
  onlinePaymentEnabled: boolean;
  mercadoPagoConnected: boolean;
  mercadoPagoAccountLabel?: string;
  mercadoPagoConnectedAt?: string | null;
  paymentTiming?: OnlinePaymentTiming;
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
  orderFields: OrderField[];
  paymentMethods: PaymentMethodsConfig;
  coupons: Coupon[];
  minOrder: MinimumOrderConfig;
  links?: CustomLink[];
  balance?: number;
  transactions?: BalanceTransaction[];
  isDisabled?: boolean;
  disabledReason?: string;
  isWhatsappVerified?: boolean;
  isPersonalPhoneVerified?: boolean;
  cajaAskName?: boolean;
  cajaAskEmail?: boolean;
  cajaAskNote?: boolean;
  targetAudience?: string;
  websiteUrl?: string;
  lastPublishedAt?: string;
  shippingZones?: ShippingZone[];
  shalomIntegration?: ShalomIntegrationConfig;
  paymentConfig?: PaymentPageConfig;
  webBuilderDraft?: MiWebConfig | null;
  webBuilderPublished?: MiWebConfig | null;
  categoriesFull?: StoreCategoryItem[];
  promotions?: Promotion[];
}

export type MiWebSectionKey = 'announcement' | 'cover' | 'catalog' | 'promises';
export type MiWebFontPreset =
  | 'Moderna'
  | 'Artesanal'
  | 'Directa'
  | 'Clásica'
  | 'Limpia'
  | 'Técnica'
  | 'Elegante'
  | 'Geométrica';
export type MiWebBorderStyle = 'redondo' | 'suave' | 'recto';
export type MiWebColorMode = 'automatico' | 'claro' | 'oscuro';
export type MiWebProductSort =
  | 'relevancia'
  | 'mas_recientes'
  | 'mas_vendidos'
  | 'manual'
  | 'menor_precio'
  | 'mayor_precio'
  | 'nombre';
export type MiWebCategorySort = 'mas_productos' | 'az' | 'manual';
export type MiWebCategoryDisplay = 'circulos' | 'sellos' | 'tarjetas';
export type MiWebPhotoRatio = 'estandar' | 'vertical';
export type MiWebTitleCase = 'normales' | 'mayusculas';
export type MiWebCardSize = 'estandar' | 'compacta' | 'grande';

export interface MiWebPromiseItem {
  id: string;
  icon: 'shipping' | 'whatsapp' | 'shield' | 'sparkles';
  title: string;
  description: string;
}

export interface StoreCategoryItem {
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
  | 'promises_grid'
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
  | 'order_fields'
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

export interface MiWebTemplate {
  id: string;
  name: string;
  description: string;
  category?:
    | 'Moda y Boutique'
    | 'Comida y Bebidas'
    | 'Tech y Gadgets'
    | 'Belleza y Salud'
    | 'Catálogo Express'
    | 'Promociones'
    | 'Personalizada';
  tagline?: string;
  accentColor?: string;
  surfaceTone?: 'light' | 'dark' | 'warm' | 'slate';
  structureSummary?: string[];
  isBuiltIn?: boolean;
  createdAt?: string;
  configSnapshot: {
    blocks: MiWebBlock[];
    puckData?: MiWebPuckData | null;
    design?: Partial<MiWebConfig['design']>;
    display?: Partial<MiWebConfig['display']>;
    storefrontFields?: Partial<MiWebStorefrontFields>;
  };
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
    items: Array<{ id: string; name: string; discountType?: string; discountValue?: number }>;
  };
  coupons: {
    activeCount: number;
    codes: string[];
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
  orderFields: Array<{
    id: string;
    name: string;
    systemKey?: string | null;
    isActive: boolean;
    isRequired: boolean;
    type?: string | null;
    options: string[];
  }>;
  schedules: {
    hasBusinessHours: boolean;
    isOpenNow: boolean;
    statusLabel: string;
  };
  channels: {
    hasWhatsapp: boolean;
    hasInstagram: boolean;
    hasTiktok: boolean;
  };
}

export interface MiWebPuckComponentItem {
  type: string;
  props: {
    id: string;
    [key: string]: any;
  };
  readOnly?: Partial<Record<string, boolean>>;
}

export interface MiWebPuckData {
  root: {
    props?: {
      title?: string;
      [key: string]: any;
    };
    [key: string]: any;
  };
  content: MiWebPuckComponentItem[];
  zones?: Record<string, MiWebPuckComponentItem[]>;
}

export interface MiWebConfig {
  sectionOrder: MiWebSectionKey[];
  sections: {
    announcement: {
      visible: boolean;
      text: string;
      badge?: string;
    };
    cover: {
      visible: boolean;
      title: string;
      subtitle: string;
      ctaText: string;
      desktopBannerUrl?: string;
      mobileBannerUrl?: string;
    };
    catalog: {
      title: string;
      searchPlaceholder: string;
    };
    promises: {
      visible: boolean;
      items: MiWebPromiseItem[];
    };
  };
  design: {
    logoUrl: string;
    longLogoUrl: string;
    logoPosition: 'left' | 'center';
    primaryColor: string;
    titleFont: MiWebFontPreset;
    bodyFont: MiWebFontPreset;
    borders: MiWebBorderStyle;
    colorMode: MiWebColorMode;
    hideDecimals: boolean;
  };
  channels: {
    webChat: boolean;
    whatsapp: boolean;
    telegram: boolean;
    messenger: boolean;
    instagram: boolean;
    tiktok: boolean;
  };
  checkout: {
    enabled: boolean;
    coordinatePayment: boolean;
    askDeliveryInStore: boolean;
    minShippingOrderEnabled: boolean;
    minShippingAmount: number | null;
  };
  display: {
    productSort: MiWebProductSort;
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
  puckData?: MiWebPuckData | null;
  savedTemplates?: MiWebTemplate[];
  activeTemplateId?: string;
  storefrontFields?: MiWebStorefrontFields;
  customDomain: string;
  marketplaceEnabled: boolean;
}

export type ShippingDeliveryTemplate =
  | 'motorizado'
  | 'shalom'
  | 'olva'
  | 'recojo_tienda'
  | 'personalizado';

export type ShippingCostMode = 'gratis' | 'fijo' | 'rango' | 'transportista';

export type ShippingDeliveryDaysMode =
  | 'Todos los días'
  | 'Lunes a Viernes'
  | 'Lunes a Sábado'
  | 'Personalizado';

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

export interface ShalomIntegrationConfig {
  isConnected: boolean;
  accountUser?: string;
  originAgency?: string;
  connectedAt?: string | null;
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
  visitedAt: string | Date;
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
    badgeBg: 'bg-[#062019]',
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

export type CampaignType = 'envio' | 'automatizacion';
export type CampaignStatus = 'activo' | 'apagado' | 'borrador' | 'programado' | 'enviado';
export type CampaignTemplateStatus = 'borrador' | 'pendiente' | 'aprobada' | 'rechazada' | 'no_enviada';
export type CampaignTemplateCategory = 'marketing' | 'utilidad';
export type TemplateButtonType = 'quick_reply' | 'url' | 'phone' | 'copy_code';
export type TemplateVariableFallbackAction = 'use_fallback' | 'exclude_warn' | 'block';

export interface TemplateButtonDTO {
  id?: string;
  buttonType: TemplateButtonType;
  text: string;
  url?: string;
  phoneNumber?: string;
  exampleValue?: string;
  sortOrder?: number;
}

export interface TemplateVariableDTO {
  id?: string;
  varKey: string;
  source: string;
  fallbackAction: TemplateVariableFallbackAction;
  fallbackValue: string;
  sampleValue: string;
  sortOrder?: number;
}

export interface CampaignTemplateDTO {
  id: string;
  storeId: string;
  presetKey?: string | null;
  name: string;
  metaName: string;
  status: CampaignTemplateStatus;
  statusReason?: string | null;
  category: CampaignTemplateCategory;
  language: 'es' | 'en' | 'pt_BR' | string;
  quality?: string | null;
  headerType: 'none' | 'text' | string;
  headerText: string;
  bodyText: string;
  footerText: string;
  buttons: TemplateButtonDTO[];
  variables: TemplateVariableDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface CampaignDTO {
  id: string;
  storeId: string;
  name: string;
  type: CampaignType;
  triggerKey?: string | null;
  status: CampaignStatus;
  whenLabel: string;
  segmentId?: string | null;
  segmentName?: string | null;
  builtinSegmentKey?: string | null;
  templateId?: string | null;
  templateName?: string | null;
  customMessage?: string;
  configJson?: Record<string, any>;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  scheduledAt?: string | null;
  sentAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignCustomColumnDTO {
  id: string;
  tableScope: 'campaigns' | 'templates' | string;
  key: string;
  label: string;
  isVisible: boolean;
  sortOrder: number;
}

export interface TeamModulesConfig {
  sellerActive: boolean;
  showCampaignsModule: boolean;
  showMiWebModule: boolean;
  showCommentsModule: boolean;
}

export interface CampaignsBootstrapPayload {
  campaigns: CampaignDTO[];
  templates: CampaignTemplateDTO[];
  customColumns: CampaignCustomColumnDTO[];
  segments: Array<{ id: string; name: string }>;
  shalomConnected: boolean;
  shalomAccountUser: string | null;
  hasMetaCredentials: boolean;
  reachableContactsCount: number;
  totalContactsCount: number;
  whatsappStatus: ContactsWhatsappStatusDTO;
  teamModules: TeamModulesConfig;
}
