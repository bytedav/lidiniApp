import express from 'express';
import type { PrismaClient } from '@prisma/client';
import {
  addResponseTiming,
  bumpStoreEtagVersion,
  createDistributedCache,
  getStoreEtagVersion,
  sendWithConditionalEtag,
  trySendNotModifiedByVersion,
} from '../../core';
import {
  findPaginatedCatalogProductsInRepo,
  findProductForDeleteInRepo,
  findProductsForBulkDeleteInRepo,
  findStoreAndExistingProductForSyncInRepo,
} from './catalogRepo';
import {
  bulkDeleteProductsRequestSchema,
  bulkSyncProductsRequestSchema,
  createBrandRequestSchema,
  createCategoryRequestSchema,
  deleteBrandRequestSchema,
  deleteCategoryRequestSchema,
  deleteProductRequestSchema,
  renameCategoryRequestSchema,
  reorderCatalogRequestSchema,
  syncProductRequestSchema,
  updateBrandRequestSchema,
  updateCategoryRequestSchema,
} from './catalogSchemas';
import {
  bulkSyncCatalogProducts,
  createBrand,
  createCategory,
  deleteBrand,
  deleteCatalogProduct,
  deleteCatalogProductsBulk,
  deleteCategory,
  deletedProductIds,
  renameCategory,
  reorderCatalog,
  syncCatalogProduct,
  updateBrand,
  updateCategory,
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
    memberStoreRoles?: Record<string, 'Admin' | 'Usuario'>;
  }>;
  getCachedStoreSummary: (slugOrId: string) => Promise<{
    id: string;
    username: string;
    userId: string;
    isDisabled: boolean;
    disabledReason: string | null;
  } | null>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreManagerOrAdmin?: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  invalidateStoreLookupCache: (keyOrId?: string) => void;
  deleteUnreferencedMediaUrls: (candidateUrls: Array<string | null | undefined>) => Promise<number>;
}

const productsFirstPageCache = createDistributedCache<{
  products: any[];
  categories?: any[];
  brands?: any[];
  nextCursor: string | null;
  hasMore: boolean;
  totalCount?: number;
}>({
  namespace: 'products_first_page',
  max: 300,
  ttlMs: 60_000,
});

export function createCatalogRouter(deps: CatalogRouterDeps): express.Router {
  const router = express.Router();
  const {
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreManagerOrAdmin,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
    deleteUnreferencedMediaUrls,
  } = deps;
  const requireCatalogManager = isStoreManagerOrAdmin || isStoreOwnerOrAdmin;

  const serviceDeps = {
    prisma,
    invalidateStoreLookupCache,
    deleteUnreferencedMediaUrls,
  };

  // Database API: Cursor-paginated catalog listing scoped by tenant
  router.get('/api/products', async (req, res) => {
    try {
      const rawSlug = String(req.query.storeSlug || req.query.storeId || '').trim();
      const cleanSlug = rawSlug.toLowerCase().replace(/[^a-z0-9_-]/g, '');
      if (!cleanSlug) {
        return res.status(400).json({ success: false, error: 'Falta storeSlug' });
      }

      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        getCachedStoreSummary(cleanSlug),
      ]);

      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }
      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      if (!isStoreOwnerOrAdmin(auth, store.userId, store.id)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }

      const rawLimit = Number(req.query.limit || 100);
      const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(500, Math.trunc(rawLimit))) : 100;
      const cursor = req.query.cursor ? String(req.query.cursor).trim() : null;
      const productId = req.query.productId ? String(req.query.productId).trim() : null;
      const search = req.query.search ? String(req.query.search).trim() : null;
      const category = req.query.category ? String(req.query.category).trim() : null;
      const includeArchived = req.query.includeArchived !== 'false';

      const isDefaultFirstPage = !cursor && !productId && !search && !category && includeArchived;
      if (isDefaultFirstPage) {
        const ver = getStoreEtagVersion(`catalog:${store.id}`);
        const etag = `W/"prod-${store.id}-${ver}-${limit}"`;
        if (trySendNotModifiedByVersion(req, res, etag)) {
          return;
        }
        const cacheKey = `${store.id}:${ver}:${limit}`;
        const cached = await productsFirstPageCache.get(cacheKey);
        if (cached) {
          addResponseTiming(res, 'catalog_cache', 0, 'hit');
          return sendWithConditionalEtag(req, res, { success: true, ...cached }, { etag });
        }
        const tDb = performance.now();
        const result = await findPaginatedCatalogProductsInRepo(prisma, store.id, {
          limit,
          cursor,
          search,
          category,
          includeArchived,
        });
        addResponseTiming(res, 'db', performance.now() - tDb, 'miss');
        await productsFirstPageCache.set(cacheKey, result);
        return sendWithConditionalEtag(req, res, { success: true, ...result }, { etag });
      }

      const tDb = performance.now();
      const result = await findPaginatedCatalogProductsInRepo(prisma, store.id, {
        limit: productId ? 1 : limit,
        cursor: productId ? null : cursor,
        productId,
        search: productId ? null : search,
        category: productId ? null : category,
        includeArchived,
      });
      addResponseTiming(res, 'db', performance.now() - tDb);

      return sendWithConditionalEtag(req, res, {
        success: true,
        ...result,
      });
    } catch (err: any) {
      console.error('Error in GET /api/products:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al obtener productos' });
    }
  });

  // Database API: Product Deletion with Server Role Verification & Cascade Cleanup
  router.post('/api/products/delete', async (req, res) => {
    try {
      const parsed = deleteProductRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Falta productId' });
      }
      const { productId, storeSlug } = parsed.data;
      const cleanSlug = storeSlug ? String(storeSlug).toLowerCase().trim() : '';

      const [auth, prod, targetStore] = await Promise.all([
        getVerifiedAuth(req, res),
        findProductForDeleteInRepo(prisma, productId),
        cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({
          success: false,
          error: 'No autenticado o sesión expirada',
        });
      }

      if (!auth.isAdmin) {
        const authStore = prod?.store
          ? { id: prod.storeId, ...prod.store }
          : targetStore;
        if (!authStore) {
          return res.status(404).json({
            success: false,
            error: 'Producto o tienda no encontrado',
          });
        }
        if (!requireCatalogManager(auth, authStore.userId, authStore.id)) {
          return res.status(403).json({
            success: false,
            error: 'Acceso denegado: Solo propietarios o administradores pueden eliminar productos',
          });
        }
        if (isStoreAdminSuspended(authStore)) {
          return res.status(403).json({
            success: false,
            error: 'Cuenta suspendida por el administrador.',
          });
        }
      }

      const resolvedStoreId = prod?.storeId || targetStore?.id || '';
      const optionImageUrls = Array.isArray((prod as any)?.variants)
        ? (prod as any).variants.flatMap((v: any) =>
            Array.isArray(v?.options)
              ? v.options.flatMap((o: any) => {
                  const urls: string[] = [];
                  if (Array.isArray(o?.images)) {
                    for (const u of o.images) {
                      if (typeof u === 'string' && u.trim()) urls.push(u.trim());
                    }
                  }
                  if (typeof o?.imageUrl === 'string' && o.imageUrl.trim()) {
                    urls.push(o.imageUrl.trim());
                  }
                  return urls;
                })
              : []
          )
        : [];
      const skuImageUrls = Array.isArray((prod as any)?.skus)
        ? (prod as any).skus.flatMap((s: any) => {
            const urls: string[] = [];
            if (Array.isArray(s?.images)) {
              for (const u of s.images) {
                if (typeof u === 'string' && u.trim()) urls.push(u.trim());
              }
            }
            if (typeof s?.imageUrl === 'string' && s.imageUrl.trim()) {
              urls.push(s.imageUrl.trim());
            }
            return urls;
          })
        : [];
      const allProductMedia = [
        ...(Array.isArray(prod?.images) ? prod.images : []),
        ...optionImageUrls,
        ...skuImageUrls,
      ];
      const result = await deleteCatalogProduct(serviceDeps, {
        productId,
        resolvedStoreId,
        existingImages: allProductMedia,
        cleanSlug,
      });
      if (resolvedStoreId) bumpStoreEtagVersion(`catalog:${resolvedStoreId}`);

      return res.json(result);
    } catch (err: any) {
      console.error('Error in /api/products/delete:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al eliminar producto' });
    }
  });

  // Database API: Eliminación masiva de productos en 1 sola consulta SQL CTE
  router.post('/api/products/bulk-delete', async (req, res) => {
    try {
      const parsed = bulkDeleteProductsRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan productIds válidos' });
      }
      const uniqueIds = Array.from(new Set(parsed.data.productIds));
      const cleanSlug = parsed.data.storeSlug ? String(parsed.data.storeSlug).toLowerCase().trim() : '';

      const [auth, prods, targetStore] = await Promise.all([
        getVerifiedAuth(req, res),
        findProductsForBulkDeleteInRepo(prisma, uniqueIds),
        cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }

      const storeIds = new Set(prods.map((p) => p.storeId).filter(Boolean));
      const firstStore = prods[0]?.store ? { id: prods[0].storeId, ...prods[0].store } : targetStore;
      const resolvedStoreId = targetStore?.id || prods[0]?.storeId || '';

      if (!auth.isAdmin) {
        if (!firstStore) {
          return res.status(404).json({ success: false, error: 'Producto o tienda no encontrado' });
        }
        if (storeIds.size > 1 || (targetStore && storeIds.size === 1 && !storeIds.has(targetStore.id))) {
          return res.status(403).json({
            success: false,
            error: 'Acceso denegado: uno o más productos no pertenecen a esta tienda',
          });
        }
        if (!requireCatalogManager(auth, firstStore.userId, firstStore.id)) {
          return res.status(403).json({
            success: false,
            error: 'Acceso denegado: Solo propietarios o administradores pueden eliminar productos',
          });
        }
        if (isStoreAdminSuspended(firstStore)) {
          return res.status(403).json({
            success: false,
            error: 'Cuenta suspendida por el administrador.',
          });
        }
      }

      const allProductMedia: string[] = [];
      for (const prod of prods as any[]) {
        if (Array.isArray(prod?.images)) {
          for (const u of prod.images) if (typeof u === 'string' && u.trim()) allProductMedia.push(u.trim());
        }
        if (Array.isArray(prod?.variants)) {
          for (const v of prod.variants) {
            for (const o of v?.options || []) {
              if (Array.isArray(o?.images)) {
                for (const u of o.images) if (typeof u === 'string' && u.trim()) allProductMedia.push(u.trim());
              }
              if (typeof o?.imageUrl === 'string' && o.imageUrl.trim()) allProductMedia.push(o.imageUrl.trim());
            }
          }
        }
        if (Array.isArray(prod?.skus)) {
          for (const s of prod.skus) {
            if (Array.isArray(s?.images)) {
              for (const u of s.images) if (typeof u === 'string' && u.trim()) allProductMedia.push(u.trim());
            }
            if (typeof s?.imageUrl === 'string' && s.imageUrl.trim()) allProductMedia.push(s.imageUrl.trim());
          }
        }
      }

      const result = await deleteCatalogProductsBulk(serviceDeps, {
        productIds: uniqueIds,
        resolvedStoreId,
        existingImages: allProductMedia,
        cleanSlug,
      });
      if (resolvedStoreId) bumpStoreEtagVersion(`catalog:${resolvedStoreId}`);

      return res.json(result);
    } catch (err: any) {
      console.error('Error in /api/products/bulk-delete:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al eliminar productos' });
    }
  });

  // Database API: Product Upsert with Server Role Verification (CTE + Bulk Variant SQL)
  router.post('/api/products/sync', async (req, res) => {
    try {
      const parsed = syncProductRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Falta producto o id' });
      }
      const { product, storeSlug } = parsed.data;

      if (deletedProductIds.has(product.id)) {
        return res.json({ success: true, ignored: true, reason: 'deleted' });
      }

      const cleanSlug = (storeSlug || '').toLowerCase().trim();
      const [{ store, existingProdOwner }, auth] = await Promise.all([
        findStoreAndExistingProductForSyncInRepo(prisma, cleanSlug, product.id),
        getVerifiedAuth(req, res),
      ]);

      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }

      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({
          success: false,
          error: 'No autenticado o sesión expirada',
        });
      }

      if (!requireCatalogManager(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden modificar el catálogo',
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
      bumpStoreEtagVersion(`catalog:${store.id}`);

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
      const parsed = bulkSyncProductsRequestSchema.safeParse(req.body || {});
      const incomingProducts = parsed.success ? parsed.data.products || [] : [];
      const cleanSlug = (parsed.success ? parsed.data.storeSlug || '' : '').toLowerCase().trim();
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
      if (!requireCatalogManager(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden modificar el catálogo',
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
      bumpStoreEtagVersion(`catalog:${store.id}`);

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
      const parsed = reorderCatalogRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan datos de ordenamiento' });
      }
      const { storeSlug, categories: orderedCategories, products: orderedProducts } = parsed.data;

      const cleanSlug = storeSlug.toLowerCase();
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
      if (!requireCatalogManager(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden modificar el catálogo',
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
      bumpStoreEtagVersion(`catalog:${store.id}`);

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
      const parsed = createCategoryRequestSchema.safeParse(req.body || {});
      const cleanSlug = parsed.success ? parsed.data.storeSlug.toLowerCase() : '';

      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      const cleanName = parsed.data.name;

      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!requireCatalogManager(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden crear categorías',
        });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res
          .status(403)
          .json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const result = await createCategory(prisma, store.id, cleanName, {
        parentId: parsed.data.parentId,
        imageUrl: parsed.data.imageUrl,
      });
      bumpStoreEtagVersion(`catalog:${store.id}`);
      invalidateStoreLookupCache(store.id);
      return res.json(result);
    } catch (err: any) {
      console.error('Error in POST /api/categories:', err);
      return res
        .status(400)
        .json({ success: false, error: err?.message || 'Error al crear categoría' });
    }
  });

  router.post('/api/categories/rename', async (req, res) => {
    try {
      const parsed = renameCategoryRequestSchema.safeParse(req.body || {});
      const cleanSlug = parsed.success ? parsed.data.storeSlug.toLowerCase() : '';

      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      const cleanOld = parsed.data.oldName;
      const cleanNew = parsed.data.newName;

      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!requireCatalogManager(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden renombrar categorías',
        });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res
          .status(403)
          .json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const result = await renameCategory(prisma, store.id, cleanOld, cleanNew);
      bumpStoreEtagVersion(`catalog:${store.id}`);
      invalidateStoreLookupCache(store.id);
      return res.json(result);
    } catch (err: any) {
      console.error('Error in POST /api/categories/rename:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al renombrar categoría' });
    }
  });

  router.post('/api/categories/update', async (req, res) => {
    try {
      const parsed = updateCategoryRequestSchema.safeParse(req.body || {});
      const cleanSlug = parsed.success ? parsed.data.storeSlug.toLowerCase() : '';

      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!requireCatalogManager(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden editar categorías',
        });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res
          .status(403)
          .json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const result = await updateCategory(serviceDeps, {
        storeId: store.id,
        categoryId: parsed.data.categoryId,
        oldName: parsed.data.oldName,
        newName: parsed.data.newName,
        imageUrl: parsed.data.imageUrl,
        parentId: parsed.data.parentId,
      });
      bumpStoreEtagVersion(`catalog:${store.id}`);
      return res.json(result);
    } catch (err: any) {
      console.error('Error in POST /api/categories/update:', err);
      return res
        .status(400)
        .json({ success: false, error: err?.message || 'Error al actualizar categoría' });
    }
  });

  router.post('/api/categories/delete', async (req, res) => {
    try {
      const parsed = deleteCategoryRequestSchema.safeParse(req.body || {});
      const cleanSlug = parsed.success ? parsed.data.storeSlug.toLowerCase() : '';

      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!requireCatalogManager(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden eliminar categorías',
        });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res
          .status(403)
          .json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const result = await deleteCategory(serviceDeps, {
        storeId: store.id,
        categoryId: parsed.data.categoryId,
        name: parsed.data.name,
      });
      bumpStoreEtagVersion(`catalog:${store.id}`);
      return res.json(result);
    } catch (err: any) {
      console.error('Error in POST /api/categories/delete:', err);
      return res
        .status(400)
        .json({ success: false, error: err?.message || 'Error al eliminar categoría' });
    }
  });

  router.post('/api/brands', async (req, res) => {
    try {
      const parsed = createBrandRequestSchema.safeParse(req.body || {});
      const cleanSlug = parsed.success ? parsed.data.storeSlug.toLowerCase() : '';

      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }

      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!requireCatalogManager(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden crear marcas',
        });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res
          .status(403)
          .json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const result = await createBrand(prisma, store.id, parsed.data.name, {
        imageUrl: parsed.data.imageUrl,
      });
      bumpStoreEtagVersion(`catalog:${store.id}`);
      invalidateStoreLookupCache(store.id);
      return res.json(result);
    } catch (err: any) {
      console.error('Error in POST /api/brands:', err);
      return res
        .status(400)
        .json({ success: false, error: err?.message || 'Error al crear marca' });
    }
  });

  router.post('/api/brands/update', async (req, res) => {
    try {
      const parsed = updateBrandRequestSchema.safeParse(req.body || {});
      const cleanSlug = parsed.success ? parsed.data.storeSlug.toLowerCase() : '';

      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!requireCatalogManager(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden editar marcas',
        });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res
          .status(403)
          .json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const result = await updateBrand(serviceDeps, {
        storeId: store.id,
        brandId: parsed.data.brandId,
        oldName: parsed.data.oldName,
        newName: parsed.data.newName,
        imageUrl: parsed.data.imageUrl,
      });
      bumpStoreEtagVersion(`catalog:${store.id}`);
      return res.json(result);
    } catch (err: any) {
      console.error('Error in POST /api/brands/update:', err);
      return res
        .status(400)
        .json({ success: false, error: err?.message || 'Error al actualizar marca' });
    }
  });

  router.post('/api/brands/delete', async (req, res) => {
    try {
      const parsed = deleteBrandRequestSchema.safeParse(req.body || {});
      const cleanSlug = parsed.success ? parsed.data.storeSlug.toLowerCase() : '';

      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!requireCatalogManager(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden eliminar marcas',
        });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res
          .status(403)
          .json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const result = await deleteBrand(serviceDeps, {
        storeId: store.id,
        brandId: parsed.data.brandId,
        name: parsed.data.name,
      });
      bumpStoreEtagVersion(`catalog:${store.id}`);
      return res.json(result);
    } catch (err: any) {
      console.error('Error in POST /api/brands/delete:', err);
      return res
        .status(400)
        .json({ success: false, error: err?.message || 'Error al eliminar marca' });
    }
  });

  return router;
}
