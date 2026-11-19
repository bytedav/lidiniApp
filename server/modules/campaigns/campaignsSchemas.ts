import { z } from 'zod';

export const campaignTypeValues = ['envio', 'automatizacion'] as const;
export const campaignStatusValues = [
  'borrador',
  'programado',
  'enviado',
  'activo',
  'apagado',
] as const;

export const builtinCampaignSegmentValues = [
  'todos',
  'compraron_30d',
  'frecuentes',
  'sin_confirmar',
  'tus_mejores_clientes',
  'vence_ciclo',
  'aun_no_compran',
  'clientes_nuevos',
  'los_que_no_vuelven',
  'compraron_una_vez_reciente',
  'recurrentes',
  'vip',
] as const;

export const teamModulesPatchSchema = z
  .object({
    storeSlug: z.string().optional(),
    sellerActive: z.boolean().optional(),
    showCampaignsModule: z.boolean().optional(),
    showMiWebModule: z.boolean().optional(),
  })
  .passthrough();

export const createCampaignTemplateRequestSchema = z
  .object({
    storeSlug: z.string().optional(),
    presetKey: z.any().optional(),
    name: z.any().optional(),
    metaName: z.any().optional(),
    category: z.any().optional(),
    language: z.any().optional(),
    headerType: z.any().optional(),
    headerText: z.any().optional(),
    bodyText: z.any().optional(),
    footerText: z.any().optional(),
    buttons: z.array(z.any()).optional(),
    variables: z.array(z.any()).optional(),
  })
  .passthrough();

export const updateCampaignTemplateRequestSchema = z
  .object({
    storeSlug: z.string().optional(),
    name: z.any().optional(),
    metaName: z.any().optional(),
    category: z.any().optional(),
    language: z.any().optional(),
    headerType: z.any().optional(),
    headerText: z.any().optional(),
    bodyText: z.any().optional(),
    footerText: z.any().optional(),
    buttons: z.array(z.any()).optional(),
    variables: z.array(z.any()).optional(),
  })
  .passthrough();

export const createCampaignRequestSchema = z
  .object({
    storeSlug: z.string().optional(),
    name: z.any().optional(),
    type: z.any().optional(),
    triggerKey: z.any().optional(),
    status: z.any().optional(),
    whenLabel: z.any().optional(),
    segmentId: z.any().optional(),
    builtinSegmentKey: z.any().optional(),
    templateId: z.any().optional(),
    customMessage: z.any().optional(),
    configJson: z.any().optional(),
    scheduledAt: z.any().optional(),
  })
  .passthrough();

export const updateCampaignRequestSchema = z
  .object({
    storeSlug: z.string().optional(),
    name: z.any().optional(),
    status: z.any().optional(),
    whenLabel: z.any().optional(),
    segmentId: z.any().optional(),
    builtinSegmentKey: z.any().optional(),
    templateId: z.any().optional(),
    customMessage: z.any().optional(),
    configJson: z.any().optional(),
    scheduledAt: z.any().optional(),
  })
  .passthrough();

export const createCampaignColumnRequestSchema = z
  .object({
    storeSlug: z.string().optional(),
    label: z.any().optional(),
    tableScope: z.any().optional(),
  })
  .passthrough();

// Tool schemas (ModuleTools)

export const campaignsListToolArgsSchema = z.object({});

export const campaignsCreateDraftToolArgsSchema = z.object({
  name: z.string().trim().min(1),
  customMessage: z.string().optional(),
  templateId: z.string().optional(),
  builtinSegmentKey: z.enum(builtinCampaignSegmentValues).optional(),
  type: z.enum(campaignTypeValues).optional(),
});

export const campaignsToggleStatusToolArgsSchema = z.object({
  campaignIdentifier: z.string().trim().min(1),
  status: z.enum(['activo', 'apagado', 'borrador']),
});
