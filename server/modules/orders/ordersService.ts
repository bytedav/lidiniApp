import crypto from 'node:crypto';
import type { Request } from 'express';
import type { PrismaClient } from '@prisma/client';
import { bumpStoreEtagVersion, domainEventBus } from '../../core';
import { getOrCreateChatbotConfig, updateConversationFields } from '../../chatbot/chatbotStoreRepo';
import { publishStoreEvent, publishStoreInvalidate } from '../../chatbot/chatbotRealtime';
import { cancelAllChatbotDebounceForStore } from '../chatbot/chatbotRuntime';
import { evaluatePromotionForOrder } from '../promotions';
import { createMercadoPagoOrderPaymentLink } from '../shipping_payments/mercadoPagoOrdersService';
import type { PrefetchedMpCredentialRow } from '../shipping_payments/mercadoPagoService';
import { invalidateStoreLookupCache } from '../store_settings';
import {
  resolveProductCoverImage,
  resolveSelectedVariantOptionCoverImage,
  resolveVariantOptionCoverImage,
} from '../../../lib/variantImages';
import { resolveHybridVariantUnitPrice } from '../../../lib/variantPricing';
import { resolveWholesaleLinePricing } from '../../../lib/wholesalePricing';
import {
  findMatchingProductSku,
  getModifierVariants,
  hasActiveSkuMatrix,
  resolveHybridCoverImage,
  validateHybridVariantSelection,
} from '../../../lib/variantCombinations';
import {
  applyOrderPatchTransactionInRepo,
  bulkUpdateOrdersWithHistoryInRepo,
  createOrderRecordInRepo,
  createStoreCustomerEventSafeInRepo,
  createStoreCustomerInRepo,
  decrementProductSkusStockInRepo,
  deleteOrderAtomicSqlInRepo,
  deleteOrderByIdInRepo,
  findActiveShippingZonesWithTypesInRepo,
  findOrderByIdentifierInRepo,
  findOrderForDeleteFallbackInRepo,
  findOrderForPublicTrackingInRepo,
  findPublicAvailableStoreProductsInRepo,
  findStoreConversationByIdInRepo,
  findStoreCustomerByIdInRepo,
  findStoreCustomerByPhoneOrNameInRepo,
  findStoreOrdersForAgentInRepo,
  findStoreProductsImagesByIdsInRepo,
  findStoreProductsWithVariantsByIdsInRepo,
  findStorePromotionByIdInRepo,
  generateNextStoreOrderNumberInRepo,
  updateOrderWithHistoryInRepo,
  updateStoreCustomerActivityInRepo,
} from './ordersRepo';

export type ServerWorkflowStage =
  | 'en_validacion'
  | 'en_preparacion'
  | 'listo_para_envio'
  | 'enviado'
  | 'entregado'
  | 'finalizado'
  | 'rechazado'
  | 'cancelado';

export type ServerPaymentCondition =
  | 'pendiente'
  | 'parcial'
  | 'completo'
  | 'por_validar'
  | 'contra_entrega';

export const VALID_WORKFLOW_STAGES = new Set<ServerWorkflowStage>([
  'en_validacion',
  'en_preparacion',
  'listo_para_envio',
  'enviado',
  'entregado',
  'finalizado',
  'rechazado',
  'cancelado',
]);

export const VALID_PAYMENT_CONDITIONS = new Set<ServerPaymentCondition>([
  'pendiente',
  'parcial',
  'completo',
  'por_validar',
  'contra_entrega',
]);

export const STAGE_LABELS_ES: Record<ServerWorkflowStage, string> = {
  en_validacion: 'En validación',
  en_preparacion: 'En preparación',
  listo_para_envio: 'Listo para envío',
  enviado: 'Enviado',
  entregado: 'Entregado',
  finalizado: 'Finalizado',
  rechazado: 'Rechazado',
  cancelado: 'Cancelado',
};

export function mapStageToDbStatus(
  stage: ServerWorkflowStage,
  paymentCondition?: string | null
): string {
  switch (stage) {
    case 'en_validacion':
      return 'Pendiente';
    case 'en_preparacion':
    case 'listo_para_envio':
      return paymentCondition === 'completo' ? 'Cobrado' : 'Confirmado';
    case 'enviado':
      return 'Enviado';
    case 'entregado':
    case 'finalizado':
      return 'Entregado';
    case 'rechazado':
      return 'Rechazado';
    case 'cancelado':
      return 'Cancelado';
    default:
      return 'Pendiente';
  }
}

export function mapDbStatusToDefaultStage(status: string): ServerWorkflowStage {
  switch (status) {
    case 'Pendiente':
      return 'en_validacion';
    case 'Confirmado':
    case 'Cobrado':
      return 'en_preparacion';
    case 'Enviado':
      return 'enviado';
    case 'Entregado':
      return 'entregado';
    case 'Rechazado':
      return 'rechazado';
    case 'Cancelado':
      return 'cancelado';
    case 'Historico':
    case 'Histórico':
      return 'finalizado';
    default:
      return 'en_validacion';
  }
}

export async function generateNextStoreOrderNumber(
  prisma: PrismaClient,
  storeId: string
): Promise<string> {
  return generateNextStoreOrderNumberInRepo(prisma, storeId);
}

export function serializeFullOrder(order: any) {
  if (!order) return null;
  return {
    id: order.id,
    storeId: order.storeId,
    orderNumber: order.orderNumber || order.id,
    amount: Number(order.amount || 0),
    currency: order.currency || 'PEN',
    status: order.status === 'Historico' ? 'Histórico' : order.status,
    workflowStage: order.workflowStage || mapDbStatusToDefaultStage(order.status),
    paymentCondition: order.paymentCondition || 'pendiente',
    pendingPaymentAmount:
      order.pendingPaymentAmount != null ? Number(order.pendingPaymentAmount) : null,
    paidAmount: order.paidAmount != null ? Number(order.paidAmount) : null,
    salesChannel: order.salesChannel || 'Página web',
    orderOrigin: order.orderOrigin || 'Catálogo web',
    isTestOrder: Boolean(order.isTestOrder),
    customerId: order.customerId || undefined,
    customerName: order.customerName || undefined,
    customerPhone: order.customerPhone || undefined,
    customerEmail: order.customerEmail || undefined,
    customerDocType: order.customerDocType || undefined,
    customerDocNumber: order.customerDocNumber || undefined,
    paymentMethod: order.paymentMethod || undefined,
    deliveryMethod: order.deliveryMethod || undefined,
    shippingCarrier: order.shippingCarrier || undefined,
    shippingCost: Number(order.shippingCost || 0),
    trackingCode: order.trackingCode || undefined,
    trackingStatus: order.trackingStatus || undefined,
    trackingUrl: order.trackingUrl || undefined,
    shippingAddress: order.shippingAddress || undefined,
    shippingDistrict: order.shippingDistrict || undefined,
    shippingCity: order.shippingCity || undefined,
    shippingRegion: order.shippingRegion || undefined,
    deliveryInstructions: order.deliveryInstructions || undefined,
    billingType: order.billingType || undefined,
    billingCountry: order.billingCountry || 'Perú',
    billingName: order.billingName || undefined,
    billingDocType: order.billingDocType || undefined,
    billingDocNumber: order.billingDocNumber || undefined,
    promotionId: order.promotionId || undefined,
    promotionName: order.promotionName || undefined,
    discountAmount: Number(order.discountAmount || 0),
    rejectionReason: order.rejectionReason || undefined,
    rejectionComment: order.rejectionComment || undefined,
    notes: order.notes || undefined,
    additionalFieldValues: order.additionalFieldValues || undefined,
    stockCommitted: Boolean(order.stockCommitted),
    chatbotConversationId: order.chatbotConversationId || undefined,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    items: (Array.isArray(order.items)
      ? order.items
      : Array.isArray(order.items?.create)
        ? order.items.create
        : []
    ).map((it: any) => ({
      id: it.id,
      orderId: it.orderId,
      name: it.name,
      price: Number(it.price || 0),
      quantity: it.quantity || 1,
      productId: it.productId || null,
      skuId: it.skuId || null,
      imageUrl: it.imageUrl || it.product?.images?.[0] || null,
      variantOptionIds: it.variantOptionIds || [],
    })),
    history: (Array.isArray(order.history)
      ? order.history
      : Array.isArray(order.history?.create)
        ? order.history.create
        : order.history?.create
          ? [order.history.create]
          : []
    ).map((h: any) => ({
      id: h.id,
      orderId: h.orderId,
      action: h.action,
      fromStage: h.fromStage || undefined,
      toStage: h.toStage || undefined,
      title: h.title,
      details: h.details || undefined,
      actor: h.actor || 'Tienda',
      createdAt: h.createdAt,
    })),
    onlinePayments: Array.isArray(order.onlinePayments)
      ? order.onlinePayments.map((op: any) => ({
          id: op.id,
          provider: op.provider || 'mercadopago',
          mpOrderId: op.mpOrderId,
          checkoutUrl: op.checkoutUrl,
          providerPaymentId: op.providerPaymentId || null,
          status: op.status || 'pending',
          amount: Number(op.amount || 0),
          statusDetail: op.statusDetail || null,
          paidAt: op.paidAt || null,
          createdAt: op.createdAt,
          updatedAt: op.updatedAt,
        }))
      : [],
  };
}

export interface OrderServiceDeps {
  prisma: PrismaClient;
  notifyOrderStatusChangeToWhatsapp?: (orderId: string, newStatus: string) => Promise<void> | void;
}

const VALID_DB_STATUSES = new Set([
  'Pendiente',
  'Confirmado',
  'Cobrado',
  'Enviado',
  'Entregado',
  'Cancelado',
  'Rechazado',
  'Historico',
]);

/**
 * Aplica transición de estado/etapa sobre un pedido existente (con bitácora y evento de dominio).
 */
export async function applyOrderStatusTransition(
  deps: OrderServiceDeps,
  params: {
    existing: {
      id: string;
      storeId: string;
      orderNumber?: string | null;
      status: string;
      workflowStage: string;
      paymentCondition: string;
    };
    status?: string;
    workflowStage?: any;
    rejectionReason?: unknown;
    rejectionComment?: unknown;
    actor?: unknown;
  }
): Promise<
  | { ok: false; httpStatus: number; error: string }
  | { ok: true; order: ReturnType<typeof serializeFullOrder>; cleanStatus: string }
> {
  const { prisma, notifyOrderStatusChangeToWhatsapp } = deps;
  const { existing, status, workflowStage: rawWorkflowStage, rejectionReason, rejectionComment, actor } =
    params;

  if (existing.workflowStage === 'finalizado') {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Un pedido finalizado es de solo vista y no se puede editar.',
    };
  }

  let nextStage: ServerWorkflowStage = VALID_WORKFLOW_STAGES.has(rawWorkflowStage)
    ? rawWorkflowStage
    : (existing.workflowStage as ServerWorkflowStage);

  let cleanStatus = '';
  if (status) {
    const normalizedStatus =
      status === 'Histórico' ? 'Historico' : status === 'Cobrados' ? 'Cobrado' : String(status).trim();
    cleanStatus = VALID_DB_STATUSES.has(normalizedStatus) ? normalizedStatus : '';
    if (!cleanStatus) {
      return { ok: false, httpStatus: 400, error: 'Estado de pedido inválido' };
    }
    if (!VALID_WORKFLOW_STAGES.has(rawWorkflowStage)) {
      if (cleanStatus === 'Pendiente') nextStage = 'en_validacion';
      else if (cleanStatus === 'Confirmado' || cleanStatus === 'Cobrado') {
        nextStage = existing.workflowStage === 'listo_para_envio' ? 'listo_para_envio' : 'en_preparacion';
      } else if (cleanStatus === 'Enviado') nextStage = 'enviado';
      else if (cleanStatus === 'Entregado') {
        nextStage = 'entregado';
      } else if (cleanStatus === 'Rechazado') nextStage = 'rechazado';
      else if (cleanStatus === 'Cancelado') nextStage = 'cancelado';
      else if (cleanStatus === 'Historico') nextStage = 'finalizado';
    }
  } else {
    cleanStatus = mapStageToDbStatus(nextStage, existing.paymentCondition);
  }

  const prevStage =
    (existing.workflowStage as ServerWorkflowStage) || mapDbStatusToDefaultStage(existing.status);
  const cleanReason =
    typeof rejectionReason === 'string' && rejectionReason.trim()
      ? rejectionReason.trim()
      : undefined;
  const cleanComment =
    typeof rejectionComment === 'string' && rejectionComment.trim()
      ? rejectionComment.trim()
      : undefined;
  const resolvedActor = typeof actor === 'string' && actor.trim() ? actor.trim() : 'Tienda';

  const historyTitle =
    nextStage === 'rechazado'
      ? `Pedido rechazado${cleanReason ? `: ${cleanReason}` : ''}`
      : nextStage === 'cancelado'
        ? `Pedido cancelado${cleanReason ? `: ${cleanReason}` : ''}`
        : `Estado actualizado a ${STAGE_LABELS_ES[nextStage] || cleanStatus}`;
  const historyDetails =
    cleanComment ||
    (prevStage !== nextStage
      ? `${STAGE_LABELS_ES[prevStage] || existing.status} → ${STAGE_LABELS_ES[nextStage] || cleanStatus}`
      : `Estado: ${cleanStatus}`);

  const updated = await updateOrderWithHistoryInRepo(prisma, {
    orderId: existing.id,
    data: {
      status: cleanStatus as any,
      workflowStage: nextStage as any,
      ...(cleanReason ? { rejectionReason: cleanReason } : {}),
      ...(cleanComment ? { rejectionComment: cleanComment } : {}),
    },
    historyEntry: {
      action:
        nextStage === 'rechazado'
          ? 'rejected'
          : nextStage === 'cancelado'
            ? 'cancelled'
            : 'status_changed',
      fromStage: prevStage,
      toStage: nextStage,
      title: historyTitle,
      details: historyDetails,
      actor: resolvedActor,
    },
  });

  invalidateStoreLookupCache(updated.storeId);

  if (notifyOrderStatusChangeToWhatsapp) {
    void notifyOrderStatusChangeToWhatsapp(updated.id, cleanStatus);
  }

  void domainEventBus.emit(
    'order.status_changed',
    {
      storeId: updated.storeId,
      orderId: updated.id,
      orderNumber: updated.orderNumber ?? null,
      fromStatus: existing.status,
      toStatus: cleanStatus,
      fromStage: prevStage,
      toStage: nextStage,
      actor: resolvedActor,
      reason: cleanReason ?? null,
      changedAt: new Date().toISOString(),
    },
    'orders'
  );

  return { ok: true, order: serializeFullOrder(updated), cleanStatus };
}

/**
 * Actualización masiva de estado/etapa de múltiples pedidos ya autorizados.
 */
export async function bulkApplyOrdersStatusTransition(
  deps: OrderServiceDeps,
  params: {
    targetOrders: Array<{
      id: string;
      storeId: string;
      orderNumber: string | null;
      status: string;
      workflowStage: string;
      paymentCondition: string;
    }>;
    status?: unknown;
    workflowStage?: any;
    rejectionReason?: unknown;
    rejectionComment?: unknown;
  }
): Promise<
  | { ok: false; httpStatus: number; error: string }
  | { ok: true; orders: Array<ReturnType<typeof serializeFullOrder>> }
> {
  const { prisma, notifyOrderStatusChangeToWhatsapp } = deps;
  const { targetOrders, status, workflowStage: rawWorkflowStage, rejectionReason, rejectionComment } =
    params;

  const nextStage: ServerWorkflowStage | null = VALID_WORKFLOW_STAGES.has(rawWorkflowStage)
    ? rawWorkflowStage
    : null;

  let normalizedBulkStatus = '';
  if (status !== undefined && status !== null && String(status).trim() !== '') {
    const candidate =
      status === 'Histórico' ? 'Historico' : status === 'Cobrados' ? 'Cobrado' : String(status).trim();
    if (!VALID_DB_STATUSES.has(candidate)) {
      return { ok: false, httpStatus: 400, error: 'Estado de pedido inválido' };
    }
    normalizedBulkStatus = candidate;
  }

  if (!nextStage && !normalizedBulkStatus) {
    return { ok: false, httpStatus: 400, error: 'Debes indicar un estado o etapa válida' };
  }

  const editableOrders = targetOrders.filter((o) => o.workflowStage !== 'finalizado');
  if (editableOrders.length === 0) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Los pedidos finalizados son de solo vista y no se pueden editar.',
    };
  }

  const cleanReason =
    typeof rejectionReason === 'string' && rejectionReason.trim()
      ? rejectionReason.trim()
      : undefined;
  const cleanComment =
    typeof rejectionComment === 'string' && rejectionComment.trim()
      ? rejectionComment.trim()
      : undefined;

  const groupMap = new Map<string, { orderIds: string[]; data: Record<string, any> }>();
  const historyRows: Array<{
    orderId: string;
    action: string;
    fromStage: string;
    toStage: string;
    title: string;
    details: string;
    actor: string;
  }> = [];
  const metaByOrderId = new Map<
    string,
    { prevStatus: string; prevStage: ServerWorkflowStage; resolvedStatus: string; resolvedStage: ServerWorkflowStage }
  >();
  const storeIds = new Set<string>();

  for (const o of editableOrders) {
    const resolvedStage: ServerWorkflowStage =
      nextStage || mapDbStatusToDefaultStage(normalizedBulkStatus || o.status);
    const resolvedStatus = normalizedBulkStatus || mapStageToDbStatus(resolvedStage, o.paymentCondition);
    const prevStage =
      (o.workflowStage as ServerWorkflowStage) || mapDbStatusToDefaultStage(o.status);

    storeIds.add(o.storeId);
    metaByOrderId.set(o.id, {
      prevStatus: o.status,
      prevStage,
      resolvedStatus,
      resolvedStage,
    });

    const groupKey = `${resolvedStatus}::${resolvedStage}::${cleanReason || ''}::${cleanComment || ''}`;
    let group = groupMap.get(groupKey);
    if (!group) {
      group = {
        orderIds: [],
        data: {
          status: resolvedStatus as any,
          workflowStage: resolvedStage as any,
          ...(cleanReason ? { rejectionReason: cleanReason } : {}),
          ...(cleanComment ? { rejectionComment: cleanComment } : {}),
        },
      };
      groupMap.set(groupKey, group);
    }
    group.orderIds.push(o.id);

    historyRows.push({
      orderId: o.id,
      action: resolvedStage === 'rechazado' ? 'rejected' : 'status_changed',
      fromStage: prevStage,
      toStage: resolvedStage,
      title: `Actualización masiva: ${STAGE_LABELS_ES[resolvedStage] || resolvedStatus}`,
      details: `${STAGE_LABELS_ES[prevStage] || o.status} → ${STAGE_LABELS_ES[resolvedStage] || resolvedStatus}`,
      actor: 'Tienda',
    });
  }

  const updatedRaw = await bulkUpdateOrdersWithHistoryInRepo(prisma, {
    groups: Array.from(groupMap.values()),
    historyRows,
    orderedIds: editableOrders.map((o) => o.id),
  });

  for (const sid of storeIds) {
    invalidateStoreLookupCache(sid);
  }

  const updatedOrders = updatedRaw.map((upd: any) => serializeFullOrder(upd));

  setImmediate(() => {
    for (const upd of updatedRaw) {
      const meta = metaByOrderId.get(upd.id);
      if (!meta) continue;
      if (notifyOrderStatusChangeToWhatsapp) {
        void notifyOrderStatusChangeToWhatsapp(upd.id, meta.resolvedStatus);
      }
      void domainEventBus.emit(
        'order.status_changed',
        {
          storeId: upd.storeId,
          orderId: upd.id,
          orderNumber: upd.orderNumber ?? null,
          fromStatus: meta.prevStatus,
          toStatus: meta.resolvedStatus,
          fromStage: meta.prevStage,
          toStage: meta.resolvedStage,
          actor: 'Tienda',
          reason: cleanReason ?? null,
          changedAt: new Date().toISOString(),
        },
        'orders'
      );
    }
  });

  return { ok: true, orders: updatedOrders };
}

/**
 * Edición completa de pedido (pago, productos, envío, promoción, cliente/entrega, facturación).
 */
export async function patchFullOrder(
  prisma: PrismaClient,
  params: {
    orderId: string;
    existing: any;
    body: Record<string, any>;
  }
): Promise<
  | { ok: false; httpStatus: number; error: string }
  | { ok: true; order: ReturnType<typeof serializeFullOrder> }
> {
  const { orderId, existing, body } = params;

  const updateData: Record<string, any> = {};
  const historyEvents: Array<{
    action: string;
    fromStage?: string | null;
    toStage?: string | null;
    title: string;
    details?: string | null;
  }> = [];

  if (body.paymentCondition !== undefined) {
    if (!VALID_PAYMENT_CONDITIONS.has(body.paymentCondition)) {
      return { ok: false, httpStatus: 400, error: 'Condición de pago inválida' };
    }
    updateData.paymentCondition = body.paymentCondition;
    const condLabelMap: Record<string, string> = {
      pendiente: 'Pendiente',
      parcial: 'Pago parcial',
      completo: 'Pago completo',
      por_validar: 'Pago por validar',
      contra_entrega: 'Contra entrega',
    };
    historyEvents.push({
      action: 'payment_updated',
      title: `Condición de pago: ${condLabelMap[body.paymentCondition] || body.paymentCondition}`,
      details:
        body.paymentCondition === 'parcial' && body.pendingPaymentAmount != null
          ? `Saldo pendiente: S/ ${Number(body.pendingPaymentAmount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
          : null,
    });
  }
  if (body.pendingPaymentAmount !== undefined) {
    updateData.pendingPaymentAmount =
      body.pendingPaymentAmount === null || body.pendingPaymentAmount === ''
        ? null
        : Math.max(0, Number(body.pendingPaymentAmount) || 0);
  }
  if (body.paidAmount !== undefined) {
    updateData.paidAmount =
      body.paidAmount === null || body.paidAmount === ''
        ? null
        : Math.max(0, Number(body.paidAmount) || 0);
  }
  if (body.paymentMethod !== undefined) {
    updateData.paymentMethod = body.paymentMethod ? String(body.paymentMethod).trim() : null;
  }

  const strFields = [
    'customerName',
    'customerPhone',
    'customerEmail',
    'customerDocType',
    'customerDocNumber',
    'deliveryMethod',
    'shippingCarrier',
    'trackingCode',
    'trackingStatus',
    'trackingUrl',
    'shippingAddress',
    'shippingDistrict',
    'shippingCity',
    'shippingRegion',
    'deliveryInstructions',
    'billingType',
    'billingCountry',
    'billingName',
    'billingDocType',
    'billingDocNumber',
    'salesChannel',
    'orderOrigin',
    'promotionId',
    'promotionName',
    'notes',
  ] as const;

  let customerOrDeliveryEdited = false;
  let shippingCarrierEdited = false;
  for (const f of strFields) {
    if (body[f] !== undefined) {
      updateData[f] =
        body[f] === null || String(body[f]).trim() === '' ? null : String(body[f]).trim();
      if (
        [
          'customerName',
          'customerPhone',
          'customerEmail',
          'customerDocType',
          'customerDocNumber',
          'shippingAddress',
          'shippingDistrict',
          'shippingCity',
          'shippingRegion',
          'deliveryInstructions',
        ].includes(f)
      ) {
        customerOrDeliveryEdited = true;
      }
      if (['deliveryMethod', 'shippingCarrier', 'trackingCode'].includes(f)) {
        shippingCarrierEdited = true;
      }
    }
  }
  if (body.isTestOrder !== undefined) {
    updateData.isTestOrder = Boolean(body.isTestOrder);
  }
  if (customerOrDeliveryEdited) {
    historyEvents.push({
      action: 'customer_updated',
      title: 'Datos de cliente y entrega actualizados',
      details: updateData.shippingAddress || updateData.customerName || null,
    });
  }
  if (shippingCarrierEdited) {
    historyEvents.push({
      action: 'shipping_updated',
      title: `Envío actualizado: ${updateData.shippingCarrier || updateData.deliveryMethod || 'Sin definir'}`,
      details: updateData.trackingCode ? `Tracking: ${updateData.trackingCode}` : null,
    });
  }

  const nextShippingCost =
    body.shippingCost !== undefined
      ? Math.max(0, Number(body.shippingCost) || 0)
      : Number(existing.shippingCost || 0);
  const nextDiscountAmount =
    body.discountAmount !== undefined
      ? Math.max(0, Number(body.discountAmount) || 0)
      : Number(existing.discountAmount || 0);

  if (updateData.promotionId) {
    const validPromo = await findStorePromotionByIdInRepo(
      prisma,
      existing.storeId,
      String(updateData.promotionId)
    );
    if (!validPromo) {
      updateData.promotionId = null;
    } else if (body.promotionName === undefined && !existing.promotionName) {
      updateData.promotionName = validPromo.name;
    }
  }
  if (body.shippingCost !== undefined) {
    updateData.shippingCost = nextShippingCost;
  }
  if (body.discountAmount !== undefined) {
    updateData.discountAmount = nextDiscountAmount;
  }
  if (body.promotionName !== undefined && body.promotionName) {
    historyEvents.push({
      action: 'promotion_applied',
      title: `Promoción aplicada: ${String(body.promotionName)}`,
      details:
        nextDiscountAmount > 0
          ? `Descuento S/ ${nextDiscountAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
          : null,
    });
  }

  let replacementItems: Array<{
    name: string;
    price: number;
    quantity: number;
    productId: string | null;
    skuId?: string | null;
    imageUrl: string | null;
    variantOptionIds: string[];
  }> | null = null;

  if (Array.isArray(body.items)) {
    if (body.items.length === 0) {
      return { ok: false, httpStatus: 400, error: 'Un pedido necesita al menos un producto.' };
    }
    const pIds: string[] = Array.from(
      new Set<string>(
        body.items
          .map((it: any) => (typeof it?.productId === 'string' ? it.productId.trim() : ''))
          .filter(Boolean)
      )
    );
    const dbProds = await findStoreProductsImagesByIdsInRepo(prisma, existing.storeId, pIds);
    const prodById = new Map<string, (typeof dbProds)[number]>();
    for (const p of dbProds) {
      prodById.set(p.id, p);
    }

    const builtItems = body.items.map((it: any) => {
      const pid = it.productId ? String(it.productId).trim() : null;
      const optionIds = Array.isArray(it.variantOptionIds) ? it.variantOptionIds.map(String) : [];
      const dbProd = pid ? prodById.get(pid) : undefined;
      const matchedSku = dbProd ? findMatchingProductSku(dbProd as any, optionIds) : null;
      const fallbackImg = dbProd
        ? resolveHybridCoverImage(dbProd as any, optionIds) ||
          resolveSelectedVariantOptionCoverImage(dbProd.variants as any, optionIds) ||
          resolveProductCoverImage(dbProd as any)
        : null;
      return {
        name: String(it.name || 'Producto').trim(),
        price: Math.max(0, Number(it.price) || 0),
        quantity: Math.min(1000, Math.max(1, parseInt(it.quantity, 10) || 1)),
        productId: pid,
        skuId: matchedSku?.id || (it.skuId ? String(it.skuId).trim() : null),
        imageUrl: it.imageUrl ? String(it.imageUrl) : fallbackImg,
        variantOptionIds: optionIds,
      };
    });
    replacementItems = builtItems;

    const itemsSubtotal = builtItems.reduce(
      (sum: number, it: { price: number; quantity: number }) => sum + it.price * it.quantity,
      0
    );
    updateData.amount = Math.max(
      0,
      Number((itemsSubtotal - nextDiscountAmount + nextShippingCost).toFixed(2))
    );
    historyEvents.push({
      action: 'items_updated',
      title: 'Productos y envío editados',
      details: `${builtItems.reduce((s: number, i: { quantity: number }) => s + i.quantity, 0)} unidad(es) · Total S/ ${Number(updateData.amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    });
  } else if (body.shippingCost !== undefined || body.discountAmount !== undefined) {
    const currentItemsSubtotal = existing.items.reduce(
      (sum: number, it: any) => sum + Number(it.price) * it.quantity,
      0
    );
    updateData.amount = Math.max(
      0,
      Number((currentItemsSubtotal - nextDiscountAmount + nextShippingCost).toFixed(2))
    );
  } else if (body.amount !== undefined && Number.isFinite(Number(body.amount)) && Number(body.amount) >= 0) {
    updateData.amount = Number(body.amount);
  }

  const finalAmt = Math.max(
    0,
    Number(updateData.amount !== undefined ? updateData.amount : existing.amount) || 0
  );
  const effectivePayCond = (updateData.paymentCondition ??
    existing.paymentCondition) as ServerPaymentCondition;
  const amountOrCondChanged =
    updateData.amount !== undefined ||
    updateData.paymentCondition !== undefined ||
    updateData.pendingPaymentAmount !== undefined ||
    updateData.paidAmount !== undefined;

  if (amountOrCondChanged) {
    if (effectivePayCond === 'completo') {
      updateData.pendingPaymentAmount = 0;
      updateData.paidAmount = finalAmt;
    } else if (
      effectivePayCond === 'pendiente' ||
      effectivePayCond === 'contra_entrega' ||
      effectivePayCond === 'por_validar'
    ) {
      updateData.pendingPaymentAmount = finalAmt;
      updateData.paidAmount = 0;
    } else if (effectivePayCond === 'parcial') {
      const rawPending =
        updateData.pendingPaymentAmount !== undefined
          ? Number(updateData.pendingPaymentAmount)
          : Number(existing.pendingPaymentAmount ?? 0);
      const clampedPending = Math.min(
        finalAmt,
        Math.max(0, +(Number.isFinite(rawPending) ? rawPending : 0).toFixed(2))
      );
      updateData.pendingPaymentAmount = clampedPending;
      if (
        updateData.paidAmount === undefined ||
        updateData.pendingPaymentAmount !== undefined ||
        updateData.amount !== undefined
      ) {
        updateData.paidAmount = Math.max(0, +(finalAmt - clampedPending).toFixed(2));
      } else {
        updateData.paidAmount = Math.min(finalAmt, Math.max(0, Number(updateData.paidAmount) || 0));
      }
    }
  }

  let stageChanged = false;
  if (body.workflowStage && VALID_WORKFLOW_STAGES.has(body.workflowStage)) {
    const nextStage: ServerWorkflowStage = body.workflowStage;
    updateData.workflowStage = nextStage;
    updateData.status = mapStageToDbStatus(nextStage, effectivePayCond);
    if (nextStage !== existing.workflowStage) {
      stageChanged = true;
      historyEvents.push({
        action: 'status_changed',
        fromStage: existing.workflowStage,
        toStage: nextStage,
        title: `Estado actualizado a ${STAGE_LABELS_ES[nextStage]}`,
        details: null,
      });
    }
  } else if (
    updateData.paymentCondition !== undefined &&
    (existing.workflowStage === 'en_preparacion' || existing.workflowStage === 'listo_para_envio')
  ) {
    updateData.status = mapStageToDbStatus(
      existing.workflowStage as ServerWorkflowStage,
      effectivePayCond
    );
  }

  const updatedOrder = await applyOrderPatchTransactionInRepo(prisma, {
    orderId,
    updateData,
    replacementItems,
    historyEvents,
  });

  if (stageChanged || (updateData.status && updateData.status !== existing.status)) {
    void domainEventBus.emit(
      'order.status_changed',
      {
        storeId: updatedOrder.storeId,
        orderId: updatedOrder.id,
        orderNumber: updatedOrder.orderNumber ?? null,
        fromStatus: existing.status,
        toStatus: updatedOrder.status,
        fromStage: existing.workflowStage,
        toStage: updatedOrder.workflowStage,
        actor: 'Tienda',
        reason: null,
        changedAt: new Date().toISOString(),
      },
      'orders'
    );
  } else {
    publishStoreInvalidate(updatedOrder.storeId, ['orders'], updatedOrder.id);
  }
  bumpStoreEtagVersion(`orders:${updatedOrder.storeId}`);

  return { ok: true, order: serializeFullOrder(updatedOrder) };
}

function isMercadoPagoPaymentMethod(paymentMethod: unknown): boolean {
  const clean = String(paymentMethod || '').trim();
  if (!clean) return false;
  return /mercado\s*pago|mercadopago|mercado_pago/i.test(clean);
}

async function tryAutoGenerateMercadoPagoPaymentLink(params: {
  prisma: PrismaClient;
  order: any;
  fallbackStore?: { id: string; username?: string; businessName?: string; currency?: string };
  req?: Request;
  baseUrl?: string;
  prefetchedPayCfg?: { onlinePaymentEnabled?: boolean } | null;
  prefetchedCredential?: PrefetchedMpCredentialRow | null;
  skipExistingPaymentsCheck?: boolean;
  waitForOrderPersisted?: Promise<unknown>;
}) {
  const {
    prisma,
    order,
    fallbackStore,
    req,
    baseUrl,
    prefetchedPayCfg,
    prefetchedCredential,
    skipExistingPaymentsCheck,
    waitForOrderPersisted,
  } = params;
  if (!order || order.isTestOrder) return null;
  if (!isMercadoPagoPaymentMethod(order.paymentMethod)) return null;

  const effectiveStage = order.workflowStage || mapDbStatusToDefaultStage(order.status);
  if (
    order.status === 'Cancelado' ||
    effectiveStage === 'cancelado' ||
    effectiveStage === 'rechazado' ||
    order.paymentCondition === 'completo' ||
    Number(order.amount || 0) <= 0
  ) {
    return null;
  }

  let payCfg = prefetchedPayCfg;
  let mpCred = prefetchedCredential;

  if (payCfg === undefined || mpCred === undefined) {
    if (
      typeof (prisma as any)?.storePaymentConfig?.findUnique !== 'function' ||
      typeof (prisma as any)?.storeMercadoPagoCredential?.findUnique !== 'function'
    ) {
      return null;
    }

    const [fetchedPayCfg, fetchedMpCred] = await Promise.all([
      payCfg !== undefined
        ? Promise.resolve(payCfg)
        : prisma.storePaymentConfig.findUnique({
            where: { storeId: order.storeId },
            select: { onlinePaymentEnabled: true },
          }),
      mpCred !== undefined
        ? Promise.resolve(mpCred)
        : prisma.storeMercadoPagoCredential.findUnique({
            where: { storeId: order.storeId },
            select: {
              status: true,
              accessTokenEnc: true,
              expiresAt: true,
              mpUserId: true,
              accountLabel: true,
              siteId: true,
            },
          }),
    ]);
    payCfg = fetchedPayCfg;
    mpCred = fetchedMpCred;
  }

  if (!payCfg?.onlinePaymentEnabled || mpCred?.status !== 'active') {
    return null;
  }

  const storeSource = order.store || fallbackStore;
  const orderCurrency = String(order.currency || storeSource?.currency || 'PEN')
    .trim()
    .toUpperCase();
  if (orderCurrency !== 'PEN') {
    return null;
  }

  let resolvedStore = storeSource;
  if ((!resolvedStore?.username || !resolvedStore?.businessName) && typeof (prisma as any)?.store?.findUnique === 'function') {
    resolvedStore =
      (await prisma.store.findUnique({
        where: { id: order.storeId },
        select: { id: true, username: true, businessName: true, currency: true },
      })) || resolvedStore;
  }

  const link = await createMercadoPagoOrderPaymentLink({
    prisma,
    order: {
      id: order.id,
      storeId: order.storeId,
      orderNumber: order.orderNumber ?? null,
      amount: order.amount,
      currency: orderCurrency,
      status: order.status,
      workflowStage: effectiveStage,
      paymentMethod: order.paymentMethod ?? null,
      paymentCondition: order.paymentCondition || 'pendiente',
      pendingPaymentAmount: order.pendingPaymentAmount ?? null,
      shippingCost: order.shippingCost ?? 0,
      customerName: order.customerName ?? null,
      customerEmail: order.customerEmail ?? null,
      customerPhone: order.customerPhone ?? null,
      customerDocType: order.customerDocType ?? null,
      customerDocNumber: order.customerDocNumber ?? null,
      items: (Array.isArray(order.items) ? order.items : []).map((it: any, idx: number) => ({
        id: it.id || `item_${idx}`,
        productId: it.productId ?? null,
        name: it.name,
        price: it.price,
        quantity: it.quantity || 1,
      })),
      store: {
        id: resolvedStore?.id || order.storeId,
        username: resolvedStore?.username || '',
        businessName: resolvedStore?.businessName || resolvedStore?.username || 'Tienda',
        currency: resolvedStore?.currency || 'PEN',
      },
    },
    req,
    baseUrl,
    invalidateStoreLookupCache,
    skipExistingPaymentsCheck,
    prefetchedCredential: mpCred,
    waitForOrderPersisted,
  });

  const nowIso = new Date().toISOString();
  return {
    id: link.paymentId,
    provider: 'mercadopago',
    mpOrderId: link.mpOrderId,
    checkoutUrl: link.checkoutUrl,
    providerPaymentId: null,
    status: link.status,
    amount: link.amount,
    statusDetail: null,
    paidAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Crea un pedido completo desde catálogo público, panel dueño o Caja POS.
 */
export async function createFullOrder(
  prisma: PrismaClient,
  params: {
    targetStore: {
      id: string;
      userId: string;
      isDisabled: boolean;
      username?: string;
      businessName?: string;
      currency?: string;
    };
    isOwnerOrAdminCaller: boolean;
    body: Record<string, any>;
    req?: Request;
    baseUrl?: string;
    deferBackgroundTasks?: boolean;
  }
): Promise<
  | { ok: false; httpStatus: number; error: string }
  | {
      ok: true;
      order: ReturnType<typeof serializeFullOrder>;
      runBackgroundTasks?: () => void;
    }
> {
  const { targetStore, isOwnerOrAdminCaller, body, req, baseUrl, deferBackgroundTasks } = params;
  const targetStoreId = targetStore.id;
  const {
    id: providedOrderId,
    orderNumber: providedOrderNumber,
    amount,
    currency = 'PEN',
    status: providedStatus,
    workflowStage: providedWorkflowStage,
    paymentCondition: providedPaymentCondition,
    pendingPaymentAmount,
    paidAmount,
    salesChannel: providedSalesChannel,
    orderOrigin: providedOrderOrigin,
    isTestOrder,
    customerId: providedCustomerId,
    customerName,
    customerPhone,
    customerEmail,
    customerDocType,
    customerDocNumber,
    paymentMethod,
    deliveryMethod,
    shippingCarrier,
    shippingCost: providedShippingCost,
    shippingAddress,
    shippingDistrict,
    shippingCity,
    shippingRegion,
    deliveryInstructions,
    billingType,
    billingCountry,
    billingName,
    billingDocType,
    billingDocNumber,
    promotionId,
    promotionName,
    chatbotConversationId,
    discountAmount: providedDiscountAmount,
    notes,
    additionalFieldValues,
    couponCode,
    items,
  } = body;

  const hasDatabase = Boolean(process.env.DATABASE_URL);
  const publicProductIds: string[] =
    hasDatabase && !isOwnerOrAdminCaller
      ? Array.from(
          new Set<string>(
            items
              .map((it: any) => (typeof it?.productId === 'string' ? it.productId.trim() : ''))
              .filter(Boolean)
          )
        )
      : [];

  if (
    hasDatabase &&
    !isOwnerOrAdminCaller &&
    (publicProductIds.length === 0 ||
      items.some((it: any) => !it?.productId || typeof it.productId !== 'string'))
  ) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Cada producto del pedido debe incluir un productId válido de la tienda.',
    };
  }

  const ownerProductIds: string[] =
    !hasDatabase || isOwnerOrAdminCaller
      ? Array.from(
          new Set<string>(
            items
              .map((it: any) => (typeof it?.productId === 'string' ? it.productId.trim() : ''))
              .filter(Boolean)
          )
        )
      : [];

  const normalizeStr = (s: unknown) =>
    String(s || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  const normalizedDelivery = normalizeStr(deliveryMethod);
  const normalizedCarrier = normalizeStr(shippingCarrier);
  const isPickupSelected =
    normalizedDelivery.includes('recojo') ||
    normalizedDelivery.includes('retiro') ||
    normalizedDelivery.includes('tienda');
  const shouldLoadShippingZones =
    hasDatabase &&
    !isOwnerOrAdminCaller &&
    !isPickupSelected &&
    Boolean(
      normalizedDelivery.includes('envio') ||
        normalizedDelivery.includes('domicilio') ||
        normalizedCarrier ||
        normalizedDelivery
    );

  const cleanCouponCode = typeof couponCode === 'string' ? couponCode.trim() : '';
  const cleanPromoId = typeof promotionId === 'string' ? promotionId.trim() : '';
  const cleanProvidedOrderNumber =
    typeof providedOrderNumber === 'string' && providedOrderNumber.trim()
      ? providedOrderNumber.trim()
      : '';
  const cleanProvidedCustomerId =
    typeof providedCustomerId === 'string' && providedCustomerId.trim()
      ? providedCustomerId.trim()
      : '';
  const cleanConversationId =
    typeof chatbotConversationId === 'string' && chatbotConversationId.trim()
      ? chatbotConversationId.trim()
      : '';

  const cleanCustName = customerName ? String(customerName).trim() : '';
  const rawCustDigits = customerPhone ? String(customerPhone).replace(/\D/g, '') : '';
  const cleanCustPhone =
    rawCustDigits.length === 9 && rawCustDigits.startsWith('9')
      ? `51${rawCustDigits}`
      : rawCustDigits;
  const cleanCustEmail = customerEmail ? String(customerEmail).trim() : '';
  if (!isOwnerOrAdminCaller && !cleanCustName && !cleanCustPhone && !cleanCustEmail) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Ingresa al menos el nombre, teléfono o correo del comprador para registrar el pedido.',
    };
  }
  const isGenericCounterName = cleanCustName.toLowerCase() === 'cliente mostrador';
  const canLookupCustomerByPhoneOrName = Boolean(
    cleanCustPhone.length >= 5 || (cleanCustName && !isGenericCounterName)
  );

  const payMethodLower = String(paymentMethod || '').toLowerCase();
  const isMpMethod = isMercadoPagoPaymentMethod(paymentMethod);
  const defaultPayCondition: ServerPaymentCondition = isMpMethod
    ? 'pendiente'
    : /yape|plin|transfer|tarjeta/.test(payMethodLower)
      ? 'por_validar'
      : /efectivo|contra/.test(payMethodLower)
        ? 'contra_entrega'
        : 'pendiente';

  const resolvedPayCondition: ServerPaymentCondition =
    isOwnerOrAdminCaller && VALID_PAYMENT_CONDITIONS.has(providedPaymentCondition)
      ? providedPaymentCondition
      : defaultPayCondition;

  const resolvedStage: ServerWorkflowStage =
    isOwnerOrAdminCaller && VALID_WORKFLOW_STAGES.has(providedWorkflowStage)
      ? providedWorkflowStage
      : isOwnerOrAdminCaller &&
          providedStatus &&
          ['Confirmado', 'Cobrado', 'Enviado', 'Entregado'].includes(String(providedStatus))
        ? mapDbStatusToDefaultStage(String(providedStatus))
        : 'en_validacion';

  const resolvedStatus = isOwnerOrAdminCaller
    ? providedStatus &&
      ['Pendiente', 'Confirmado', 'Cobrado', 'Enviado', 'Entregado'].includes(String(providedStatus))
      ? String(providedStatus)
      : mapStageToDbStatus(resolvedStage, resolvedPayCondition)
    : 'Pendiente';

  const resolvedChannel =
    isOwnerOrAdminCaller && typeof providedSalesChannel === 'string' && providedSalesChannel.trim()
      ? providedSalesChannel.trim()
      : 'Página web';
  const resolvedOrigin =
    isOwnerOrAdminCaller && typeof providedOrderOrigin === 'string' && providedOrderOrigin.trim()
      ? providedOrderOrigin.trim()
      : 'Catálogo web';

  const shouldPrefetchMp =
    !isTestOrder &&
    isMpMethod &&
    resolvedStatus !== 'Cancelado' &&
    resolvedStage !== 'cancelado' &&
    resolvedStage !== 'rechazado' &&
    resolvedPayCondition !== 'completo' &&
    typeof (prisma as any)?.storePaymentConfig?.findUnique === 'function' &&
    typeof (prisma as any)?.storeMercadoPagoCredential?.findUnique === 'function';

  // Lote 1 en paralelo: todas las lecturas independientes se ejecutan en 1 solo round-trip de red.
  const [
    publicDbProducts,
    ownerDbProducts,
    prefetchedActiveZones,
    generatedOrderNumber,
    matchedCustomerById,
    matchedCustomerByPhoneOrName,
    prefetchedPromoById,
    matchedConversation,
    prefetchedMpPayCfg,
    prefetchedMpCred,
  ] = await Promise.all([
    hasDatabase && !isOwnerOrAdminCaller
      ? findPublicAvailableStoreProductsInRepo(prisma, targetStoreId, publicProductIds)
      : Promise.resolve([]),
    !hasDatabase || isOwnerOrAdminCaller
      ? findStoreProductsWithVariantsByIdsInRepo(prisma, targetStoreId, ownerProductIds)
      : Promise.resolve([]),
    shouldLoadShippingZones
      ? findActiveShippingZonesWithTypesInRepo(prisma, targetStoreId)
      : Promise.resolve([]),
    cleanProvidedOrderNumber
      ? Promise.resolve(cleanProvidedOrderNumber)
      : generateNextStoreOrderNumber(prisma, targetStoreId),
    hasDatabase && !isTestOrder && cleanProvidedCustomerId
      ? findStoreCustomerByIdInRepo(prisma, targetStoreId, cleanProvidedCustomerId).catch(() => null)
      : Promise.resolve(null),
    hasDatabase && !isTestOrder && !cleanProvidedCustomerId && canLookupCustomerByPhoneOrName
      ? findStoreCustomerByPhoneOrNameInRepo(
          prisma,
          targetStoreId,
          cleanCustPhone,
          cleanCustName
        ).catch(() => null)
      : Promise.resolve(null),
    cleanPromoId
      ? findStorePromotionByIdInRepo(prisma, targetStoreId, cleanPromoId).catch(() => null)
      : Promise.resolve(null),
    cleanConversationId
      ? findStoreConversationByIdInRepo(prisma, targetStoreId, cleanConversationId).catch(() => null)
      : Promise.resolve(null),
    shouldPrefetchMp
      ? prisma.storePaymentConfig
          .findUnique({
            where: { storeId: targetStoreId },
            select: { onlinePaymentEnabled: true },
          })
          .catch(() => null)
      : Promise.resolve(undefined),
    shouldPrefetchMp
      ? prisma.storeMercadoPagoCredential
          .findUnique({
            where: { storeId: targetStoreId },
            select: {
              status: true,
              accessTokenEnc: true,
              expiresAt: true,
              mpUserId: true,
              accountLabel: true,
              siteId: true,
            },
          })
          .catch(() => null)
      : Promise.resolve(undefined),
  ]);

  let normalizedItems: Array<{
    name: string;
    price: number;
    quantity: number;
    productId: string | null;
    skuId?: string | null;
    imageUrl: string | null;
    variantOptionIds: string[];
  }> = [];
  let calculatedAmount = 0;
  let resolvedShippingCost = Math.max(0, Number(providedShippingCost) || 0);
  let resolvedDiscountAmount = Math.max(0, Number(providedDiscountAmount) || 0);
  let evaluatedPromotionId: string | null = null;
  let evaluatedPromotionName: string | null = null;

  if (hasDatabase && !isOwnerOrAdminCaller) {
    const productMap = new Map<string, (typeof publicDbProducts)[number]>();
    for (const p of publicDbProducts) {
      productMap.set(p.id, p);
    }

    const totalQtyByProduct = new Map<string, number>();
    const totalQtyBySku = new Map<string, number>();
    for (const it of items) {
      const pid = String(it.productId).trim();
      const dbProduct = productMap.get(pid);
      const qty = Math.min(1000, Math.max(1, parseInt(it.quantity, 10) || 1));
      totalQtyByProduct.set(pid, (totalQtyByProduct.get(pid) || 0) + qty);
      if (dbProduct && Array.isArray(it.variantOptionIds)) {
        const matched = findMatchingProductSku(
          dbProduct as any,
          it.variantOptionIds.map((id: any) => String(id).trim()).filter(Boolean)
        );
        if (matched?.id) {
          totalQtyBySku.set(matched.id, (totalQtyBySku.get(matched.id) || 0) + qty);
        }
      }
    }

    const isWholesaleEnabled = Boolean((targetStore as any)?.moduleMayoristas);
    const requestedProductTotals = new Map<string, number>();
    const requestedOptionTotals = new Map<string, { qty: number; productId: string }>();
    const requestedSkuTotals = new Map<string, { qty: number; productId: string; sku: any }>();
    const evaluableItems: Array<{
      productId: string | null;
      categoryId: string | null;
      categoryIds: string[];
      price: number;
      quantity: number;
    }> = [];
    let itemsSubtotal = 0;

    for (const it of items) {
      const pid = String(it.productId).trim();
      const dbProduct = productMap.get(pid);
      const disallowedType =
        dbProduct &&
        (dbProduct.productType === 'Oculto:' ||
          dbProduct.productType === 'Sin stock:' ||
          dbProduct.productType === 'A consultar:');
      if (
        !dbProduct ||
        disallowedType ||
        (!dbProduct.isAvailable && dbProduct.productType !== 'Variante:')
      ) {
        return {
          ok: false,
          httpStatus: 400,
          error: `El producto "${String(it.name || pid)}" no está disponible en esta tienda.`,
        };
      }
      const qty = Math.min(1000, Math.max(1, parseInt(it.quantity, 10) || 1));
      requestedProductTotals.set(pid, (requestedProductTotals.get(pid) || 0) + qty);

      const optionMap = new Map<
        string,
        {
          price: number;
          name: string;
          hasStock: boolean;
          stockQuantity: number | null;
          imageUrl: string | null;
        }
      >();
      for (const variant of dbProduct.variants || []) {
        for (const opt of variant.options || []) {
          if (opt.visible !== false) {
            optionMap.set(opt.id, {
              price: Number(opt.price) || 0,
              name: opt.name,
              hasStock: Boolean(opt.hasStock),
              stockQuantity: typeof opt.stockQuantity === 'number' ? opt.stockQuantity : null,
              imageUrl: resolveVariantOptionCoverImage(opt as any),
            });
          }
        }
      }
      const requestedOptionIds: string[] = Array.isArray(it.variantOptionIds)
        ? Array.from(
            new Set<string>(
              it.variantOptionIds
                .map((id: any) => String(id).trim())
                .filter((id: string) => optionMap.has(id))
            )
          )
        : [];

      const hybridValidation = validateHybridVariantSelection(dbProduct as any, requestedOptionIds);
      if (!hybridValidation.ok) {
        return {
          ok: false,
          httpStatus: 400,
          error:
            hybridValidation.error ||
            `Configuración de variantes inválida para "${dbProduct.name}".`,
        };
      }

      const matchedSku = hybridValidation.matchedSku;
      if (matchedSku?.id) {
        const prevSku = requestedSkuTotals.get(matchedSku.id);
        requestedSkuTotals.set(matchedSku.id, {
          qty: (prevSku?.qty || 0) + qty,
          productId: pid,
          sku: matchedSku,
        });
      }

      for (const optId of requestedOptionIds) {
        const prev = requestedOptionTotals.get(optId);
        requestedOptionTotals.set(optId, { qty: (prev?.qty || 0) + qty, productId: pid });
      }

      const modifierOptIdSet = new Set<string>(
        getModifierVariants(dbProduct.variants as any).flatMap((mv) =>
          (mv.options || []).map((o) => o.id)
        )
      );
      const selectedOptionPrices = requestedOptionIds.map((id) => optionMap.get(id)?.price || 0);
      const modifierOptionPrices = requestedOptionIds
        .filter((id) => modifierOptIdSet.has(id))
        .map((id) => optionMap.get(id)?.price || 0);

      const baseProductPrice = Number(dbProduct.price) || 0;
      const retailUnitPrice = resolveHybridVariantUnitPrice({
        basePrice: baseProductPrice,
        matchedSkuPrice: matchedSku ? Number(matchedSku.price) : undefined,
        modifierOptionPrices,
        fallbackOptionPrices: selectedOptionPrices,
      });
      const wholesaleRes = resolveWholesaleLinePricing({
        isWholesaleEnabled,
        product: {
          id: dbProduct.id,
          name: dbProduct.name,
          price: baseProductPrice,
          wholesaleMinQuantity: Number((dbProduct as any).wholesaleMinQuantity) || 1,
          wholesaleStepQuantity: Number((dbProduct as any).wholesaleStepQuantity) || 1,
          wholesaleMinMessage: (dbProduct as any).wholesaleMinMessage || null,
          wholesaleSumVariants: (dbProduct as any).wholesaleSumVariants !== false,
          wholesaleTiers: Array.isArray((dbProduct as any).wholesaleTiers)
            ? (dbProduct as any).wholesaleTiers
            : [],
        },
        matchedSku: matchedSku
          ? {
              id: matchedSku.id,
              price: Number(matchedSku.price) || 0,
              wholesaleTiers: Array.isArray((matchedSku as any).wholesaleTiers)
                ? (matchedSku as any).wholesaleTiers
                : [],
            }
          : null,
        retailUnitPrice,
        lineQuantity: qty,
        productTotalQuantity: totalQtyByProduct.get(pid) || qty,
        skuTotalQuantity: matchedSku?.id ? totalQtyBySku.get(matchedSku.id) || qty : qty,
        skipQuantityValidation: isTestOrder,
      });
      if (!wholesaleRes.validation.ok) {
        return {
          ok: false,
          httpStatus: 400,
          error:
            wholesaleRes.validation.error ||
            `Configuración mayorista inválida para "${dbProduct.name}".`,
        };
      }
      const unitPrice = wholesaleRes.unitPrice;
      const optionImageUrl =
        resolveHybridCoverImage(dbProduct as any, requestedOptionIds) ||
        requestedOptionIds.map((id) => optionMap.get(id)?.imageUrl).find(Boolean) ||
        null;

      itemsSubtotal += unitPrice * qty;
      evaluableItems.push({
        productId: dbProduct.id,
        categoryId: dbProduct.categoryId ?? null,
        categoryIds: Array.isArray((dbProduct as any).productCategories)
          ? (dbProduct as any).productCategories.map((pc: any) => pc.categoryId).filter(Boolean)
          : [],
        price: unitPrice,
        quantity: qty,
      });
      normalizedItems.push({
        name: String(it.name || dbProduct.name).trim(),
        price: unitPrice,
        quantity: qty,
        productId: dbProduct.id,
        skuId: matchedSku?.id || null,
        imageUrl: optionImageUrl || resolveProductCoverImage(dbProduct as any),
        variantOptionIds: requestedOptionIds,
      });
    }

    if (!isTestOrder) {
      for (const [pid, reqQty] of requestedProductTotals.entries()) {
        const dbProduct = productMap.get(pid);
        if (dbProduct && dbProduct.manageStock && typeof dbProduct.stockQuantity === 'number') {
          if (reqQty > dbProduct.stockQuantity) {
            return {
              ok: false,
              httpStatus: 400,
              error:
                dbProduct.stockQuantity <= 0
                  ? `"${dbProduct.name}" ya no tiene stock disponible.`
                  : `Stock insuficiente para "${dbProduct.name}" (disponible: ${dbProduct.stockQuantity}).`,
            };
          }
        }
      }
      for (const [, info] of requestedSkuTotals.entries()) {
        const dbProduct = productMap.get(info.productId);
        const skuObj = info.sku;
        if (skuObj && skuObj.manageStock && typeof skuObj.stockQuantity === 'number') {
          if (info.qty > skuObj.stockQuantity) {
            return {
              ok: false,
              httpStatus: 400,
              error:
                skuObj.stockQuantity <= 0
                  ? `"${dbProduct?.name || 'Producto'} (${skuObj.label || skuObj.combinationKey})" ya no tiene stock disponible.`
                  : `Stock insuficiente para "${dbProduct?.name || 'Producto'} (${skuObj.label || skuObj.combinationKey})" (disponible: ${skuObj.stockQuantity}).`,
            };
          }
        }
      }
      for (const [optId, info] of requestedOptionTotals.entries()) {
        const dbProduct = productMap.get(info.productId);
        const optObj = (dbProduct?.variants || [])
          .flatMap((v) => v.options || [])
          .find((o) => o.id === optId);
        if (
          optObj &&
          ((optObj as any).manageStock ?? optObj.hasStock) &&
          typeof optObj.stockQuantity === 'number'
        ) {
          if (info.qty > optObj.stockQuantity) {
            return {
              ok: false,
              httpStatus: 400,
              error:
                optObj.stockQuantity <= 0
                  ? `"${dbProduct?.name || 'Producto'} (${optObj.name})" ya no tiene stock disponible.`
                  : `Stock insuficiente para "${dbProduct?.name || 'Producto'} (${optObj.name})" (disponible: ${optObj.stockQuantity}).`,
            };
          }
        }
      }
    }

    let discountAmount = 0;
    let freeShippingFromPromo = false;
    if (cleanCouponCode || cleanPromoId) {
      const promoEval = await evaluatePromotionForOrder(prisma, {
        storeId: targetStoreId,
        couponCode: cleanCouponCode || null,
        promotionId: cleanPromoId || null,
        items: evaluableItems,
        itemsSubtotal,
        customerId: cleanProvidedCustomerId || null,
        customerPhone: customerPhone ? String(customerPhone).trim() : null,
      });
      if (promoEval.applied) {
        discountAmount = promoEval.discountAmount;
        freeShippingFromPromo = promoEval.freeShipping;
        evaluatedPromotionId = promoEval.promotionId;
        evaluatedPromotionName = promoEval.promotionName;
      }
    }
    resolvedDiscountAmount = discountAmount;
    const discountedSubtotal = Math.max(0, itemsSubtotal - discountAmount);

    let shippingCost = 0;
    if (!freeShippingFromPromo && shouldLoadShippingZones) {
      const allReadyTypes = prefetchedActiveZones.flatMap((z) => z.deliveryTypes || []);
      const matchedDeliveryType = allReadyTypes.find((dt) => {
        const tplName = normalizeStr(dt.template);
        const customName = normalizeStr(dt.customName);
        return (
          (normalizedCarrier &&
            (tplName === normalizedCarrier ||
              customName === normalizedCarrier ||
              normalizedCarrier.includes(tplName))) ||
          (normalizedDelivery &&
            (tplName === normalizedDelivery ||
              (customName &&
                (normalizedDelivery === customName ||
                  normalizedDelivery.includes(customName)))))
        );
      });

      if (matchedDeliveryType) {
        if (matchedDeliveryType.costMode === 'gratis') {
          shippingCost = 0;
        } else if (matchedDeliveryType.costMode === 'fijo') {
          const freeFrom = Number(matchedDeliveryType.freeShippingFrom || 0);
          if (freeFrom > 0 && discountedSubtotal >= freeFrom) {
            shippingCost = 0;
          } else {
            shippingCost = Math.max(0, Number(matchedDeliveryType.fixedCost) || 0);
          }
        }
      }
    }
    resolvedShippingCost = shippingCost;

    calculatedAmount = Math.max(0, Number((discountedSubtotal + shippingCost).toFixed(2)));
  } else {
    const ownerProductMap = new Map<string, (typeof ownerDbProducts)[number]>();
    for (const p of ownerDbProducts) {
      ownerProductMap.set(p.id, p);
    }

    normalizedItems = items.map((it: any) => {
      const pid = it.productId ? String(it.productId).trim() : null;
      const optionIds: string[] = Array.isArray(it.variantOptionIds)
        ? Array.from(
            new Set<string>(
              it.variantOptionIds.map((id: any) => String(id).trim()).filter(Boolean)
            )
          )
        : [];
      const dbProd = pid ? ownerProductMap.get(pid) : undefined;
      const matchedSku = dbProd ? findMatchingProductSku(dbProd as any, optionIds) : null;
      const fallbackImg = dbProd
        ? resolveHybridCoverImage(dbProd as any, optionIds) ||
          resolveSelectedVariantOptionCoverImage(dbProd.variants as any, optionIds) ||
          resolveProductCoverImage(dbProd as any)
        : null;
      return {
        name: String(it.name || 'Producto').trim(),
        price: Math.max(0, Number(it.price) || 0),
        quantity: Math.min(1000, Math.max(1, parseInt(it.quantity, 10) || 1)),
        productId: pid,
        skuId: matchedSku?.id || (it.skuId ? String(it.skuId).trim() : null),
        imageUrl: it.imageUrl ? String(it.imageUrl) : fallbackImg,
        variantOptionIds: optionIds,
      };
    });

    if (hasDatabase && providedOrderOrigin === 'Caja' && !isTestOrder) {
      const reqProdTotals = new Map<string, number>();
      const reqOptTotals = new Map<string, { qty: number; productId: string }>();
      const reqSkuTotals = new Map<string, { qty: number; productId: string; sku: any }>();
      for (const it of normalizedItems) {
        if (!it.productId) continue;
        const dbP = ownerProductMap.get(it.productId);
        if (
          !dbP ||
          dbP.isArchived ||
          dbP.productType === 'Oculto:' ||
          dbP.productType === 'Sin stock:' ||
          dbP.productType === 'A consultar:'
        ) {
          return {
            ok: false,
            httpStatus: 400,
            error: `El producto "${it.name}" ya no está disponible para la venta en Caja.`,
          };
        }
        if (hasActiveSkuMatrix(dbP as any)) {
          const valRes = validateHybridVariantSelection(dbP as any, it.variantOptionIds);
          if (!valRes.ok) {
            return {
              ok: false,
              httpStatus: 400,
              error: valRes.error || `Combinación inválida para "${it.name}".`,
            };
          }
          if (valRes.matchedSku?.id) {
            const prevSku = reqSkuTotals.get(valRes.matchedSku.id);
            reqSkuTotals.set(valRes.matchedSku.id, {
              qty: (prevSku?.qty || 0) + it.quantity,
              productId: it.productId,
              sku: valRes.matchedSku,
            });
          }
        }
        reqProdTotals.set(it.productId, (reqProdTotals.get(it.productId) || 0) + it.quantity);
        for (const optId of it.variantOptionIds) {
          const prev = reqOptTotals.get(optId);
          reqOptTotals.set(optId, { qty: (prev?.qty || 0) + it.quantity, productId: it.productId });
        }
      }
      for (const [pid, reqQty] of reqProdTotals.entries()) {
        const dbP = ownerProductMap.get(pid);
        if (dbP && dbP.manageStock && typeof dbP.stockQuantity === 'number' && reqQty > dbP.stockQuantity) {
          return {
            ok: false,
            httpStatus: 400,
            error:
              dbP.stockQuantity <= 0
                ? `"${dbP.name}" ya no tiene stock disponible.`
                : `Stock insuficiente para "${dbP.name}" (disponible: ${dbP.stockQuantity}).`,
          };
        }
      }
      for (const [, info] of reqSkuTotals.entries()) {
        const dbP = ownerProductMap.get(info.productId);
        const skuObj = info.sku;
        if (
          skuObj &&
          skuObj.manageStock &&
          typeof skuObj.stockQuantity === 'number' &&
          info.qty > skuObj.stockQuantity
        ) {
          return {
            ok: false,
            httpStatus: 400,
            error:
              skuObj.stockQuantity <= 0
                ? `"${dbP?.name || 'Producto'} (${skuObj.label || skuObj.combinationKey})" ya no tiene stock disponible.`
                : `Stock insuficiente para "${dbP?.name || 'Producto'} (${skuObj.label || skuObj.combinationKey})" (disponible: ${skuObj.stockQuantity}).`,
          };
        }
      }
      for (const [optId, info] of reqOptTotals.entries()) {
        const dbP = ownerProductMap.get(info.productId);
        const optObj = (dbP?.variants || [])
          .flatMap((v) => v.options || [])
          .find((o) => o.id === optId);
        if (
          optObj &&
          ((optObj as any).manageStock ?? optObj.hasStock) &&
          typeof optObj.stockQuantity === 'number' &&
          info.qty > optObj.stockQuantity
        ) {
          return {
            ok: false,
            httpStatus: 400,
            error:
              optObj.stockQuantity <= 0
                ? `"${dbP?.name || 'Producto'} (${optObj.name})" ya no tiene stock disponible.`
                : `Stock insuficiente para "${dbP?.name || 'Producto'} (${optObj.name})" (disponible: ${optObj.stockQuantity}).`,
          };
        }
      }
    }

    const itemsSum = normalizedItems.reduce((sum, it) => sum + it.price * it.quantity, 0);
    const expectedAmount = Math.max(
      0,
      Number((itemsSum - resolvedDiscountAmount + resolvedShippingCost).toFixed(2))
    );
    const parsedAmount = Number(amount);
    if (
      !isTestOrder &&
      normalizedItems.length > 0 &&
      Number.isFinite(parsedAmount) &&
      parsedAmount >= 0 &&
      Math.abs(parsedAmount - expectedAmount) > 0.5
    ) {
      if (!isOwnerOrAdminCaller) {
        return {
          ok: false,
          httpStatus: 400,
          error: `El monto total del pedido (${parsedAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}) no coincide con el cálculo esperado (${expectedAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}).`,
        };
      }
      calculatedAmount = parsedAmount;
    } else {
      calculatedAmount =
        Number.isFinite(parsedAmount) && parsedAmount >= 0 ? parsedAmount : expectedAmount;
    }
  }

  const cleanOrderId =
    typeof providedOrderId === 'string' && /^[A-Za-z0-9_-]{3,80}$/.test(providedOrderId.trim())
      ? providedOrderId.trim()
      : undefined;
  const resolvedOrderId = cleanOrderId || crypto.randomUUID();
  const orderNumber = generatedOrderNumber;

  let normalizedPaidAmount = 0;
  let normalizedPendingPayment = calculatedAmount;

  if (resolvedPayCondition === 'completo') {
    normalizedPaidAmount = calculatedAmount;
    normalizedPendingPayment = 0;
  } else if (resolvedPayCondition === 'parcial') {
    if (paidAmount != null && Number.isFinite(Number(paidAmount))) {
      normalizedPaidAmount = Math.min(
        calculatedAmount,
        Math.max(0, +(Number(paidAmount) || 0).toFixed(2))
      );
      normalizedPendingPayment = Math.max(
        0,
        +(calculatedAmount - normalizedPaidAmount).toFixed(2)
      );
    } else if (pendingPaymentAmount != null && Number.isFinite(Number(pendingPaymentAmount))) {
      normalizedPendingPayment = Math.min(
        calculatedAmount,
        Math.max(0, +(Number(pendingPaymentAmount) || 0).toFixed(2))
      );
      normalizedPaidAmount = Math.max(
        0,
        +(calculatedAmount - normalizedPendingPayment).toFixed(2)
      );
    } else {
      normalizedPaidAmount = 0;
      normalizedPendingPayment = calculatedAmount;
    }
  }

  // Resolución CRM cliente: las actualizaciones de actividad y bitácora de eventos
  // se difieren para ejecutarse después de enviar la respuesta HTTP.
  let resolvedCustomerId: string | null = null;
  let deferredCustomerTouch: { id: string; patch: Record<string, any> } | null = null;
  const deferredCustomerEvents: Array<{
    storeId: string;
    customerId: string;
    eventType: string;
    title: string;
    occurredAt: Date;
  }> = [];

  if (hasDatabase && !isTestOrder) {
    try {
      let existingCust = matchedCustomerById || matchedCustomerByPhoneOrName || null;
      if (!existingCust && cleanProvidedCustomerId && canLookupCustomerByPhoneOrName) {
        existingCust = await findStoreCustomerByPhoneOrNameInRepo(
          prisma,
          targetStoreId,
          cleanCustPhone,
          cleanCustName
        );
      }

      if (existingCust) {
        resolvedCustomerId = existingCust.id;
        const patch: Record<string, any> = {
          lastActivityAt: new Date(),
          ...(cleanCustName &&
          !isGenericCounterName &&
          (!existingCust.name || existingCust.name === existingCust.phone)
            ? { name: cleanCustName }
            : {}),
          ...(cleanCustEmail && !existingCust.email ? { email: cleanCustEmail } : {}),
        };
        deferredCustomerTouch = { id: existingCust.id, patch };
      } else if (canLookupCustomerByPhoneOrName) {
        const nowCust = new Date();
        const newCust = await createStoreCustomerInRepo(prisma, {
          storeId: targetStoreId,
          name: isGenericCounterName ? '' : cleanCustName,
          phone: cleanCustPhone || null,
          countryCode: '+51',
          email: cleanCustEmail || null,
          docType: customerDocType ? String(customerDocType).trim() : null,
          docNumber: customerDocNumber ? String(customerDocNumber).trim() : null,
          ordersCount: 0,
          totalSpent: 0,
          lastOrderAt: null,
          lastActivityAt: nowCust,
        });
        resolvedCustomerId = newCust.id;
        deferredCustomerEvents.push({
          storeId: targetStoreId,
          customerId: newCust.id,
          eventType: 'contacto_creado',
          title: 'Contacto creado',
          occurredAt: nowCust,
        });
      }

      if (resolvedCustomerId) {
        deferredCustomerEvents.push({
          storeId: targetStoreId,
          customerId: resolvedCustomerId,
          eventType: 'compra',
          title: 'Última compra',
          occurredAt: new Date(),
        });
      }
    } catch (custErr) {
      console.warn('No se pudo vincular store_customer en pedido:', custErr);
    }
  }

  let validPromotionId: string | null = evaluatedPromotionId;
  let resolvedPromotionName: string | null =
    evaluatedPromotionName || (promotionName ? String(promotionName).trim() : null);
  if (!validPromotionId && prefetchedPromoById) {
    validPromotionId = prefetchedPromoById.id;
    if (!resolvedPromotionName) resolvedPromotionName = prefetchedPromoById.name;
  }

  const validConversationId: string | null = matchedConversation ? matchedConversation.id : null;

  const orderCreateInput = {
    id: resolvedOrderId,
    storeId: targetStoreId,
    orderNumber,
    amount: calculatedAmount,
    currency: currency || 'PEN',
    status: resolvedStatus as any,
    workflowStage: resolvedStage as any,
    paymentCondition: resolvedPayCondition as any,
    pendingPaymentAmount: normalizedPendingPayment,
    paidAmount: normalizedPaidAmount,
    salesChannel: resolvedChannel,
    orderOrigin: resolvedOrigin,
    isTestOrder: isOwnerOrAdminCaller ? Boolean(isTestOrder) : false,
    customerId: resolvedCustomerId,
    customerName: cleanCustName || null,
    customerPhone: customerPhone ? String(customerPhone).trim() : null,
    customerEmail: cleanCustEmail || null,
    customerDocType: customerDocType ? String(customerDocType).trim() : null,
    customerDocNumber: customerDocNumber ? String(customerDocNumber).trim() : null,
    paymentMethod: paymentMethod ? String(paymentMethod).trim() : null,
    deliveryMethod: deliveryMethod ? String(deliveryMethod).trim() : null,
    shippingCarrier: shippingCarrier ? String(shippingCarrier).trim() : null,
    shippingCost: resolvedShippingCost,
    shippingAddress: shippingAddress ? String(shippingAddress).trim() : null,
    shippingDistrict: shippingDistrict ? String(shippingDistrict).trim() : null,
    shippingCity: shippingCity ? String(shippingCity).trim() : null,
    shippingRegion: shippingRegion ? String(shippingRegion).trim() : null,
    deliveryInstructions: deliveryInstructions ? String(deliveryInstructions).trim() : null,
    billingType: billingType ? String(billingType).trim() : null,
    billingCountry: billingCountry ? String(billingCountry).trim() : 'Perú',
    billingName: billingName ? String(billingName).trim() : null,
    billingDocType: billingDocType ? String(billingDocType).trim() : null,
    billingDocNumber: billingDocNumber ? String(billingDocNumber).trim() : null,
    promotionId: validPromotionId,
    promotionName: resolvedPromotionName,
    chatbotConversationId: validConversationId,
    discountAmount: resolvedDiscountAmount,
    notes: notes ? String(notes).trim() : null,
    additionalFieldValues: additionalFieldValues || null,
    items: {
      create: normalizedItems,
    },
    history: {
      create: {
        action: 'created',
        fromStage: null,
        toStage: resolvedStage,
        title: 'Pedido registrado',
        details: `Pedido #${orderNumber} registrado vía ${resolvedChannel} (${resolvedOrigin}).`,
        actor: resolvedOrigin,
      },
    },
  };

  const orderCreatePromise = createOrderRecordInRepo(prisma, orderCreateInput, {
    lightIncludes: true,
  });

  const shouldGenerateMpNow =
    shouldPrefetchMp &&
    calculatedAmount > 0 &&
    Boolean(prefetchedMpPayCfg?.onlinePaymentEnabled) &&
    prefetchedMpCred?.status === 'active';

  const syntheticOrderForMp = shouldGenerateMpNow
    ? {
        id: resolvedOrderId,
        storeId: targetStoreId,
        orderNumber,
        amount: calculatedAmount,
        currency: currency || 'PEN',
        status: resolvedStatus,
        workflowStage: resolvedStage,
        paymentCondition: resolvedPayCondition,
        pendingPaymentAmount: normalizedPendingPayment,
        shippingCost: resolvedShippingCost,
        isTestOrder: isOwnerOrAdminCaller ? Boolean(isTestOrder) : false,
        customerName: cleanCustName || null,
        customerPhone: customerPhone ? String(customerPhone).trim() : null,
        customerEmail: cleanCustEmail || null,
        customerDocType: customerDocType ? String(customerDocType).trim() : null,
        customerDocNumber: customerDocNumber ? String(customerDocNumber).trim() : null,
        paymentMethod: paymentMethod ? String(paymentMethod).trim() : null,
        items: normalizedItems,
        store: targetStore,
      }
    : null;

  const mpPromise = shouldGenerateMpNow
    ? tryAutoGenerateMercadoPagoPaymentLink({
        prisma,
        order: syntheticOrderForMp,
        fallbackStore: targetStore,
        req,
        baseUrl,
        prefetchedPayCfg: prefetchedMpPayCfg,
        prefetchedCredential: prefetchedMpCred,
        skipExistingPaymentsCheck: true,
        waitForOrderPersisted: orderCreatePromise,
      })
    : Promise.resolve(null);

  const [orderSettlement, mpSettlement] = await Promise.allSettled([
    orderCreatePromise,
    mpPromise,
  ]);

  if (orderSettlement.status === 'rejected') {
    throw orderSettlement.reason;
  }

  const createdOrder: any = orderSettlement.value;
  if (
    hasDatabase &&
    !createdOrder.isTestOrder &&
    resolvedStage !== 'cancelado' &&
    resolvedStage !== 'rechazado'
  ) {
    const skuDeductMap = new Map<string, number>();
    for (const ni of normalizedItems) {
      if (ni.skuId) {
        skuDeductMap.set(ni.skuId, (skuDeductMap.get(ni.skuId) || 0) + ni.quantity);
      }
    }
    if (skuDeductMap.size > 0) {
      await decrementProductSkusStockInRepo(
        prisma,
        Array.from(skuDeductMap.entries()).map(([skuId, quantity]) => ({ skuId, quantity }))
      );
    }
  }
  if (!createdOrder.store) {
    createdOrder.store = {
      id: targetStore.id,
      username: targetStore.username || '',
      businessName: targetStore.businessName || '',
      currency: targetStore.currency || 'PEN',
    };
  }
  if (!Array.isArray(createdOrder.onlinePayments)) {
    createdOrder.onlinePayments = [];
  }

  let orderForResponse: any = createdOrder;
  if (mpSettlement.status === 'fulfilled') {
    const autoPayment = mpSettlement.value;
    if (autoPayment) {
      const existingList = Array.isArray(createdOrder.onlinePayments)
        ? createdOrder.onlinePayments
        : [];
      const alreadyIncluded = existingList.some((p: any) => p.id === autoPayment.id);
      if (!alreadyIncluded) {
        orderForResponse = {
          ...createdOrder,
          onlinePayments: [autoPayment, ...existingList],
        };
      }
    }
  } else {
    const mpErr: any = mpSettlement.reason;
    console.warn('[Orders] No se pudo generar automáticamente el link de Mercado Pago:', {
      orderId: createdOrder.id,
      storeId: targetStoreId,
      error: mpErr?.message || mpErr,
    });
  }

  // Tareas no bloqueantes post-respuesta (caché storefront, CRM activity/events, sync chatbot, Web Push, logs/eventos)
  const runBackgroundTasks = () => {
    if (!createdOrder.isTestOrder) {
      invalidateStoreLookupCache(targetStoreId);
    }
    if (deferredCustomerTouch) {
      void updateStoreCustomerActivityInRepo(
        prisma,
        deferredCustomerTouch.id,
        deferredCustomerTouch.patch
      ).catch(() => {});
    }

    for (const ev of deferredCustomerEvents) {
      void createStoreCustomerEventSafeInRepo(prisma, ev);
    }

    if (validConversationId && resolvedOrigin !== 'Atención de IA') {
      void (async () => {
        try {
          const cfg = await getOrCreateChatbotConfig(prisma, targetStoreId);
          const shouldPauseOnSale = cfg.rules.saleWhenOccurs === 'El vendedor se pausa';
          await updateConversationFields(prisma, validConversationId, {
            isSale: true,
            ...(shouldPauseOnSale
              ? {
                  mode: 'PERSONAL',
                  pauseReason: 'sale',
                  autoResumeAt: null,
                }
              : {}),
          });
          if (shouldPauseOnSale) {
            cancelAllChatbotDebounceForStore(targetStoreId);
          }
          publishStoreEvent({
            type: 'conversation:updated',
            storeId: targetStoreId,
            conversationId: validConversationId,
            patch: {
              isSale: true,
              ...(shouldPauseOnSale
                ? {
                    mode: 'PERSONAL',
                    pauseReason: 'sale',
                    autoResumeAt: null,
                  }
                : {}),
            },
          });
        } catch {
          // non-fatal conversation sale sync
        }
      })();
    }

    if (resolvedCustomerId) {
      void domainEventBus.emit(
        'contact.updated',
        {
          storeId: targetStoreId,
          customerId: resolvedCustomerId,
          changedFields: ['lastActivityAt', 'lastOrder'],
          source: resolvedOrigin === 'Caja' ? 'caja' : 'orders',
          actor: resolvedOrigin,
          updatedAt: new Date().toISOString(),
        },
        'orders'
      );
    }

    void domainEventBus.emit(
      'order.created',
      {
        storeId: targetStoreId,
        orderId: createdOrder.id,
        orderNumber: createdOrder.orderNumber ?? null,
        amount: Number(createdOrder.amount || 0),
        currency: createdOrder.currency || 'PEN',
        salesChannel: resolvedChannel,
        orderOrigin: resolvedOrigin,
        customerId: resolvedCustomerId,
        customerName: createdOrder.customerName ?? null,
        chatbotConversationId: validConversationId,
        promotionId: validPromotionId,
        itemsCount: normalizedItems.reduce((sum, it) => sum + it.quantity, 0),
        paymentCondition: String(createdOrder.paymentCondition || 'pendiente'),
        isTestOrder: Boolean(createdOrder.isTestOrder),
        createdAt:
          createdOrder.createdAt instanceof Date
            ? createdOrder.createdAt.toISOString()
            : String(createdOrder.createdAt),
      },
      'orders'
    );

    if (String(createdOrder.paymentCondition || '') === 'por_validar') {
      void prisma.storePaymentConfig
        .findUnique({
          where: { storeId: targetStoreId },
          select: { notifyNewReceipts: true },
        })
        .then((payCfg) => {
          if (!payCfg?.notifyNewReceipts) return;
          publishStoreEvent({
            type: 'receipt:received',
            storeId: targetStoreId,
            conversationId: validConversationId,
            orderId: createdOrder.id,
            orderNumber: createdOrder.orderNumber ?? null,
            customerName: createdOrder.customerName ?? null,
            customerPhone: createdOrder.customerPhone ?? null,
            receivedAt: new Date().toISOString(),
          });
        })
        .catch(() => {});
    }
  };

  if (!deferBackgroundTasks) {
    setImmediate(runBackgroundTasks);
  }

  return {
    ok: true,
    order: serializeFullOrder(orderForResponse),
    ...(deferBackgroundTasks ? { runBackgroundTasks } : {}),
  };
}

/**
 * Cotiza un carrito de Storefront Headless de forma autoritativa sin crear pedido ni descontar stock.
 * Aplica exactamente la misma lógica de precios base, opciones de variantes, escalas mayoristas,
 * stock disponible, cupones/promociones y costo de envío que `createFullOrder`.
 */
export async function previewPublicStorefrontOrder(
  prisma: PrismaClient,
  params: {
    targetStore: {
      id: string;
      currency?: string;
      moduleMayoristas?: boolean;
    };
    body: {
      items: Array<{ productId: string; quantity: number; variantOptionIds?: string[] }>;
      deliveryMethod?: string;
      shippingCarrier?: string;
      couponCode?: string;
      promotionId?: string;
      customerId?: string;
      customerPhone?: string;
    };
  }
): Promise<
  | { ok: false; httpStatus: number; error: string }
  | {
      ok: true;
      preview: {
        currency: string;
        items: Array<{
          productId: string;
          name: string;
          quantity: number;
          unitPrice: number;
          basePrice: number;
          optionsDelta: number;
          wholesaleApplied: boolean;
          lineTotal: number;
          imageUrl: string | null;
          variantOptionIds: string[];
        }>;
        itemsCount: number;
        itemsSubtotal: number;
        discountAmount: number;
        discountedSubtotal: number;
        shippingCost: number;
        freeShipping: boolean;
        total: number;
        shippingMethodMatched: string | null;
        promotion: {
          id: string;
          name: string | null;
          discountAmount: number;
          freeShipping: boolean;
          giftDescription: string | null;
        } | null;
        couponStatus: {
          applied: boolean;
          reason: string | null;
        } | null;
      };
    }
> {
  const { targetStore, body } = params;
  const targetStoreId = targetStore.id;
  const items = Array.isArray(body.items) ? body.items : [];

  const publicProductIds: string[] = Array.from(
    new Set<string>(
      items
        .map((it) => (typeof it?.productId === 'string' ? it.productId.trim() : ''))
        .filter(Boolean)
    )
  );

  if (
    publicProductIds.length === 0 ||
    items.some((it) => !it?.productId || typeof it.productId !== 'string')
  ) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Cada producto del carrito debe incluir un productId válido de la tienda.',
    };
  }

  const normalizeStr = (s: unknown) =>
    String(s || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const normalizedDelivery = normalizeStr(body.deliveryMethod);
  const normalizedCarrier = normalizeStr(body.shippingCarrier);
  const isPickupSelected =
    normalizedDelivery.includes('recojo') ||
    normalizedDelivery.includes('retiro') ||
    normalizedDelivery.includes('tienda');
  const shouldLoadShippingZones =
    !isPickupSelected &&
    Boolean(
      normalizedDelivery.includes('envio') ||
        normalizedDelivery.includes('domicilio') ||
        normalizedCarrier ||
        normalizedDelivery
    );

  const [publicDbProducts, prefetchedActiveZones] = await Promise.all([
    findPublicAvailableStoreProductsInRepo(prisma, targetStoreId, publicProductIds),
    shouldLoadShippingZones
      ? findActiveShippingZonesWithTypesInRepo(prisma, targetStoreId)
      : Promise.resolve([]),
  ]);

  const productMap = new Map<string, (typeof publicDbProducts)[number]>();
  for (const p of publicDbProducts) {
    productMap.set(p.id, p);
  }

  const totalQtyByProduct = new Map<string, number>();
  const totalQtyBySku = new Map<string, number>();
  for (const it of items) {
    const pid = String(it.productId).trim();
    const dbProduct = productMap.get(pid);
    const qty = Math.min(1000, Math.max(1, parseInt(String(it.quantity), 10) || 1));
    totalQtyByProduct.set(pid, (totalQtyByProduct.get(pid) || 0) + qty);
    if (dbProduct && Array.isArray(it.variantOptionIds)) {
      const matched = findMatchingProductSku(
        dbProduct as any,
        it.variantOptionIds.map((id) => String(id).trim()).filter(Boolean)
      );
      if (matched?.id) {
        totalQtyBySku.set(matched.id, (totalQtyBySku.get(matched.id) || 0) + qty);
      }
    }
  }

  const isWholesaleEnabled = Boolean(targetStore.moduleMayoristas);
  const requestedProductTotals = new Map<string, number>();
  const requestedOptionTotals = new Map<string, { qty: number; productId: string }>();
  const requestedSkuTotals = new Map<string, { qty: number; productId: string; sku: any }>();
  const evaluableItems: Array<{
    productId: string | null;
    categoryId: string | null;
    categoryIds: string[];
    price: number;
    quantity: number;
  }> = [];
  const previewItems: Array<{
    productId: string;
    skuId?: string | null;
    name: string;
    quantity: number;
    unitPrice: number;
    retailUnitPrice?: number;
    basePrice: number;
    optionsDelta: number;
    wholesaleApplied: boolean;
    appliedWholesaleSource?: 'sku' | 'product' | null;
    lineTotal: number;
    imageUrl: string | null;
    variantOptionIds: string[];
  }> = [];

  let itemsSubtotal = 0;
  let itemsCount = 0;

  for (const it of items) {
    const pid = String(it.productId).trim();
    const dbProduct = productMap.get(pid);
    const disallowedType =
      dbProduct &&
      (dbProduct.productType === 'Oculto:' ||
        dbProduct.productType === 'Sin stock:' ||
        dbProduct.productType === 'A consultar:');
    if (
      !dbProduct ||
      disallowedType ||
      (!dbProduct.isAvailable && dbProduct.productType !== 'Variante:')
    ) {
      return {
        ok: false,
        httpStatus: 400,
        error: `El producto "${pid}" no está disponible en esta tienda.`,
      };
    }

    const qty = Math.min(1000, Math.max(1, parseInt(String(it.quantity), 10) || 1));
    requestedProductTotals.set(pid, (requestedProductTotals.get(pid) || 0) + qty);

    const optionMap = new Map<
      string,
      {
        price: number;
        name: string;
        hasStock: boolean;
        stockQuantity: number | null;
        imageUrl: string | null;
      }
    >();
    for (const variant of dbProduct.variants || []) {
      for (const opt of variant.options || []) {
        if (opt.visible !== false) {
          optionMap.set(opt.id, {
            price: Number(opt.price) || 0,
            name: opt.name,
            hasStock: Boolean(opt.hasStock),
            stockQuantity: typeof opt.stockQuantity === 'number' ? opt.stockQuantity : null,
            imageUrl: resolveVariantOptionCoverImage(opt as any),
          });
        }
      }
    }

    const requestedOptionIds: string[] = Array.isArray(it.variantOptionIds)
      ? Array.from(
          new Set<string>(
            it.variantOptionIds
              .map((id) => String(id).trim())
              .filter((id) => optionMap.has(id))
          )
        )
      : [];

    const hybridValidation = validateHybridVariantSelection(dbProduct as any, requestedOptionIds);
    if (!hybridValidation.ok) {
      return {
        ok: false,
        httpStatus: 400,
        error:
          hybridValidation.error ||
          `Configuración de variantes inválida para "${dbProduct.name}".`,
      };
    }

    const matchedSku = hybridValidation.matchedSku;
    if (matchedSku?.id) {
      const prevSku = requestedSkuTotals.get(matchedSku.id);
      requestedSkuTotals.set(matchedSku.id, {
        qty: (prevSku?.qty || 0) + qty,
        productId: pid,
        sku: matchedSku,
      });
    }

    for (const optId of requestedOptionIds) {
      const prev = requestedOptionTotals.get(optId);
      requestedOptionTotals.set(optId, { qty: (prev?.qty || 0) + qty, productId: pid });
    }

    const modifierOptIdSet = new Set<string>(
      getModifierVariants(dbProduct.variants as any).flatMap((mv) =>
        (mv.options || []).map((o) => o.id)
      )
    );
    const selectedOptionPrices = requestedOptionIds.map((id) => optionMap.get(id)?.price || 0);
    const modifierOptionPrices = requestedOptionIds
      .filter((id) => modifierOptIdSet.has(id))
      .map((id) => optionMap.get(id)?.price || 0);

    const baseProductPrice = Number(dbProduct.price) || 0;
    const retailUnitPrice = resolveHybridVariantUnitPrice({
      basePrice: baseProductPrice,
      matchedSkuPrice: matchedSku ? Number(matchedSku.price) : undefined,
      modifierOptionPrices,
      fallbackOptionPrices: selectedOptionPrices,
    });
    const wholesaleRes = resolveWholesaleLinePricing({
      isWholesaleEnabled,
      product: {
        id: dbProduct.id,
        name: dbProduct.name,
        price: baseProductPrice,
        wholesaleMinQuantity: Number((dbProduct as any).wholesaleMinQuantity) || 1,
        wholesaleStepQuantity: Number((dbProduct as any).wholesaleStepQuantity) || 1,
        wholesaleMinMessage: (dbProduct as any).wholesaleMinMessage || null,
        wholesaleSumVariants: (dbProduct as any).wholesaleSumVariants !== false,
        wholesaleTiers: Array.isArray((dbProduct as any).wholesaleTiers)
          ? (dbProduct as any).wholesaleTiers
          : [],
      },
      matchedSku: matchedSku
        ? {
            id: matchedSku.id,
            price: Number(matchedSku.price) || 0,
            wholesaleTiers: Array.isArray((matchedSku as any).wholesaleTiers)
              ? (matchedSku as any).wholesaleTiers
              : [],
          }
        : null,
      retailUnitPrice,
      lineQuantity: qty,
      productTotalQuantity: totalQtyByProduct.get(pid) || qty,
      skuTotalQuantity: matchedSku?.id ? totalQtyBySku.get(matchedSku.id) || qty : qty,
      skipQuantityValidation: false,
    });
    if (!wholesaleRes.validation.ok) {
      return {
        ok: false,
        httpStatus: 400,
        error:
          wholesaleRes.validation.error ||
          `Configuración mayorista inválida para "${dbProduct.name}".`,
      };
    }

    const unitPrice = wholesaleRes.unitPrice;
    const lineTotal = Number((unitPrice * qty).toFixed(2));
    const optionImageUrl =
      resolveHybridCoverImage(dbProduct as any, requestedOptionIds) ||
      requestedOptionIds.map((id) => optionMap.get(id)?.imageUrl).find(Boolean) ||
      null;

    itemsSubtotal += lineTotal;
    itemsCount += qty;
    evaluableItems.push({
      productId: dbProduct.id,
      categoryId: dbProduct.categoryId ?? null,
      categoryIds: Array.isArray((dbProduct as any).productCategories)
        ? (dbProduct as any).productCategories.map((pc: any) => pc.categoryId).filter(Boolean)
        : [],
      price: unitPrice,
      quantity: qty,
    });
    previewItems.push({
      productId: dbProduct.id,
      skuId: matchedSku?.id || null,
      name: dbProduct.name,
      quantity: qty,
      unitPrice,
      retailUnitPrice: wholesaleRes.retailUnitPrice,
      basePrice: Number(baseProductPrice.toFixed(2)),
      optionsDelta: 0,
      wholesaleApplied: wholesaleRes.wholesaleApplied,
      appliedWholesaleSource: wholesaleRes.appliedSource,
      lineTotal,
      imageUrl: optionImageUrl || resolveProductCoverImage(dbProduct as any),
      variantOptionIds: requestedOptionIds,
    });
  }

  for (const [pid, reqQty] of requestedProductTotals.entries()) {
    const dbProduct = productMap.get(pid);
    if (dbProduct && dbProduct.manageStock && typeof dbProduct.stockQuantity === 'number') {
      if (reqQty > dbProduct.stockQuantity) {
        return {
          ok: false,
          httpStatus: 400,
          error:
            dbProduct.stockQuantity <= 0
              ? `"${dbProduct.name}" ya no tiene stock disponible.`
              : `Stock insuficiente para "${dbProduct.name}" (disponible: ${dbProduct.stockQuantity}).`,
        };
      }
    }
  }
  for (const [, info] of requestedSkuTotals.entries()) {
    const dbProduct = productMap.get(info.productId);
    const skuObj = info.sku;
    if (skuObj && skuObj.manageStock && typeof skuObj.stockQuantity === 'number') {
      if (info.qty > skuObj.stockQuantity) {
        return {
          ok: false,
          httpStatus: 400,
          error:
            skuObj.stockQuantity <= 0
              ? `"${dbProduct?.name || 'Producto'} (${skuObj.label || skuObj.combinationKey})" ya no tiene stock disponible.`
              : `Stock insuficiente para "${dbProduct?.name || 'Producto'} (${skuObj.label || skuObj.combinationKey})" (disponible: ${skuObj.stockQuantity}).`,
        };
      }
    }
  }
  for (const [optId, info] of requestedOptionTotals.entries()) {
    const dbProduct = productMap.get(info.productId);
    const optObj = (dbProduct?.variants || [])
      .flatMap((v) => v.options || [])
      .find((o) => o.id === optId);
    if (
      optObj &&
      ((optObj as any).manageStock ?? optObj.hasStock) &&
      typeof optObj.stockQuantity === 'number'
    ) {
      if (info.qty > optObj.stockQuantity) {
        return {
          ok: false,
          httpStatus: 400,
          error:
            optObj.stockQuantity <= 0
              ? `"${dbProduct?.name || 'Producto'} (${optObj.name})" ya no tiene stock disponible.`
              : `Stock insuficiente para "${dbProduct?.name || 'Producto'} (${optObj.name})" (disponible: ${optObj.stockQuantity}).`,
        };
      }
    }
  }

  const cleanCouponCode = typeof body.couponCode === 'string' ? body.couponCode.trim() : '';
  const cleanPromoId = typeof body.promotionId === 'string' ? body.promotionId.trim() : '';

  let discountAmount = 0;
  let freeShippingFromPromo = false;
  let evaluatedPromotionId: string | null = null;
  let evaluatedPromotionName: string | null = null;
  let evaluatedGiftDescription: string | null = null;
  let couponStatus: { applied: boolean; reason: string | null } | null = null;

  if (cleanCouponCode || cleanPromoId) {
    const promoEval = await evaluatePromotionForOrder(prisma, {
      storeId: targetStoreId,
      couponCode: cleanCouponCode || null,
      promotionId: cleanPromoId || null,
      items: evaluableItems,
      itemsSubtotal,
      customerId: body.customerId || null,
      customerPhone: body.customerPhone ? String(body.customerPhone).trim() : null,
    });
    if (promoEval.applied) {
      discountAmount = Number((promoEval.discountAmount || 0).toFixed(2));
      freeShippingFromPromo = Boolean(promoEval.freeShipping);
      evaluatedPromotionId = promoEval.promotionId;
      evaluatedPromotionName = promoEval.promotionName;
      evaluatedGiftDescription = promoEval.giftDescription || null;
      couponStatus = { applied: true, reason: null };
    } else {
      couponStatus = { applied: false, reason: promoEval.reason || 'PROMOTION_NOT_APPLIED' };
    }
  }

  const roundedSubtotal = Number(itemsSubtotal.toFixed(2));
  const discountedSubtotal = Math.max(0, Number((roundedSubtotal - discountAmount).toFixed(2)));

  let shippingCost = 0;
  let matchedDeliveryType: (typeof prefetchedActiveZones)[number]['deliveryTypes'][number] | undefined;
  if (!freeShippingFromPromo && shouldLoadShippingZones) {
    const allReadyTypes = prefetchedActiveZones.flatMap((z) => z.deliveryTypes || []);
    matchedDeliveryType = allReadyTypes.find((dt) => {
      const tplName = normalizeStr(dt.template);
      const customName = normalizeStr(dt.customName);
      return (
        (normalizedCarrier &&
          (tplName === normalizedCarrier ||
            customName === normalizedCarrier ||
            normalizedCarrier.includes(tplName))) ||
        (normalizedDelivery &&
          (tplName === normalizedDelivery ||
            (customName &&
              (normalizedDelivery === customName ||
                normalizedDelivery.includes(customName)))))
      );
    });

    if (matchedDeliveryType) {
      if (matchedDeliveryType.costMode === 'gratis') {
        shippingCost = 0;
      } else if (matchedDeliveryType.costMode === 'fijo') {
        const freeFrom = Number(matchedDeliveryType.freeShippingFrom || 0);
        if (freeFrom > 0 && discountedSubtotal >= freeFrom) {
          shippingCost = 0;
        } else {
          shippingCost = Math.max(0, Number(matchedDeliveryType.fixedCost) || 0);
        }
      }
    }
  }
  const roundedShipping = Number(shippingCost.toFixed(2));
  const total = Math.max(0, Number((discountedSubtotal + roundedShipping).toFixed(2)));

  return {
    ok: true,
    preview: {
      currency: targetStore.currency || 'PEN',
      items: previewItems,
      itemsCount,
      itemsSubtotal: roundedSubtotal,
      discountAmount,
      discountedSubtotal,
      shippingCost: roundedShipping,
      freeShipping:
        freeShippingFromPromo ||
        Boolean(shouldLoadShippingZones && matchedDeliveryType && roundedShipping === 0),
      total,
      shippingMethodMatched: matchedDeliveryType
        ? matchedDeliveryType.customName || matchedDeliveryType.template
        : null,
      promotion: evaluatedPromotionId
        ? {
            id: evaluatedPromotionId,
            name: evaluatedPromotionName,
            discountAmount,
            freeShipping: freeShippingFromPromo,
            giftDescription: evaluatedGiftDescription,
          }
        : null,
      couponStatus,
    },
  };
}

/**
 * Consulta pedidos recientes o filtrados de una tienda para herramientas del agente IA.
 */
export async function listStoreOrdersForAgent(
  prisma: PrismaClient,
  storeId: string,
  options?: {
    search?: string;
    status?: string;
    workflowStage?: string;
    onlyToday?: boolean;
    includeTestOrders?: boolean;
    limit?: number;
  }
) {
  const limit = Math.min(100, Math.max(1, Number(options?.limit) || 25));
  const where: any = {
    storeId,
    ...(options?.includeTestOrders ? {} : { isTestOrder: false }),
  };

  if (options?.status && VALID_DB_STATUSES.has(options.status)) {
    where.status = options.status;
  }
  if (options?.workflowStage && VALID_WORKFLOW_STAGES.has(options.workflowStage as ServerWorkflowStage)) {
    where.workflowStage = options.workflowStage;
  }
  if (options?.onlyToday) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    where.createdAt = { gte: startOfDay };
  }
  if (options?.search && options.search.trim()) {
    const q = options.search.trim().replace(/^#/, '');
    where.OR = [
      { orderNumber: { contains: q, mode: 'insensitive' } },
      { id: { contains: q, mode: 'insensitive' } },
      { customerName: { contains: q, mode: 'insensitive' } },
      { customerPhone: { contains: q } },
    ];
  }

  const rows = await findStoreOrdersForAgentInRepo(prisma, where, limit);

  return rows.map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber || o.id,
    amount: Number(o.amount || 0),
    currency: o.currency || 'PEN',
    status: o.status === 'Historico' ? 'Histórico' : o.status,
    workflowStage: o.workflowStage,
    paymentCondition: o.paymentCondition,
    customerName: o.customerName || 'Cliente',
    customerPhone: o.customerPhone || null,
    deliveryMethod: o.deliveryMethod || null,
    salesChannel: o.salesChannel,
    orderOrigin: o.orderOrigin,
    itemsCount: o.items.reduce((s, it) => s + (it.quantity || 1), 0),
    itemsSummary: o.items.map((it) => `${it.quantity}x ${it.name}`).join(', '),
    createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : String(o.createdAt),
  }));
}

/**
 * Obtiene el detalle completo de un pedido por ID o por número (`#123`) dentro de la tienda.
 */
export async function getOrderDetailForAgent(
  prisma: PrismaClient,
  storeId: string,
  orderIdentifier: string
) {
  const clean = String(orderIdentifier || '').trim().replace(/^#/, '');
  if (!clean) return null;

  const order = await findOrderByIdentifierInRepo(prisma, storeId, clean, true);
  return serializeFullOrder(order);
}

/**
 * Cambia el estado/etapa de un pedido encontrado por ID o por número (`#123`) dentro de la tienda.
 */
export async function updateOrderStatusForAgent(
  deps: OrderServiceDeps,
  params: {
    storeId: string;
    orderIdentifier: string;
    status?: string;
    workflowStage?: string;
    rejectionReason?: string;
    rejectionComment?: string;
    actorLabel?: string;
  }
) {
  const clean = String(params.orderIdentifier || '').trim().replace(/^#/, '');
  if (!clean) {
    return { ok: false as const, httpStatus: 400, error: 'Falta identificador de pedido' };
  }

  const existing = (await findOrderByIdentifierInRepo(deps.prisma, params.storeId, clean, false)) as {
    id: string;
    storeId: string;
    orderNumber: string | null;
    status: string;
    workflowStage: string;
    paymentCondition: string;
  } | null;

  if (!existing) {
    return { ok: false as const, httpStatus: 404, error: `Pedido "${params.orderIdentifier}" no encontrado` };
  }

  return applyOrderStatusTransition(deps, {
    existing,
    status: params.status,
    workflowStage: params.workflowStage,
    rejectionReason: params.rejectionReason,
    rejectionComment: params.rejectionComment,
    actor: params.actorLabel || 'Agente IA',
  });
}

/**
 * Elimina un pedido verificando permisos de dueño/admin, suspensión y que no esté finalizado.
 */
export async function deleteAuthorizedOrder(
  prisma: PrismaClient,
  params: {
    orderId: string;
    auth: {
      isAdmin: boolean;
      user: { id: string; email?: string | null };
      dbUser?: { id: string; email?: string | null } | null;
      memberStoreRoles?: Record<string, 'Admin' | 'Usuario'>;
    };
    selfPauseReason: string;
    isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
    isStoreManagerOrAdmin?: (auth: any, storeUserId: string, storeId?: string) => boolean;
    isStoreAdminSuspended: (store: any) => boolean;
  }
): Promise<{ ok: false; httpStatus: number; error: string } | { ok: true }> {
  const {
    orderId,
    auth,
    selfPauseReason,
    isStoreOwnerOrAdmin,
    isStoreManagerOrAdmin,
    isStoreAdminSuspended,
  } = params;
  const managerCheck = isStoreManagerOrAdmin || isStoreOwnerOrAdmin;
  const authEmail = String(auth.dbUser?.email || auth.user.email || '').trim().toLowerCase();

  if (process.env.DATABASE_URL) {
    const r = await deleteOrderAtomicSqlInRepo(prisma, {
      orderId,
      isAdmin: auth.isAdmin,
      authUserId: auth.user.id,
      selfPauseReasonLower: selfPauseReason.toLowerCase(),
      resolvedDbUserId: auth.dbUser?.id || auth.user.id,
      authUserEmail: authEmail,
    });
    if (!r || !r.found) {
      return { ok: false, httpStatus: 404, error: 'Pedido no encontrado' };
    }
    if (!managerCheck(auth, r.userId, r.storeId)) {
      return {
        ok: false,
        httpStatus: 403,
        error: 'Acceso denegado: Solo propietarios o administradores pueden eliminar pedidos.',
      };
    }
    if (
      !auth.isAdmin &&
      isStoreAdminSuspended({
        isDisabled: r.isDisabled,
        disabledReason: r.disabledReason,
        suspensionReason: r.suspensionReason,
      })
    ) {
      return { ok: false, httpStatus: 403, error: 'Cuenta suspendida por el administrador.' };
    }
    if (r.workflowStage === 'finalizado') {
      return {
        ok: false,
        httpStatus: 400,
        error: 'Un pedido finalizado es de solo vista y no se puede eliminar.',
      };
    }
    if (r.storeId) {
      invalidateStoreLookupCache(r.storeId);
      publishStoreInvalidate(r.storeId, ['orders'], orderId);
    }
    return { ok: true };
  }

  const order = await findOrderForDeleteFallbackInRepo(prisma, orderId);
  if (!order) {
    return { ok: false, httpStatus: 404, error: 'Pedido no encontrado' };
  }
  if (!managerCheck(auth, order.store.userId, order.storeId)) {
    return {
      ok: false,
      httpStatus: 403,
      error: 'Acceso denegado: Solo propietarios o administradores pueden eliminar pedidos.',
    };
  }
  if (order.workflowStage === 'finalizado') {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Un pedido finalizado es de solo vista y no se puede eliminar.',
    };
  }
  if (!auth.isAdmin && isStoreAdminSuspended(order.store)) {
    return { ok: false, httpStatus: 403, error: 'Cuenta suspendida por el administrador.' };
  }

  await deleteOrderByIdInRepo(prisma, orderId);
  if ((order as any).storeId) {
    invalidateStoreLookupCache((order as any).storeId);
    publishStoreInvalidate((order as any).storeId, ['orders'], orderId);
  }
  return { ok: true };
}

/**
 * Consulta pública de seguimiento de pedido con enmascaramiento de PII.
 */
export async function trackOrderPublic(
  prisma: PrismaClient,
  orderId: string,
  maskers: {
    maskPersonName: (name: string | null | undefined) => string | null;
    maskPhoneNumber: (phone: string | null | undefined) => string | null;
    maskShippingAddress: (address: string | null | undefined) => string | null;
    req?: Request;
  }
) {
  const order = await findOrderForPublicTrackingInRepo(prisma, orderId);
  if (!order) {
    return null;
  }

  const effectiveStage = (order.workflowStage ||
    mapDbStatusToDefaultStage(order.status)) as ServerWorkflowStage;

  const stageProgression: Record<ServerWorkflowStage, number> = {
    en_validacion: 1,
    en_preparacion: 2,
    listo_para_envio: 3,
    enviado: 4,
    entregado: 5,
    finalizado: 5,
    cancelado: -1,
    rechazado: -1,
  };

  const currentStep = stageProgression[effectiveStage] ?? 1;
  const stageLabel = STAGE_LABELS_ES[effectiveStage] || (order.status === 'Historico' ? 'Histórico' : order.status);
  const isCancelled = effectiveStage === 'cancelado' || effectiveStage === 'rechazado';
  const isTerminal =
    isCancelled || effectiveStage === 'entregado' || effectiveStage === 'finalizado';

  const rawOnlinePayments = Array.isArray((order as any).onlinePayments)
    ? (order as any).onlinePayments
    : [];
  let onlinePayments = rawOnlinePayments.map((op: any) => ({
    id: op.id,
    provider: op.provider || 'mercadopago',
    mpOrderId: op.mpOrderId || null,
    checkoutUrl: op.checkoutUrl || null,
    status: op.status || 'pending',
    amount: Number(op.amount || 0),
    paidAt: op.paidAt || null,
    createdAt: op.createdAt,
    updatedAt: op.updatedAt,
  }));

  const hasApprovedOnlinePayment = onlinePayments.some((op: any) => op.status === 'approved');
  const hasActivePendingLink = onlinePayments.some(
    (op: any) => op.status === 'pending' && Boolean(op.checkoutUrl)
  );

  if (
    !hasApprovedOnlinePayment &&
    !hasActivePendingLink &&
    !isCancelled &&
    order.paymentCondition !== 'completo' &&
    isMercadoPagoPaymentMethod(order.paymentMethod)
  ) {
    try {
      const autoPayment = await tryAutoGenerateMercadoPagoPaymentLink({
        prisma,
        order,
        fallbackStore: order.store || undefined,
        req: maskers.req,
      });
      if (autoPayment) {
        onlinePayments = [
          {
            id: autoPayment.id,
            provider: autoPayment.provider,
            mpOrderId: autoPayment.mpOrderId,
            checkoutUrl: autoPayment.checkoutUrl,
            status: autoPayment.status,
            amount: autoPayment.amount,
            paidAt: autoPayment.paidAt,
            createdAt: autoPayment.createdAt,
            updatedAt: autoPayment.updatedAt,
          },
          ...onlinePayments,
        ];
      }
    } catch (mpErr: any) {
      console.warn('[TrackOrder] No se pudo generar link automático de Mercado Pago:', {
        orderId: order.id,
        error: mpErr?.message || mpErr,
      });
    }
  }

  const isMpOrder = isMercadoPagoPaymentMethod(order.paymentMethod);
  const activePendingPayment = isMpOrder
    ? onlinePayments.find((op: any) => op.status === 'pending' && Boolean(op.checkoutUrl)) || null
    : null;

  return {
    id: order.id,
    status: stageLabel,
    rawStatus: order.status,
    workflowStage: effectiveStage,
    stageLabel,
    paymentCondition: order.paymentCondition || 'pendiente',
    paidAmount: order.paidAmount != null ? Number(order.paidAmount) : 0,
    pendingPaymentAmount:
      order.pendingPaymentAmount != null
        ? Number(order.pendingPaymentAmount)
        : Number(order.amount || 0),
    step: currentStep,
    isTerminal,
    isCancelled,
    amount: Number(order.amount),
    currency: order.currency || 'PEN',
    customerName: maskers.maskPersonName(order.customerName),
    customerPhone: maskers.maskPhoneNumber(order.customerPhone),
    paymentMethod: order.paymentMethod,
    deliveryMethod: order.deliveryMethod,
    shippingAddress: maskers.maskShippingAddress(order.shippingAddress),
    notes: order.notes,
    additionalFieldValues: null,
    createdAt: order.createdAt,
    items: order.items.map((it) => ({
      id: it.id,
      name: it.name,
      price: Number(it.price),
      quantity: it.quantity,
      productId: it.productId,
      variantOptionIds: it.variantOptionIds,
    })),
    onlinePayments,
    onlinePayment:
      activePendingPayment ||
      (isMpOrder
        ? onlinePayments[0] || null
        : onlinePayments.find((op: any) => op.status === 'approved') || null),
    checkoutUrl: activePendingPayment?.checkoutUrl || null,
    store: order.store
      ? {
          id: order.store.id,
          username: order.store.username,
          businessName: order.store.businessName,
          whatsappNumber: order.store.whatsappNumber,
          primaryColor: order.store.primaryColor,
          logoUrl: order.store.logoUrl,
        }
      : null,
  };
}
