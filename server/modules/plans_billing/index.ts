import type { PlatformModule } from '../../core';
import {
  cancelSubscriptionToFreePlan,
  createBalanceTransaction,
  getStoreBalanceAndTransactions,
  getStorePlanAndBalanceForAgent,
  invalidatePlansCache,
  listActivePlans,
  payPlanWithBalance,
  syncStoreProductLimits,
} from './plansBillingService';
import {
  billingGetPlanAndBalanceToolArgsSchema,
  billingSyncProductLimitsToolArgsSchema,
  createBalanceTransactionRequestSchema,
  payPlanWithBalanceRequestSchema,
  storeSlugActionRequestSchema,
} from './plansBillingSchemas';
import {
  createPlansBillingRouter,
  type PlansBillingRouterDeps,
} from './plansBillingRouter';
import {
  cancelActivePlatformMpPreapproval,
  createPlatformMpSubscription,
  createPlatformMpSubscriptionWebhookHandler,
  getAdminPlatformMpConfig,
  getPublicPlatformMpStatus,
  getStoreSubscriptionDetails,
  syncPlatformMpSubscriptionForStore,
  testAdminPlatformMpConnection,
  upsertAdminPlatformMpConfig,
} from './platformMercadoPagoService';

export {
  billingGetPlanAndBalanceToolArgsSchema,
  billingSyncProductLimitsToolArgsSchema,
  cancelActivePlatformMpPreapproval,
  cancelSubscriptionToFreePlan,
  createBalanceTransaction,
  createBalanceTransactionRequestSchema,
  createPlansBillingRouter,
  createPlatformMpSubscription,
  createPlatformMpSubscriptionWebhookHandler,
  getAdminPlatformMpConfig,
  getPublicPlatformMpStatus,
  getStoreBalanceAndTransactions,
  getStorePlanAndBalanceForAgent,
  getStoreSubscriptionDetails,
  invalidatePlansCache,
  listActivePlans,
  payPlanWithBalance,
  payPlanWithBalanceRequestSchema,
  storeSlugActionRequestSchema,
  syncPlatformMpSubscriptionForStore,
  syncStoreProductLimits,
  testAdminPlatformMpConnection,
  upsertAdminPlatformMpConfig,
  type PlansBillingRouterDeps,
};

export const plansBillingModule: PlatformModule = {
  key: 'plans_billing',
  name: 'Planes, Suscripciones y Saldo',
  description:
    'Gestiona el catálogo de planes SaaS, suscripción activa de la tienda, saldo en Soles (PEN), solicitudes de recarga, pagos con saldo vía RPC atómico, cancelación y sincronización de límites de productos.',
  version: '1.0.0',
  requiresPlan: null,
  defaultEnabled: true,
  permissions: ['billing:read', 'billing:write'],
  services: {
    listActivePlans,
    invalidatePlansCache,
    getStoreBalanceAndTransactions,
    createBalanceTransaction,
    payPlanWithBalance,
    cancelSubscriptionToFreePlan,
    syncStoreProductLimits,
    getStorePlanAndBalanceForAgent,
  },
  tools: [
    {
      name: 'billing_get_plan_and_balance',
      description:
        'Consulta el plan actual de la tienda, fecha de vencimiento, límite de productos activos vs usados, saldo disponible en Soles (PEN), últimos movimientos y planes disponibles.',
      parameters: {
        type: 'object',
        properties: {},
      },
      inputSchema: billingGetPlanAndBalanceToolArgsSchema,
      requiredPermissions: ['billing:read'],
      isMutating: false,
      execute: async (ctx) => {
        const data = await getStorePlanAndBalanceForAgent(ctx.prisma, ctx.storeId);
        if (!data) {
          return {
            success: false,
            summary: 'No se encontró la tienda.',
            error: 'STORE_NOT_FOUND',
          };
        }
        const limitTxt =
          data.subscription.productLimit != null
            ? `${data.catalogUsage.activeProducts}/${data.subscription.productLimit}`
            : `${data.catalogUsage.activeProducts}/ilimitados`;
        return {
          success: true,
          data,
          summary: `Plan "${data.subscription.planName}" (${data.subscription.planIsActive ? 'activo' : 'inactivo'}), productos ${limitTxt}, saldo S/ ${Number(data.balancePEN || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`,
        };
      },
    },
    {
      name: 'billing_sync_product_limits',
      description:
        'Ejecuta la sincronización de límites de productos activos según el plan vigente de la tienda (archiva excedentes si el plan bajó o desarchiva si subió).',
      parameters: {
        type: 'object',
        properties: {},
      },
      inputSchema: billingSyncProductLimitsToolArgsSchema,
      requiredPermissions: ['billing:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx) => {
        const result = await syncStoreProductLimits(ctx.prisma, ctx.storeId);
        return {
          success: true,
          data: result,
          summary: 'Límites de catálogo sincronizados con el plan actual de la tienda.',
          affectedIds: [ctx.storeId],
        };
      },
    },
  ],
  emits: [],
  subscribesTo: {},
};
