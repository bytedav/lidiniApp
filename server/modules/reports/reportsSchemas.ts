import { z } from 'zod';

export const reportPeriodValues = ['today', '7d', '30d', 'month', 'all'] as const;

export const recordPublicVisitRequestSchema = z
  .object({
    storeSlug: z.any().optional(),
    storeId: z.any().optional(),
    sessionKey: z.any().optional(),
  })
  .passthrough();

// Tool schemas (ModuleTools)

export const reportsSalesAndVisitsToolArgsSchema = z.object({
  period: z.enum(reportPeriodValues).optional(),
  days: z.coerce.number().int().min(1).max(365).optional(),
});

export const reportsTopSellingToolArgsSchema = z.object({
  days: z.coerce.number().int().min(1).max(365).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});
