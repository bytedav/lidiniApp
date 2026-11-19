import { z } from 'zod';

export const shalomIntegrationRequestSchema = z
  .object({
    storeSlug: z.any().optional(),
    action: z.any().optional(),
    accountUser: z.any().optional(),
    password: z.any().optional(),
    originAgency: z.any().optional(),
  })
  .passthrough();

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
