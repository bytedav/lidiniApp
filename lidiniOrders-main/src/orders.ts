import { supabase } from './supabase';
import { readCachedData, writeCachedData } from './lib/persistent-query';

const MANUAL_METHODS_TTL_MS = 5 * 60_000;

export type OrderStatus =
  | 'Pendiente' | 'Confirmado' | 'Cobrado' | 'Enviado'
  | 'Entregado' | 'Cancelado' | 'Rechazado' | 'Historico';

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

export interface PaymentMethodInfo {
  name: string | null;
  category: string | null;
  instructions: string | null;
  images: string[];
}

export interface OnlinePaymentInfo {
  id: string | null;
  provider: string;
  mpOrderId: string | null;
  checkoutUrl: string | null;
  status: OnlinePaymentStatus;
  amount: number;
  statusDetail: string | null;
  paidAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface PublicOrder {
  id: string;
  orderNumber: string | null;
  status: OrderStatus;
  stageLabel: string | null;
  isCancelled: boolean;
  isTerminal: boolean;
  paymentCondition: OrderPaymentCondition | null;
  pendingPaymentAmount: number | null;
  paidAmount: number | null;
  amount: number;
  shippingCost: number;
  discountAmount: number;
  currency: string;
  paymentMethod: string | null;
  deliveryMethod: string | null;
  createdAt: string;
  checkoutUrl: string | null;
  store: {
    id: string | null;
    name: string;
    username: string;
    logoUrl: string | null;
    whatsapp: string;
  };
  items: { name: string; price: number; quantity: number; imageUrl?: string | null }[];
  paymentMethodInfo: PaymentMethodInfo | null;
  onlinePayment: OnlinePaymentInfo | null;
  onlinePayments: OnlinePaymentInfo[];
}

const VALID_STATUSES: OrderStatus[] = [
  'Pendiente',
  'Confirmado',
  'Cobrado',
  'Enviado',
  'Entregado',
  'Cancelado',
  'Rechazado',
  'Historico',
];

function resolveOrderStatus(rawStatus: unknown, fallbackStatus: unknown, isCancelled: boolean): OrderStatus {
  for (const candidate of [rawStatus, fallbackStatus]) {
    if (typeof candidate === 'string' && VALID_STATUSES.includes(candidate as OrderStatus)) {
      return candidate as OrderStatus;
    }
  }
  if (isCancelled) return 'Cancelado';
  return 'Pendiente';
}

const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) || '')
  .trim()
  .replace(/\/+$/, '');

function normalizeOnlinePayment(
  raw: Record<string, unknown>,
  fallbackAmount: number,
): OnlinePaymentInfo {
  return {
    id: typeof raw.id === 'string' ? raw.id : null,
    provider: String(raw.provider ?? 'mercadopago'),
    mpOrderId: typeof raw.mpOrderId === 'string' ? raw.mpOrderId : null,
    checkoutUrl: typeof raw.checkoutUrl === 'string' ? raw.checkoutUrl : null,
    status: (raw.status as OnlinePaymentStatus) ?? 'pending',
    amount: raw.amount != null ? Number(raw.amount) : fallbackAmount,
    statusDetail: typeof raw.statusDetail === 'string' ? raw.statusDetail : null,
    paidAt: typeof raw.paidAt === 'string' ? raw.paidAt : null,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : null,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
  };
}

function normalizeOrder(raw: Record<string, unknown>, fallbackId: string): PublicOrder {
  const amount = Number(raw.amount ?? 0);
  const isCancelled = Boolean(raw.isCancelled);
  const isTerminal = Boolean(raw.isTerminal);
  const rawStore = (raw.store as Record<string, unknown> | undefined) ?? {};
  const rawMethodInfo = (raw.paymentMethodInfo ?? raw.manualPaymentMethod) as
    | Record<string, unknown>
    | null
    | undefined;
  const rawOnlinePayment = raw.onlinePayment as Record<string, unknown> | null | undefined;
  const rawOnlinePayments = Array.isArray(raw.onlinePayments)
    ? (raw.onlinePayments as Record<string, unknown>[])
    : [];

  const onlinePayments = rawOnlinePayments.map((p) => normalizeOnlinePayment(p, amount));
  const onlinePayment = rawOnlinePayment
    ? normalizeOnlinePayment(rawOnlinePayment, amount)
    : onlinePayments[0] ?? null;

  const rawCheckoutUrl =
    typeof raw.checkoutUrl === 'string' && raw.checkoutUrl.trim()
      ? raw.checkoutUrl.trim()
      : onlinePayment?.status === 'pending' && onlinePayment.checkoutUrl
        ? onlinePayment.checkoutUrl
        : onlinePayments.find((p) => p.status === 'pending' && p.checkoutUrl)?.checkoutUrl ?? null;

  const rawImages = Array.isArray(rawMethodInfo?.images)
    ? rawMethodInfo.images
    : Array.isArray(rawMethodInfo?.qrImages)
      ? rawMethodInfo.qrImages
      : Array.isArray(raw.paymentMethodImages)
        ? raw.paymentMethodImages
        : [];

  const items = Array.isArray(raw.items)
    ? (raw.items as Record<string, unknown>[]).map((i) => ({
        name: String(i.name ?? ''),
        price: Number(i.price ?? 0),
        quantity: Number(i.quantity ?? 1),
        imageUrl: typeof i.imageUrl === 'string' ? i.imageUrl : null,
      }))
    : [];

  return {
    id: String(raw.id ?? fallbackId),
    orderNumber:
      typeof raw.orderNumber === 'string' && raw.orderNumber.trim() ? raw.orderNumber : null,
    status: resolveOrderStatus(raw.rawStatus, raw.status, isCancelled),
    stageLabel:
      typeof raw.stageLabel === 'string' && raw.stageLabel.trim() ? raw.stageLabel : null,
    isCancelled,
    isTerminal,
    paymentCondition: (raw.paymentCondition as OrderPaymentCondition) ?? null,
    pendingPaymentAmount:
      raw.pendingPaymentAmount != null ? Number(raw.pendingPaymentAmount) : null,
    paidAmount: raw.paidAmount != null ? Number(raw.paidAmount) : null,
    amount,
    shippingCost: raw.shippingCost != null ? Number(raw.shippingCost) : 0,
    discountAmount: raw.discountAmount != null ? Number(raw.discountAmount) : 0,
    currency: String(raw.currency ?? 'PEN'),
    paymentMethod: typeof raw.paymentMethod === 'string' ? raw.paymentMethod : null,
    deliveryMethod: typeof raw.deliveryMethod === 'string' ? raw.deliveryMethod : null,
    createdAt: String(raw.createdAt ?? ''),
    checkoutUrl: rawCheckoutUrl,
    store: {
      id: typeof rawStore.id === 'string' && rawStore.id.trim() ? rawStore.id : null,
      name: String(rawStore.name ?? rawStore.businessName ?? ''),
      username: String(rawStore.username ?? ''),
      logoUrl: typeof rawStore.logoUrl === 'string' ? rawStore.logoUrl : null,
      whatsapp: String(rawStore.whatsapp ?? rawStore.whatsappNumber ?? ''),
    },
    items,
    paymentMethodInfo:
      rawMethodInfo || rawImages.length > 0
        ? {
            name:
              typeof rawMethodInfo?.name === 'string'
                ? rawMethodInfo.name
                : typeof raw.paymentMethod === 'string'
                  ? raw.paymentMethod
                  : null,
            category:
              typeof rawMethodInfo?.category === 'string' ? rawMethodInfo.category : null,
            instructions:
              typeof rawMethodInfo?.instructions === 'string'
                ? rawMethodInfo.instructions
                : null,
            images: rawImages.filter(
              (img): img is string => typeof img === 'string' && img.trim().length > 0,
            ),
          }
        : null,
    onlinePayment,
    onlinePayments,
  };
}

interface ManualMethodRow {
  name: string;
  category: string | null;
  instructions: string | null;
  qrAttachmentEnabled: boolean;
  qrImages: string[] | null;
  isActive: boolean;
  sortOrder: number;
}

function shouldEnrichManualMethod(order: PublicOrder): boolean {
  if (!order.store.id || !order.paymentMethod) return false;
  if (order.isCancelled || ['Cancelado', 'Rechazado', 'Historico'].includes(order.status)) {
    return false;
  }
  if (order.paymentCondition === 'completo') return false;
  if (order.pendingPaymentAmount !== null && order.pendingPaymentAmount <= 0) return false;
  if (
    order.onlinePayment?.status === 'approved' ||
    order.onlinePayments.some((p) => p.status === 'approved')
  ) {
    return false;
  }
  if (
    ['Cobrado', 'Enviado', 'Entregado'].includes(order.status) &&
    order.paymentCondition !== 'pendiente' &&
    order.paymentCondition !== 'parcial'
  ) {
    return false;
  }
  const hasExistingInfo =
    (order.paymentMethodInfo?.images.length ?? 0) > 0 ||
    Boolean(order.paymentMethodInfo?.instructions);
  if (hasExistingInfo) return false;
  if (
    order.checkoutUrl ||
    order.onlinePayment?.provider?.toLowerCase().includes('mercadopago') ||
    /mercado\s*pago/i.test(order.paymentMethod)
  ) {
    return false;
  }
  return true;
}

async function getStoreManualMethods(storeId: string): Promise<ManualMethodRow[]> {
  const cacheKey = `manual-methods:${storeId}`;
  const cached = readCachedData<ManualMethodRow[]>(cacheKey, MANUAL_METHODS_TTL_MS);
  if (cached) return cached;

  const { data, error } = await supabase
    .from('store_manual_payment_methods')
    .select('name,category,instructions,qrAttachmentEnabled,qrImages,isActive,sortOrder')
    .eq('storeId', storeId)
    .order('isActive', { ascending: false })
    .order('sortOrder', { ascending: true });

  if (error || !Array.isArray(data)) return [];
  const rows = data as ManualMethodRow[];
  writeCachedData(cacheKey, rows);
  return rows;
}

async function enrichManualPaymentMethod(order: PublicOrder): Promise<PublicOrder> {
  if (!shouldEnrichManualMethod(order) || !order.store.id || !order.paymentMethod) {
    return order;
  }
  try {
    const rows = await getStoreManualMethods(order.store.id);
    if (rows.length === 0) return order;
    const target = order.paymentMethod.trim().toLowerCase();

    const match =
      rows.find((r) => r.name.trim().toLowerCase() === target) ??
      rows.find((r) => {
        const n = r.name.trim().toLowerCase();
        return n.length > 0 && (target.startsWith(n) || target.includes(n));
      });

    if (!match) return order;

    const images =
      match.qrAttachmentEnabled && Array.isArray(match.qrImages)
        ? match.qrImages.filter(
            (img): img is string => typeof img === 'string' && img.trim().length > 0,
          )
        : [];
    const instructions =
      typeof match.instructions === 'string' && match.instructions.trim()
        ? match.instructions.trim()
        : null;

    if (images.length === 0 && !instructions) return order;

    return {
      ...order,
      paymentMethodInfo: {
        name: match.name || order.paymentMethod,
        category: match.category ?? null,
        instructions,
        images,
      },
    };
  } catch {
    return order;
  }
}

/**
 * Consulta primero GET /api/orders/track/:orderId del backend principal
 * (que gestiona pagos en línea de forma segura sin exponer RLS de order_online_payments).
 * Para métodos manuales sin pago completado, enriquece QR/instrucciones desde store_manual_payment_methods.
 */
export async function fetchPublicOrder(
  id: string,
  signal?: AbortSignal,
): Promise<PublicOrder | null> {
  const endpoint = `${API_BASE}/api/orders/track/${encodeURIComponent(id)}`;
  let shouldFallbackToRpc = false;

  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-cache',
      signal,
    });

    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');

    if (isJson) {
      const payload = (await res.json()) as {
        success?: boolean;
        order?: Record<string, unknown> | null;
      };
      if (res.status === 404 || payload?.success === false) {
        return null;
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      if (!payload?.order) return null;
      const order = normalizeOrder(payload.order, id);
      return enrichManualPaymentMethod(order);
    }

    // Respuesta no-JSON (p.ej. HTML fallback de hosting estático sin proxy /api)
    shouldFallbackToRpc = true;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    // Si el endpoint devolvió un HTTP error JSON no-404, propagamos el error para no perder el estado previo
    if (err instanceof Error && err.message.startsWith('HTTP ')) {
      throw err;
    }
    shouldFallbackToRpc = true;
  }

  if (!shouldFallbackToRpc || signal?.aborted) return null;

  // Respaldo únicamente vía RPC SECURITY DEFINER (nunca consulta directa a order_online_payments)
  const { data, error } = await supabase.rpc('get_public_order', { p_id: id });
  if (error) throw error;
  if (!data) return null;
  const order = normalizeOrder(data as Record<string, unknown>, id);
  return enrichManualPaymentMethod(order);
}
