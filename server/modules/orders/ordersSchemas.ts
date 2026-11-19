import { z } from 'zod';

export const orderStatusValues = [
  'Pendiente',
  'Confirmado',
  'Cobrado',
  'Enviado',
  'Entregado',
  'Cancelado',
  'Rechazado',
] as const;

export const workflowStageValues = [
  'en_validacion',
  'en_preparacion',
  'listo_para_envio',
  'enviado',
  'entregado',
  'finalizado',
  'rechazado',
  'cancelado',
] as const;

export const updateOrderStatusRequestSchema = z
  .object({
    orderId: z.string().trim().min(1),
    status: z.string().optional(),
    workflowStage: z.string().optional(),
    rejectionReason: z.unknown().optional(),
    rejectionComment: z.unknown().optional(),
    actor: z.unknown().optional(),
  })
  .refine((v) => Boolean(v.status || v.workflowStage), {
    message: 'Falta orderId o status/workflowStage',
  });

export const bulkOrderStatusRequestSchema = z.object({
  orderIds: z.array(z.any()).min(1),
  status: z.unknown().optional(),
  workflowStage: z.unknown().optional(),
  rejectionReason: z.unknown().optional(),
  rejectionComment: z.unknown().optional(),
});

export const deleteOrderRequestSchema = z.object({
  orderId: z.string().trim().min(1),
});

export const patchOrderRequestSchema = z.object({}).passthrough();

export const createOrderRequestSchema = z
  .object({
    storeSlug: z.string().optional().nullable(),
    storeId: z.string().optional().nullable(),
    items: z.array(z.any()).optional(),
  })
  .passthrough();

export const ordersListToolArgsSchema = z.object({
  search: z.string().optional(),
  status: z.enum(orderStatusValues).optional(),
  workflowStage: z.enum(workflowStageValues).optional(),
  onlyToday: z.boolean().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const ordersGetDetailToolArgsSchema = z.object({
  orderIdentifier: z.string().trim().min(1),
});

export const ordersUpdateStatusToolArgsSchema = z
  .object({
    orderIdentifier: z.string().trim().min(1),
    status: z.enum(orderStatusValues).optional(),
    workflowStage: z.enum(workflowStageValues).optional(),
    rejectionReason: z.string().optional(),
    rejectionComment: z.string().optional(),
  })
  .refine((v) => Boolean(v.status || v.workflowStage), {
    message: 'Debes indicar status o workflowStage.',
  });
