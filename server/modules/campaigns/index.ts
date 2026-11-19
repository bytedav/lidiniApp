import type { PlatformModule } from '../../core';
import {
  createCampaignRecord,
  createCampaignTemplate,
  createDraftCampaignForAgent,
  deleteCampaignCustomColumn,
  deleteCampaignRecord,
  deleteCampaignTemplate,
  ensureStoreCampaignDefaults,
  extractTemplateVarKeys,
  getCampaignsDashboardPayload,
  getTeamModulesState,
  hasMetaCloudCredentials,
  listCampaignsAndTemplatesForAgent,
  sendCampaignNow,
  serializeCampaign,
  serializeTemplate,
  slugifyColumnKey,
  slugifyMetaName,
  submitCampaignTemplateToMeta,
  syncCampaignTemplatesWithMeta,
  toggleCampaignStatusForAgent,
  updateCampaignRecord,
  updateCampaignTemplate,
  updateTeamModulesState,
  upsertCampaignCustomColumn,
  validateTemplateForMeta,
} from './campaignsService';
import {
  builtinCampaignSegmentValues,
  campaignsCreateDraftToolArgsSchema,
  campaignsListToolArgsSchema,
  campaignsToggleStatusToolArgsSchema,
  campaignTypeValues,
  createCampaignColumnRequestSchema,
  createCampaignRequestSchema,
  createCampaignTemplateRequestSchema,
  teamModulesPatchSchema,
  updateCampaignRequestSchema,
  updateCampaignTemplateRequestSchema,
} from './campaignsSchemas';
import { createCampaignsRouter, type CampaignsRouterDeps } from './campaignsRouter';

export {
  builtinCampaignSegmentValues,
  campaignsCreateDraftToolArgsSchema,
  campaignsListToolArgsSchema,
  campaignsToggleStatusToolArgsSchema,
  campaignTypeValues,
  createCampaignColumnRequestSchema,
  createCampaignRecord,
  createCampaignRequestSchema,
  createCampaignsRouter,
  createCampaignTemplate,
  createCampaignTemplateRequestSchema,
  createDraftCampaignForAgent,
  deleteCampaignCustomColumn,
  deleteCampaignRecord,
  deleteCampaignTemplate,
  ensureStoreCampaignDefaults,
  extractTemplateVarKeys,
  getCampaignsDashboardPayload,
  getTeamModulesState,
  hasMetaCloudCredentials,
  listCampaignsAndTemplatesForAgent,
  sendCampaignNow,
  serializeCampaign,
  serializeTemplate,
  slugifyColumnKey,
  slugifyMetaName,
  submitCampaignTemplateToMeta,
  syncCampaignTemplatesWithMeta,
  teamModulesPatchSchema,
  toggleCampaignStatusForAgent,
  updateCampaignRecord,
  updateCampaignRequestSchema,
  updateCampaignTemplate,
  updateCampaignTemplateRequestSchema,
  updateTeamModulesState,
  upsertCampaignCustomColumn,
  validateTemplateForMeta,
  type CampaignsRouterDeps,
};

export const campaignsModule: PlatformModule = {
  key: 'campaigns',
  name: 'Campañas y Plantillas',
  description:
    'Gestiona campañas de difusión por WhatsApp, automatizaciones (como seguimiento de envíos Shalom), plantillas aprobadas ante Meta Cloud API, columnas personalizadas y visibilidad de módulos en "Tu equipo".',
  version: '1.0.0',
  requiresPlan: null,
  featureFlagKey: 'showCampaignsModule',
  defaultEnabled: true,
  permissions: ['campaigns:read', 'campaigns:write'],
  services: {
    getCampaignsDashboardPayload,
    getTeamModulesState,
    updateTeamModulesState,
    createCampaignTemplate,
    updateCampaignTemplate,
    deleteCampaignTemplate,
    submitCampaignTemplateToMeta,
    syncCampaignTemplatesWithMeta,
    createCampaignRecord,
    updateCampaignRecord,
    deleteCampaignRecord,
    sendCampaignNow,
    listCampaignsAndTemplatesForAgent,
    createDraftCampaignForAgent,
    toggleCampaignStatusForAgent,
  },
  tools: [
    {
      name: 'campaigns_list',
      description:
        'Lista las campañas, automatizaciones (incluido seguimiento Shalom), plantillas de WhatsApp/Meta y contactos alcanzables de la tienda.',
      parameters: {
        type: 'object',
        properties: {},
      },
      inputSchema: campaignsListToolArgsSchema,
      requiredPermissions: ['campaigns:read'],
      isMutating: false,
      execute: async (ctx) => {
        const data = await listCampaignsAndTemplatesForAgent(ctx.prisma, ctx.storeId);
        return {
          success: true,
          data,
          summary: `${data.campaigns.length} campaña(s) y ${data.templates.length} plantilla(s); ${data.reachableContactsCount} contacto(s) alcanzables.`,
        };
      },
    },
    {
      name: 'campaigns_create_draft',
      description:
        'Crea un borrador de campaña de difusión o automatización en WhatsApp (no realiza el envío masivo automáticamente).',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Nombre de la campaña.' },
          customMessage: {
            type: 'string',
            description: 'Texto del mensaje (puede usar {{name}}).',
          },
          templateId: {
            type: 'string',
            description: 'ID opcional de una plantilla existente.',
          },
          builtinSegmentKey: {
            type: 'string',
            enum: ['todos', 'compraron_30d', 'frecuentes', 'sin_confirmar'],
            description: 'Segmento rápido objetivo (default: todos).',
          },
          type: {
            type: 'string',
            enum: ['envio', 'automatizacion'],
            description: 'Tipo de campaña (default: envio).',
          },
        },
        required: ['name'],
      },
      inputSchema: campaignsCreateDraftToolArgsSchema,
      requiredPermissions: ['campaigns:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const created = await createDraftCampaignForAgent(ctx.prisma, {
          storeId: ctx.storeId,
          name: args.name,
          customMessage: args.customMessage,
          templateId: args.templateId,
          builtinSegmentKey: args.builtinSegmentKey,
          type: args.type,
        });
        return {
          success: true,
          data: created,
          summary: `Borrador de campaña "${created.name}" creado (id: ${created.id}).`,
          affectedIds: [created.id],
        };
      },
    },
    {
      name: 'campaigns_toggle_status',
      description:
        'Activa, apaga o pasa a borrador una campaña o automatización existente (ej. seguimiento Shalom).',
      parameters: {
        type: 'object',
        properties: {
          campaignIdentifier: {
            type: 'string',
            description: 'ID o nombre exacto de la campaña o automatización.',
          },
          status: {
            type: 'string',
            enum: ['activo', 'apagado', 'borrador'],
            description: 'Nuevo estado deseado.',
          },
        },
        required: ['campaignIdentifier', 'status'],
      },
      inputSchema: campaignsToggleStatusToolArgsSchema,
      requiredPermissions: ['campaigns:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const updated = await toggleCampaignStatusForAgent(ctx.prisma, {
          storeId: ctx.storeId,
          campaignIdentifier: args.campaignIdentifier,
          status: args.status,
        });
        if (!updated) {
          return {
            success: false,
            summary: `No se encontró la campaña "${args.campaignIdentifier}".`,
            error: 'CAMPAIGN_NOT_FOUND',
          };
        }
        return {
          success: true,
          data: updated,
          summary: `Campaña "${updated.name}" actualizada a estado "${updated.status}".`,
          affectedIds: [updated.id],
        };
      },
    },
  ],
  emits: ['agent.config_changed'],
  subscribesTo: {},
};
