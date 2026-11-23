import { z } from 'zod';

// Tool schemas (ModuleTools)

export const shippingPaymentsSummaryToolArgsSchema = z.object({});

export const shippingToggleZoneToolArgsSchema = z.object({
  zoneIdentifier: z.string().trim().min(1),
  isActive: z.boolean(),
});

export const paymentsToggleManualMethodToolArgsSchema = z.object({
  methodIdentifier: z.string().trim().min(1),
  isActive: z.boolean(),
});

export const shippingUpdateMinOrderToolArgsSchema = z.object({
  general: z.coerce.number().min(0).nullable().optional(),
  pickup: z.coerce.number().min(0).nullable().optional(),
  delivery: z.coerce.number().min(0).nullable().optional(),
});

export const paymentsSendOrderPaymentLinkToolArgsSchema = z.object({
  orderIdentifier: z.string().trim().min(1).max(128),
  customMessage: z.string().trim().max(800).optional(),
  sendToChatbot: z.boolean().optional().default(true),
});

// HTTP request schemas (Mercado Pago OAuth)

export const mercadoPagoStatusQuerySchema = z.object({
  storeSlug: z.string().trim().min(1).max(120),
});

export const mercadoPagoOAuthStartSchema = z.object({
  storeSlug: z.string().trim().min(1).max(120),
  origin: z.string().trim().max(300).optional(),
});

export const mercadoPagoDisconnectSchema = z.object({
  storeSlug: z.string().trim().min(1).max(120),
});

export const mercadoPagoCreatePaymentLinkSchema = z.object({
  orderId: z.string().trim().min(1).max(128),
  storeSlug: z.string().trim().min(1).max(120).optional(),
});
