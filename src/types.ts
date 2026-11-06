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
  visible: boolean;
}

export interface ProductVariant {
  id: string;
  title: string;
  isRequired: boolean;
  selectionType: 'una' | 'ilimitadas' | 'definir';
  options: ProductVariantOption[];
}

export interface Product {
  id: string;
  name: string;
  price: number;
  category: string;
  description?: string;
  imageUrl?: string;
  isAvailable: boolean;
  hasStock: boolean;
  isFeatured: boolean;
  badges: string[];
  variants: ProductVariant[];
}

export interface OrderField {
  id: string;
  name: string;
  isActive: boolean;
  isRequired: boolean;
  description?: string;
  type?: 'text' | 'radio' | 'textarea';
  options?: string[];
}

export interface Coupon {
  id: string;
  code: string;
  description?: string;
  type: 'percentage' | 'fixed';
  value: number;
  minPurchase?: number;
  isActive: boolean;
}

export interface PaymentMethodsConfig {
  mercadoPago: {
    isActive: boolean;
    publicKey: string;
    accessToken: string;
  };
  cash: {
    isActive: boolean;
    instructions: string;
  };
  transfer: {
    isActive: boolean;
    bankName: string;
    accountHolder: string;
    accountNumber: string;
    cciOrAlias: string;
  };
  coordinate: {
    isActive: boolean;
    instructions: string;
  };
  yapePlin: {
    isActive: boolean;
    phone: string;
    holderName: string;
  };
}

export interface MinimumOrderConfig {
  general: number;
  pickup: number;
  delivery: number;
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
  orderFields: OrderField[];
  paymentMethods: PaymentMethodsConfig;
  coupons: Coupon[];
  minOrder: MinimumOrderConfig;
  deliveryCost?: number;
}
