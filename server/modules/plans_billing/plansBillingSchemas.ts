import { z } from 'zod';

export const createBalanceTransactionRequestSchema = z
  .object({
    storeSlug: z.any().optional(),
    transaction: z.record(z.string(), z.any()).optional(),
  })
  .passthrough();

export const payPlanWithBalanceRequestSchema = z
  .object({
    storeSlug: z.any().optional(),
    amountPEN: z.any().optional(),
    planName: z.any().optional(),
    billingCycle: z.any().optional(),
    txId: z.any().optional(),
  })
  .passthrough();

export const storeSlugActionRequestSchema = z
  .object({
    storeSlug: z.any().optional(),
  })
  .passthrough();

export const createMercadoPagoSubscriptionSchema = z.object({
  storeSlug: z.string().trim().min(1, 'Falta storeSlug'),
  planName: z.string().trim().min(1, 'Falta planName'),
  billingCycle: z.enum(['mensual', 'trimestral', 'anual']).default('trimestral'),
  returnOrigin: z.string().trim().max(300).optional(),
});

export const syncMercadoPagoSubscriptionSchema = z.object({
  storeSlug: z.string().trim().min(1, 'Falta storeSlug'),
  preapprovalId: z.string().trim().max(120).optional(),
  externalReference: z.string().trim().max(180).optional(),
});

// Tool schemas (ModuleTools)

export const billingGetPlanAndBalanceToolArgsSchema = z.object({});

export const billingSyncProductLimitsToolArgsSchema = z.object({});
