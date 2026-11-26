import crypto from 'node:crypto';
import type { Request } from 'express';
import type { PrismaClient } from '@prisma/client';
import { buildOrderTrackingUrl } from '../chatbot/chatbotRuntime';
import {
  getStoreAccessToken,
  MercadoPagoAuthError,
  resolveStoreAccessTokenFromRow,
  type PrefetchedMpCredentialRow,
} from './mercadoPagoService';

const MP_ORDERS_API_URL = 'https://api.mercadopago.com/v1/orders';
const MP_ORDERS_TIMEOUT_MS = 15_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const inFlightOrderLinkByOrderId = new Map<string, Promise<MpOrderPaymentLinkResult>>();

export class MercadoPagoOrderError extends Error {
  code: string;
  statusCode: number;
  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.name = 'MercadoPagoOrderError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function isMercadoPagoOrderPaymentMethod(paymentMethod: unknown): boolean {
  const clean = String(paymentMethod || '').trim();
  if (!clean) return false;
  return /mercado\s*pago|mercadopago|mercado_pago/i.test(clean);
}

export interface MpOrderPaymentLinkResult {
  paymentId: string;
  orderId: string;
  storeId: string;
  mpOrderId: string;
  checkoutUrl: string;
  status: 'pending';
  amount: number;
  currency: 'PEN';
  idempotencyKey: string;
  reused: boolean;
}

function uuidToBase64Url(uuid: string): string {
  const hex = uuid.replace(/-/g, '');
  return Buffer.from(hex, 'hex').toString('base64url');
}

function base64UrlToUuid(b64: string): string | null {
  try {
    const buf = Buffer.from(b64, 'base64url');
    if (buf.length !== 16) return null;
    const hex = buf.toString('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  } catch {
    return null;
  }
}

/**
 * La Orders API (/v1/orders) restringe `external_reference` a max 64 caracteres [a-zA-Z0-9_-].
 * Dos UUIDs completos con `:` ocuparían 73 chars y serían rechazados; por eso los UUIDs se
 * compactan en base64url reversible (`u1_<22>_<22>`, 48 chars) y los IDs cortos usan `<storeId>_<orderId>`.
 */
export function encodeMpExternalReference(storeId: string, orderId: string): string {
  const cleanStore = String(storeId || '').trim();
  const cleanOrder = String(orderId || '').trim();
  if (UUID_RE.test(cleanStore) && UUID_RE.test(cleanOrder)) {
    return `u1_${uuidToBase64Url(cleanStore)}_${uuidToBase64Url(cleanOrder)}`;
  }
  const safeStore = cleanStore.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeOrder = cleanOrder.replace(/[^a-zA-Z0-9_-]/g, '');
  const combined = `${safeStore}_${safeOrder}`;
  if (combined.length <= 64 && safeStore && safeOrder) {
    return combined;
  }
  return `ord_${safeOrder.slice(0, 60)}`;
}

export function decodeMpExternalReference(
  ref: string | null | undefined
): { storeId: string; orderId: string } | null {
  const clean = String(ref || '').trim();
  if (!clean) return null;

  if (clean.startsWith('u1_')) {
    const parts = clean.split('_');
    if (parts.length === 3) {
      const storeId = base64UrlToUuid(parts[1]);
      const orderId = base64UrlToUuid(parts[2]);
      if (storeId && orderId) return { storeId, orderId };
    }
  }

  if (clean.includes(':')) {
    const idx = clean.indexOf(':');
    const storeId = clean.slice(0, idx).trim();
    const orderId = clean.slice(idx + 1).trim();
    if (storeId && orderId) return { storeId, orderId };
  }

  const underscoreIdx = clean.indexOf('_');
  if (underscoreIdx > 0 && !clean.startsWith('ord_')) {
    const storeId = clean.slice(0, underscoreIdx).trim();
    const orderId = clean.slice(underscoreIdx + 1).trim();
    if (storeId && orderId) return { storeId, orderId };
  }

  return null;
}

function toCents(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

function formatCents(cents: number): string {
  return (cents / 100).toFixed(2);
}

function resolveRequestOriginForUrls(req?: Request): string | undefined {
  if (!req) return undefined;
  const forwardedHost = String(req.headers['x-forwarded-host'] || '')
    .split(',')[0]
    .trim();
  const host = forwardedHost || String(req.headers.host || '').trim();
  if (!host) return undefined;
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto =
    forwardedProto === 'http' || forwardedProto === 'https'
      ? forwardedProto
      : req.secure
        ? 'https'
        : 'http';
  return `${proto}://${host}`;
}

function resolvePublicWebhookCallbackUrl(req?: Request, baseUrl?: string): string | undefined {
  const candidates = [
    process.env.WEBHOOK_BASE_URL,
    process.env.APP_URL,
    process.env.PUBLIC_APP_URL,
    resolveRequestOriginForUrls(req),
    baseUrl,
  ];

  for (const raw of candidates) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    try {
      const u = new URL(clean);
      const host = u.hostname.toLowerCase();
      if (
        u.protocol === 'https:' &&
        host !== 'localhost' &&
        host !== '127.0.0.1' &&
        host !== '0.0.0.0'
      ) {
        return `${u.origin}/api/webhooks/mercadopago`;
      }
    } catch {
      // Try next candidate
    }
  }
  return undefined;
}

function appendMpStatusParam(baseUrl: string, status: 'approved' | 'failure' | 'pending'): string {
  try {
    const u = new URL(baseUrl);
    u.searchParams.set('mp_status', status);
    return u.toString();
  } catch {
    const sep = baseUrl.includes('?') ? '&' : '?';
    return `${baseUrl}${sep}mp_status=${status}`;
  }
}

function splitCustomerName(fullName: string | null | undefined): {
  firstName?: string;
  lastName?: string;
} {
  const clean = String(fullName || '').trim().replace(/\s+/g, ' ');
  if (!clean) return {};
  const parts = clean.split(' ');
  if (parts.length === 1) {
    return { firstName: parts[0].slice(0, 60) };
  }
  return {
    firstName: parts[0].slice(0, 60),
    lastName: parts.slice(1).join(' ').slice(0, 60),
  };
}

function parsePeruvianPhone(rawPhone: string | null | undefined): {
  area_code?: string;
  number: string;
} | null {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length < 7) return null;
  if (digits.startsWith('51') && digits.length >= 11) {
    return { area_code: '51', number: digits.slice(2, 13) };
  }
  return { number: digits.slice(-9) };
}

function parseIdentification(
  docType: string | null | undefined,
  docNumber: string | null | undefined
): { type: string; number: string } | null {
  const num = String(docNumber || '').trim();
  if (!num) return null;
  const rawType = String(docType || 'DNI').trim().toUpperCase();
  const allowed = new Set(['DNI', 'CE', 'RUC', 'PASSPORT', 'OTRO']);
  const type = allowed.has(rawType) ? rawType : 'DNI';
  return { type, number: num.slice(0, 32) };
}

function buildMpOrderItems(params: {
  orderId: string;
  orderNumber: string | null;
  description: string;
  targetCents: number;
  shippingCostCents: number;
  rawItems: Array<{
    id: string;
    productId: string | null;
    name: string;
    price: any;
    quantity: number;
  }>;
}): Array<{
  external_code?: string;
  title: string;
  quantity: number;
  unit_price: string;
}> {
  const itemized: Array<{
    external_code?: string;
    title: string;
    quantity: number;
    unit_price: string;
  }> = [];

  let sumCents = 0;
  let allPositive = true;

  for (const it of params.rawItems) {
    const qty = Math.max(1, Math.trunc(Number(it.quantity) || 1));
    const unitCents = toCents(it.price);
    if (unitCents <= 0) {
      allPositive = false;
      break;
    }
    sumCents += unitCents * qty;
    itemized.push({
      external_code: String(it.productId || it.id).slice(0, 64),
      title: String(it.name || 'Producto').trim().slice(0, 250) || 'Producto',
      quantity: qty,
      unit_price: formatCents(unitCents),
    });
  }

  if (allPositive && params.shippingCostCents > 0) {
    sumCents += params.shippingCostCents;
    itemized.push({
      external_code: 'shipping',
      title: 'Costo de envío',
      quantity: 1,
      unit_price: formatCents(params.shippingCostCents),
    });
  }

  if (allPositive && itemized.length > 0 && sumCents === params.targetCents) {
    return itemized;
  }

  return [
    {
      external_code: String(params.orderNumber || params.orderId).slice(0, 64),
      title: params.description.slice(0, 250),
      quantity: 1,
      unit_price: formatCents(params.targetCents),
    },
  ];
}

// Comisión de plataforma desactivada hasta confirmación explícita de compatibilidad Split/Marketplace en Checkout Pro (Orders API) para Perú.

async function createPaymentLinkLocked(params: {
  prisma: PrismaClient;
  order: {
    id: string;
    storeId: string;
    orderNumber: string | null;
    amount: any;
    currency: string;
    status: string;
    workflowStage: string;
    paymentMethod?: string | null;
    paymentCondition: string;
    pendingPaymentAmount: any;
    shippingCost: any;
    customerName: string | null;
    customerEmail: string | null;
    customerPhone: string | null;
    customerDocType: string | null;
    customerDocNumber: string | null;
    items: Array<{
      id: string;
      productId: string | null;
      name: string;
      price: any;
      quantity: number;
    }>;
    store: {
      id: string;
      username: string;
      businessName: string;
      currency: string;
    };
  };
  req?: Request;
  baseUrl?: string;
  invalidateStoreLookupCache?: (keyOrId?: string) => void;
  skipExistingPaymentsCheck?: boolean;
  prefetchedCredential?: PrefetchedMpCredentialRow | null;
  waitForOrderPersisted?: Promise<unknown>;
}): Promise<MpOrderPaymentLinkResult> {
  const {
    prisma,
    order,
    req,
    baseUrl,
    invalidateStoreLookupCache,
    skipExistingPaymentsCheck,
    prefetchedCredential,
    waitForOrderPersisted,
  } = params;

  if (order.status === 'Cancelado' || order.workflowStage === 'cancelado' || order.workflowStage === 'rechazado') {
    throw new MercadoPagoOrderError(
      'ORDER_CANCELLED',
      'No se puede generar un link de pago para un pedido cancelado o rechazado.',
      400
    );
  }

  if (order.paymentCondition === 'completo') {
    throw new MercadoPagoOrderError(
      'ORDER_ALREADY_PAID',
      'Este pedido ya figura con pago completo.',
      409
    );
  }

  if (!isMercadoPagoOrderPaymentMethod(order.paymentMethod)) {
    throw new MercadoPagoOrderError(
      'PAYMENT_METHOD_NOT_MERCADOPAGO',
      'El link de pago de Mercado Pago solo se puede generar cuando el método de pago elegido es Mercado Pago.',
      400
    );
  }

  const orderCurrency = String(order.currency || order.store.currency || 'PEN').trim().toUpperCase();
  if (orderCurrency !== 'PEN') {
    throw new MercadoPagoOrderError(
      'UNSUPPORTED_CURRENCY',
      'Mercado Pago Perú solo admite cobros en Soles (PEN).',
      400
    );
  }

  const fullAmountCents = toCents(order.amount);
  const pendingCents =
    order.paymentCondition === 'parcial' && order.pendingPaymentAmount != null
      ? toCents(order.pendingPaymentAmount)
      : fullAmountCents;
  const targetCents = pendingCents > 0 && pendingCents <= fullAmountCents ? pendingCents : fullAmountCents;

  if (targetCents <= 0) {
    throw new MercadoPagoOrderError(
      'INVALID_ORDER_AMOUNT',
      'El monto del pedido debe ser mayor a S/ 0.00 para generar un link de pago.',
      400
    );
  }

  const existingPayments = skipExistingPaymentsCheck
    ? []
    : await prisma.orderOnlinePayment.findMany({
        where: {
          storeId: order.storeId,
          orderId: order.id,
          provider: 'mercadopago',
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      });

  if (existingPayments.some((p) => p.status === 'approved')) {
    throw new MercadoPagoOrderError(
      'ORDER_ALREADY_PAID',
      'Este pedido ya registra un pago aprobado en Mercado Pago.',
      409
    );
  }

  const latest = existingPayments[0] || null;
  if (
    latest &&
    latest.status === 'pending' &&
    latest.mpOrderId &&
    latest.checkoutUrl &&
    toCents(latest.amount) === targetCents
  ) {
    return {
      paymentId: latest.id,
      orderId: order.id,
      storeId: order.storeId,
      mpOrderId: latest.mpOrderId,
      checkoutUrl: latest.checkoutUrl,
      status: 'pending',
      amount: targetCents / 100,
      currency: 'PEN',
      idempotencyKey: latest.idempotencyKey,
      reused: true,
    };
  }

  // Obtener y/o refrescar token OAuth de la tienda (reutilizando credencial pre-cargada si aplica)
  const tokenResult = prefetchedCredential
    ? await resolveStoreAccessTokenFromRow(
        prisma,
        order.storeId,
        prefetchedCredential,
        invalidateStoreLookupCache
      )
    : await getStoreAccessToken(prisma, order.storeId, invalidateStoreLookupCache);
  if (String(tokenResult.siteId || 'MPE').toUpperCase() !== 'MPE') {
    throw new MercadoPagoOrderError(
      'MP_UNSUPPORTED_COUNTRY',
      'Solo se admiten cuentas de Mercado Pago de Perú (MPE).',
      400
    );
  }

  let paymentRow: { id: string; idempotencyKey: string } | null = null;
  let idempotencyKey: string;
  const deferInsertUntilAfterFetch = Boolean(skipExistingPaymentsCheck && !latest);

  if (
    latest &&
    latest.status === 'pending' &&
    !latest.mpOrderId &&
    toCents(latest.amount) === targetCents
  ) {
    // Reintento tras fallo/timeout previo antes de persistir mpOrderId: reutilizar mismo UUID
    paymentRow = { id: latest.id, idempotencyKey: latest.idempotencyKey };
    idempotencyKey = latest.idempotencyKey;
  } else if (deferInsertUntilAfterFetch) {
    idempotencyKey = crypto.randomUUID();
  } else {
    if (latest && latest.status === 'pending') {
      await prisma.orderOnlinePayment.update({
        where: { id: latest.id },
        data: {
          status: 'cancelled',
          statusDetail: 'replaced_amount_changed',
        },
      });
    }

    idempotencyKey = crypto.randomUUID();
    const createdRow = await prisma.orderOnlinePayment.create({
      data: {
        storeId: order.storeId,
        orderId: order.id,
        provider: 'mercadopago',
        status: 'pending',
        amount: formatCents(targetCents),
        feeAmount: null,
        idempotencyKey,
      },
      select: { id: true, idempotencyKey: true },
    });
    paymentRow = createdRow;
  }

  const orderLabel = order.orderNumber ? `#${order.orderNumber}` : `#${order.id.slice(0, 8)}`;
  const description = `Pedido ${orderLabel} - ${order.store.businessName || order.store.username}`.slice(0, 250);
  const shippingCents = toCents(order.shippingCost);
  const items = buildMpOrderItems({
    orderId: order.id,
    orderNumber: order.orderNumber,
    description,
    targetCents,
    shippingCostCents: targetCents === fullAmountCents ? shippingCents : 0,
    rawItems: order.items,
  });

  const effectiveOrigin = resolveRequestOriginForUrls(req) || baseUrl;
  const trackingUrl = buildOrderTrackingUrl(order.id, effectiveOrigin);
  const successUrl = appendMpStatusParam(trackingUrl, 'approved');
  const failureUrl = appendMpStatusParam(trackingUrl, 'failure');
  const pendingUrl = appendMpStatusParam(trackingUrl, 'pending');
  const callbackUrl = resolvePublicWebhookCallbackUrl(req, baseUrl);

  const onlineConfig: Record<string, any> = {
    success_url: successUrl,
    failure_url: failureUrl,
    pending_url: pendingUrl,
  };
  if (successUrl.startsWith('https://')) {
    onlineConfig.auto_return = 'approved';
  }
  if (callbackUrl) {
    onlineConfig.callback_url = callbackUrl;
  }

  const payload: Record<string, any> = {
    type: 'online',
    processing_mode: 'manual',
    total_amount: formatCents(targetCents),
    currency: 'PEN',
    external_reference: encodeMpExternalReference(order.storeId, order.id),
    description,
    items,
    config: {
      online: onlineConfig,
    },
  };

  // Comisión de plataforma desactivada hasta confirmación explícita de Split/Marketplace en Perú.

  const cleanEmail = String(order.customerEmail || '').trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    const { firstName, lastName } = splitCustomerName(order.customerName);
    const phoneObj = parsePeruvianPhone(order.customerPhone);
    const idObj = parseIdentification(order.customerDocType, order.customerDocNumber);
    payload.payer = {
      email: cleanEmail,
      ...(firstName ? { first_name: firstName } : {}),
      ...(lastName ? { last_name: lastName } : {}),
      ...(phoneObj ? { phone: phoneObj } : {}),
      ...(idObj ? { identification: idObj } : {}),
    };
  }

  let mpResp: globalThis.Response;
  let mpJson: any = null;
  try {
    mpResp = await fetch(MP_ORDERS_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenResult.accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(MP_ORDERS_TIMEOUT_MS),
    });
    mpJson = await mpResp.json().catch(() => null);
  } catch (err: any) {
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    console.warn('[MP Orders] Error de red al crear orden:', {
      storeId: order.storeId,
      orderId: order.id,
      timeout: isTimeout,
    });
    if (deferInsertUntilAfterFetch) {
      Promise.resolve(waitForOrderPersisted)
        .then(() =>
          prisma.orderOnlinePayment.create({
            data: {
              storeId: order.storeId,
              orderId: order.id,
              provider: 'mercadopago',
              status: 'pending',
              amount: formatCents(targetCents),
              feeAmount: null,
              idempotencyKey,
              statusDetail: isTimeout ? 'mp_timeout_retryable' : 'mp_network_retryable',
            },
          })
        )
        .catch(() => {});
    }
    throw new MercadoPagoOrderError(
      isTimeout ? 'MP_TIMEOUT' : 'MP_NETWORK_ERROR',
      isTimeout
        ? 'Tiempo de espera agotado al comunicar con Mercado Pago. Intenta nuevamente.'
        : 'Error de red temporal al comunicar con Mercado Pago. Intenta nuevamente.',
      504
    );
  }

  if (!mpResp.ok) {
    const mpErrMsg =
      mpJson?.errors?.[0]?.message ||
      mpJson?.message ||
      'Mercado Pago rechazó la creación de la orden de pago.';
    console.warn('[MP Orders] Respuesta no exitosa de Mercado Pago:', {
      storeId: order.storeId,
      orderId: order.id,
      status: mpResp.status,
      code: mpJson?.errors?.[0]?.code || mpJson?.error || 'unknown',
    });

    if (mpResp.status >= 400 && mpResp.status < 500 && paymentRow) {
      await prisma.orderOnlinePayment
        .update({
          where: { id: paymentRow.id },
          data: {
            status: 'cancelled',
            statusDetail: `mp_http_${mpResp.status}`,
          },
        })
        .catch(() => {});
    }

    if (mpResp.status === 401 || mpResp.status === 403) {
      throw new MercadoPagoAuthError(
        'MP_TOKEN_REJECTED',
        'Mercado Pago rechazó el token de la tienda. Verifica o reconecta la cuenta en Métodos de pago.',
        401
      );
    }

    throw new MercadoPagoOrderError(
      'MP_ORDER_CREATE_FAILED',
      mpResp.status >= 500
        ? 'Mercado Pago presentó un error temporal. Intenta nuevamente.'
        : String(mpErrMsg).slice(0, 240),
      mpResp.status >= 500 ? 502 : 400
    );
  }

  const mpOrderId = String(mpJson?.id || '').trim();
  const checkoutUrl = String(
    mpJson?.checkout_url || mpJson?.config?.online?.checkout_url || ''
  ).trim();

  if (!mpOrderId || !checkoutUrl) {
    console.warn('[MP Orders] Respuesta 2xx sin id o checkout_url:', {
      storeId: order.storeId,
      orderId: order.id,
      hasId: Boolean(mpOrderId),
      hasCheckoutUrl: Boolean(checkoutUrl),
    });
    throw new MercadoPagoOrderError(
      'MP_CHECKOUT_URL_MISSING',
      'Mercado Pago no devolvió la URL de pago (checkout_url).',
      502
    );
  }

  const statusDetail = String(mpJson?.status_detail || mpJson?.status || 'created');
  let persistedPaymentId: string;

  if (deferInsertUntilAfterFetch) {
    if (waitForOrderPersisted) {
      await waitForOrderPersisted;
    }
    const createdPayment = await prisma.orderOnlinePayment.create({
      data: {
        storeId: order.storeId,
        orderId: order.id,
        provider: 'mercadopago',
        mpOrderId,
        checkoutUrl,
        status: 'pending',
        amount: formatCents(targetCents),
        feeAmount: null,
        idempotencyKey,
        statusDetail,
      },
      select: { id: true },
    });
    persistedPaymentId = createdPayment.id;
  } else {
    await prisma.orderOnlinePayment.update({
      where: { id: paymentRow!.id },
      data: {
        mpOrderId,
        checkoutUrl,
        statusDetail,
      },
    });
    persistedPaymentId = paymentRow!.id;
  }

  return {
    paymentId: persistedPaymentId,
    orderId: order.id,
    storeId: order.storeId,
    mpOrderId,
    checkoutUrl,
    status: 'pending',
    amount: targetCents / 100,
    currency: 'PEN',
    idempotencyKey,
    reused: false,
  };
}

export async function createMercadoPagoOrderPaymentLink(params: {
  prisma: PrismaClient;
  order: Parameters<typeof createPaymentLinkLocked>[0]['order'];
  req?: Request;
  baseUrl?: string;
  invalidateStoreLookupCache?: (keyOrId?: string) => void;
  skipExistingPaymentsCheck?: boolean;
  prefetchedCredential?: PrefetchedMpCredentialRow | null;
  waitForOrderPersisted?: Promise<unknown>;
}): Promise<MpOrderPaymentLinkResult> {
  const existing = inFlightOrderLinkByOrderId.get(params.order.id);
  if (existing) {
    return existing;
  }

  const promise = createPaymentLinkLocked(params).finally(() => {
    inFlightOrderLinkByOrderId.delete(params.order.id);
  });

  inFlightOrderLinkByOrderId.set(params.order.id, promise);
  return promise;
}
