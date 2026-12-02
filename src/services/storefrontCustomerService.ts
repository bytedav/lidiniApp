import type { PaymentPageConfig, Promotion, ShippingZone } from '../types';

export interface PublicStoreOverview {
  id: string;
  username: string;
  businessName: string;
  description: string;
  category: string;
  logoUrl: string | null;
  bannerUrl: string | null;
  primaryColor: string;
  currency: string;
  country: string;
  hideDecimals: boolean;
  whatsappNumber: string | null;
  address: string | null;
  hasBusinessHours: boolean;
  businessHoursTimezone: string;
  schedules: any[];
  shippingZones: ShippingZone[];
  paymentConfig: PaymentPageConfig | null;
  promotions: Promotion[];
  minOrder: {
    general: number;
    pickup: boolean;
    delivery: boolean;
  };
  moduleMayoristas: boolean;
}

export interface PublicCatalogProduct {
  id: string;
  name: string;
  description: string | null;
  price: number;
  previousPrice: number | null;
  categoryId: string | null;
  categoryName: string;
  images: string[];
  productType: string | null;
  isAvailable: boolean;
  hasStock: boolean;
  stockQuantity: number | null;
  manageStock: boolean;
  isFeatured: boolean;
  badges: string[];
  sku: string | null;
  wholesaleMinQuantity: number | null;
  wholesaleMinMessage: string | null;
  wholesaleSumVariants: boolean;
  wholesaleTiers: Array<{ id: string; minQuantity: number; unitPrice: number }>;
  variants: Array<{
    id: string;
    title: string;
    isRequired: boolean;
    selectionType: string;
    minSelections: number | null;
    maxSelections: number | null;
    options: Array<{
      id: string;
      name: string;
      priceDelta: number;
      hasStock: boolean;
      stockQuantity: number | null;
      imageUrl: string | null;
    }>;
  }>;
}

export interface PublicCatalogCategory {
  id: string;
  name: string;
  sortOrder: number;
  isVisible: boolean;
  imageUrl: string | null;
}

export interface StorefrontCustomerProfile {
  id: string;
  customerAccountId: string;
  fullName: string;
  phone: string | null;
  phoneVerifiedAt?: string | null;
  email: string | null;
  emailVerifiedAt?: string | null;
  avatarUrl: string | null;
  docType?: string | null;
  docNumber?: string | null;
  marketingEmailOptIn?: boolean;
  ordersCount?: number;
  totalSpent?: number;
  lastOrderAt?: string | null;
}

export interface CustomerAddressRecord {
  id: string;
  customerAccountId: string;
  label: string;
  recipientName: string;
  phone: string;
  country: string;
  department: string;
  province: string;
  district: string;
  addressLine: string;
  reference: string;
  postalCode: string;
  isDefault: boolean;
  createdAt?: string;
}

export interface CustomerOrderRecord {
  id: string;
  storeId: string;
  orderNumber: string | null;
  amount: number;
  currency: string;
  status: string;
  workflowStage: string;
  paymentCondition: string;
  paidAmount: number | null;
  pendingPaymentAmount: number | null;
  paymentMethod: string | null;
  deliveryMethod: string | null;
  shippingCarrier: string | null;
  shippingCost: number;
  discountAmount: number;
  promotionName: string | null;
  trackingCode: string | null;
  trackingStatus: string | null;
  trackingUrl: string | null;
  shippingAddress: string | null;
  shippingDistrict: string | null;
  shippingCity: string | null;
  shippingRegion: string | null;
  deliveryInstructions?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  items: Array<{
    id: string;
    name: string;
    price: number;
    quantity: number;
    productId: string | null;
    imageUrl: string | null;
    variantOptionIds: string[];
  }>;
  history?: Array<{
    id: string;
    action: string;
    toStage: string | null;
    title: string;
    details: string | null;
    createdAt: string;
  }>;
  onlinePayments: Array<{
    id: string;
    provider: string;
    checkoutUrl: string | null;
    status: string;
    amount: number;
    paidAt: string | null;
  }>;
}

export interface CheckoutQuoteResult {
  currency: string;
  items: Array<{
    productId: string;
    name: string;
    unitPrice: number;
    lineTotal: number;
    quantity: number;
    imageUrl: string | null;
    variantLabels: string[];
  }>;
  subtotal: number;
  discountAmount: number;
  promotionId: string | null;
  promotionName: string | null;
  freeShipping: boolean;
  giftDescription: string | null;
  couponError: string | null;
  shippingCost: number;
  total: number;
}

// Access tokens are kept purely in memory per storeSlug (refresh tokens stay in HttpOnly cookies)
const accessTokenMemory = new Map<string, string>();
const inFlightRefresh = new Map<string, Promise<StorefrontCustomerProfile | null>>();

function storeKey(slug: string): string {
  return String(slug || '').trim().toLowerCase();
}

export function getInMemoryCustomerToken(slug: string): string | null {
  return accessTokenMemory.get(storeKey(slug)) || null;
}

export function clearInMemoryCustomerToken(slug: string): void {
  accessTokenMemory.delete(storeKey(slug));
}

async function customerFetch(
  slug: string,
  subPath: string,
  init: RequestInit = {},
  retryOn401 = true
): Promise<Response> {
  const cleanSlug = storeKey(slug);
  const url = `/api/public/store/${encodeURIComponent(cleanSlug)}${subPath}`;
  const headers = new Headers(init.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const token = accessTokenMemory.get(cleanSlug);
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const resp = await fetch(url, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (resp.status === 401 && retryOn401 && !subPath.startsWith('/auth/')) {
    const refreshed = await refreshCustomerSession(cleanSlug);
    if (refreshed) {
      const nextToken = accessTokenMemory.get(cleanSlug);
      if (nextToken) {
        headers.set('Authorization', `Bearer ${nextToken}`);
      }
      return fetch(url, {
        ...init,
        headers,
        credentials: 'include',
      });
    }
  }
  return resp;
}

export async function resolvePublicStoreByHost(): Promise<{
  success: boolean;
  store?: { username: string; businessName: string; slug: string };
  error?: string;
}> {
  const resp = await fetch('/api/public/store-by-host', { cache: 'no-cache' });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.success) {
    return { success: false, error: data?.error || 'Tienda no encontrada para este dominio.' };
  }
  return {
    success: true,
    store: {
      username: data.store.username,
      slug: data.store.username,
      businessName: data.store.businessName,
    },
  };
}

export async function fetchPublicStoreOverview(slug: string): Promise<{
  success: boolean;
  store?: PublicStoreOverview;
  error?: string;
}> {
  const resp = await customerFetch(slug, '/overview', { method: 'GET', cache: 'no-cache' }, false);
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.success || !data?.store) {
    return { success: false, error: data?.error || 'No se pudo cargar la tienda.' };
  }
  return { success: true, store: data.store };
}

export async function fetchPublicStoreCatalog(
  slug: string,
  params?: { category?: string; search?: string; featuredOnly?: boolean }
): Promise<{
  success: boolean;
  products: PublicCatalogProduct[];
  categories: PublicCatalogCategory[];
  error?: string;
}> {
  const qs = new URLSearchParams();
  if (params?.category) qs.set('category', params.category);
  if (params?.search) qs.set('search', params.search);
  if (params?.featuredOnly) qs.set('featured', '1');
  const query = qs.toString() ? `?${qs.toString()}` : '';
  const resp = await customerFetch(slug, `/catalog${query}`, { method: 'GET', cache: 'no-cache' }, false);
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.success) {
    return {
      success: false,
      products: [],
      categories: [],
      error: data?.error || 'No se pudo cargar el catálogo.',
    };
  }
  return {
    success: true,
    products: data.products || [],
    categories: data.categories || [],
  };
}

export async function refreshCustomerSession(
  slug: string
): Promise<StorefrontCustomerProfile | null> {
  const cleanSlug = storeKey(slug);
  const active = inFlightRefresh.get(cleanSlug);
  if (active) return active;

  const task = (async () => {
    try {
      const resp = await customerFetch(cleanSlug, '/auth/refresh', { method: 'POST' }, false);
      const data = await resp.json().catch(() => null);
      if (resp.ok && data?.success && data?.authenticated && data?.accessToken && data?.customer) {
        accessTokenMemory.set(cleanSlug, data.accessToken);
        return data.customer as StorefrontCustomerProfile;
      }
      accessTokenMemory.delete(cleanSlug);
      return null;
    } catch {
      return null;
    } finally {
      inFlightRefresh.delete(cleanSlug);
    }
  })();

  inFlightRefresh.set(cleanSlug, task);
  return task;
}

export async function registerCustomerPassword(
  slug: string,
  payload: { identifier: string; password: string; fullName?: string }
): Promise<{ success: boolean; customer?: StorefrontCustomerProfile; error?: string }> {
  const resp = await customerFetch(
    slug,
    '/auth/register',
    { method: 'POST', body: JSON.stringify(payload) },
    false
  );
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.success || !data?.accessToken) {
    return { success: false, error: data?.error || 'No se pudo crear la cuenta.' };
  }
  accessTokenMemory.set(storeKey(slug), data.accessToken);
  return { success: true, customer: data.customer };
}

export async function loginCustomerPassword(
  slug: string,
  payload: { identifier: string; password: string }
): Promise<{ success: boolean; customer?: StorefrontCustomerProfile; error?: string }> {
  const resp = await customerFetch(
    slug,
    '/auth/login',
    { method: 'POST', body: JSON.stringify(payload) },
    false
  );
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.success || !data?.accessToken) {
    return { success: false, error: data?.error || 'No se pudo iniciar sesión.' };
  }
  accessTokenMemory.set(storeKey(slug), data.accessToken);
  return { success: true, customer: data.customer };
}

export async function logoutCustomer(slug: string): Promise<void> {
  try {
    await customerFetch(slug, '/auth/logout', { method: 'POST' }, false);
  } finally {
    accessTokenMemory.delete(storeKey(slug));
  }
}

export async function logoutCustomerAllDevices(slug: string): Promise<{ success: boolean; error?: string }> {
  try {
    const resp = await customerFetch(slug, '/auth/logout-all', { method: 'POST' });
    const data = await resp.json().catch(() => null);
    accessTokenMemory.delete(storeKey(slug));
    if (!resp.ok || !data?.success) {
      return { success: false, error: data?.error || 'No se pudo cerrar sesión en otros dispositivos.' };
    }
    return { success: true };
  } catch {
    accessTokenMemory.delete(storeKey(slug));
    return { success: false, error: 'Error de conexión.' };
  }
}

export async function fetchCustomerMe(slug: string): Promise<{
  success: boolean;
  customer?: StorefrontCustomerProfile;
  error?: string;
}> {
  const resp = await customerFetch(slug, '/me', { method: 'GET', cache: 'no-cache' });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.success || !data?.customer) {
    return { success: false, error: data?.error || 'No autenticado.' };
  }
  return { success: true, customer: data.customer };
}

export async function updateCustomerMe(
  slug: string,
  patch: {
    fullName?: string;
    email?: string;
    phone?: string;
    docType?: string;
    docNumber?: string;
    marketingEmailOptIn?: boolean;
  }
): Promise<{ success: boolean; customer?: StorefrontCustomerProfile; error?: string }> {
  const resp = await customerFetch(slug, '/me', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.success || !data?.customer) {
    return { success: false, error: data?.error || 'No se pudo guardar los cambios.' };
  }
  return { success: true, customer: data.customer };
}

export async function listCustomerAddresses(slug: string): Promise<{
  success: boolean;
  addresses: CustomerAddressRecord[];
  error?: string;
}> {
  const resp = await customerFetch(slug, '/me/addresses', { method: 'GET', cache: 'no-cache' });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.success) {
    return { success: false, addresses: [], error: data?.error || 'No se pudieron cargar direcciones.' };
  }
  return { success: true, addresses: data.addresses || [] };
}

export async function createCustomerAddress(
  slug: string,
  payload: Omit<CustomerAddressRecord, 'id' | 'customerAccountId' | 'createdAt'>
): Promise<{ success: boolean; address?: CustomerAddressRecord; error?: string }> {
  const resp = await customerFetch(slug, '/me/addresses', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.success || !data?.address) {
    return { success: false, error: data?.error || 'No se pudo guardar la dirección.' };
  }
  return { success: true, address: data.address };
}

export async function updateCustomerAddress(
  slug: string,
  addressId: string,
  payload: Partial<Omit<CustomerAddressRecord, 'id' | 'customerAccountId' | 'createdAt'>>
): Promise<{ success: boolean; address?: CustomerAddressRecord; error?: string }> {
  const resp = await customerFetch(slug, `/me/addresses/${encodeURIComponent(addressId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.success || !data?.address) {
    return { success: false, error: data?.error || 'No se pudo actualizar la dirección.' };
  }
  return { success: true, address: data.address };
}

export async function deleteCustomerAddress(
  slug: string,
  addressId: string
): Promise<{ success: boolean; error?: string }> {
  const resp = await customerFetch(slug, `/me/addresses/${encodeURIComponent(addressId)}`, {
    method: 'DELETE',
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.success) {
    return { success: false, error: data?.error || 'No se pudo eliminar la dirección.' };
  }
  return { success: true };
}

export async function listCustomerOrders(
  slug: string,
  limit = 20,
  offset = 0
): Promise<{ success: boolean; orders: CustomerOrderRecord[]; error?: string }> {
  const resp = await customerFetch(
    slug,
    `/my-orders?limit=${limit}&offset=${offset}`,
    { method: 'GET', cache: 'no-cache' }
  );
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.success) {
    return { success: false, orders: [], error: data?.error || 'No se pudieron cargar tus pedidos.' };
  }
  return { success: true, orders: data.orders || [] };
}

export async function fetchCustomerOrderDetail(
  slug: string,
  orderId: string
): Promise<{ success: boolean; order?: CustomerOrderRecord; error?: string }> {
  const resp = await customerFetch(
    slug,
    `/my-orders/${encodeURIComponent(orderId)}`,
    { method: 'GET', cache: 'no-cache' }
  );
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.success || !data?.order) {
    return { success: false, error: data?.error || 'No se encontró el pedido.' };
  }
  return { success: true, order: data.order };
}

export async function quoteStorefrontCheckout(
  slug: string,
  payload: {
    items: Array<{ productId: string; quantity: number; variantOptionIds?: string[] }>;
    couponCode?: string;
    promotionId?: string;
    deliveryMethod?: string;
    shippingCarrier?: string;
    customerPhone?: string;
  }
): Promise<{ success: boolean; quote?: CheckoutQuoteResult; error?: string }> {
  const resp = await customerFetch(slug, '/checkout/quote', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.success || !data?.quote) {
    return { success: false, error: data?.error || 'No se pudo calcular el pedido.' };
  }
  return { success: true, quote: data.quote };
}

export async function createPublicStorefrontOrder(
  slug: string,
  payload: {
    items: Array<{ productId: string; quantity: number; variantOptionIds?: string[] }>;
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    customerDocType?: string;
    customerDocNumber?: string;
    paymentMethod?: string;
    deliveryMethod?: string;
    shippingCarrier?: string;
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
    couponCode?: string;
    promotionId?: string;
    notes?: string;
    marketingEmailOptIn?: boolean;
  }
): Promise<{
  success: boolean;
  order?: any;
  checkoutUrl?: string | null;
  onlinePayment?: any;
  error?: string;
}> {
  const resp = await customerFetch(slug, '/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.success) {
    return { success: false, error: data?.error || 'No se pudo registrar tu pedido.' };
  }
  return {
    success: true,
    order: data.order,
    checkoutUrl: data.checkoutUrl || null,
    onlinePayment: data.onlinePayment || null,
  };
}
