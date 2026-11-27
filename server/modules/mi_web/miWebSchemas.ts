import { z } from 'zod';

export const publishMiWebRequestSchema = z
  .object({
    storeSlug: z.any().optional(),
    originClientId: z.string().optional(),
    config: z.record(z.string(), z.any()).optional(),
    storePatch: z.record(z.string(), z.any()).optional(),
    categories: z.array(z.any()).optional(),
  })
  .passthrough();

export const updateMiWebCategoriesRequestSchema = z
  .object({
    storeSlug: z.any().optional(),
    categories: z.array(z.any()).optional(),
  })
  .passthrough();

// Tool schemas (ModuleTools)

export const miWebGetStatusToolArgsSchema = z.object({});

export const miWebUpdateSettingsToolArgsSchema = z.object({
  primaryColor: z.string().trim().min(1).optional(),
  isDarkMode: z.boolean().optional(),
  hideDecimals: z.boolean().optional(),
  highlightMessage: z.string().optional(),
  isDisabled: z.boolean().optional(),
  disabledReason: z.string().optional(),
});

export const miWebToggleCategoryVisibilityToolArgsSchema = z.object({
  categoryIdentifier: z.string().trim().min(1),
  isVisible: z.boolean(),
});
