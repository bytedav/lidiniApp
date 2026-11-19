import { z } from 'zod';

export const updateCajaSettingsRequestSchema = z
  .object({
    storeSlug: z.any().optional(),
    nombre: z.any().optional(),
    correo: z.any().optional(),
    observacion: z.any().optional(),
    cajaAskName: z.any().optional(),
    cajaAskEmail: z.any().optional(),
    cajaAskNote: z.any().optional(),
  })
  .passthrough();

export const upsertCajaCustomerRequestSchema = z
  .object({
    storeSlug: z.any().optional(),
    name: z.any().optional(),
    phone: z.any().optional(),
    countryCode: z.any().optional(),
    email: z.any().optional(),
    docType: z.any().optional(),
    docNumber: z.any().optional(),
    notes: z.any().optional(),
  })
  .passthrough();

// Tool schemas (ModuleTools)

export const cajaGetSettingsToolArgsSchema = z.object({});

export const cajaUpdateSettingsToolArgsSchema = z.object({
  nombre: z.boolean().optional(),
  correo: z.boolean().optional(),
  observacion: z.boolean().optional(),
});

export const cajaSalesSummaryToolArgsSchema = z.object({
  days: z.coerce.number().int().min(1).max(90).optional(),
});
