import type { PlatformModule } from '../../core';
import {
  adjustCatalogPricesByPercent,
  bulkSyncCatalogProducts,
  createCategory,
  deleteCatalogProduct,
  deleteCategory,
  deletedProductIds,
  listCatalogProducts,
  renameCategory,
  reorderCatalog,
  sanitizeProductImageUrl,
  syncCatalogProduct,
  updateCategory,
  updateProductCatalogAttributes,
  updateProductStatusOrStock,
} from './catalogService';
import {
  catalogListProductsToolArgsSchema,
  catalogSetProductStatusOrStockToolArgsSchema,
  catalogUpdatePricesPercentToolArgsSchema,
} from './catalogSchemas';
import { createCatalogRouter, type CatalogRouterDeps } from './catalogRouter';

export {
  createCatalogRouter,
  deletedProductIds,
  sanitizeProductImageUrl,
  updateProductCatalogAttributes,
  type CatalogRouterDeps,
};

export const catalogModule: PlatformModule = {
  key: 'catalog',
  name: 'Catálogo y Variantes',
  description:
    'Administra productos, categorías, precios, stock, variantes, disponibilidad y códigos SKU/barras de la tienda. Úsalo para consultar el catálogo, ajustar precios masivamente (ej. por categoría y porcentaje) o activar/desactivar productos y actualizar inventario.',
  version: '1.0.0',
  requiresPlan: null,
  defaultEnabled: true,
  permissions: ['catalog:read', 'catalog:write'],
  services: {
    deleteCatalogProduct,
    syncCatalogProduct,
    bulkSyncCatalogProducts,
    reorderCatalog,
    createCategory,
    deleteCategory,
    renameCategory,
    updateCategory,
    listCatalogProducts,
    adjustCatalogPricesByPercent,
    updateProductCatalogAttributes,
    updateProductStatusOrStock,
  },
  tools: [
    {
      name: 'catalog_list_products',
      description:
        'Busca y lista productos del catálogo de la tienda por nombre, categoría, SKU o código de barras.',
      inputSchema: catalogListProductsToolArgsSchema,
      parameters: {
        type: 'object',
        properties: {
          search: {
            type: 'string',
            description: 'Texto a buscar en nombre, SKU o código de barras.',
          },
          categoryName: {
            type: 'string',
            description: 'Filtrar por nombre exacto de categoría (ej. "Bebidas").',
          },
          onlyAvailable: {
            type: 'boolean',
            description: 'Si es true, muestra únicamente productos activos/disponibles.',
          },
          limit: {
            type: 'integer',
            description: 'Máximo de productos a devolver (1 a 100, default 30).',
          },
        },
      },
      requiredPermissions: ['catalog:read'],
      isMutating: false,
      execute: async (ctx, args) => {
        const items = await listCatalogProducts(ctx.prisma, ctx.storeId, {
          search: args.search,
          categoryName: args.categoryName,
          onlyAvailable: args.onlyAvailable,
          limit: args.limit,
        });
        return {
          success: true,
          data: items,
          summary: `Se encontraron ${items.length} producto(s) en el catálogo.`,
        };
      },
    },
    {
      name: 'catalog_update_prices_percent',
      description:
        'Aumenta o reduce porcentualmente el precio de productos (de una categoría o IDs específicos). Soporta modo simulación (dryRun=true).',
      inputSchema: catalogUpdatePricesPercentToolArgsSchema,
      parameters: {
        type: 'object',
        properties: {
          percentDelta: {
            type: 'number',
            description: 'Porcentaje de cambio (ej. 10 para subir 10%, -15 para bajar 15%).',
          },
          categoryName: {
            type: 'string',
            description: 'Nombre de la categoría objetivo (ej. "Bebidas").',
          },
          productIds: {
            type: 'array',
            items: { type: 'string', description: 'ID de producto' },
            description: 'Lista opcional de IDs de productos específicos.',
          },
          dryRun: {
            type: 'boolean',
            description: 'Si es true, previsualiza sin modificar la base de datos.',
          },
        },
        required: ['percentDelta'],
      },
      requiredPermissions: ['catalog:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const res = await adjustCatalogPricesByPercent(
          {
            prisma: ctx.prisma,
            invalidateStoreLookupCache: () => {},
          },
          {
            storeId: ctx.storeId,
            percentDelta: Number(args.percentDelta),
            categoryName: args.categoryName,
            productIds: args.productIds,
            dryRun: Boolean(args.dryRun),
            actorLabel: ctx.actorLabel,
          }
        );
        return {
          success: true,
          data: res,
          summary: res.dryRun
            ? `Vista previa: ${res.updatedCount} producto(s) cambiarían de precio.`
            : `Se actualizaron precios de ${res.updatedCount} producto(s).`,
          affectedIds: res.changes.map((c) => c.id),
        };
      },
    },
    {
      name: 'catalog_set_product_status_or_stock',
      description:
        'Activa/desactiva un producto (`isAvailable`) o actualiza su cantidad de stock (`stockQuantity`).',
      inputSchema: catalogSetProductStatusOrStockToolArgsSchema,
      parameters: {
        type: 'object',
        properties: {
          productId: { type: 'string', description: 'ID del producto (si se conoce).' },
          productName: { type: 'string', description: 'Nombre del producto a buscar.' },
          isAvailable: {
            type: 'boolean',
            description: 'true para activar el producto, false para desactivarlo.',
          },
          stockQuantity: {
            type: 'integer',
            description: 'Nueva cantidad de stock disponible.',
          },
        },
      },
      requiredPermissions: ['catalog:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const res = await updateProductStatusOrStock(
          {
            prisma: ctx.prisma,
            invalidateStoreLookupCache: () => {},
          },
          {
            storeId: ctx.storeId,
            productId: args.productId,
            productName: args.productName,
            isAvailable: args.isAvailable,
            stockQuantity: args.stockQuantity,
            actorLabel: ctx.actorLabel,
          }
        );
        if (!res) {
          return {
            success: false,
            summary: 'No se encontró ningún producto coincidente.',
            error: 'PRODUCT_NOT_FOUND',
          };
        }
        return {
          success: true,
          data: res.product,
          summary: res.changed
            ? `Producto "${res.product.name}" actualizado (disponible=${res.product.isAvailable}, stock=${res.product.stockQuantity ?? 'ilimitado'}).`
            : `El producto "${res.product.name}" no tuvo cambios.`,
          affectedIds: [res.product.id],
        };
      },
    },
  ],
  emits: ['product.price_changed', 'product.stock_changed'],
  subscribesTo: {},
};
