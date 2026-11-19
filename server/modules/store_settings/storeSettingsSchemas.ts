import { z } from 'zod';

export const updateStoreSettingsRequestSchema = z.object({
  storeSlug: z.string().trim().min(1, 'Faltan parámetros requeridos'),
  settings: z.record(z.string(), z.any()),
});

export const storeSettingsGetSummaryToolArgsSchema = z.object({});

export const storeSettingsUpdateProfileToolArgsSchema = z.object({
  businessName: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(1000).optional(),
  category: z.string().trim().min(1).max(80).optional(),
  whatsappNumber: z.string().trim().max(40).optional(),
  address: z.string().max(300).optional(),
  highlightMessage: z.string().max(300).optional(),
  primaryColor: z.string().trim().max(30).optional(),
  isDarkMode: z.boolean().optional(),
  hideDecimals: z.boolean().optional(),
});

export type StoreSettingsUpdateProfileToolArgs = z.infer<
  typeof storeSettingsUpdateProfileToolArgsSchema
>;
