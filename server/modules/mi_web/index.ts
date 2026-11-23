import type { PlatformModule } from '../../core';
import {
  getMiWebLiveContext,
  getMiWebSummaryForAgent,
  publishMiWebStorefront,
  sanitizeMiWebMediaUrl,
  serializePublicStorefront,
  stripLegacyMiWebConfig,
  stripLegacyStorefrontStyle,
  toggleMiWebCategoryVisibilityForAgent,
  updateMiWebAppearanceForAgent,
  updateMiWebCategories,
} from './miWebService';
import {
  miWebGetStatusToolArgsSchema,
  miWebToggleCategoryVisibilityToolArgsSchema,
  miWebUpdateSettingsToolArgsSchema,
  publishMiWebRequestSchema,
  updateMiWebCategoriesRequestSchema,
} from './miWebSchemas';
import { createMiWebRouter, type MiWebRouterDeps } from './miWebRouter';

export {
  createMiWebRouter,
  getMiWebLiveContext,
  getMiWebSummaryForAgent,
  miWebGetStatusToolArgsSchema,
  miWebToggleCategoryVisibilityToolArgsSchema,
  miWebUpdateSettingsToolArgsSchema,
  publishMiWebRequestSchema,
  publishMiWebStorefront,
  sanitizeMiWebMediaUrl,
  serializePublicStorefront,
  stripLegacyMiWebConfig,
  stripLegacyStorefrontStyle,
  toggleMiWebCategoryVisibilityForAgent,
  updateMiWebAppearanceForAgent,
  updateMiWebCategories,
  updateMiWebCategoriesRequestSchema,
  type MiWebRouterDeps,
};

export const miWebModule: PlatformModule = {
  key: 'mi_web',
  name: 'Mi Web / Storefront',
  description:
    'Administra la tienda web pública, publicación del constructor visual por bloques, apariencia/tema, visibilidad de categorías en web y contexto en vivo del storefront.',
  version: '1.0.0',
  requiresPlan: null,
  featureFlagKey: 'showMiWebModule',
  defaultEnabled: true,
  permissions: ['mi_web:read', 'mi_web:write'],
  services: {
    serializePublicStorefront,
    publishMiWebStorefront,
    updateMiWebCategories,
    getMiWebLiveContext,
    getMiWebSummaryForAgent,
    updateMiWebAppearanceForAgent,
    toggleMiWebCategoryVisibilityForAgent,
  },
  tools: [
    {
      name: 'mi_web_get_status',
      description:
        'Consulta el estado actual de la tienda web pública (tema, mensaje destacado, estado de pausa/publicación, resumen de productos, categorías, promociones, envíos, pagos y horarios).',
      parameters: {
        type: 'object',
        properties: {},
      },
      inputSchema: miWebGetStatusToolArgsSchema,
      requiredPermissions: ['mi_web:read'],
      isMutating: false,
      execute: async (ctx) => {
        const data = await getMiWebSummaryForAgent(ctx.prisma, ctx.storeId);
        if (!data) {
          return {
            success: false,
            summary: 'No se encontró la tienda.',
            error: 'STORE_NOT_FOUND',
          };
        }
        return {
          success: true,
          data,
          summary: `Web "/${data.storefront.slug}": ${data.storefront.isOwnerPaused ? 'pausada (oculta al público)' : data.storefront.isAdminSuspended ? 'suspendida administrativamente' : 'activa'}, ${data.liveContext?.products.total ?? 0} producto(s) visible(s), ${data.liveContext?.promotions.activeCount ?? 0} promoción(es) activa(s).`,
        };
      },
    },
    {
      name: 'mi_web_update_settings',
      description:
        'Actualiza ajustes visuales rápidos de Mi Web (color primario, modo oscuro, ocultar decimales, cintillo/mensaje destacado) o pausa/reactiva temporalmente la tienda web pública.',
      parameters: {
        type: 'object',
        properties: {
          primaryColor: { type: 'string', description: 'Color hexadecimal principal (ej. "#164e43").' },
          isDarkMode: { type: 'boolean', description: 'Activa o desactiva el tema oscuro.' },
          hideDecimals: { type: 'boolean', description: 'Oculta decimales en precios enteros.' },
          highlightMessage: { type: 'string', description: 'Texto del cintillo o aviso destacado.' },
          isDisabled: { type: 'boolean', description: 'true para pausar/ocultar temporalmente la tienda web pública; false para reactivarla.' },
          disabledReason: { type: 'string', description: 'Mensaje opcional para mostrar mientras la tienda web esté pausada.' },
        },
      },
      inputSchema: miWebUpdateSettingsToolArgsSchema,
      requiredPermissions: ['mi_web:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const updated = await updateMiWebAppearanceForAgent(
          {
            prisma: ctx.prisma,
            invalidateStoreLookupCache: () => {},
          },
          {
            storeId: ctx.storeId,
            primaryColor: args.primaryColor,
            isDarkMode: args.isDarkMode,
            hideDecimals: args.hideDecimals,
            highlightMessage: args.highlightMessage,
            isDisabled: args.isDisabled,
            disabledReason: args.disabledReason,
          }
        );
        if (!updated) {
          return {
            success: false,
            summary: 'No se aplicaron cambios en Mi Web (verifica parámetros o existencia de la tienda).',
            error: 'NO_CHANGES_OR_NOT_FOUND',
          };
        }
        return {
          success: true,
          data: updated,
          summary: `Mi Web actualizada (${updated.updatedFields.join(', ')}).`,
          affectedIds: [updated.id],
        };
      },
    },
    {
      name: 'mi_web_toggle_category_visibility',
      description:
        'Muestra u oculta una categoría del catálogo público en Mi Web sin borrar sus productos.',
      parameters: {
        type: 'object',
        properties: {
          categoryIdentifier: { type: 'string', description: 'ID o nombre exacto de la categoría.' },
          isVisible: { type: 'boolean', description: 'true para mostrar en la web, false para ocultar.' },
        },
        required: ['categoryIdentifier', 'isVisible'],
      },
      inputSchema: miWebToggleCategoryVisibilityToolArgsSchema,
      requiredPermissions: ['mi_web:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const updated = await toggleMiWebCategoryVisibilityForAgent(
          {
            prisma: ctx.prisma,
            invalidateStoreLookupCache: () => {},
          },
          {
            storeId: ctx.storeId,
            categoryIdentifier: args.categoryIdentifier,
            isVisible: Boolean(args.isVisible),
          }
        );
        if (!updated) {
          return {
            success: false,
            summary: `No se encontró la categoría "${args.categoryIdentifier}".`,
            error: 'CATEGORY_NOT_FOUND',
          };
        }
        return {
          success: true,
          data: updated,
          summary: `Categoría "${updated.name}" ahora está ${updated.isVisible ? 'visible' : 'oculta'} en Mi Web.`,
          affectedIds: [updated.id],
        };
      },
    },
  ],
  emits: [],
  subscribesTo: {},
};
