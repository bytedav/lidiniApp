import express from 'express';
import type { PrismaClient } from '@prisma/client';
import {
  bulkSyncCatalogProducts,
  createCategory,
  deleteCatalogProduct,
  deletedProductIds,
  renameCategory,
  reorderCatalog,
  syncCatalogProduct,
} from './catalogService';

export interface CatalogRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (
    req: express.Request,
    res: express.Response
  ) => Promise<{
    authenticated: boolean;
    user: { id: string; email?: string; role?: string } | null;
    isAdmin: boolean;
  }>;
  getCachedStoreSummary: (slugOrId: string) => Promise<{
    id: string;
    username: string;
    userId: string;
    isDisabled: boolean;
    disabledReason: string | null;
  } | null>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  invalidateStoreLookupCache: (keyOrId?: string) => void;
  deleteUnreferencedMediaUrls: (candidateUrls: Array<string | null | undefined>) => Promise<number>;
}

export function createCatalogRouter(deps: CatalogRouterDeps): express.Router {
  const router = express.Router();
  const {
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
    deleteUnreferencedMediaUrls,
  } = deps;

  const serviceDeps = {
    prisma,
    invalidateStoreLookupCache,
    deleteUnreferencedMediaUrls,
  };

  // Database API: Product Deletion with Server Role Verification & Cascade Cleanup
  router.post('/api/products/delete', async (req, res) => {
    try {
      const { productId, storeSlug } = req.body;
      if (!productId) {
        return res.status(400).json({ success: false, error: 'Falta productId' });
      }

      const auth = await getVerifiedAuth(req, res);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({
          success: false,
          error: 'No autenticado o sesión expirada',
        });
      }

      const cleanSlug = storeSlug ? String(storeSlug).toLowerCase().trim() : '';
      const [prod, targetStore] = await Promise.all([
        prisma.product.findUnique({
          where: { id: productId },
          select: {
            storeId: true,
            images: true,
            store: { select: { userId: true, isDisabled: true, disabledReason: true } },
          },
        }),
        cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);

      if (!auth.isAdmin && prod?.store) {
        if (!isStoreOwnerOrAdmin(auth, prod.store.userId)) {
          return res.status(403).json({
            success: false,
            error: 'Acceso denegado: No tienes permisos para eliminar productos de esta tienda',
          });
        }
        if (isStoreAdminSuspended(prod.store)) {
          return res.status(403).json({
            success: false,
            error: 'Cuenta suspendida por el administrador.',
          });
        }
      } else if (!auth.isAdmin && !prod && targetStore) {
        if (!isStoreOwnerOrAdmin(auth, targetStore.userId)) {
          return res.status(403).json({
            success: false,
            error: 'Acceso denegado: No tienes permisos para eliminar productos de esta tienda',
          });
        }
        if (isStoreAdminSuspended(targetStore)) {
          return res.status(403).json({
            success: false,
            error: 'Cuenta suspendida por el administrador.',
          });
        }
      }

      const resolvedStoreId = prod?.storeId || targetStore?.id || '';
      const result = await deleteCatalogProduct(serviceDeps, {
        productId,
        resolvedStoreId,
        existingImages: prod?.images,
        cleanSlug,
      });

      return res.json(result);
    } catch (err: any) {
      console.error('Error in /api/products/delete:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al eliminar producto' });
    }
  });

  // Database API: Product Upsert with Server Role Verification (CTE + Bulk Variant SQL)
  router.post('/api/products/sync', async (req, res) => {
    try {
      const { product, storeSlug } = req.body;
      if (!product || !product.id) {
        return res.status(400).json({ success: false, error: 'Falta producto o id' });
      }

      if (deletedProductIds.has(product.id)) {
        return res.json({ success: true, ignored: true, reason: 'deleted' });
      }

      const cleanSlug = (storeSlug || '').toLowerCase().trim();
      const hasDatabase = Boolean(process.env.DATABASE_URL);

      let store: {
        id: string;
        userId: string;
        isDisabled: boolean;
        disabledReason: string | null;
      } | null = null;
      let existingProdOwner: {
        id: string;
        storeId: string;
        sortOrder: number;
        images: string[];
        price: number | null;
        stockQuantity: number | null;
      } | null = null;

      const [combinedRows, auth] = await Promise.all([
        hasDatabase
          ? prisma.$queryRawUnsafe<any[]>(
              `SELECT
                 s.id, s."userId", s."isDisabled", s."disabledReason",
                 p.id AS "existingProdId", p."storeId" AS "existingProdStoreId",
                 p."sortOrder" AS "existingSortOrder", p."images" AS "existingImages",
                 p."price" AS "existingPrice", p."stockQuantity" AS "existingStockQuantity"
               FROM stores s
               LEFT JOIN products p ON p.id = $2
               WHERE s.username = $1 OR s.id = $1
               LIMIT 1`,
              cleanSlug,
              product.id
            )
          : Promise.all([
              prisma.store.findFirst({
                where: { OR: [{ username: cleanSlug }, { id: cleanSlug }] },
                select: { id: true, userId: true, isDisabled: true, disabledReason: true },
              }),
              prisma.product.findUnique({
                where: { id: product.id },
                select: {
                  id: true,
                  storeId: true,
                  sortOrder: true,
                  images: true,
                  price: true,
                  stockQuantity: true,
                },
              }),
            ]).then(([s, p]) =>
              s
                ? [
                    {
                      ...s,
                      existingProdId: p?.id || null,
                      existingProdStoreId: p?.storeId || null,
                      existingSortOrder: p?.sortOrder ?? 0,
                      existingImages: p?.images || [],
                      existingPrice: p?.price !== undefined && p?.price !== null ? Number(p.price) : null,
                      existingStockQuantity: p?.stockQuantity ?? null,
                    },
                  ]
                : []
            ),
        getVerifiedAuth(req, res),
      ]);

      const row = combinedRows?.[0];
      if (row) {
        store = {
          id: row.id,
          userId: row.userId,
          isDisabled: Boolean(row.isDisabled),
          disabledReason: row.disabledReason || null,
        };
        if (row.existingProdId) {
          existingProdOwner = {
            id: row.existingProdId,
            storeId: row.existingProdStoreId,
            sortOrder: Number(row.existingSortOrder) || 0,
            images: Array.isArray(row.existingImages) ? row.existingImages : [],
            price:
              row.existingPrice !== undefined && row.existingPrice !== null
                ? Number(row.existingPrice)
                : null,
            stockQuantity:
              row.existingStockQuantity !== undefined && row.existingStockQuantity !== null
                ? Number(row.existingStockQuantity)
                : null,
          };
        }
      }

      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }

      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({
          success: false,
          error: 'No autenticado o sesión expirada',
        });
      }

      if (!isStoreOwnerOrAdmin(auth, store.userId)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: No tienes permisos para modificar esta tienda',
        });
      }

      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res.status(403).json({
          success: false,
          error: 'Cuenta suspendida por el administrador.',
        });
      }

      if (existingProdOwner && existingProdOwner.storeId !== store.id) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: El producto no pertenece a esta tienda',
        });
      }

      const result = await syncCatalogProduct(serviceDeps, {
        storeId: store.id,
        product,
        existingProdOwner,
        actorLabel: auth.user.email || 'Tienda',
      });

      return res.json(result);
    } catch (err: any) {
      console.error('Error in /api/products/sync:', err);
      const rawMsg = err?.meta?.message || err?.message || 'Error al sincronizar producto';
      const isLimitErr = /l[ií]mite de \d+ productos/i.test(rawMsg);
      return res.status(isLimitErr ? 400 : 500).json({ success: false, error: rawMsg });
    }
  });

  // Database API: Sincronización masiva de productos en 1-2 consultas SQL
  router.post('/api/products/bulk-sync', async (req, res) => {
    try {
      const { products: incomingProducts, storeSlug } = req.body || {};
      const cleanSlug = (storeSlug || '').toLowerCase().trim();
      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);

      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }
      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      if (!isStoreOwnerOrAdmin(auth, store.userId)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: No tienes permisos para modificar esta tienda',
        });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res.status(403).json({
          success: false,
          error: 'Cuenta suspendida por el administrador.',
        });
      }

      const result = await bulkSyncCatalogProducts(serviceDeps, {
        storeId: store.id,
        products: incomingProducts,
        actorLabel: auth.user.email || 'Tienda',
      });

      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in /api/products/bulk-sync:', err);
      const rawMsg =
        err?.meta?.message || err?.message || 'Error al sincronizar productos masivamente';
      const isLimitErr = /l[ií]mite de \d+ productos/i.test(rawMsg);
      return res.status(isLimitErr ? 400 : 500).json({ success: false, error: rawMsg });
    }
  });

  // Database API: Persiste orden de categorías y orden/categoría de productos en 1 sola consulta SQL CTE
  router.post('/api/catalog/reorder', async (req, res) => {
    try {
      const { storeSlug, categories: orderedCategories, products: orderedProducts } =
        req.body || {};
      if (!storeSlug || (!Array.isArray(orderedCategories) && !Array.isArray(orderedProducts))) {
        return res.status(400).json({ success: false, error: 'Faltan datos de ordenamiento' });
      }

      const cleanSlug = String(storeSlug).toLowerCase().trim();
      const [store, auth] = await Promise.all([
        getCachedStoreSummary(cleanSlug),
        getVerifiedAuth(req, res),
      ]);

      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }
      if (!isStoreOwnerOrAdmin(auth, store.userId)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: No tienes permisos para modificar esta tienda',
        });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res.status(403).json({
          success: false,
          error: 'Cuenta suspendida por el administrador.',
        });
      }

      const result = await reorderCatalog(serviceDeps, {
        storeId: store.id,
        orderedCategories,
        orderedProducts,
      });

      return res.json(result);
    } catch (err: any) {
      console.error('Error in /api/catalog/reorder:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al guardar el orden del catálogo' });
    }
  });

  router.post('/api/categories', async (req, res) => {
    try {
      const auth = await getVerifiedAuth(req, res);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }

      const { storeSlug, name } = req.body || {};
      const cleanName = String(name || '').trim();
      const cleanSlug = String(storeSlug || '').toLowerCase().trim();
      if (!cleanName || !cleanSlug) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }

      const store = await getCachedStoreSummary(cleanSlug);
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!isStoreOwnerOrAdmin(auth, store.userId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res
          .status(403)
          .json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const result = await createCategory(prisma, store.id, cleanName);
      return res.json(result);
    } catch (err: any) {
      console.error('Error in POST /api/categories:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al crear categoría' });
    }
  });

  router.post('/api/categories/rename', async (req, res) => {
    try {
      const auth = await getVerifiedAuth(req, res);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }

      const { storeSlug, oldName, newName } = req.body || {};
      const cleanOld = String(oldName || '').trim();
      const cleanNew = String(newName || '').trim();
      const cleanSlug = String(storeSlug || '').toLowerCase().trim();
      if (!cleanOld || !cleanNew || !cleanSlug) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }

      const store = await getCachedStoreSummary(cleanSlug);
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!isStoreOwnerOrAdmin(auth, store.userId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res
          .status(403)
          .json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const result = await renameCategory(prisma, store.id, cleanOld, cleanNew);
      return res.json(result);
    } catch (err: any) {
      console.error('Error in POST /api/categories/rename:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al renombrar categoría' });
    }
  });

  return router;
}
