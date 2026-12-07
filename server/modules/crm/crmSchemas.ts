import { z } from 'zod';

export const contactOptInStatusValues = ['confirmado', 'sin_confirmar', 'de_baja'] as const;

export const createContactRequestSchema = z
  .object({
    phone: z.any().optional(),
    countryCode: z.any().optional(),
    name: z.any().optional(),
    email: z.any().optional(),
    notes: z.any().optional(),
    docType: z.any().optional(),
    docNumber: z.any().optional(),
    tags: z.any().optional(),
    country: z.any().optional(),
    language: z.any().optional(),
    optInStatus: z.any().optional(),
    optInSource: z.any().optional(),
    upsertIfExists: z.boolean().optional(),
    allowWithoutPhone: z.boolean().optional(),
    source: z.any().optional(),
  })
  .passthrough();

export const importContactsRequestSchema = z
  .object({
    rows: z.array(z.any()).optional(),
  })
  .passthrough();

export const patchContactRequestSchema = z
  .object({
    name: z.any().optional(),
    phone: z.any().optional(),
    countryCode: z.any().optional(),
    email: z.any().optional(),
    docType: z.any().optional(),
    docNumber: z.any().optional(),
    country: z.any().optional(),
    language: z.any().optional(),
    notes: z.any().optional(),
    repurchaseCycleDays: z.any().optional(),
    optInStatus: z.any().optional(),
    optInSource: z.any().optional(),
    fieldValues: z.record(z.string(), z.any()).optional(),
  })
  .passthrough();

export const bulkContactsRequestSchema = z
  .object({
    customerIds: z.array(z.any()).optional(),
    action: z.string().optional(),
    tagName: z.any().optional(),
    tagId: z.any().optional(),
  })
  .passthrough();

export const addContactTagRequestSchema = z
  .object({
    tagId: z.any().optional(),
    label: z.any().optional(),
  })
  .passthrough();

export const createCustomFieldRequestSchema = z
  .object({
    label: z.any().optional(),
    fieldType: z.any().optional(),
  })
  .passthrough();

export const patchCustomFieldRequestSchema = z
  .object({
    label: z.any().optional(),
    isVisible: z.any().optional(),
    sortOrder: z.any().optional(),
  })
  .passthrough();

export const createSegmentRequestSchema = z
  .object({
    name: z.any().optional(),
    groupOperator: z.any().optional(),
    groups: z.array(z.any()).optional(),
  })
  .passthrough();

export const crmSearchContactsToolArgsSchema = z.object({
  search: z.string().optional(),
  tagName: z.string().optional(),
  optInStatus: z.enum(contactOptInStatusValues).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const crmUpdateContactToolArgsSchema = z.object({
  contactIdentifier: z.string().trim().min(1),
  name: z.string().optional(),
  email: z.string().optional(),
  notes: z.string().optional(),
  optInStatus: z.enum(contactOptInStatusValues).optional(),
  addTagName: z.string().optional(),
});

export const crmListSegmentsAndTagsToolArgsSchema = z.object({});
