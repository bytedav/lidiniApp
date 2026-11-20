import { z } from 'zod';

export const promotionPayloadSchema = z
  .object({
    id: z.string().optional().nullable(),
    name: z.string().optional().nullable(),
    type: z
      .enum(['descuento', 'por_cantidad', '2x1', 'pack', 'combo', 'envio_gratis', 'regalo_compra', 'regalo'])
      .optional(),
    discountMode: z.enum(['porcentaje', 'monto_fijo']).optional().nullable(),
    discountValue: z.coerce.number().min(0).optional().nullable(),
    minPurchase: z.coerce.number().min(0).optional().nullable(),
    maxDiscountCap: z.coerce.number().min(0).optional().nullable(),
    buyQuantity: z.coerce.number().int().min(1).optional().nullable(),
    payQuantity: z.coerce.number().int().min(1).optional().nullable(),
    giftDescription: z.string().optional().nullable(),
    scope: z.string().optional(),
    productIds: z.array(z.string()).optional(),
    tagFilterMode: z.string().optional(),
    categoryNames: z.array(z.string()).optional(),
    excludedProductIds: z.array(z.string()).optional(),
    firstPurchaseOnly: z.boolean().optional(),
    code: z.string().optional().nullable(),
    startDate: z.string().optional().nullable(),
    endDate: z.string().optional().nullable(),
    maxTotalUses: z.coerce.number().int().min(1).optional().nullable(),
    maxUsesPerCustomer: z.coerce.number().int().min(1).optional().nullable(),
    isActive: z.boolean().optional(),
    createdAt: z.string().optional(),
  })
  .passthrough();

export const savePromotionRequestSchema = z.object({
  storeSlug: z.string().trim().min(1),
  promotion: promotionPayloadSchema,
  historySummary: z.string().optional(),
  action: z.string().optional(),
});

export const undoPromotionRequestSchema = z.object({
  storeSlug: z.string().trim().min(1),
  historyId: z.string().trim().min(1),
});

export const togglePromotionRequestSchema = z.object({
  storeSlug: z.string().trim().min(1),
  isActive: z.boolean(),
  historySummary: z.string().optional(),
});

export const promotionsListToolArgsSchema = z.object({
  onlyActive: z.boolean().optional(),
  search: z.string().optional(),
});

export const promotionsCreateOrUpdateToolArgsSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1),
  type: z.enum(['descuento', 'por_cantidad', '2x1', 'pack', 'combo', 'envio_gratis', 'regalo_compra', 'regalo']),
  discountMode: z.enum(['porcentaje', 'monto_fijo']).optional(),
  discountValue: z.coerce.number().min(0).optional(),
  buyQuantity: z.coerce.number().int().min(1).optional(),
  payQuantity: z.coerce.number().int().min(1).optional(),
  scope: z.enum(['todo_catalogo', 'categorias', 'productos']).optional(),
  categoryNames: z.array(z.string()).optional(),
  productIds: z.array(z.string()).optional(),
  code: z.string().optional(),
  minPurchase: z.coerce.number().min(0).optional(),
  giftDescription: z.string().optional(),
  isActive: z.boolean().optional(),
});

export const promotionsToggleToolArgsSchema = z
  .object({
    promoId: z.string().optional(),
    promoName: z.string().optional(),
    isActive: z.boolean(),
  })
  .refine((v) => Boolean(v.promoId || v.promoName), {
    message: 'Debes indicar promoId o promoName.',
  });
