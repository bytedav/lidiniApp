import type { PlatformModule } from '../../core';
import {
  STAGE_LABELS_ES,
  VALID_PAYMENT_CONDITIONS,
  VALID_WORKFLOW_STAGES,
  applyOrderStatusTransition,
  bulkApplyOrdersStatusTransition,
  createFullOrder,
  deleteAuthorizedOrder,
  generateNextStoreOrderNumber,
  getOrderDetailForAgent,
  listStoreOrdersForAgent,
  mapDbStatusToDefaultStage,
  mapStageToDbStatus,
  patchFullOrder,
  previewPublicStorefrontOrder,
  serializeFullOrder,
  trackOrderPublic,
  updateOrderStatusForAgent,
  type ServerPaymentCondition,
  type ServerWorkflowStage,
} from './ordersService';
import {
  ordersGetDetailToolArgsSchema,
  ordersListToolArgsSchema,
  ordersUpdateStatusToolArgsSchema,
} from './ordersSchemas';
import {
  createOrdersRouter,
  getCachedPublicOrderTrack,
  type OrdersRouterDeps,
} from './ordersRouter';

export {
  STAGE_LABELS_ES,
  VALID_PAYMENT_CONDITIONS,
  VALID_WORKFLOW_STAGES,
  applyOrderStatusTransition,
  bulkApplyOrdersStatusTransition,
  createFullOrder,
  createOrdersRouter,
  deleteAuthorizedOrder,
  generateNextStoreOrderNumber,
  getCachedPublicOrderTrack,
  getOrderDetailForAgent,
  listStoreOrdersForAgent,
  mapDbStatusToDefaultStage,
  mapStageToDbStatus,
  patchFullOrder,
  previewPublicStorefrontOrder,
  serializeFullOrder,
  trackOrderPublic,
  updateOrderStatusForAgent,
  type OrdersRouterDeps,
  type ServerPaymentCondition,
  type ServerWorkflowStage,
};

export const ordersModule: PlatformModule = {
  key: 'orders',
  name: 'Pedidos y Flujo Comercial',
  description:
    'Gestiona todos los pedidos de la tienda (catálogo web, WhatsApp IA, Caja POS y manuales): creación, seguimiento público, edición de productos/envío/pagos, historial auditable y cambios de etapa.',
  version: '1.0.0',
  requiresPlan: null,
  defaultEnabled: true,
  permissions: ['orders:read', 'orders:write'],
  services: {
    generateNextStoreOrderNumber,
    serializeFullOrder,
    applyOrderStatusTransition,
    bulkApplyOrdersStatusTransition,
    patchFullOrder,
    previewPublicStorefrontOrder,
    createFullOrder,
    deleteAuthorizedOrder,
    trackOrderPublic,
    listStoreOrdersForAgent,
    getOrderDetailForAgent,
    updateOrderStatusForAgent,
  },
  tools: [
    {
      name: 'orders_list',
      description:
        'Busca y lista pedidos de la tienda por número, cliente, teléfono, estado o filtro del día de hoy.',
      inputSchema: ordersListToolArgsSchema,
      parameters: {
        type: 'object',
        properties: {
          search: {
            type: 'string',
            description: 'Número de pedido (ej. "177501"), nombre o teléfono del cliente.',
          },
          status: {
            type: 'string',
            enum: [
              'Pendiente',
              'Confirmado',
              'Cobrado',
              'Enviado',
              'Entregado',
              'Cancelado',
              'Rechazado',
            ],
            description: 'Filtrar por estado legado del pedido.',
          },
          workflowStage: {
            type: 'string',
            enum: [
              'en_validacion',
              'en_preparacion',
              'listo_para_envio',
              'enviado',
              'entregado',
              'finalizado',
              'rechazado',
              'cancelado',
            ],
            description: 'Filtrar por etapa normalizada del flujo.',
          },
          onlyToday: {
            type: 'boolean',
            description: 'Si es true, filtra únicamente los pedidos creados hoy.',
          },
          limit: {
            type: 'integer',
            description: 'Máximo de pedidos a retornar (1 a 100, default 25).',
          },
        },
      },
      requiredPermissions: ['orders:read'],
      isMutating: false,
      execute: async (ctx, args) => {
        const orders = await listStoreOrdersForAgent(ctx.prisma, ctx.storeId, {
          search: args.search,
          status: args.status,
          workflowStage: args.workflowStage,
          onlyToday: Boolean(args.onlyToday),
          limit: args.limit,
        });
        return {
          success: true,
          data: orders,
          summary: `Se encontraron ${orders.length} pedido(s).`,
        };
      },
    },
    {
      name: 'orders_get_detail',
      description:
        'Obtiene el detalle completo (productos, cliente, entrega, pagos e historial) de un pedido por ID o número (#123).',
      inputSchema: ordersGetDetailToolArgsSchema,
      parameters: {
        type: 'object',
        properties: {
          orderIdentifier: {
            type: 'string',
            description: 'ID o número del pedido (ej. "177501" o "#177501").',
          },
        },
        required: ['orderIdentifier'],
      },
      requiredPermissions: ['orders:read'],
      isMutating: false,
      execute: async (ctx, args) => {
        const order = await getOrderDetailForAgent(ctx.prisma, ctx.storeId, args.orderIdentifier);
        if (!order) {
          return {
            success: false,
            summary: `No se encontró el pedido "${args.orderIdentifier}".`,
            error: 'ORDER_NOT_FOUND',
          };
        }
        return {
          success: true,
          data: order,
          summary: `Pedido #${order.orderNumber} (${order.status}) — Total ${order.currency} ${Number(order.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`,
          affectedIds: [order.id],
        };
      },
    },
    {
      name: 'orders_update_status',
      description:
        'Cambia el estado o etapa de flujo de un pedido existente (por ejemplo: Confirmado, Enviado, Entregado, Cancelado) y registra la auditoría en el historial.',
      inputSchema: ordersUpdateStatusToolArgsSchema,
      parameters: {
        type: 'object',
        properties: {
          orderIdentifier: {
            type: 'string',
            description: 'ID o número del pedido a actualizar (ej. "177501").',
          },
          status: {
            type: 'string',
            enum: [
              'Pendiente',
              'Confirmado',
              'Cobrado',
              'Enviado',
              'Entregado',
              'Cancelado',
              'Rechazado',
            ],
            description: 'Nuevo estado del pedido.',
          },
          workflowStage: {
            type: 'string',
            enum: [
              'en_validacion',
              'en_preparacion',
              'listo_para_envio',
              'enviado',
              'entregado',
              'finalizado',
              'rechazado',
              'cancelado',
            ],
            description: 'Nueva etapa normalizada opcional.',
          },
          rejectionReason: {
            type: 'string',
            description: 'Motivo en caso de rechazo o cancelación.',
          },
          rejectionComment: {
            type: 'string',
            description: 'Nota o comentario adicional para el historial.',
          },
        },
        required: ['orderIdentifier'],
      },
      requiredPermissions: ['orders:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const res = await updateOrderStatusForAgent(
          { prisma: ctx.prisma },
          {
            storeId: ctx.storeId,
            orderIdentifier: args.orderIdentifier,
            status: args.status,
            workflowStage: args.workflowStage,
            rejectionReason: args.rejectionReason,
            rejectionComment: args.rejectionComment,
            actorLabel: ctx.actorLabel,
          }
        );
        if (!res.ok) {
          return {
            success: false,
            summary: res.error,
            error: res.error,
          };
        }
        return {
          success: true,
          data: res.order,
          summary: `Pedido #${res.order?.orderNumber} actualizado a "${res.order?.status}" (${res.order?.workflowStage}).`,
          affectedIds: res.order ? [res.order.id] : [],
        };
      },
    },
  ],
  emits: ['order.created', 'order.status_changed', 'contact.updated'],
  subscribesTo: {},
};
