import type { Product, Store } from './store';

export type MarketplaceSection =
  | 'home'
  | 'explore'
  | 'category'
  | 'curation'
  | 'deals'
  | 'store'
  | 'store_collection'
  | 'product'
  | 'saved'
  | 'cart'
  | 'orders'
  | 'orders_archived'
  | 'account'
  | 'account_profile'
  | 'account_security'
  | 'account_connections'
  | 'account_privacy'
  | 'account_help'
  | 'delete_account'
  | 'search';

export interface MarketplaceParsedRoute {
  isMarketplace: boolean;
  section: MarketplaceSection;
  categoryId?: string;
  curationId?: string;
  storeSlug?: string;
  collectionSlug?: string;
  productId?: string;
  variantId?: string;
  query?: string;
}

export interface MarketplaceCategory {
  id: string;
  slug: string;
  name: string;
  shortLabel?: string;
  accentColor: string;
  gradientFrom: string;
  gradientTo: string;
  isRedLabel?: boolean;
  iconImage?: string;
  tileImage?: string;
  subtitle?: string;
  subcategories: {
    id: string;
    name: string;
    imageUrl?: string;
    bgColor?: string;
    productCount?: number;
  }[];
}

export interface MarketplaceCuration {
  id: string;
  categoryId: string;
  storeId?: string;
  storeSlug?: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  accentBg?: string;
  productIds: string[];
}

export interface MarketplaceHeroSlide {
  id: string;
  variant: 'editorial' | 'brand_grid' | 'promo';
  title: string;
  subtitle?: string;
  ctaLabel: string;
  targetPath: string;
  backgroundImage: string;
  overlayTint?: string;
  storeSlug?: string;
  storeName?: string;
  storeRating?: number;
  storeReviewsLabel?: string;
  spotlightProductIds?: string[];
}

export interface MarketplaceReview {
  id: string;
  author: string;
  initial: string;
  timeAgo: string;
  rating: number;
  productName: string;
  productImage: string;
  comment: string;
  helpfulCount: number;
  photoUrl?: string;
}

export interface MarketplaceStoreCollection {
  id: string;
  slug: string;
  name: string;
  imageUrl: string;
}

export interface MarketplaceStoreSummary {
  id: string;
  slug: string;
  name: string;
  description: string;
  logoUrl?: string;
  bannerUrl?: string;
  themeColor: string;
  rating: number;
  reviewCount: number;
  reviewCountLabel: string;
  discountBanner?: string;
  categoryIds: string[];
  showcaseImages: string[];
  collections: MarketplaceStoreCollection[];
  reviews: MarketplaceReview[];
  websiteUrl?: string;
  instagramUser?: string;
  facebookPage?: string;
  twitterUser?: string;
  email?: string;
  whatsappNumber?: string;
  returnPolicy: string;
  shippingPolicy: string;
  liveStore?: Store;
}

export interface MarketplaceProductVariantOption {
  id: string;
  name: string;
  price: number;
  previousPrice?: number | null;
  imageUrl?: string;
  swatchColor?: string;
  inStock: boolean;
}

export interface MarketplaceProduct {
  id: string;
  storeId: string;
  storeSlug: string;
  storeName: string;
  storeLogoUrl?: string;
  storeRating: number;
  storeReviewCountLabel: string;
  name: string;
  price: number;
  previousPrice?: number | null;
  discountPercent?: number | null;
  currencyCode: string;
  currencySymbol: string;
  rating: number;
  reviewCount: number;
  reviewCountLabel: string;
  monthlyPurchasesLabel?: string;
  categoryId: string;
  subcategoryId?: string;
  subcategoryName?: string;
  images: string[];
  description: string;
  inStock: boolean;
  isBestseller?: boolean;
  isTopRated?: boolean;
  isNewDrop?: boolean;
  collectionSlugs: string[];
  variantLabel?: string;
  variants?: MarketplaceProductVariantOption[];
  liveProduct?: Product;
}

export interface UserCollection {
  id: string;
  name: string;
  isPrivate: boolean;
  productIds: string[];
  createdAt: string;
}

export interface MarketplaceCartItem {
  id: string;
  productId: string;
  storeId: string;
  storeSlug: string;
  storeName: string;
  variantId?: string;
  variantName?: string;
  name: string;
  imageUrl: string;
  unitPrice: number;
  previousPrice?: number | null;
  currencyCode: string;
  currencySymbol: string;
  monthlyPurchasesLabel?: string;
  quantity: number;
}

export interface MarketplaceOrderItem {
  productId: string;
  name: string;
  variantName?: string;
  quantity: number;
  unitPrice: number;
  imageUrl?: string;
}

export interface MarketplaceOrder {
  id: string;
  orderNumber: string;
  trackingNumber: string;
  packageName: string;
  carrier: string;
  storeSlug?: string;
  storeName: string;
  status: 'En preparación' | 'En tránsito' | 'Entregado' | 'Pendiente';
  statusDetail: string;
  totalAmount?: number;
  currencySymbol?: string;
  createdAt: string;
  archived: boolean;
  estimatedDelivery?: string;
  destinationLabel?: string;
  items?: MarketplaceOrderItem[];
}

export interface MarketplaceProfile {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  gender: string;
  birthDate: string;
  shoeSize: string;
  topSize: string;
  bottomSize: string;
  skincareEnabled: boolean;
  haircareEnabled: boolean;
  skinTypes: string[];
  skinUndertone: string;
  hairTypes: string[];
  shoppingForOthers: string[];
  gmailConnected: boolean;
  outlookConnected: boolean;
  privacyAdOptOut: boolean;
}

export interface MarketplaceCatalogPayload {
  categories: MarketplaceCategory[];
  curations: MarketplaceCuration[];
  heroSlides: MarketplaceHeroSlide[];
  stores: MarketplaceStoreSummary[];
  products: MarketplaceProduct[];
}

export interface MarketplaceVisualSearchResult {
  detectedLabel: string;
  keywords: string[];
  matchedProductIds: string[];
}
