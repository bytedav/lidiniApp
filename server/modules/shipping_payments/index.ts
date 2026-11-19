import type { PlatformModule } from '../../core';
import {
  ALL_DB_DAYS,
  connectOrDisconnectShalom,
  getShippingAndPaymentsSummaryForAgent,
  normalizeServerSchedules,
  saveStoreBusinessHoursSchedule,
  saveStorePaymentConfig,
  saveStoreShippingZones,
  toggleManualPaymentMethodForAgent,
  toggleShippingZoneStatusForAgent,
  updateMinOrderSettingsForAgent,
} from './shippingPaymentsService';
import {
  paymentsToggleManualMethodToolArgsSchema,
  shalomIntegrationRequestSchema,
  shippingPaymentsSummaryToolArgsSchema,
  shippingToggleZoneToolArgsSchema,
  shippingUpdateMinOrderToolArgsSchema,
} from './shippingPaymentsSchemas';
import {
  createShippingPaymentsRouter,
  type ShippingPaymentsRouterDeps,
} from './shippingPaymentsRouter';

export {
  ALL_DB_DAYS,
  connectOrDisconnectShalom,
  createShippingPaymentsRouter,
  getShippingAndPaymentsSummaryForAgent,
  normalizeServerSchedules,
  paymentsToggleManualMethodToolArgsSchema,
  saveStoreBusinessHoursSchedule,
  saveStorePaymentConfig,
  saveStoreShippingZones,
  shalomIntegrationRequestSchema,
  shippingPaymentsSummaryToolArgsSchema,
  shippingToggleZoneToolArgsSchema,
  shippingUpdateMinOrderToolArgsSchema,
  toggleManualPaymentMethodForAgent,
  toggleShippingZoneStatusForAgent,
  updateMinOrderSettingsForAgent,
  type ShippingPaymentsRouterDeps,
};

export const shippingPaymentsModule: PlatformModule = {
  key: 'shipping_payments',
  name: 'Envíos, Horarios y Métodos de Pago',
  description:
    'Administra horarios de atención semanales, zonas y modalidades de envío (motorizado, Shalom, Olva, recojo en tienda), integración Shalom Pro, pedidos mínimos y métodos de pago manuales/online.',
  version: '1.0.0',
  requiresPlan: null,
  defaultEnabled: true,
  permissions: ['shipping:read', 'shipping:write', 'payments:read', 'payments:write'],
  services: {
    normalizeServerSchedules,
    saveStoreBusinessHoursSchedule,
    saveStoreShippingZones,
    saveStorePaymentConfig,
    connectOrDisconnectShalom,
    getShippingAndPaymentsSummaryForAgent,
    toggleManualPaymentMethodForAgent,
    toggleShippingZoneStatusForAgent,
    updateMinOrderSettingsForAgent,
  },
  tools: [
    {
      name: 'shipping_payments_get_summary',
      description:
        'Consulta las zonas de envío, tarifas, puntos de recojo, horarios de atención, montos mínimos de pedido, métodos de pago activos e integración Shalom Pro de la tienda.',
      parameters: {
        type: 'object',
        properties: {},
      },
      inputSchema: shippingPaymentsSummaryToolArgsSchema,
      requiredPermissions: ['shipping:read', 'payments:read'],
      isMutating: false,
      execute: async (ctx) => {
        const data = await getShippingAndPaymentsSummaryForAgent(ctx.prisma, ctx.storeId);
        if (!data) {
          return {
            success: false,
            summary: 'No se encontró la tienda.',
            error: 'STORE_NOT_FOUND',
          };
        }
        const activeZones = data.shippingZones.filter((z) => z.isActive).length;
        const activePayMethods = data.payments.manualMethods.filter((m) => m.isActive).length;
        return {
          success: true,
          data,
          summary: `${activeZones} zona(s) de envío activas, ${activePayMethods} método(s) de pago manuales activos; Shalom ${data.shalom.isConnected ? 'conectado' : 'no conectado'}.`,
        };
      },
    },
    {
      name: 'shipping_toggle_zone',
      description: 'Activa o desactiva una zona de envío existente por su ID o nombre.',
      parameters: {
        type: 'object',
        properties: {
          zoneIdentifier: { type: 'string', description: 'ID o nombre exacto de la zona.' },
          isActive: { type: 'boolean', description: 'true para activar, false para desactivar.' },
        },
        required: ['zoneIdentifier', 'isActive'],
      },
      inputSchema: shippingToggleZoneToolArgsSchema,
      requiredPermissions: ['shipping:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const updated = await toggleShippingZoneStatusForAgent(
          { prisma: ctx.prisma },
          {
            storeId: ctx.storeId,
            zoneIdentifier: args.zoneIdentifier,
            isActive: Boolean(args.isActive),
          }
        );
        if (!updated) {
          return {
            success: false,
            summary: `No se encontró la zona "${args.zoneIdentifier}".`,
            error: 'ZONE_NOT_FOUND',
          };
        }
        return {
          success: true,
          data: updated,
          summary: `Zona "${updated.name}" ahora está ${updated.isActive ? 'activa' : 'desactivada'}.`,
          affectedIds: [updated.id],
        };
      },
    },
    {
      name: 'payments_toggle_manual_method',
      description:
        'Activa o desactiva un método de pago manual (ej. Yape, Plin, BCP) por ID o nombre.',
      parameters: {
        type: 'object',
        properties: {
          methodIdentifier: { type: 'string', description: 'ID o nombre del método de pago.' },
          isActive: { type: 'boolean', description: 'true para activar, false para desactivar.' },
        },
        required: ['methodIdentifier', 'isActive'],
      },
      inputSchema: paymentsToggleManualMethodToolArgsSchema,
      requiredPermissions: ['payments:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const updated = await toggleManualPaymentMethodForAgent(
          { prisma: ctx.prisma },
          {
            storeId: ctx.storeId,
            methodIdentifier: args.methodIdentifier,
            isActive: Boolean(args.isActive),
          }
        );
        if (!updated) {
          return {
            success: false,
            summary: `No se encontró el método de pago "${args.methodIdentifier}".`,
            error: 'PAYMENT_METHOD_NOT_FOUND',
          };
        }
        return {
          success: true,
          data: updated,
          summary: `Método de pago "${updated.name}" ahora está ${updated.isActive ? 'activo' : 'desactivado'}.`,
          affectedIds: [updated.id],
        };
      },
    },
    {
      name: 'shipping_update_min_order',
      description:
        'Actualiza los montos mínimos de pedido general, para recojo en tienda o para delivery.',
      parameters: {
        type: 'object',
        properties: {
          general: { type: 'number', description: 'Monto mínimo general (0 = sin mínimo).' },
          pickup: { type: 'number', description: 'Monto mínimo específico para recojo en tienda.' },
          delivery: { type: 'number', description: 'Monto mínimo específico para delivery.' },
        },
      },
      inputSchema: shippingUpdateMinOrderToolArgsSchema,
      requiredPermissions: ['shipping:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const updated = await updateMinOrderSettingsForAgent(
          { prisma: ctx.prisma },
          {
            storeId: ctx.storeId,
            general: args.general,
            pickup: args.pickup,
            delivery: args.delivery,
          }
        );
        if (!updated) {
          return {
            success: false,
            summary: 'No se especificaron montos mínimos válidos o la tienda no existe.',
            error: 'NO_CHANGES_OR_NOT_FOUND',
          };
        }
        return {
          success: true,
          data: updated,
          summary: `Montos mínimos actualizados (general: ${updated.minOrderGeneral}, pickup: ${updated.minOrderPickup ?? 'N/A'}, delivery: ${updated.minOrderDelivery ?? 'N/A'}).`,
          affectedIds: [updated.id],
        };
      },
    },
  ],
  emits: [],
  subscribesTo: {},
};
