import type { PrismaClient } from '@prisma/client';
import { resolveStorePlanSnapshot, type PlatformModule } from '../../core';
import {
  IntegrationProviderRegistry,
  integrationRegistry,
  registerBuiltInIntegrationProviders,
} from './registry';
import {
  connectIntegrationForStore,
  disconnectIntegrationForStore,
  listIntegrationCatalogForStore,
  listStoreModulesWithSettings,
  testIntegrationForStore,
  updateStoreModuleConfigForStore,
} from './integrationsService';
import { createIntegrationsRouter, type IntegrationsRouterDeps } from './integrationsRouter';
import {
  integrationsListCatalogToolArgsSchema,
  integrationsToggleModuleToolArgsSchema,
} from './integrationsSchemas';
import { dispatchStoreWebhookAsync } from './webhookDispatcher';
import type {
  IntegrationAuthType,
  IntegrationCatalogItem,
  IntegrationCategory,
  IntegrationConfigField,
  IntegrationProviderDefinition,
} from './types';

let integrationsPrismaRef: PrismaClient | null = null;

export function setIntegrationsPrismaClient(prisma: PrismaClient): void {
  integrationsPrismaRef = prisma;
}

export {
  IntegrationProviderRegistry,
  connectIntegrationForStore,
  createIntegrationsRouter,
  disconnectIntegrationForStore,
  integrationRegistry,
  listIntegrationCatalogForStore,
  listStoreModulesWithSettings,
  registerBuiltInIntegrationProviders,
  testIntegrationForStore,
  updateStoreModuleConfigForStore,
  type IntegrationAuthType,
  type IntegrationCatalogItem,
  type IntegrationCategory,
  type IntegrationConfigField,
  type IntegrationProviderDefinition,
  type IntegrationsRouterDeps,
};

export const integrationsModule: PlatformModule = {
  key: 'integrations',
  name: 'Centro de Integraciones y Módulos',
  description:
    'Orquesta el catálogo extensible de integraciones externas (WhatsApp, Mercado Pago, Storefront, MCP IA y Webhooks firmados HMAC) y la configuración dinámica de módulos por tienda.',
  version: '1.0.0',
  category: 'automation',
  requiresPlan: null,
  toggleable: false,
  defaultEnabled: true,
  permissions: ['integrations:read', 'integrations:write'],
  services: {
    registerBuiltInIntegrationProviders,
    listIntegrationCatalogForStore,
    connectIntegrationForStore,
    disconnectIntegrationForStore,
    testIntegrationForStore,
    listStoreModulesWithSettings,
    updateStoreModuleConfigForStore,
  },
  tools: [
    {
      name: 'integrations_list_catalog',
      description:
        'Consulta el estado actual de las integraciones conectadas y disponibles para la tienda (WhatsApp, Mercado Pago, Storefront, MCP y Webhooks).',
      parameters: {
        type: 'object',
        properties: {
          onlyConnected: {
            type: 'boolean',
            description: 'Si es true, filtra solo las integraciones actualmente conectadas.',
          },
        },
      },
      inputSchema: integrationsListCatalogToolArgsSchema,
      requiredPermissions: ['integrations:read'],
      isMutating: false,
      execute: async (ctx, args) => {
        const res = await listIntegrationCatalogForStore({
          prisma: ctx.prisma,
          storeId: ctx.storeId,
        });
        const items = args.onlyConnected
          ? res.items.filter((it) => it.connected)
          : res.items;
        const connectedNames = items.filter((i) => i.connected).map((i) => i.name);
        return {
          success: true,
          data: { planKey: res.planKey, items },
          summary: `${items.length} integración(es) consultada(s). Conectadas: ${connectedNames.length > 0 ? connectedNames.join(', ') : 'ninguna'}.`,
        };
      },
    },
    {
      name: 'integrations_toggle_module',
      description:
        'Activa o desactiva un módulo configurable de la tienda mediante banderas dinámicas persistidas.',
      parameters: {
        type: 'object',
        properties: {
          moduleKey: {
            type: 'string',
            description: 'Clave técnica del módulo (p. ej. catalog, crm, mi_web, reports).',
          },
          enabled: {
            type: 'boolean',
            description: 'Nuevo estado deseado para el módulo en la tienda.',
          },
        },
        required: ['moduleKey', 'enabled'],
      },
      inputSchema: integrationsToggleModuleToolArgsSchema,
      requiredPermissions: ['integrations:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const snapshot = await resolveStorePlanSnapshot(ctx.prisma, ctx.storeId);
        const res = await updateStoreModuleConfigForStore({
          prisma: ctx.prisma,
          store: { id: ctx.storeId, username: ctx.storeUsername || snapshot.storeId },
          moduleKey: args.moduleKey,
          rawBody: { enabled: args.enabled },
        });
        if (res.status >= 400 || !res.body.success) {
          return {
            success: false,
            summary: res.body.error || 'No se pudo actualizar el módulo.',
            error: 'MODULE_UPDATE_REJECTED',
          };
        }
        return {
          success: true,
          data: res.body.module,
          summary: `Módulo "${args.moduleKey}" ${args.enabled ? 'activado' : 'desactivado'} correctamente.`,
          affectedIds: [ctx.storeId],
        };
      },
    },
  ],
  emits: [],
  subscribesTo: {
    'order.created': async (payload, meta) => {
      if (meta.isRemote || !integrationsPrismaRef) return;
      dispatchStoreWebhookAsync(integrationsPrismaRef, payload.storeId, 'order.created', {
        orderId: payload.orderId,
        orderNumber: payload.orderNumber,
        amount: payload.amount,
        currency: payload.currency,
        salesChannel: payload.salesChannel,
        orderOrigin: payload.orderOrigin,
        createdAt: payload.createdAt,
      });
    },
    'order.status_changed': async (payload, meta) => {
      if (meta.isRemote || !integrationsPrismaRef) return;
      dispatchStoreWebhookAsync(integrationsPrismaRef, payload.storeId, 'order.status_changed', {
        orderId: payload.orderId,
        orderNumber: payload.orderNumber,
        fromStatus: payload.fromStatus,
        toStatus: payload.toStatus,
        changedAt: payload.changedAt,
      });
    },
    'product.stock_changed': async (payload, meta) => {
      if (meta.isRemote || !integrationsPrismaRef) return;
      dispatchStoreWebhookAsync(integrationsPrismaRef, payload.storeId, 'product.stock_changed', {
        productId: payload.productId,
        oldStock: payload.oldStock,
        newStock: payload.newStock,
        source: payload.source,
        changedAt: payload.changedAt,
      });
    },
  },
};
