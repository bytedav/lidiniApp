import { z } from 'zod';

export const updateStoreSettingsRequestSchema = z.object({
  storeSlug: z.string().trim().min(1, 'Faltan parámetros requeridos'),
  settings: z.record(z.string(), z.any()),
  originClientId: z.string().max(120).optional(),
});

export const updateWorkspaceSettingsRequestSchema = z.object({
  storeSlug: z.string().trim().min(1, 'Faltan parámetros requeridos'),
  moduleMayoristas: z.boolean().optional(),
  moduleAsesores: z.boolean().optional(),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).optional(),
  country: z.string().trim().min(1).max(80).optional(),
  notifySoundEnabled: z.boolean().optional(),
  notifyEmailNewOrder: z.boolean().optional(),
  notifyEmailLowStock: z.boolean().optional(),
  notifyEmailDailySummary: z.boolean().optional(),
  notifyRecipientEmails: z.array(z.string()).optional(),
  metricsConfigJson: z.any().optional(),
  members: z.array(z.record(z.string(), z.any())).optional(),
  mayaNumbers: z.array(z.record(z.string(), z.any())).optional(),
  billingCards: z.array(z.record(z.string(), z.any())).optional(),
  apiKeys: z.array(z.record(z.string(), z.any())).optional(),
  integrations: z.array(z.record(z.string(), z.any())).optional(),
});

export const markStoreNewsSeenRequestSchema = z.object({
  storeSlug: z.string().trim().min(1, 'Faltan parámetros requeridos'),
  seenAt: z.string().optional().nullable(),
});

export const teamModulesPatchSchema = z.object({
  storeSlug: z.string().trim().min(1, 'Faltan parámetros requeridos'),
  sellerActive: z.boolean().optional(),
  showMiWebModule: z.boolean().optional(),
});

export const createStoreInvitationSchema = z.object({
  email: z.string().trim().email('Ingresa un correo electrónico válido.').max(180),
  role: z.enum(['Admin', 'Usuario']).default('Admin'),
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
