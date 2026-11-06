export type MainTab = 
  | 'inicio' 
  | 'productos' 
  | 'reportes' 
  | 'configuracion' 
  | 'promocionar' 
  | 'invita-y-gana'
  | 'chatbot';

export type AppScreen = 
  | 'dashboard' 
  | 'login' 
  | 'register' 
  | 'onboarding' 
  | 'storefront';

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
  | 'facebook-shops' 
  | 'cupones';

export type PromocionarSubTab = 
  | 'compartir' 
  | 'pagina-links' 
  | 'disenos-digitales' 
  | 'disenos-impresos'
  | 'marketing';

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
  isAvailable: boolean;
  hasStock: boolean;
  stockQuantity?: number;
  outOfStockAction?: 'pause' | 'continue';
  previousPrice?: number;
  unit?: string;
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

export interface PaymentMethodsConfig {
  mercadoPago: {
    isActive: boolean;
    publicKey: string;
    accessToken: string;
    adjustment?: PaymentMethodAdjustment;
  };
  cash: {
    isActive: boolean;
    instructions?: string;
    adjustment?: PaymentMethodAdjustment;
  };
  transfer: {
    isActive: boolean;
    bankName?: string;
    accountHolder?: string;
    accountNumber?: string;
    cciOrAlias?: string;
    adjustment?: PaymentMethodAdjustment;
  };
  coordinate: {
    isActive: boolean;
    instructions?: string;
    adjustment?: PaymentMethodAdjustment;
  };
  yapePlin: {
    isActive: boolean;
    phone?: string;
    holderName?: string;
    adjustment?: PaymentMethodAdjustment;
  };
}

export interface MinimumOrderConfig {
  general: number;
  pickup: number;
  delivery: number;
}

export interface CustomLink {
  id: string;
  title: string;
  url: string;
}

export interface BusinessDaySchedule {
  day: string;
  isOpen: boolean;
  slots: { open: string; close: string }[];
}

export interface FacebookShopsConfig {
  pixelId?: string;
  catalogUrl?: string;
  isSyncEnabled?: boolean;
}

export interface MarketingConfig {
  metaPixelId?: string;
  googleAnalyticsId?: string;
  tiktokPixelId?: string;
  domainVerificationTag?: string;
}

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
  businessHours?: BusinessDaySchedule[];
  facebookPage: string;
  instagramUser: string;
  twitterUser: string;
  tiktokUser: string;
  primaryColor: string;
  isDarkMode: boolean;
  hideDecimals: boolean;
  groupingMode: 'fluida' | 'colapsada';
  layoutBlock: 'vertical' | 'horizontal';
  logoUrl?: string;
  bannerUrl?: string;
  mobileBannerUrl?: string;
  orderFields: OrderField[];
  paymentMethods: PaymentMethodsConfig;
  coupons: Coupon[];
  minOrder: MinimumOrderConfig;
  deliveryCost?: number;
  links?: CustomLink[];
  facebookShops?: FacebookShopsConfig;
  marketing?: MarketingConfig;
}
