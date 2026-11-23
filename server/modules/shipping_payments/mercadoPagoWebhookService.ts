import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import type { OnlinePaymentStatus, PrismaClient } from '@prisma/client';
import { domainEventBus } from '../../core';
import { publishStoreInvalidate } from '../../chatbot/chatbotRealtime';
import { decodeMpExternalReference } from './mercadoPagoOrdersService';
import { getStoreAccessToken, MercadoPagoAuthError } from './mercadoPagoService';

const MP_ORDERS_API_BASE = 'https://api.mercadopago.com/v1/orders';
const MP_WEBHOOK_FETCH_TIMEOUT_MS = 8_000;

const inFlightWebhookByMpOrderId = new Map<string, Promise<WebhookProcessResult>>();

export interface MercadoPagoWebhookDeps {
  prisma: PrismaClient;
  invalidateStoreLookupCache?: (keyOrId?: string) => void;
  notifyOrderStatusChangeToWhatsapp?: (orderId: string, newStatus: string) => Promise<void> | void;
}

export interface SignatureVerificationResult {
  valid: boolean;
  reason?: string;
  ts?: string;
  dataId?: string;
}

interface WebhookProcessResult {
  outcome:
    | 'updated'
    | 'idempotent_skip'
    | 'ignored_unknown_order'
    | 'rejected_mismatch'
    | 'mp_not_found';
  httpStatus: number;
  mpOrderId: string;
  paymentStatus?: OnlinePaymentStatus;
}

function toCents(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

function formatCents(cents: number): string {
  return (cents / 100).toFixed(2);
}

function firstHeaderValue(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return String(val[0] || '').trim();
  return String(val || '').trim();
}

function extractQueryString(req: Request, key: string): string {
  const direct = (req.query as Record<string, any>)?.[key];
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  if (Array.isArray(direct) && typeof direct[0] === 'string' && direct[0].trim()) {
    return direct[0].trim();
  }
  return '';
}

function extractWebhookDataId(req: Request): string {
  const fromQueryDataDot = extractQueryString(req, 'data.id');
  if (fromQueryDataDot) return fromQueryDataDot;

  const nestedQueryData = (req.query as Record<string, any>)?.data;
  if (nestedQueryData && typeof nestedQueryData === 'object' && typeof nestedQueryData.id === 'string') {
    const trimmed = nestedQueryData.id.trim();
    if (trimmed) return trimmed;
  }

  const fromQueryId = extractQueryString(req, 'id');
  if (fromQueryId) return fromQueryId;

  const bodyDataId = req.body?.data?.id;
  if (bodyDataId !== undefined && bodyDataId !== null && String(bodyDataId).trim()) {
    return String(bodyDataId).trim();
  }

  const bodyId = req.body?.id;
  if (bodyId !== undefined && bodyId !== null && String(bodyId).trim()) {
    return String(bodyId).trim();
  }

  return '';
}

/**
 * Verifica la firma HMAC-SHA256 de Mercado Pago (`x-signature`: `ts=...,v1=...`)
 * usando el manifest oficial: `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`.
 */
export function verifyMercadoPagoWebhookSignature(
  req: Request,
  webhookSecret: string | undefined
): SignatureVerificationResult {
  const secret = String(webhookSecret || '').trim();
  if (!secret) {
    return { valid: false, reason: 'missing_webhook_secret' };
  }

  const xSignature = firstHeaderValue(req.headers['x-signature']);
  const xRequestId = firstHeaderValue(req.headers['x-request-id']);
  const dataId = extractWebhookDataId(req);

  if (!xSignature || !xRequestId || !dataId) {
    return { valid: false, reason: 'missing_signature_headers_or_data_id' };
  }

  let ts = '';
  let v1 = '';
  for (const part of xSignature.split(',')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim().toLowerCase();
    const value = part.slice(eqIdx + 1).trim();
    if (key === 'ts') ts = value;
    if (key === 'v1') v1 = value;
  }

  if (!ts || !v1 || !/^[a-f0-9]{64}$/i.test(v1)) {
    return { valid: false, reason: 'malformed_x_signature' };
  }

  const receivedHex = Buffer.from(v1.toLowerCase(), 'utf8');
  const candidateIds = Array.from(new Set([dataId, dataId.toLowerCase()]));

  for (const idVal of candidateIds) {
    const manifest = `id:${idVal};request-id:${xRequestId};ts:${ts};`;
    const computedHex = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
    const expectedBuf = Buffer.from(computedHex, 'utf8');
    if (expectedBuf.length === receivedHex.length && crypto.timingSafeEqual(expectedBuf, receivedHex)) {
      return { valid: true, ts, dataId };
    }
  }

  return { valid: false, reason: 'signature_mismatch' };
}

function isOrderWebhookEvent(req: Request, mpOrderId: string): boolean {
  const topic = String(req.body?.type || req.body?.topic || req.query.type || req.query.topic || '')
    .trim()
    .toLowerCase();
  const action = String(req.body?.action || '').trim().toLowerCase();

  if (topic) {
    return topic === 'order' || topic === 'orders';
  }
  if (action) {
    return action.startsWith('order.');
  }
  return /^ORD/i.test(mpOrderId);
}

function extractMpPaymentSummary(mpOrder: any): {
  nextStatus: OnlinePaymentStatus;
  providerPaymentId: string | null;
  feeAmountCents: number | null;
  statusDetail: string;
  isAwaitingValidation: boolean;
  paidAmountCents: number;
} {
  const orderStatus = String(mpOrder?.status || '').trim().toLowerCase();
  const orderDetail = String(mpOrder?.status_detail || '').trim().toLowerCase();
  const payments: any[] = Array.isArray(mpOrder?.transactions?.payments)
    ? mpOrder.transactions.payments
    : [];
  const refunds: any[] = Array.isArray(mpOrder?.transactions?.refunds)
    ? mpOrder.transactions.refunds
    : [];

  const preferredPayment =
    payments.find((p) => {
      const st = String(p?.status || '').toLowerCase();
      return st === 'approved' || st === 'processed' || st === 'accredited';
    }) ||
    payments.find((p) => {
      const st = String(p?.status || '').toLowerCase();
      return st === 'refunded' || st === 'charged_back';
    }) ||
    payments.find((p) => {
      const st = String(p?.status || '').toLowerCase();
      return st === 'in_process' || st === 'authorized' || st === 'pending';
    }) ||
    payments[payments.length - 1] ||
    null;

  const paymentStatus = String(preferredPayment?.status || '').trim().toLowerCase();
  const paymentDetail = String(preferredPayment?.status_detail || '').trim().toLowerCase();
  const providerPaymentId = preferredPayment?.id != null ? String(preferredPayment.id).trim() || null : null;

  let feeAmountCents: number | null = null;
  const feeDetails = Array.isArray(preferredPayment?.fee_details)
    ? preferredPayment.fee_details
    : Array.isArray(preferredPayment?.charges)
      ? preferredPayment.charges
      : [];
  if (feeDetails.length > 0) {
    const sumFee = feeDetails.reduce((acc: number, item: any) => acc + toCents(item?.amount), 0);
    if (sumFee > 0) feeAmountCents = sumFee;
  }

  let paidAmountCents = 0;
  for (const p of payments) {
    const st = String(p?.status || '').toLowerCase();
    if (st === 'approved' || st === 'processed' || st === 'accredited') {
      paidAmountCents += toCents(p?.paid_amount ?? p?.amount);
    }
  }
  if (paidAmountCents === 0 && orderStatus === 'processed') {
    paidAmountCents = toCents(mpOrder?.total_paid_amount ?? mpOrder?.total_amount);
  }

  const effectiveDetail = paymentDetail || orderDetail || orderStatus || 'unknown';

  const hasProcessedRefund =
    orderStatus === 'refunded' ||
    orderDetail === 'refunded' ||
    paymentStatus === 'refunded' ||
    paymentStatus === 'charged_back' ||
    refunds.some((r) => String(r?.status || '').toLowerCase() === 'processed');

  if (hasProcessedRefund) {
    return {
      nextStatus: 'refunded',
      providerPaymentId,
      feeAmountCents,
      statusDetail: effectiveDetail,
      isAwaitingValidation: false,
      paidAmountCents: 0,
    };
  }

  if (orderStatus === 'expired' || orderDetail === 'expired') {
    return {
      nextStatus: 'expired',
      providerPaymentId,
      feeAmountCents,
      statusDetail: effectiveDetail,
      isAwaitingValidation: false,
      paidAmountCents: 0,
    };
  }

  if (orderStatus === 'cancelled' || orderStatus === 'canceled' || paymentStatus === 'cancelled') {
    return {
      nextStatus: 'cancelled',
      providerPaymentId,
      feeAmountCents,
      statusDetail: effectiveDetail,
      isAwaitingValidation: false,
      paidAmountCents: 0,
    };
  }

  if (orderStatus === 'failed' || orderStatus === 'rejected' || paymentStatus === 'rejected') {
    return {
      nextStatus: 'rejected',
      providerPaymentId,
      feeAmountCents,
      statusDetail: effectiveDetail,
      isAwaitingValidation: false,
      paidAmountCents: 0,
    };
  }

  const isApprovedOrder =
    orderStatus === 'processed' &&
    (!paymentStatus || paymentStatus === 'approved' || paymentStatus === 'processed' || paymentStatus === 'accredited');

  if (isApprovedOrder) {
    return {
      nextStatus: 'approved',
      providerPaymentId,
      feeAmountCents,
      statusDetail: effectiveDetail,
      isAwaitingValidation: false,
      paidAmountCents,
    };
  }

  const isAwaitingValidation =
    ['in_process', 'pending_review_manual', 'pending_contingency', 'waiting_capture'].includes(orderDetail) ||
    ['in_process', 'pending_review_manual', 'pending_contingency', 'waiting_capture'].includes(paymentDetail) ||
    ['in_process', 'authorized'].includes(paymentStatus) ||
    (orderStatus === 'action_required' && orderDetail !== 'waiting_payment');

  return {
    nextStatus: 'pending',
    providerPaymentId,
    feeAmountCents,
    statusDetail: effectiveDetail,
    isAwaitingValidation,
    paidAmountCents: 0,
  };
}

async function resolveTargetFromDatabase(params: {
  prisma: PrismaClient;
  mpOrderId: string;
  bodyExternalReference?: string;
}): Promise<{
  storeId: string;
  orderId: string;
  paymentRowId: string | null;
} | null> {
  const { prisma, mpOrderId, bodyExternalReference } = params;

  const existingPayment = await prisma.orderOnlinePayment.findFirst({
    where: {
      provider: 'mercadopago',
      mpOrderId,
    },
    select: {
      id: true,
      storeId: true,
      orderId: true,
    },
  });

  const decodedFromBody = decodeMpExternalReference(bodyExternalReference);

  if (existingPayment) {
    if (
      decodedFromBody &&
      (decodedFromBody.storeId !== existingPayment.storeId ||
        decodedFromBody.orderId !== existingPayment.orderId)
    ) {
      console.warn('[MP Webhook] Inconsistencia entre mpOrderId en BD y external_reference del body:', {
        mpOrderId,
      });
      return null;
    }
    return {
      storeId: existingPayment.storeId,
      orderId: existingPayment.orderId,
      paymentRowId: existingPayment.id,
    };
  }

  if (decodedFromBody) {
    const order = await prisma.order.findFirst({
      where: {
        id: decodedFromBody.orderId,
        storeId: decodedFromBody.storeId,
      },
      select: {
        id: true,
        storeId: true,
      },
    });
    if (order) {
      return {
        storeId: order.storeId,
        orderId: order.id,
        paymentRowId: null,
      };
    }
  }

  return null;
}

async function processMercadoPagoOrderWebhookLocked(
  deps: MercadoPagoWebhookDeps,
  params: {
    mpOrderId: string;
    bodyExternalReference?: string;
  }
): Promise<WebhookProcessResult> {
  const { prisma, invalidateStoreLookupCache, notifyOrderStatusChangeToWhatsapp } = deps;
  const { mpOrderId, bodyExternalReference } = params;

  const resolvedTarget = await resolveTargetFromDatabase({
    prisma,
    mpOrderId,
    bodyExternalReference,
  });

  if (!resolvedTarget) {
    return {
      outcome: 'ignored_unknown_order',
      httpStatus: 200,
      mpOrderId,
    };
  }

  let tokenResult;
  try {
    tokenResult = await getStoreAccessToken(
      prisma,
      resolvedTarget.storeId,
      invalidateStoreLookupCache
    );
  } catch (err: any) {
    if (err instanceof MercadoPagoAuthError) {
      console.warn('[MP Webhook] Tienda sin token MP activo para verificar orden:', {
        storeId: resolvedTarget.storeId,
        mpOrderId,
        code: err.code,
      });
      return {
        outcome: 'ignored_unknown_order',
        httpStatus: 200,
        mpOrderId,
      };
    }
    throw err;
  }

  let mpResp: globalThis.Response;
  let mpOrder: any = null;
  try {
    mpResp = await fetch(`${MP_ORDERS_API_BASE}/${encodeURIComponent(mpOrderId)}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenResult.accessToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(MP_WEBHOOK_FETCH_TIMEOUT_MS),
    });
    mpOrder = await mpResp.json().catch(() => null);
  } catch (err: any) {
    console.warn('[MP Webhook] Error consultando GET /v1/orders/{id}:', {
      storeId: resolvedTarget.storeId,
      mpOrderId,
      timeout: err?.name === 'TimeoutError' || err?.name === 'AbortError',
    });
    return {
      outcome: 'mp_not_found',
      httpStatus: 500,
      mpOrderId,
    };
  }

  if (mpResp.status === 404) {
    return {
      outcome: 'mp_not_found',
      httpStatus: 200,
      mpOrderId,
    };
  }

  if (!mpResp.ok || !mpOrder?.id) {
    console.warn('[MP Webhook] Respuesta no exitosa de GET /v1/orders/{id}:', {
      storeId: resolvedTarget.storeId,
      mpOrderId,
      status: mpResp.status,
    });
    return {
      outcome: 'mp_not_found',
      httpStatus: mpResp.status >= 500 ? 500 : 200,
      mpOrderId,
    };
  }

  const decodedMpRef = decodeMpExternalReference(mpOrder.external_reference);
  if (
    !decodedMpRef ||
    decodedMpRef.storeId !== resolvedTarget.storeId ||
    decodedMpRef.orderId !== resolvedTarget.orderId
  ) {
    console.warn('[MP Webhook] external_reference de MP no coincide con pedido en BD:', {
      storeId: resolvedTarget.storeId,
      orderId: resolvedTarget.orderId,
      mpOrderId,
    });
    return {
      outcome: 'rejected_mismatch',
      httpStatus: 200,
      mpOrderId,
    };
  }

  const mpCurrency = String(mpOrder.currency || 'PEN').trim().toUpperCase();
  if (mpCurrency && mpCurrency !== 'PEN') {
    console.warn('[MP Webhook] Moneda inesperada en orden MP:', {
      storeId: resolvedTarget.storeId,
      orderId: resolvedTarget.orderId,
      mpCurrency,
    });
    return {
      outcome: 'rejected_mismatch',
      httpStatus: 200,
      mpOrderId,
    };
  }

  const summary = extractMpPaymentSummary(mpOrder);
  const mpTotalCents = toCents(mpOrder.total_amount);

  type StatusChangedPayload = {
    storeId: string;
    orderId: string;
    orderNumber: string | null;
    fromStatus: string;
    toStatus: string;
    fromStage: string;
    toStage: string;
    reason: string;
  };

  const txOutcome = await prisma.$transaction(async (tx) => {
    let statusChangedEventPayload: StatusChangedPayload | null = null;
    await tx.$queryRawUnsafe(
      'SELECT id FROM public.orders WHERE id = $1 AND "storeId" = $2 FOR UPDATE',
      resolvedTarget.orderId,
      resolvedTarget.storeId
    );

    const order = await tx.order.findFirst({
      where: {
        id: resolvedTarget.orderId,
        storeId: resolvedTarget.storeId,
      },
      select: {
        id: true,
        storeId: true,
        orderNumber: true,
        amount: true,
        status: true,
        workflowStage: true,
        paymentCondition: true,
        pendingPaymentAmount: true,
        paidAmount: true,
        paymentMethod: true,
      },
    });

    if (!order) {
      return { kind: 'ignored' as const };
    }

    const paymentConfig = await tx.storePaymentConfig.findUnique({
      where: { storeId: order.storeId },
      select: { paymentTiming: true },
    });
    const paymentTiming = String(paymentConfig?.paymentTiming || 'al_confirmar');

    let paymentRow = await tx.orderOnlinePayment.findFirst({
      where: {
        storeId: order.storeId,
        orderId: order.id,
        provider: 'mercadopago',
        mpOrderId,
      },
    });

    if (!paymentRow) {
      const orderAmountCents = toCents(order.amount);
      const expectedCents =
        order.paymentCondition === 'parcial' && order.pendingPaymentAmount != null
          ? toCents(order.pendingPaymentAmount)
          : orderAmountCents;

      if (mpTotalCents <= 0 || mpTotalCents !== expectedCents) {
        return { kind: 'amount_mismatch' as const };
      }

      paymentRow = await tx.orderOnlinePayment.create({
        data: {
          storeId: order.storeId,
          orderId: order.id,
          provider: 'mercadopago',
          mpOrderId,
          checkoutUrl: mpOrder?.checkout_url ? String(mpOrder.checkout_url) : null,
          status: 'pending',
          amount: formatCents(expectedCents),
          idempotencyKey: crypto.randomUUID(),
        },
      });
    } else {
      const rowAmountCents = toCents(paymentRow.amount);
      if (mpTotalCents <= 0 || mpTotalCents !== rowAmountCents) {
        console.warn('[MP Webhook] Monto de MP no coincide con OrderOnlinePayment:', {
          storeId: order.storeId,
          orderId: order.id,
          mpOrderId,
        });
        return { kind: 'amount_mismatch' as const };
      }
    }

    if (summary.nextStatus === 'approved' && summary.paidAmountCents < mpTotalCents) {
      console.warn('[MP Webhook] Orden marcada processed pero monto pagado menor al total:', {
        storeId: order.storeId,
        orderId: order.id,
        mpOrderId,
      });
      return { kind: 'amount_mismatch' as const };
    }

    const currentPayStatus = paymentRow.status;
    let effectiveNextStatus: OnlinePaymentStatus = summary.nextStatus;

    // Monotonicidad: un pago ya aprobado solo puede pasar a refunded; un reembolso es terminal
    if (currentPayStatus === 'refunded') {
      effectiveNextStatus = 'refunded';
    } else if (currentPayStatus === 'approved' && effectiveNextStatus !== 'refunded') {
      effectiveNextStatus = 'approved';
    }

    let safeProviderPaymentId = summary.providerPaymentId || paymentRow.providerPaymentId || null;
    if (safeProviderPaymentId && safeProviderPaymentId !== paymentRow.providerPaymentId) {
      const collision = await tx.orderOnlinePayment.findFirst({
        where: {
          provider: 'mercadopago',
          providerPaymentId: safeProviderPaymentId,
          id: { not: paymentRow.id },
        },
        select: { id: true },
      });
      if (collision) {
        safeProviderPaymentId = paymentRow.providerPaymentId || null;
      }
    }

    const samePaymentState =
      currentPayStatus === effectiveNextStatus &&
      (paymentRow.providerPaymentId || null) === safeProviderPaymentId &&
      (paymentRow.statusDetail || null) === (summary.statusDetail || null);

    if (samePaymentState && !(effectiveNextStatus === 'approved' && order.paymentCondition !== 'completo')) {
      return { kind: 'idempotent_skip' as const, status: effectiveNextStatus };
    }

    await tx.orderOnlinePayment.update({
      where: { id: paymentRow.id },
      data: {
        status: effectiveNextStatus,
        providerPaymentId: safeProviderPaymentId,
        feeAmount:
          summary.feeAmountCents !== null
            ? formatCents(summary.feeAmountCents)
            : paymentRow.feeAmount,
        statusDetail: summary.statusDetail,
        ...(effectiveNextStatus === 'approved' && !paymentRow.paidAt
          ? { paidAt: new Date() }
          : {}),
      },
    });

    const otherApprovedPayments = await tx.orderOnlinePayment.findMany({
      where: {
        storeId: order.storeId,
        orderId: order.id,
        provider: 'mercadopago',
        status: 'approved',
        id: { not: paymentRow.id },
      },
      select: { id: true, amount: true },
    });
    const hasOtherApproved = otherApprovedPayments.length > 0;

    const orderAmountCents = toCents(order.amount);
    const rowAmountCents = toCents(paymentRow.amount);

    const orderUpdateData: Record<string, any> = {};
    let historyEntry: {
      action: string;
      fromStage?: string | null;
      toStage?: string | null;
      title: string;
      details?: string | null;
    } | null = null;

    if (effectiveNextStatus === 'approved') {
      const prevPaidCents = toCents(order.paidAmount);
      const alreadyAccounted = currentPayStatus === 'approved';
      const newPaidCents = alreadyAccounted
        ? Math.max(prevPaidCents, rowAmountCents)
        : Math.min(orderAmountCents, prevPaidCents + rowAmountCents);

      const coversOrderTotal =
        rowAmountCents >= orderAmountCents ||
        (order.paymentCondition === 'parcial' &&
          order.pendingPaymentAmount != null &&
          rowAmountCents >= toCents(order.pendingPaymentAmount)) ||
        newPaidCents >= orderAmountCents;

      const finalPaidCents = coversOrderTotal ? orderAmountCents : newPaidCents;
      const finalPendingCents = Math.max(0, orderAmountCents - finalPaidCents);
      const nextPaymentCondition = coversOrderTotal ? 'completo' : 'parcial';

      if (order.paymentCondition !== nextPaymentCondition) {
        orderUpdateData.paymentCondition = nextPaymentCondition;
      }
      orderUpdateData.paidAmount = formatCents(finalPaidCents);
      orderUpdateData.pendingPaymentAmount = formatCents(finalPendingCents);
      if (!order.paymentMethod) {
        orderUpdateData.paymentMethod = 'Mercado Pago';
      }

      const prevStage = String(order.workflowStage);
      let nextStage = prevStage;
      let nextStatus = String(order.status);

      if (nextPaymentCondition === 'completo') {
        if (paymentTiming === 'al_confirmar' && prevStage === 'en_validacion') {
          nextStage = 'en_preparacion';
          nextStatus = 'Cobrado';
        } else if (prevStage === 'en_preparacion' || prevStage === 'listo_para_envio') {
          nextStatus = 'Cobrado';
        }
      }

      if (nextStage !== prevStage) {
        orderUpdateData.workflowStage = nextStage;
      }
      if (nextStatus !== String(order.status)) {
        orderUpdateData.status = nextStatus;
      }

      if (currentPayStatus !== 'approved' || order.paymentCondition !== nextPaymentCondition) {
        historyEntry = {
          action: 'payment_updated',
          fromStage: prevStage,
          toStage: nextStage,
          title:
            nextPaymentCondition === 'completo'
              ? 'Pago aprobado vía Mercado Pago'
              : 'Abono aprobado vía Mercado Pago',
          details: `Orden MP ${mpOrderId} · S/ ${formatCents(rowAmountCents)}${safeProviderPaymentId ? ` · Pago #${safeProviderPaymentId}` : ''}`,
        };
      }

      if (nextStatus !== String(order.status) || nextStage !== prevStage) {
        statusChangedEventPayload = {
          storeId: order.storeId,
          orderId: order.id,
          orderNumber: order.orderNumber ?? null,
          fromStatus: String(order.status),
          toStatus: nextStatus,
          fromStage: prevStage,
          toStage: nextStage,
          reason: `Pago Mercado Pago aprobado (${mpOrderId})`,
        };
      }
    } else if (effectiveNextStatus === 'pending') {
      if (order.paymentCondition !== 'completo' && !hasOtherApproved) {
        const isCodOrder =
          paymentTiming === 'contraentrega' &&
          (order.paymentCondition === 'contra_entrega' ||
            /contra\s*entrega/i.test(String(order.paymentMethod || '')));

        if (!isCodOrder) {
          const targetCond = summary.isAwaitingValidation ? 'por_validar' : 'pendiente';
          if (order.paymentCondition !== targetCond && (summary.isAwaitingValidation || order.paymentCondition === 'por_validar')) {
            orderUpdateData.paymentCondition = targetCond;
            historyEntry = {
              action: 'payment_updated',
              title:
                targetCond === 'por_validar'
                  ? 'Pago en proceso de validación (Mercado Pago)'
                  : 'Pago pendiente en Mercado Pago',
              details: `Orden MP ${mpOrderId} · ${summary.statusDetail}`,
            };
          }
        }
      }
    } else if (
      effectiveNextStatus === 'rejected' ||
      effectiveNextStatus === 'expired' ||
      effectiveNextStatus === 'cancelled'
    ) {
      if (order.paymentCondition !== 'completo' && !hasOtherApproved) {
        const isCodOrder =
          paymentTiming === 'contraentrega' &&
          (order.paymentCondition === 'contra_entrega' ||
            /contra\s*entrega/i.test(String(order.paymentMethod || '')));

        const fallbackCond = isCodOrder ? 'contra_entrega' : 'pendiente';
        if (order.paymentCondition !== fallbackCond && order.paymentCondition !== 'parcial') {
          orderUpdateData.paymentCondition = fallbackCond;
        }

        if (currentPayStatus !== effectiveNextStatus) {
          const labelByStatus: Record<'rejected' | 'expired' | 'cancelled', string> = {
            rejected: 'Pago rechazado en Mercado Pago',
            expired: 'Link de pago de Mercado Pago expirado',
            cancelled: 'Orden de pago cancelada en Mercado Pago',
          };
          historyEntry = {
            action: 'payment_updated',
            title: labelByStatus[effectiveNextStatus],
            details: `Orden MP ${mpOrderId} · ${summary.statusDetail}`,
          };
        }
      }
    } else if (effectiveNextStatus === 'refunded') {
      if (!hasOtherApproved) {
        const prevPaidCents = toCents(order.paidAmount);
        const remainingPaidCents = Math.max(0, prevPaidCents - rowAmountCents);
        const nextCond = remainingPaidCents > 0 ? 'parcial' : 'pendiente';

        orderUpdateData.paymentCondition = nextCond;
        orderUpdateData.paidAmount = formatCents(remainingPaidCents);
        orderUpdateData.pendingPaymentAmount = formatCents(
          Math.max(0, orderAmountCents - remainingPaidCents)
        );

        const prevStage = String(order.workflowStage);
        if (
          String(order.status) === 'Cobrado' &&
          (prevStage === 'en_preparacion' || prevStage === 'listo_para_envio')
        ) {
          orderUpdateData.status = 'Confirmado';
          statusChangedEventPayload = {
            storeId: order.storeId,
            orderId: order.id,
            orderNumber: order.orderNumber ?? null,
            fromStatus: String(order.status),
            toStatus: 'Confirmado',
            fromStage: prevStage,
            toStage: prevStage,
            reason: `Pago Mercado Pago reembolsado (${mpOrderId})`,
          };
        }

        if (currentPayStatus !== 'refunded') {
          historyEntry = {
            action: 'payment_updated',
            title: 'Pago reembolsado en Mercado Pago',
            details: `Orden MP ${mpOrderId} · S/ ${formatCents(rowAmountCents)}`,
          };
        }
      }
    }

    if (Object.keys(orderUpdateData).length > 0 || historyEntry) {
      await tx.order.update({
        where: { id: order.id },
        data: {
          ...orderUpdateData,
          ...(historyEntry
            ? {
                history: {
                  create: {
                    action: historyEntry.action,
                    fromStage: historyEntry.fromStage ?? null,
                    toStage: historyEntry.toStage ?? null,
                    title: historyEntry.title,
                    details: historyEntry.details ?? null,
                    actor: 'Mercado Pago',
                  },
                },
              }
            : {}),
        },
      });
    }

    return {
      kind: 'updated' as const,
      status: effectiveNextStatus,
      statusChangedEventPayload,
    };
  });

  if (txOutcome.kind === 'amount_mismatch') {
    return {
      outcome: 'rejected_mismatch',
      httpStatus: 200,
      mpOrderId,
    };
  }

  if (txOutcome.kind === 'ignored') {
    return {
      outcome: 'ignored_unknown_order',
      httpStatus: 200,
      mpOrderId,
    };
  }

  if (txOutcome.kind === 'idempotent_skip') {
    return {
      outcome: 'idempotent_skip',
      httpStatus: 200,
      mpOrderId,
      paymentStatus: txOutcome.status,
    };
  }

  invalidateStoreLookupCache?.(resolvedTarget.storeId);

  const eventPayload = txOutcome.statusChangedEventPayload;
  if (eventPayload) {
    if (notifyOrderStatusChangeToWhatsapp) {
      void Promise.resolve(
        notifyOrderStatusChangeToWhatsapp(eventPayload.orderId, eventPayload.toStatus)
      ).catch(() => {});
    }

    void domainEventBus.emit(
      'order.status_changed',
      {
        ...eventPayload,
        actor: 'Mercado Pago',
        changedAt: new Date().toISOString(),
      },
      'shipping_payments'
    );
  } else {
    publishStoreInvalidate(resolvedTarget.storeId, ['orders'], resolvedTarget.orderId);
  }

  return {
    outcome: 'updated',
    httpStatus: 200,
    mpOrderId,
    paymentStatus: txOutcome.status,
  };
}

export async function processMercadoPagoOrderWebhook(
  deps: MercadoPagoWebhookDeps,
  params: {
    mpOrderId: string;
    bodyExternalReference?: string;
  }
): Promise<WebhookProcessResult> {
  const key = params.mpOrderId;
  const inFlight = inFlightWebhookByMpOrderId.get(key);
  if (inFlight) {
    return inFlight;
  }

  const promise = processMercadoPagoOrderWebhookLocked(deps, params).finally(() => {
    inFlightWebhookByMpOrderId.delete(key);
  });
  inFlightWebhookByMpOrderId.set(key, promise);
  return promise;
}

export function createMercadoPagoWebhookHandler(deps: MercadoPagoWebhookDeps) {
  return async (req: Request, res: Response) => {
    const sigCheck = verifyMercadoPagoWebhookSignature(req, process.env.MP_WEBHOOK_SECRET);
    if (!sigCheck.valid) {
      console.warn('[MP Webhook] Firma inválida o faltante:', sigCheck.reason);
      return res.status(401).json({
        success: false,
        error: 'Firma de webhook inválida.',
      });
    }

    const mpOrderId = sigCheck.dataId || extractWebhookDataId(req);
    if (!mpOrderId || !isOrderWebhookEvent(req, mpOrderId)) {
      return res.status(200).json({
        received: true,
        ignored: 'unsupported_topic',
      });
    }

    const bodyExtRef =
      typeof req.body?.data?.external_reference === 'string'
        ? req.body.data.external_reference
        : typeof req.body?.external_reference === 'string'
          ? req.body.external_reference
          : undefined;

    try {
      const result = await processMercadoPagoOrderWebhook(deps, {
        mpOrderId,
        bodyExternalReference: bodyExtRef,
      });

      if (result.httpStatus >= 500) {
        return res.status(result.httpStatus).json({
          received: false,
          outcome: result.outcome,
        });
      }

      return res.status(200).json({
        received: true,
        outcome: result.outcome,
        paymentStatus: result.paymentStatus,
      });
    } catch (err: any) {
      console.error('[MP Webhook] Error procesando notificación:', err?.message || err);
      return res.status(500).json({
        received: false,
        error: 'Error temporal procesando webhook.',
      });
    }
  };
}
