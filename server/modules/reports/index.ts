import type { PlatformModule } from '../../core';
import {
  getStoreSalesAndVisitsReport,
  getTopSellingProductsReport,
  listStoreVisits,
  recordPublicStoreVisit,
  resolveProtectedVisitsStore,
  resolvePublicVisitStore,
  type ReportPeriod,
} from './reportsService';
import {
  recordPublicVisitRequestSchema,
  reportPeriodValues,
  reportsSalesAndVisitsToolArgsSchema,
  reportsTopSellingToolArgsSchema,
} from './reportsSchemas';
import { createReportsRouter, type ReportsRouterDeps } from './reportsRouter';

export {
  createReportsRouter,
  getStoreSalesAndVisitsReport,
  getTopSellingProductsReport,
  listStoreVisits,
  recordPublicStoreVisit,
  recordPublicVisitRequestSchema,
  reportPeriodValues,
  reportsSalesAndVisitsToolArgsSchema,
  reportsTopSellingToolArgsSchema,
  resolveProtectedVisitsStore,
  resolvePublicVisitStore,
  type ReportPeriod,
  type ReportsRouterDeps,
};

export const reportsModule: PlatformModule = {
  key: 'reports',
  name: 'Reportes, Métricas y Visitas',
  description:
    'Registra visitas únicas al storefront y calcula reportes agregados de ventas, pedidos válidos, ticket promedio, canales, métodos de pago, conversión y productos más vendidos.',
  version: '1.0.0',
  requiresPlan: null,
  defaultEnabled: true,
  permissions: ['reports:read'],
  services: {
    recordPublicStoreVisit,
    listStoreVisits,
    getStoreSalesAndVisitsReport,
    getTopSellingProductsReport,
    resolvePublicVisitStore,
    resolveProtectedVisitsStore,
  },
  tools: [
    {
      name: 'reports_sales_and_visits_summary',
      description:
        'Obtiene el resumen de ventas, pedidos válidos, ticket promedio, visitas, tasa de conversión y desglose por canal y método de pago para hoy, últimos 7 o 30 días, mes actual o histórico.',
      parameters: {
        type: 'object',
        properties: {
          period: {
            type: 'string',
            enum: ['today', '7d', '30d', 'month', 'all'],
            description: 'Periodo del reporte (default: today).',
          },
          days: {
            type: 'integer',
            description: 'Opcional: número exacto de días hacia atrás (1 a 365).',
          },
        },
      },
      inputSchema: reportsSalesAndVisitsToolArgsSchema,
      requiredPermissions: ['reports:read'],
      isMutating: false,
      execute: async (ctx, args) => {
        const data = await getStoreSalesAndVisitsReport(ctx.prisma, ctx.storeId, {
          period: args.period,
          days: args.days,
        });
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
          summary: `Reporte (${data.period}): ${data.ordersCount} pedido(s) válidos por ${data.currency} ${Number(data.totalSales || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}, ticket promedio ${data.currency} ${Number(data.averageTicket || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} y ${data.visitsCount} visita(s).`,
        };
      },
    },
    {
      name: 'reports_top_selling_products',
      description:
        'Obtiene el ranking de productos más vendidos (por unidades e ingresos) en los últimos N días.',
      parameters: {
        type: 'object',
        properties: {
          days: {
            type: 'integer',
            description: 'Ventana de días hacia atrás (1 a 365, default 30).',
          },
          limit: {
            type: 'integer',
            description: 'Máximo de productos en el ranking (1 a 50, default 10).',
          },
        },
      },
      inputSchema: reportsTopSellingToolArgsSchema,
      requiredPermissions: ['reports:read'],
      isMutating: false,
      execute: async (ctx, args) => {
        const data = await getTopSellingProductsReport(ctx.prisma, ctx.storeId, {
          days: args.days,
          limit: args.limit,
        });
        return {
          success: true,
          data,
          summary: `Ranking de los ${data.topProducts.length} producto(s) más vendidos en los últimos ${data.periodDays} días.`,
        };
      },
    },
  ],
  emits: [],
  subscribesTo: {},
};
