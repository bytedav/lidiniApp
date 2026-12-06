import type { PlatformModule } from '../../core';
import { invalidateStoreContextCache } from '../../chatbot/storeContext';
import {
  storeSettingsGetSummaryToolArgsSchema,
  storeSettingsUpdateProfileToolArgsSchema,
  updateStoreSettingsRequestSchema,
} from './storeSettingsSchemas';
import {
  buildStorefrontGetResponse,
  fetchFullStoreByOwner,
  fetchFullStoreBySlug,
  fetchFullStoreEnvelopeBySlug,
  fetchPublicStorefrontBySlug,
  fetchPublicStorefrontEnvelopeBySlug,
  fetchStoreSectionsBySlug,
  fetchStoreSectionsEnvelopeBySlug,
  getActiveRubros,
  getCachedStoreSummary,
  getStoreProfileSummary,
  invalidateRubrosCache,
  invalidateStoreLookupCache,
  mapSqlRowToFullStore,
  normalizeAllowedOriginUrl,
  parseRequestedStoreSections,
  primeStoreLookupCache,
  registerStoreCacheInvalidator,
  updateStoreProfileForAgent,
  updateStoreSettings,
  type CachedStoreSummary,
  type StoreSummaryInfo,
} from './storeSettingsService';
import {
  createStoreSettingsRouter,
  type StoreSettingsRouterDeps,
} from './storeSettingsRouter';

export {
  buildStorefrontGetResponse,
  createStoreSettingsRouter,
  fetchFullStoreByOwner,
  fetchFullStoreBySlug,
  fetchFullStoreEnvelopeBySlug,
  fetchPublicStorefrontBySlug,
  fetchPublicStorefrontEnvelopeBySlug,
  fetchStoreSectionsBySlug,
  fetchStoreSectionsEnvelopeBySlug,
  getActiveRubros,
  getCachedStoreSummary,
  getStoreProfileSummary,
  invalidateRubrosCache,
  invalidateStoreLookupCache,
  mapSqlRowToFullStore,
  normalizeAllowedOriginUrl,
  parseRequestedStoreSections,
  primeStoreLookupCache,
  registerStoreCacheInvalidator,
  storeSettingsGetSummaryToolArgsSchema,
  storeSettingsUpdateProfileToolArgsSchema,
  updateStoreProfileForAgent,
  updateStoreSettings,
  updateStoreSettingsRequestSchema,
  type CachedStoreSummary,
  type StoreSettingsRouterDeps,
  type StoreSummaryInfo,
};

export const storeSettingsModule: PlatformModule = {
  key: 'store_settings',
  name: 'Configuración de Tienda, Rubros y Storefront',
  description:
    'Gestiona el perfil del negocio, apariencia general, horarios de atención, caché de resolución de tienda, rubros activos y carga pública/privada del storefront.',
  version: '1.0.0',
  requiresPlan: null,
  defaultEnabled: true,
  permissions: ['store:read', 'store:write'],
  services: {
    getCachedStoreSummary,
    invalidateStoreLookupCache,
    invalidateRubrosCache,
    getActiveRubros,
    fetchFullStoreBySlug,
    fetchPublicStorefrontBySlug,
    fetchFullStoreByOwner,
    updateStoreSettings,
    getStoreProfileSummary,
    updateStoreProfileForAgent,
  },
  tools: [
    {
      name: 'store_settings_get_summary',
      description:
        'Consulta la configuración general y datos principales de perfil de la tienda (nombre, rubro, WhatsApp, dirección, color, tema oscuro y montos mínimos de pedido).',
      parameters: {
        type: 'object',
        properties: {},
      },
      inputSchema: storeSettingsGetSummaryToolArgsSchema,
      requiredPermissions: ['store:read'],
      isMutating: false,
      execute: async (ctx) => {
        const profile = await getStoreProfileSummary(ctx.prisma, ctx.storeId);
        if (!profile) {
          return {
            success: false,
            summary: 'No se encontró la tienda.',
            error: 'STORE_NOT_FOUND',
          };
        }
        return {
          success: true,
          data: profile,
          summary: `Tienda "${profile.businessName}" (@${profile.username}), rubro "${profile.category || 'General'}", estado=${profile.isDisabled ? 'suspendida' : 'activa'}.`,
        };
      },
    },
    {
      name: 'store_settings_update_profile',
      description:
        'Actualiza datos básicos del perfil de la tienda (nombre comercial, descripción, rubro, WhatsApp, dirección, aviso destacado, color primario, modo oscuro o decimales).',
      parameters: {
        type: 'object',
        properties: {
          businessName: { type: 'string', description: 'Nuevo nombre comercial de la tienda.' },
          description: { type: 'string', description: 'Descripción corta del negocio.' },
          category: { type: 'string', description: 'Rubro o categoría principal del negocio.' },
          whatsappNumber: { type: 'string', description: 'Número de WhatsApp de atención.' },
          address: { type: 'string', description: 'Dirección física del local.' },
          highlightMessage: { type: 'string', description: 'Mensaje o aviso destacado en el catálogo.' },
          primaryColor: { type: 'string', description: 'Color primario hexadecimal (#RRGGBB).' },
          isDarkMode: { type: 'boolean', description: 'Activa o desactiva el modo oscuro.' },
          hideDecimals: { type: 'boolean', description: 'Oculta decimales en precios enteros.' },
        },
      },
      inputSchema: storeSettingsUpdateProfileToolArgsSchema,
      requiredPermissions: ['store:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const updated = await updateStoreProfileForAgent(ctx.prisma, ctx.storeId, args);
        if (!updated) {
          return {
            success: false,
            summary: 'No se encontró la tienda.',
            error: 'STORE_NOT_FOUND',
          };
        }
        return {
          success: true,
          data: updated,
          summary: `Perfil actualizado para "${updated.businessName}" (@${updated.username}).`,
          affectedIds: [updated.id],
        };
      },
    },
  ],
  emits: [],
  subscribesTo: {
    'product.price_changed': async (payload) => {
      invalidateStoreLookupCache(payload.storeId);
      invalidateStoreContextCache(payload.storeId);
    },
    'product.stock_changed': async (payload) => {
      invalidateStoreLookupCache(payload.storeId);
      invalidateStoreContextCache(payload.storeId);
    },
    'promotion.activated': async (payload) => {
      invalidateStoreLookupCache(payload.storeId);
      invalidateStoreContextCache(payload.storeId);
    },
    'agent.config_changed': async (payload) => {
      invalidateStoreLookupCache(payload.storeId);
      invalidateStoreContextCache(payload.storeId);
    },
    'order.status_changed': async (payload) => {
      invalidateStoreContextCache(payload.storeId);
    },
  },
};
