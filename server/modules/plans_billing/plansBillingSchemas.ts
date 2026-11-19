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

// Tool schemas (ModuleTools)

export const billingGetPlanAndBalanceToolArgsSchema = z.object({});

export const billingSyncProductLimitsToolArgsSchema = z.object({});
