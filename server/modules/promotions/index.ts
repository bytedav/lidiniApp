import type { PlatformModule } from '../../core';
import {
  appendPromotionHistory,
  deletePromotionRecord,
  evaluatePromotionForOrder,
  listStorePromotionsAndHistory,
  listStorePromotionsForAgent,
  mapDbHistoryRow,
  mapDbPromotionRow,
  savePromotionWithHistory,
  togglePromotionActiveStatus,
  undoPromotionHistoryEntry,
  upsertPromotionRecord,
} from './promotionsService';
import {
  promotionsCreateOrUpdateToolArgsSchema,
  promotionsListToolArgsSchema,
  promotionsToggleToolArgsSchema,
} from './promotionsSchemas';
import { createPromotionsRouter, type PromotionsRouterDeps } from './promotionsRouter';

export {
  appendPromotionHistory,
  createPromotionsRouter,
  deletePromotionRecord,
  evaluatePromotionForOrder,
  listStorePromotionsAndHistory,
  listStorePromotionsForAgent,
  mapDbHistoryRow,
  mapDbPromotionRow,
  savePromotionWithHistory,
  togglePromotionActiveStatus,
  undoPromotionHistoryEntry,
  upsertPromotionRecord,
  type PromotionsRouterDeps,
};

export const promotionsModule: PlatformModule = {
  key: 'promotions',
  name: 'Promociones y Descuentos',
  description:
    'Gestiona promociones de la tienda (descuento porcentual/fijo, 2x1, combo, envío gratis, regalo), cupones promocionales, alcances por producto o categoría, vigencia, límites de uso e historial reversible.',
  version: '1.0.0',
  requiresPlan: null,
  defaultEnabled: true,
  permissions: ['promotions:read', 'promotions:write'],
  services: {
    listStorePromotionsAndHistory,
    upsertPromotionRecord,
    appendPromotionHistory,
    evaluatePromotionForOrder,
    savePromotionWithHistory,
    undoPromotionHistoryEntry,
    togglePromotionActiveStatus,
    deletePromotionRecord,
    listStorePromotionsForAgent,
  },
  tools: [
    {
      name: 'promotions_list',
      description:
        'Lista las promociones configuradas en la tienda, con filtro opcional por estado activo o texto/código.',
      inputSchema: promotionsListToolArgsSchema,
      parameters: {
        type: 'object',
        properties: {
          onlyActive: {
            type: 'boolean',
            description: 'Si es true, muestra únicamente promociones activas.',
          },
          search: {
            type: 'string',
            description: 'Texto o código promocional a filtrar.',
          },
        },
      },
      requiredPermissions: ['promotions:read'],
      isMutating: false,
      execute: async (ctx, args) => {
        const items = await listStorePromotionsForAgent(ctx.prisma, ctx.storeId, {
          onlyActive: Boolean(args.onlyActive),
          search: args.search,
        });
        return {
          success: true,
          data: items,
          summary: `Se encontraron ${items.length} promoción(es) en la tienda.`,
        };
      },
    },
    {
      name: 'promotions_create_or_update',
      description:
        'Crea o actualiza una promoción (ej. 2x1, descuento porcentual/fijo, envío gratis, cupón con código, alcance por categoría o todo el catálogo) guardando historial reversible.',
      inputSchema: promotionsCreateOrUpdateToolArgsSchema,
      parameters: {
        type: 'object',
        properties: {
          id: {
            type: 'string',
            description: 'ID de promoción existente si se desea editar; omitir para crear nueva.',
          },
          name: {
            type: 'string',
            description: 'Nombre visible de la promoción (ej. "2x1 en Bebidas").',
          },
          type: {
            type: 'string',
            enum: ['descuento', 'por_cantidad', '2x1', 'pack', 'combo', 'envio_gratis', 'regalo_compra', 'regalo'],
            description: 'Tipo de promoción.',
          },
          discountMode: {
            type: 'string',
            enum: ['porcentaje', 'monto_fijo'],
            description: 'Modo de descuento cuando type="descuento".',
          },
          discountValue: {
            type: 'number',
            description: 'Valor del descuento (ej. 15 para 15% o S/ 15).',
          },
          buyQuantity: {
            type: 'integer',
            description: 'Cantidad que lleva en 2x1 / NxM (ej. 2).',
          },
          payQuantity: {
            type: 'integer',
            description: 'Cantidad que paga en 2x1 / NxM (ej. 1).',
          },
          scope: {
            type: 'string',
            enum: ['todo_catalogo', 'categorias', 'productos'],
            description: 'Alcance de la promoción.',
          },
          categoryNames: {
            type: 'array',
            items: { type: 'string', description: 'Nombre de categoría' },
            description: 'Categorías objetivo cuando scope="categorias".',
          },
          productIds: {
            type: 'array',
            items: { type: 'string', description: 'ID de producto' },
            description: 'Productos objetivo cuando scope="productos".',
          },
          code: {
            type: 'string',
            description: 'Código cupón opcional (se normaliza en mayúsculas).',
          },
          minPurchase: {
            type: 'number',
            description: 'Compra mínima requerida opcional.',
          },
          giftDescription: {
            type: 'string',
            description: 'Descripción del regalo cuando type="regalo".',
          },
          isActive: {
            type: 'boolean',
            description: 'Si la promoción queda activa inmediatamente (default true).',
          },
        },
        required: ['name', 'type'],
      },
      requiredPermissions: ['promotions:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const res = await savePromotionWithHistory(
          {
            prisma: ctx.prisma,
            invalidateStoreLookupCache: () => {},
          },
          {
            storeId: ctx.storeId,
            promotion: {
              id: args.id,
              name: args.name,
              type: args.type,
              discountMode: args.discountMode,
              discountValue: args.discountValue,
              buyQuantity: args.buyQuantity ?? (args.type === '2x1' ? 2 : undefined),
              payQuantity: args.payQuantity ?? (args.type === '2x1' ? 1 : undefined),
              scope: args.scope || (Array.isArray(args.categoryNames) && args.categoryNames.length > 0 ? 'categorias' : 'todo_catalogo'),
              categoryNames: args.categoryNames,
              productIds: args.productIds,
              code: args.code,
              minPurchase: args.minPurchase,
              giftDescription: args.giftDescription,
              isActive: args.isActive !== false,
            },
            historySummary: `${args.id ? 'Actualizada' : 'Creada'}: ${args.name}`,
            actorLabel: ctx.actorLabel,
          }
        );
        return {
          success: true,
          data: res.promotion,
          summary: `Promoción "${res.promotion.name}" (${res.promotion.type}) guardada correctamente.`,
          affectedIds: [res.promotion.id],
        };
      },
    },
    {
      name: 'promotions_toggle_status',
      description: 'Activa o desactiva una promoción existente por ID o por nombre.',
      inputSchema: promotionsToggleToolArgsSchema,
      parameters: {
        type: 'object',
        properties: {
          promoId: { type: 'string', description: 'ID de la promoción.' },
          promoName: { type: 'string', description: 'Nombre de la promoción a buscar.' },
          isActive: {
            type: 'boolean',
            description: 'true para activar, false para pausar/desactivar.',
          },
        },
        required: ['isActive'],
      },
      requiredPermissions: ['promotions:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const res = await togglePromotionActiveStatus(
          {
            prisma: ctx.prisma,
            invalidateStoreLookupCache: () => {},
          },
          {
            storeId: ctx.storeId,
            promoId: args.promoId,
            promoName: args.promoName,
            isActive: Boolean(args.isActive),
            actorLabel: ctx.actorLabel,
          }
        );
        if (!res) {
          return {
            success: false,
            summary: 'No se encontró ninguna promoción coincidente.',
            error: 'PROMOTION_NOT_FOUND',
          };
        }
        return {
          success: true,
          data: res.promotion,
          summary: `Promoción "${res.promotion.name}" ${res.promotion.isActive ? 'activada' : 'desactivada'}.`,
          affectedIds: [res.promotion.id],
        };
      },
    },
  ],
  emits: ['promotion.activated'],
  subscribesTo: {},
};
