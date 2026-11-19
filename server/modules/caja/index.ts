import type { PlatformModule } from '../../core';
import {
  getCajaSalesSummaryForAgent,
  getCajaSettings,
  listCajaCustomers,
  updateCajaSettings,
  upsertCajaCustomer,
} from './cajaService';
import {
  cajaGetSettingsToolArgsSchema,
  cajaSalesSummaryToolArgsSchema,
  cajaUpdateSettingsToolArgsSchema,
  updateCajaSettingsRequestSchema,
  upsertCajaCustomerRequestSchema,
} from './cajaSchemas';
import { createCajaRouter, type CajaRouterDeps } from './cajaRouter';

export {
  cajaGetSettingsToolArgsSchema,
  cajaSalesSummaryToolArgsSchema,
  cajaUpdateSettingsToolArgsSchema,
  createCajaRouter,
  getCajaSalesSummaryForAgent,
  getCajaSettings,
  listCajaCustomers,
  updateCajaSettings,
  updateCajaSettingsRequestSchema,
  upsertCajaCustomer,
  upsertCajaCustomerRequestSchema,
  type CajaRouterDeps,
};

export const cajaModule: PlatformModule = {
  key: 'caja',
  name: 'Caja / Punto de Venta (POS)',
  description:
    'Gestiona la venta presencial en mostrador (Caja POS), sus campos de formulario compartido (nombre, correo, observación), cartera rápida de clientes y cierre/resumen de ventas en caja.',
  version: '1.0.0',
  requiresPlan: null,
  defaultEnabled: true,
  permissions: ['caja:operate', 'orders:write', 'crm:read'],
  services: {
    getCajaSettings,
    updateCajaSettings,
    listCajaCustomers,
    upsertCajaCustomer,
    getCajaSalesSummaryForAgent,
  },
  tools: [
    {
      name: 'caja_get_settings',
      description:
        'Consulta qué campos del cliente solicita actualmente la Caja POS (nombre, correo, observación).',
      parameters: {
        type: 'object',
        properties: {},
      },
      inputSchema: cajaGetSettingsToolArgsSchema,
      requiredPermissions: ['caja:operate'],
      isMutating: false,
      execute: async (ctx) => {
        const settings = await getCajaSettings(ctx.prisma, ctx.storeId);
        if (!settings) {
          return {
            success: false,
            summary: 'No se encontró la tienda.',
            error: 'STORE_NOT_FOUND',
          };
        }
        return {
          success: true,
          data: settings,
          summary: `Campos activos en Caja: nombre=${settings.nombre ? 'sí' : 'no'}, correo=${settings.correo ? 'sí' : 'no'}, observación=${settings.observacion ? 'sí' : 'no'}.`,
        };
      },
    },
    {
      name: 'caja_update_settings',
      description:
        'Activa o desactiva qué campos se piden al cobrar en Caja POS (nombre, correo, observación).',
      parameters: {
        type: 'object',
        properties: {
          nombre: { type: 'boolean', description: 'Solicitar nombre del cliente.' },
          correo: { type: 'boolean', description: 'Solicitar correo electrónico.' },
          observacion: { type: 'boolean', description: 'Solicitar observación/nota.' },
        },
      },
      inputSchema: cajaUpdateSettingsToolArgsSchema,
      requiredPermissions: ['caja:operate'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const updated = await updateCajaSettings(ctx.prisma, ctx.storeId, args);
        return {
          success: true,
          data: updated,
          summary: `Configuración de Caja actualizada: nombre=${updated.nombre ? 'sí' : 'no'}, correo=${updated.correo ? 'sí' : 'no'}, observación=${updated.observacion ? 'sí' : 'no'}.`,
        };
      },
    },
    {
      name: 'caja_sales_summary',
      description:
        'Obtiene el resumen de ventas realizadas en Caja / POS en el día de hoy o últimos N días, desglosado por método de pago.',
      parameters: {
        type: 'object',
        properties: {
          days: {
            type: 'integer',
            description: 'Número de días hacia atrás (1 = solo hoy, máximo 90).',
          },
        },
      },
      inputSchema: cajaSalesSummaryToolArgsSchema,
      requiredPermissions: ['caja:operate'],
      isMutating: false,
      execute: async (ctx, args) => {
        const summary = await getCajaSalesSummaryForAgent(ctx.prisma, ctx.storeId, args.days);
        return {
          success: true,
          data: summary,
          summary: `En Caja POS (${summary.periodDays === 1 ? 'hoy' : `últimos ${summary.periodDays} días`}): ${summary.ordersCount} venta(s) por ${summary.currency} ${summary.totalAmount.toFixed(2)}.`,
        };
      },
    },
  ],
  emits: ['contact.updated'],
  subscribesTo: {},
};
