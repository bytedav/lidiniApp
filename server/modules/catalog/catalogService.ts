import type { PrismaClient } from '@prisma/client';
import { domainEventBus } from '../../core';

export const deletedProductIds = new Set<string>(['prod-1794134429787']);

export interface CatalogServiceDeps {
  prisma: PrismaClient;
  invalidateStoreLookupCache: (keyOrId?: string) => void;
  deleteUnreferencedMediaUrls: (candidateUrls: Array<string | null | undefined>) => Promise<number>;
}

export const sanitizeProductImageUrl = (url: any): string | null => {
  if (!url || typeof url !== 'string') return null;
  const clean = url.trim();
  if (clean.startsWith('blob:') || clean.startsWith('data:') || !clean) return null;
  return clean;
};

function hasDatabaseUrl(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

/**
 * Elimina un producto, desvincula referencias históricas en order_items,
 * limpia imágenes R2 huérfanas, sincroniza límites del plan y limpia categorías vacías.
 */
export async function deleteCatalogProduct(
  deps: CatalogServiceDeps,
  params: {
    productId: string;
    resolvedStoreId: string;
    existingImages?: string[];
    cleanSlug?: string;
  }
) {
  const { prisma, invalidateStoreLookupCache, deleteUnreferencedMediaUrls } = deps;
  const { productId, resolvedStoreId, existingImages, cleanSlug } = params;

  deletedProductIds.add(productId);

  // 1. Desvincular de order_items antes de borrar producto (ON DELETE CASCADE en BD elimina variantes y opciones)
  await prisma.orderItem
    .updateMany({
      where: { productId },
      data: { productId: null },
    })
    .catch(() => {});

  await prisma.product
    .delete({
      where: { id: productId },
    })
    .catch((e: any) => {
      console.warn(
        `[API] El producto ${productId} no se encontró en DB o ya fue eliminado:`,
        e?.message
      );
      return null;
    });

  if (Array.isArray(existingImages) && existingImages.length > 0) {
    await deleteUnreferencedMediaUrls(existingImages).catch(() => {});
  }

  // 2. Sincronizar límites de producto y limpiar categorías vacías en 1 sola consulta SQL CTE
  if (resolvedStoreId && hasDatabaseUrl()) {
    await prisma
      .$executeRawUnsafe(
        `WITH lim AS (
           SELECT public.sync_store_product_limits($1::text) AS ok
         )
         DELETE FROM "categories" c
         USING lim
         WHERE c."storeId" = $1
           AND NOT EXISTS (
             SELECT 1 FROM "products" p
             WHERE p."storeId" = $1
               AND p."categoryId" = c.id
           )`,
        resolvedStoreId
      )
      .catch(() => {});
  }

  if (resolvedStoreId || cleanSlug) {
    invalidateStoreLookupCache(resolvedStoreId || cleanSlug);
  }

  return { success: true, deleted: true, productId };
}

/**
 * Sincroniza (upsert) un producto individual con sus variantes, opciones, límites e imágenes.
 */
export async function syncCatalogProduct(
  deps: CatalogServiceDeps,
  params: {
    storeId: string;
    product: any;
    existingProdOwner: {
      id: string;
      storeId: string;
      sortOrder: number;
      images: string[];
      price?: number | null;
      stockQuantity?: number | null;
      manageStock?: boolean | null;
    } | null;
    actorLabel?: string;
  }
) {
  const { prisma, invalidateStoreLookupCache, deleteUnreferencedMediaUrls } = deps;
  const { storeId, product, existingProdOwner, actorLabel = 'Tienda' } = params;
  const hasDatabase = hasDatabaseUrl();

  const categoryName = (product.category || 'General').trim() || 'General';
  const catSeedId = `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const hasStk = product.hasStock ?? false;
  const tracksStock = product.manageStock !== undefined ? Boolean(product.manageStock) : hasStk;
  const isPromo = product.productType === 'Promocional:';

  const cleanImgUrl = sanitizeProductImageUrl(product.imageUrl);
  const rawImgs = Array.isArray(product.images) ? product.images : [];
  const cleanImgs = rawImgs
    .map(sanitizeProductImageUrl)
    .filter((u: string | null): u is string => Boolean(u));

  const finalImgUrl = cleanImgUrl || (cleanImgs.length > 0 ? cleanImgs[0] : null);
  const finalImgs = cleanImgs.length > 0 ? cleanImgs : finalImgUrl ? [finalImgUrl] : [];

  const hasVariantsInput = Array.isArray(product.variants) && product.variants.length > 0;
  const incomingVarIds = hasVariantsInput
    ? product.variants
        .map((v: any) => v?.id)
        .filter((id: any): id is string => typeof id === 'string' && id.length > 0)
    : [];
  const incomingOptIds = hasVariantsInput
    ? product.variants.flatMap((v: any) =>
        Array.isArray(v?.options)
          ? v.options
              .map((o: any) => o?.id)
              .filter((id: any): id is string => typeof id === 'string' && id.length > 0)
          : []
      )
    : [];

  const hasExplicitSortOrder =
    typeof product.sortOrder === 'number' && Number.isFinite(product.sortOrder);
  const explicitSortOrder = hasExplicitSortOrder ? Math.trunc(product.sortOrder) : null;
  const numericPrice = Number(product.price) || 0;
  const nextStockQty = tracksStock ? (product.stockQuantity ?? null) : null;

  const saveProductPromise = hasDatabase
    ? (async () => {
        const rows = await prisma.$queryRawUnsafe<any[]>(
          `WITH cat AS (
             INSERT INTO "categories" ("id", "storeId", "name", "sortOrder")
             VALUES ($1, $2, $3, 0)
             ON CONFLICT ("storeId", "name") DO UPDATE SET "name" = EXCLUDED."name"
             RETURNING "id"
           ),
           next_sort AS (
             SELECT COALESCE($22::int4, COALESCE(MAX("sortOrder"), -1) + 1) AS val
             FROM "products"
             WHERE "storeId" = $2
           )
           INSERT INTO "products" (
             "id", "storeId", "categoryId", "name", "price", "description", "images", "productType",
             "isAvailable", "hasStock", "stockQuantity", "manageStock", "previousPrice", "isFeatured",
             "badges", "isArchived", "weight", "depth", "height", "width", "sku", "barcode", "sortOrder", "updatedAt"
           )
           SELECT
             $4, $2, cat.id, $5, $6::numeric(10,2), $7, $8::text[], $9,
             $10, $11, $12::int4, $13, $14::numeric(10,2), $15,
             $16::text[], $17, $18, $19, $20, $21, $23, $24, next_sort.val, NOW()
           FROM cat, next_sort
           ON CONFLICT ("id") DO UPDATE SET
             "categoryId" = EXCLUDED."categoryId",
             "name" = EXCLUDED."name",
             "price" = EXCLUDED."price",
             "description" = EXCLUDED."description",
             "images" = EXCLUDED."images",
             "productType" = EXCLUDED."productType",
             "isAvailable" = EXCLUDED."isAvailable",
             "hasStock" = EXCLUDED."hasStock",
             "stockQuantity" = EXCLUDED."stockQuantity",
             "manageStock" = EXCLUDED."manageStock",
             "previousPrice" = EXCLUDED."previousPrice",
             "isFeatured" = EXCLUDED."isFeatured",
             "badges" = EXCLUDED."badges",
             "isArchived" = EXCLUDED."isArchived",
             "weight" = EXCLUDED."weight",
             "depth" = EXCLUDED."depth",
             "height" = EXCLUDED."height",
             "width" = EXCLUDED."width",
             "sku" = EXCLUDED."sku",
             "barcode" = EXCLUDED."barcode",
             "sortOrder" = COALESCE($22::int4, "products"."sortOrder"),
             "updatedAt" = NOW()
           RETURNING *`,
          catSeedId,
          storeId,
          categoryName,
          product.id,
          product.name,
          numericPrice,
          product.description || '',
          finalImgs,
          product.productType || 'Disponible:',
          product.isAvailable ?? true,
          hasStk,
          nextStockQty,
          tracksStock ? (product.manageStock ?? false) : false,
          isPromo &&
            product.previousPrice !== undefined &&
            product.previousPrice !== null &&
            Number.isFinite(Number(product.previousPrice))
            ? Number(product.previousPrice)
            : null,
          Boolean(product.isFeatured),
          product.badges || [],
          product.isArchived ?? false,
          product.weight || null,
          product.depth || null,
          product.height || null,
          product.width || null,
          explicitSortOrder,
          product.sku ? String(product.sku).trim() : null,
          product.barcode ? String(product.barcode).trim() : null
        );
        return rows?.[0] || { id: product.id, storeId, name: product.name };
      })()
    : prisma.product.upsert({
        where: { id: product.id },
        update: { name: product.name, price: product.price },
        create: { id: product.id, storeId, name: product.name, price: product.price },
      });

  const [saved, existingVariants, foreignVariants, foreignOptions] = await Promise.all([
    saveProductPromise,
    hasVariantsInput
      ? prisma.productVariant.findMany({
          where: { productId: product.id },
          select: {
            id: true,
            title: true,
            options: { select: { id: true, name: true } },
          },
        })
      : Promise.resolve([]),
    incomingVarIds.length > 0
      ? prisma.productVariant.findMany({
          where: { id: { in: incomingVarIds }, productId: { not: product.id } },
          select: { id: true },
        })
      : Promise.resolve([]),
    incomingOptIds.length > 0
      ? prisma.productVariantOption.findMany({
          where: { id: { in: incomingOptIds }, variant: { productId: { not: product.id } } },
          select: { id: true },
        })
      : Promise.resolve([]),
  ]);

  const postSaveOps: Promise<any>[] = [
    prisma
      .$executeRawUnsafe(`SELECT public.sync_store_product_limits($1::text)`, storeId)
      .catch(() => {}),
    prisma
      .$executeRawUnsafe(
        `DELETE FROM "categories" c
         WHERE c."storeId" = $1
           AND NOT EXISTS (
             SELECT 1 FROM "products" p
             WHERE p."storeId" = $1
               AND p."categoryId" = c.id
           )`,
        storeId
      )
      .catch(() => {}),
  ];

  if (hasVariantsInput && hasDatabase) {
    const nowTs = Date.now();
    const rand = Math.random().toString(36).slice(2, 6);
    const variantById = new Map(existingVariants.map((ev) => [ev.id, ev]));
    const variantByTitle = new Map(existingVariants.map((ev) => [ev.title, ev]));
    const foreignVarIdSet = new Set(foreignVariants.map((fv) => fv.id));
    const foreignOptIdSet = new Set(foreignOptions.map((fo) => fo.id));

    const seenVarTitles = new Set<string>();
    const vIds: string[] = [];
    const vTitles: string[] = [];
    const vReq: boolean[] = [];
    const vSelType: string[] = [];
    const vMinSel: Array<number | null> = [];
    const vMaxSel: Array<number | null> = [];
    const vSort: number[] = [];

    const oIds: string[] = [];
    const oVarIds: string[] = [];
    const oNames: string[] = [];
    const oPrices: number[] = [];
    const oHasStk: boolean[] = [];
    const oStkQty: Array<number | null> = [];
    const oVis: boolean[] = [];
    const oSort: number[] = [];
    const oSkus: Array<string | null> = [];
    const oBarcodes: Array<string | null> = [];

    product.variants.forEach((v: any, vIdx: number) => {
      const baseTitle = String(v?.title || '').trim() || `Variante ${vIdx + 1}`;
      let safeTitle = baseTitle;
      let suffix = 2;
      while (seenVarTitles.has(safeTitle.toLowerCase())) {
        safeTitle = `${baseTitle} (${suffix++})`;
      }
      seenVarTitles.add(safeTitle.toLowerCase());

      const rawVId = v.id && !foreignVarIdSet.has(v.id) ? v.id : `var_${nowTs}_${rand}_${vIdx}`;
      const existingVar = variantById.get(rawVId) || variantByTitle.get(safeTitle);
      const resolvedVId = existingVar?.id || rawVId;

      vIds.push(resolvedVId);
      vTitles.push(safeTitle);
      vReq.push(v.isRequired ?? false);
      vSelType.push(v.selectionType || 'una');
      vMinSel.push(v.minSelections ?? null);
      vMaxSel.push(v.maxSelections ?? null);
      vSort.push(vIdx);

      if (Array.isArray(v.options) && v.options.length > 0) {
        const existingOptions = existingVar?.options || [];
        const optById = new Map(existingOptions.map((eo) => [eo.id, eo.id]));
        const optByName = new Map(existingOptions.map((eo) => [eo.name, eo.id]));
        const seenOptNames = new Set<string>();

        v.options.forEach((opt: any, oIdx: number) => {
          const baseOptName = String(opt?.name || '').trim() || `Opción ${oIdx + 1}`;
          let safeOptName = baseOptName;
          let optSuffix = 2;
          while (seenOptNames.has(safeOptName.toLowerCase())) {
            safeOptName = `${baseOptName} (${optSuffix++})`;
          }
          seenOptNames.add(safeOptName.toLowerCase());

          const rawOptId =
            opt.id && !foreignOptIdSet.has(opt.id)
              ? opt.id
              : `opt_${nowTs}_${rand}_${vIdx}_${oIdx}`;
          const resolvedOptId = optById.get(rawOptId) || optByName.get(safeOptName) || rawOptId;
          const optHasStk = opt.hasStock ?? false;

          oIds.push(resolvedOptId);
          oVarIds.push(resolvedVId);
          oNames.push(safeOptName);
          oPrices.push(Number(opt.price) || 0);
          oHasStk.push(optHasStk);
          oStkQty.push(optHasStk ? (opt.stockQuantity ?? null) : null);
          oVis.push(opt.visible ?? true);
          oSort.push(oIdx);
          oSkus.push(opt.sku ? String(opt.sku).trim() : null);
          oBarcodes.push(opt.barcode ? String(opt.barcode).trim() : null);
        });
      }
    });

    if (vIds.length > 0) {
      postSaveOps.push(
        prisma.$executeRawUnsafe(
          `WITH v_up AS (
             INSERT INTO "product_variants" (
               "id", "productId", "title", "isRequired", "selectionType", "minSelections", "maxSelections", "sortOrder"
             )
             SELECT
               v.id, $1, v.title, v.is_req, v.sel_type::"VariantSelectionType", v.min_sel, v.max_sel, v.sort_ord
             FROM unnest(
               $2::text[], $3::text[], $4::boolean[], $5::text[], $6::int4[], $7::int4[], $8::int4[]
             ) AS v(id, title, is_req, sel_type, min_sel, max_sel, sort_ord)
             ON CONFLICT ("id") DO UPDATE SET
               "title" = EXCLUDED."title",
               "isRequired" = EXCLUDED."isRequired",
               "selectionType" = EXCLUDED."selectionType",
               "minSelections" = EXCLUDED."minSelections",
               "maxSelections" = EXCLUDED."maxSelections",
               "sortOrder" = EXCLUDED."sortOrder"
             RETURNING "id"
           )
           INSERT INTO "product_variant_options" (
             "id", "variantId", "name", "price", "hasStock", "stockQuantity", "visible", "sortOrder", "sku", "barcode"
           )
           SELECT
             o.id, v_up.id, o.name, o.price::numeric(10,2), o.has_stk, o.stk_qty, o.vis, o.sort_ord, o.sku, o.barcode
           FROM unnest(
             $9::text[], $10::text[], $11::text[], $12::numeric[], $13::boolean[], $14::int4[], $15::boolean[], $16::int4[], $17::text[], $18::text[]
           ) AS o(id, var_id, name, price, has_stk, stk_qty, vis, sort_ord, sku, barcode)
           JOIN v_up ON v_up.id = o.var_id
           ON CONFLICT ("id") DO UPDATE SET
             "name" = EXCLUDED."name",
             "price" = EXCLUDED."price",
             "hasStock" = EXCLUDED."hasStock",
             "stockQuantity" = EXCLUDED."stockQuantity",
             "visible" = EXCLUDED."visible",
             "sortOrder" = EXCLUDED."sortOrder",
             "sku" = EXCLUDED."sku",
             "barcode" = EXCLUDED."barcode"`,
          product.id,
          vIds,
          vTitles,
          vReq,
          vSelType,
          vMinSel,
          vMaxSel,
          vSort,
          oIds,
          oVarIds,
          oNames,
          oPrices,
          oHasStk,
          oStkQty,
          oVis,
          oSort,
          oSkus,
          oBarcodes
        )
      );
    }
  }

  await Promise.all(postSaveOps);

  if (existingProdOwner?.images?.length) {
    const keptImageSet = new Set(finalImgs.map((u: string) => u.trim()));
    const removedImages = existingProdOwner.images.filter(
      (u) => typeof u === 'string' && u.trim() && !keptImageSet.has(u.trim())
    );
    if (removedImages.length > 0) {
      await deleteUnreferencedMediaUrls(removedImages).catch(() => {});
    }
  }

  invalidateStoreLookupCache(storeId);

  // Emitir eventos de dominio si cambió precio o stock respecto al estado previo
  const nowIso = new Date().toISOString();
  if (
    existingProdOwner &&
    existingProdOwner.price !== undefined &&
    existingProdOwner.price !== null &&
    Number(existingProdOwner.price) !== numericPrice
  ) {
    void domainEventBus.emit(
      'product.price_changed',
      {
        storeId,
        productId: product.id,
        productName: String(product.name || ''),
        oldPrice: Number(existingProdOwner.price),
        newPrice: numericPrice,
        actor: actorLabel,
        changedAt: nowIso,
      },
      'catalog'
    );
  }

  if (
    existingProdOwner &&
    existingProdOwner.stockQuantity !== undefined &&
    existingProdOwner.stockQuantity !== nextStockQty
  ) {
    const oldStk = existingProdOwner.stockQuantity ?? null;
    const newStk = nextStockQty ?? null;
    void domainEventBus.emit(
      'product.stock_changed',
      {
        storeId,
        productId: product.id,
        productName: String(product.name || ''),
        oldStock: oldStk,
        newStock: newStk,
        delta: oldStk !== null && newStk !== null ? newStk - oldStk : null,
        source: 'manual',
        actor: actorLabel,
        changedAt: nowIso,
      },
      'catalog'
    );
  }

  return { success: true, product: { ...saved, categoryName } };
}

/**
 * Sincronización masiva de productos (edición masiva, stock, importación CSV/Excel, etc.).
 */
export async function bulkSyncCatalogProducts(
  deps: CatalogServiceDeps,
  params: {
    storeId: string;
    products: any[];
    actorLabel?: string;
  }
) {
  const { prisma, invalidateStoreLookupCache, deleteUnreferencedMediaUrls } = deps;
  const { storeId, products: incomingProducts, actorLabel = 'Tienda' } = params;

  if (!Array.isArray(incomingProducts) || incomingProducts.length === 0) {
    return { status: 200, body: { success: true, count: 0 } };
  }

  const filtered = incomingProducts.filter(
    (p: any) => p && p.id && !deletedProductIds.has(p.id)
  );
  if (filtered.length === 0) {
    return { status: 200, body: { success: true, count: 0 } };
  }

  const prodIds = filtered.map((p: any) => String(p.id));
  const existingProds = await prisma.product.findMany({
    where: { id: { in: prodIds } },
    select: { id: true, storeId: true, images: true, price: true, stockQuantity: true, name: true },
  });
  const foreign = existingProds.find((ep) => ep.storeId !== storeId);
  if (foreign) {
    return {
      status: 403,
      body: {
        success: false,
        error: 'Acceso denegado: uno o más productos no pertenecen a esta tienda',
      },
    };
  }

  const existingById = new Map(existingProds.map((ep) => [ep.id, ep]));
  const existingIdSet = new Set(existingProds.map((ep) => ep.id));
  const existingImagesById = new Map(
    existingProds.map((ep) => [ep.id, Array.isArray(ep.images) ? ep.images : []])
  );

  const uniqueCatNames = Array.from(
    new Set(filtered.map((p: any) => String(p.category || 'General').trim() || 'General'))
  );

  if (hasDatabaseUrl()) {
    const catSeedIds = uniqueCatNames.map(
      (_, idx) => `cat_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`
    );
    const catRows = await prisma.$queryRawUnsafe<Array<{ id: string; name: string }>>(
      `INSERT INTO "categories" ("id", "storeId", "name", "sortOrder")
       SELECT v.id, $1, v.name, 0
       FROM unnest($2::text[], $3::text[]) AS v(id, name)
       ON CONFLICT ("storeId", "name") DO UPDATE SET "name" = EXCLUDED."name"
       RETURNING "id", "name"`,
      storeId,
      catSeedIds,
      uniqueCatNames
    );
    const catIdByName = new Map(catRows.map((c) => [c.name, c.id]));

    const toUpdate = filtered.filter((p: any) => existingIdSet.has(String(p.id)));
    const toInsert = filtered.filter((p: any) => !existingIdSet.has(String(p.id)));

    const buildArrays = (list: any[]) => {
      const ids: string[] = [];
      const catIds: Array<string | null> = [];
      const names: string[] = [];
      const prices: number[] = [];
      const descs: string[] = [];
      const imgsJson: string[] = [];
      const pTypes: string[] = [];
      const avails: boolean[] = [];
      const hasStks: boolean[] = [];
      const stkQtys: Array<number | null> = [];
      const mgrStks: boolean[] = [];
      const prevPrices: Array<number | null> = [];
      const featFlags: boolean[] = [];
      const badgesJson: string[] = [];
      const archFlags: boolean[] = [];
      const weights: Array<string | null> = [];
      const depths: Array<string | null> = [];
      const heights: Array<string | null> = [];
      const widths: Array<string | null> = [];
      const skus: Array<string | null> = [];
      const barcodes: Array<string | null> = [];
      const sorts: Array<number | null> = [];

      for (const p of list) {
        const catName = String(p.category || 'General').trim() || 'General';
        const hasStk = p.hasStock ?? false;
        const tracksStock = p.manageStock !== undefined ? Boolean(p.manageStock) : hasStk;
        const isPromo = p.productType === 'Promocional:';
        const cleanImgUrl = sanitizeProductImageUrl(p.imageUrl);
        const rawImgs = Array.isArray(p.images) ? p.images : [];
        const cleanImgs = rawImgs
          .map(sanitizeProductImageUrl)
          .filter((u: string | null): u is string => Boolean(u));
        const finalImgUrl = cleanImgUrl || (cleanImgs.length > 0 ? cleanImgs[0] : null);
        const finalImgs = cleanImgs.length > 0 ? cleanImgs : finalImgUrl ? [finalImgUrl] : [];

        ids.push(String(p.id));
        catIds.push(catIdByName.get(catName) || null);
        names.push(String(p.name || 'Producto'));
        prices.push(Number(p.price) || 0);
        descs.push(p.description || '');
        imgsJson.push(JSON.stringify(finalImgs));
        pTypes.push(p.productType || 'Disponible:');
        avails.push(p.isAvailable ?? true);
        hasStks.push(hasStk);
        stkQtys.push(tracksStock ? (p.stockQuantity ?? null) : null);
        mgrStks.push(tracksStock ? (p.manageStock ?? false) : false);
        prevPrices.push(
          isPromo &&
            p.previousPrice !== undefined &&
            p.previousPrice !== null &&
            Number.isFinite(Number(p.previousPrice))
            ? Number(p.previousPrice)
            : null
        );
        featFlags.push(Boolean(p.isFeatured));
        badgesJson.push(JSON.stringify(Array.isArray(p.badges) ? p.badges : []));
        archFlags.push(p.isArchived ?? false);
        weights.push(p.weight || null);
        depths.push(p.depth || null);
        heights.push(p.height || null);
        widths.push(p.width || null);
        skus.push(typeof p.sku === 'string' && p.sku.trim() ? p.sku.trim() : null);
        barcodes.push(
          typeof p.barcode === 'string' && p.barcode.trim() ? p.barcode.trim() : null
        );
        sorts.push(
          typeof p.sortOrder === 'number' && Number.isFinite(p.sortOrder)
            ? Math.trunc(p.sortOrder)
            : null
        );
      }

      return {
        ids,
        catIds,
        names,
        prices,
        descs,
        imgsJson,
        pTypes,
        avails,
        hasStks,
        stkQtys,
        mgrStks,
        prevPrices,
        featFlags,
        badgesJson,
        archFlags,
        weights,
        depths,
        heights,
        widths,
        skus,
        barcodes,
        sorts,
      };
    };

    const dbOps: Promise<any>[] = [];

    if (toUpdate.length > 0) {
      const u = buildArrays(toUpdate);
      dbOps.push(
        prisma.$executeRawUnsafe(
          `UPDATE "products" AS p SET
             "categoryId" = v.cat_id,
             "name" = v.name,
             "price" = v.price::numeric(10,2),
             "description" = v.descr,
             "images" = ARRAY(SELECT jsonb_array_elements_text(v.imgs::jsonb)),
             "productType" = v.ptype,
             "isAvailable" = v.avail,
             "hasStock" = v.has_stk,
             "stockQuantity" = v.stk_qty,
             "manageStock" = v.mgr_stk,
             "previousPrice" = v.prev_price::numeric(10,2),
             "isFeatured" = v.feat,
             "badges" = ARRAY(SELECT jsonb_array_elements_text(v.badges::jsonb)),
             "isArchived" = v.arch,
             "weight" = v.weight,
             "depth" = v.depth,
             "height" = v.height,
             "width" = v.width,
             "sku" = v.sku,
             "barcode" = v.barcode,
             "sortOrder" = COALESCE(v.sort_ord, p."sortOrder"),
             "updatedAt" = NOW()
           FROM unnest(
             $1::text[], $2::text[], $3::text[], $4::numeric[], $5::text[],
             $6::text[], $7::text[], $8::boolean[], $9::boolean[], $10::int4[],
             $11::boolean[], $12::numeric[], $13::boolean[], $14::text[], $15::boolean[],
             $16::text[], $17::text[], $18::text[], $19::text[], $20::text[],
             $21::text[], $22::int4[]
           ) AS v(id, cat_id, name, price, descr, imgs, ptype, avail, has_stk, stk_qty, mgr_stk, prev_price, feat, badges, arch, weight, depth, height, width, sku, barcode, sort_ord)
           WHERE p.id = v.id AND p."storeId" = $23`,
          u.ids,
          u.catIds,
          u.names,
          u.prices,
          u.descs,
          u.imgsJson,
          u.pTypes,
          u.avails,
          u.hasStks,
          u.stkQtys,
          u.mgrStks,
          u.prevPrices,
          u.featFlags,
          u.badgesJson,
          u.archFlags,
          u.weights,
          u.depths,
          u.heights,
          u.widths,
          u.skus,
          u.barcodes,
          u.sorts,
          storeId
        )
      );
    }

    if (toInsert.length > 0) {
      const ins = buildArrays(toInsert);
      dbOps.push(
        prisma.$executeRawUnsafe(
          `WITH base_sort AS (
             SELECT COALESCE(MAX("sortOrder"), -1) + 1 AS start_ord
             FROM "products"
             WHERE "storeId" = $23
           )
           INSERT INTO "products" (
             "id", "storeId", "categoryId", "name", "price", "description", "images", "productType",
             "isAvailable", "hasStock", "stockQuantity", "manageStock", "previousPrice", "isFeatured",
             "badges", "isArchived", "weight", "depth", "height", "width", "sku", "barcode", "sortOrder", "updatedAt"
           )
           SELECT
             v.id, $23, v.cat_id, v.name, v.price::numeric(10,2), v.descr,
             ARRAY(SELECT jsonb_array_elements_text(v.imgs::jsonb)),
             v.ptype, v.avail, v.has_stk, v.stk_qty, v.mgr_stk, v.prev_price::numeric(10,2), v.feat,
             ARRAY(SELECT jsonb_array_elements_text(v.badges::jsonb)),
             v.arch, v.weight, v.depth, v.height, v.width, v.sku, v.barcode,
             COALESCE(v.sort_ord, base_sort.start_ord + (v.rn - 1)::int4), NOW()
           FROM unnest(
             $1::text[], $2::text[], $3::text[], $4::numeric[], $5::text[],
             $6::text[], $7::text[], $8::boolean[], $9::boolean[], $10::int4[],
             $11::boolean[], $12::numeric[], $13::boolean[], $14::text[], $15::boolean[],
             $16::text[], $17::text[], $18::text[], $19::text[], $20::text[],
             $21::text[], $22::int4[]
           ) WITH ORDINALITY AS v(id, cat_id, name, price, descr, imgs, ptype, avail, has_stk, stk_qty, mgr_stk, prev_price, feat, badges, arch, weight, depth, height, width, sku, barcode, sort_ord, rn),
           base_sort
           ON CONFLICT ("id") DO UPDATE SET
             "categoryId" = EXCLUDED."categoryId",
             "name" = EXCLUDED."name",
             "price" = EXCLUDED."price",
             "sku" = EXCLUDED."sku",
             "barcode" = EXCLUDED."barcode",
             "updatedAt" = NOW()`,
          ins.ids,
          ins.catIds,
          ins.names,
          ins.prices,
          ins.descs,
          ins.imgsJson,
          ins.pTypes,
          ins.avails,
          ins.hasStks,
          ins.stkQtys,
          ins.mgrStks,
          ins.prevPrices,
          ins.featFlags,
          ins.badgesJson,
          ins.archFlags,
          ins.weights,
          ins.depths,
          ins.heights,
          ins.widths,
          ins.skus,
          ins.barcodes,
          ins.sorts,
          storeId
        )
      );
    }

    if (dbOps.length > 0) {
      await Promise.all(dbOps);
    }

    await prisma
      .$executeRawUnsafe(
        `WITH lim AS (
           SELECT public.sync_store_product_limits($1::text) AS ok
         )
         DELETE FROM "categories" c
         USING lim
         WHERE c."storeId" = $1
           AND NOT EXISTS (
             SELECT 1 FROM "products" p
             WHERE p."storeId" = $1
               AND p."categoryId" = c.id
           )`,
        storeId
      )
      .catch(() => {});

    // Limpiar imágenes de productos que hayan sido removidas/reemplazadas en el bulk-sync
    const removedBulkImages: string[] = [];
    for (const p of toUpdate) {
      const oldImgs = existingImagesById.get(String(p.id)) || [];
      if (oldImgs.length === 0) continue;
      const cleanImgUrl = sanitizeProductImageUrl(p.imageUrl);
      const rawImgs = Array.isArray(p.images) ? p.images : [];
      const cleanImgs: string[] = rawImgs
        .map(sanitizeProductImageUrl)
        .filter((u: string | null): u is string => Boolean(u));
      const finalImgUrl = cleanImgUrl || (cleanImgs.length > 0 ? cleanImgs[0] : null);
      const finalImgs: string[] =
        cleanImgs.length > 0 ? cleanImgs : finalImgUrl ? [finalImgUrl] : [];
      const keptSet = new Set(finalImgs.map((u: string) => u.trim()));
      for (const oldU of oldImgs) {
        if (typeof oldU === 'string' && oldU.trim() && !keptSet.has(oldU.trim())) {
          removedBulkImages.push(oldU.trim());
        }
      }
    }
    if (removedBulkImages.length > 0) {
      await deleteUnreferencedMediaUrls(removedBulkImages).catch(() => {});
    }

    // Emitir eventos de dominio por cambios masivos de precio / stock
    const nowIso = new Date().toISOString();
    for (const p of toUpdate) {
      const prev = existingById.get(String(p.id));
      if (!prev) continue;
      const oldPrice = Number(prev.price || 0);
      const newPrice = Number(p.price) || 0;
      if (oldPrice !== newPrice) {
        void domainEventBus.emit(
          'product.price_changed',
          {
            storeId,
            productId: prev.id,
            productName: String(p.name || prev.name || ''),
            oldPrice,
            newPrice,
            actor: actorLabel,
            changedAt: nowIso,
          },
          'catalog'
        );
      }

      const hasStk = p.hasStock ?? false;
      const tracksStock = p.manageStock !== undefined ? Boolean(p.manageStock) : hasStk;
      const newStk = tracksStock ? (p.stockQuantity ?? null) : null;
      const oldStk = prev.stockQuantity ?? null;
      if (oldStk !== newStk) {
        void domainEventBus.emit(
          'product.stock_changed',
          {
            storeId,
            productId: prev.id,
            productName: String(p.name || prev.name || ''),
            oldStock: oldStk,
            newStock: newStk,
            delta: oldStk !== null && newStk !== null ? newStk - oldStk : null,
            source: 'bulk_import',
            actor: actorLabel,
            changedAt: nowIso,
          },
          'catalog'
        );
      }
    }
  }

  invalidateStoreLookupCache(storeId);
  return { status: 200, body: { success: true, count: filtered.length } };
}

/**
 * Persiste orden de categorías y orden/categoría de productos.
 */
export async function reorderCatalog(
  deps: Pick<CatalogServiceDeps, 'prisma' | 'invalidateStoreLookupCache'>,
  params: {
    storeId: string;
    orderedCategories?: any[];
    orderedProducts?: any[];
  }
) {
  const { prisma, invalidateStoreLookupCache } = deps;
  const { storeId, orderedCategories, orderedProducts } = params;

  const prodList: Array<{ id: string; category: string; sortOrder: number }> = Array.isArray(
    orderedProducts
  )
    ? orderedProducts.map((p: any, idx: number) => ({
        id: String(p.id),
        category: String(p.category || 'General').trim() || 'General',
        sortOrder: typeof p.sortOrder === 'number' ? p.sortOrder : idx,
      }))
    : [];

  const activeCatLower = new Set(prodList.map((p) => p.category.toLowerCase()));
  const rawCats: string[] = Array.isArray(orderedCategories)
    ? orderedCategories.map((c: any) => String(c || '').trim()).filter(Boolean)
    : [];

  const finalCatNames: string[] = [];
  const seenLower = new Set<string>();
  for (const c of rawCats) {
    const low = c.toLowerCase();
    if (!seenLower.has(low) && (activeCatLower.size === 0 || activeCatLower.has(low))) {
      seenLower.add(low);
      finalCatNames.push(c);
    }
  }
  for (const p of prodList) {
    const low = p.category.toLowerCase();
    if (!seenLower.has(low)) {
      seenLower.add(low);
      finalCatNames.push(p.category);
    }
  }

  if (hasDatabaseUrl()) {
    const nowTs = Date.now();
    const catSeedIds = finalCatNames.map(
      (_, idx) => `cat_${nowTs}_${idx}_${Math.random().toString(36).slice(2, 5)}`
    );
    const catOrders = finalCatNames.map((_, idx) => idx);
    const keepCatLowerList = finalCatNames.map((c) => c.toLowerCase());

    const prodIds = prodList.map((p) => p.id);
    const prodCatLowers = prodList.map((p) => p.category.toLowerCase());
    const prodSortOrders = prodList.map((p) => p.sortOrder);

    await prisma.$executeRawUnsafe(
      `WITH up_cats AS (
         INSERT INTO "categories" ("id", "storeId", "name", "sortOrder")
         SELECT v.id, $1, v.name, v.sort_ord
         FROM unnest($2::text[], $3::text[], $4::int4[]) AS v(id, name, sort_ord)
         ON CONFLICT ("storeId", "name") DO UPDATE SET "sortOrder" = EXCLUDED."sortOrder"
         RETURNING "id", LOWER(TRIM("name")) AS low_name
       ),
       all_cats AS (
         SELECT id, low_name FROM up_cats
         UNION
         SELECT id, LOWER(TRIM(name)) AS low_name FROM "categories" WHERE "storeId" = $1
       ),
       upd_prods AS (
         UPDATE "products" AS p
         SET "categoryId" = c.id,
             "sortOrder" = vp.sort_ord,
             "updatedAt" = NOW()
         FROM unnest($5::text[], $6::text[], $7::int4[]) AS vp(id, cat_low, sort_ord)
         LEFT JOIN all_cats c ON c.low_name = vp.cat_low
         WHERE p.id = vp.id AND p."storeId" = $1
       )
       DELETE FROM "categories" c
       WHERE c."storeId" = $1
         AND ($8::text[] IS NULL OR cardinality($8::text[]) = 0 OR LOWER(TRIM(c.name)) <> ALL($8::text[]))
         AND NOT EXISTS (
           SELECT 1 FROM "products" p
           WHERE p."storeId" = $1
             AND p."categoryId" = c.id
             AND (cardinality($5::text[]) = 0 OR p.id <> ALL($5::text[]))
         )`,
      storeId,
      catSeedIds,
      finalCatNames,
      catOrders,
      prodIds,
      prodCatLowers,
      prodSortOrders,
      keepCatLowerList
    );
  }

  invalidateStoreLookupCache(storeId);
  return { success: true };
}

/**
 * Crea una categoría idempotente para la tienda.
 */
export async function createCategory(
  prisma: PrismaClient,
  storeId: string,
  name: string
) {
  const newId = `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  if (hasDatabaseUrl()) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "categories" ("id", "storeId", "name", "sortOrder")
       VALUES ($1, $2, $3, 0)
       ON CONFLICT ("storeId", "name") DO NOTHING`,
      newId,
      storeId,
      name
    );
  }
  return { success: true };
}

/**
 * Renombra una categoría existente en la tienda.
 */
export async function renameCategory(
  prisma: PrismaClient,
  storeId: string,
  oldName: string,
  newName: string
) {
  await prisma.category.updateMany({
    where: { storeId, name: oldName },
    data: { name: newName },
  });
  return { success: true };
}

/**
 * Servicio puro para consulta estructurada de catálogo (consumible por tools del agente IA).
 */
export async function listCatalogProducts(
  prisma: PrismaClient,
  storeId: string,
  filters?: {
    search?: string;
    categoryName?: string;
    onlyAvailable?: boolean;
    limit?: number;
  }
) {
  const take = Math.min(Math.max(Number(filters?.limit || 30), 1), 100);
  const search = filters?.search?.trim();
  const categoryName = filters?.categoryName?.trim();

  const products = await prisma.product.findMany({
    where: {
      storeId,
      isArchived: false,
      ...(filters?.onlyAvailable ? { isAvailable: true } : {}),
      ...(categoryName
        ? { category: { name: { equals: categoryName, mode: 'insensitive' } } }
        : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { sku: { contains: search, mode: 'insensitive' } },
              { barcode: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: {
      category: { select: { id: true, name: true } },
      variants: {
        orderBy: { sortOrder: 'asc' },
        include: { options: { orderBy: { sortOrder: 'asc' } } },
      },
    },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    take,
  });

  return products.map((p) => ({
    id: p.id,
    name: p.name,
    category: p.category?.name || 'General',
    price: Number(p.price),
    previousPrice: p.previousPrice ? Number(p.previousPrice) : null,
    isAvailable: p.isAvailable,
    manageStock: Boolean(p.manageStock),
    hasStock: p.hasStock,
    stockQuantity: p.stockQuantity,
    sku: p.sku,
    barcode: p.barcode,
    variantsCount: p.variants.length,
  }));
}

/**
 * Ajusta porcentualmente el precio de productos (por categoría o lista de IDs),
 * con soporte para preview (`dryRun`) y emisión de `product.price_changed`.
 */
export async function adjustCatalogPricesByPercent(
  deps: Pick<CatalogServiceDeps, 'prisma' | 'invalidateStoreLookupCache'>,
  params: {
    storeId: string;
    percentDelta: number;
    categoryName?: string;
    productIds?: string[];
    dryRun?: boolean;
    actorLabel?: string;
  }
) {
  const { prisma, invalidateStoreLookupCache } = deps;
  const {
    storeId,
    percentDelta,
    categoryName,
    productIds,
    dryRun = false,
    actorLabel = 'Agente IA',
  } = params;

  if (!Number.isFinite(percentDelta) || percentDelta <= -95 || percentDelta > 500) {
    throw new Error('Porcentaje inválido: debe estar entre -95% y +500%.');
  }

  const targets = await prisma.product.findMany({
    where: {
      storeId,
      isArchived: false,
      ...(categoryName?.trim()
        ? { category: { name: { equals: categoryName.trim(), mode: 'insensitive' } } }
        : {}),
      ...(Array.isArray(productIds) && productIds.length > 0
        ? { id: { in: productIds } }
        : {}),
    },
    select: {
      id: true,
      name: true,
      price: true,
      category: { select: { name: true } },
    },
    take: 200,
  });

  if (targets.length === 0) {
    return { updatedCount: 0, dryRun, changes: [] as Array<{ id: string; name: string; oldPrice: number; newPrice: number }> };
  }

  const factor = 1 + percentDelta / 100;
  const changes = targets.map((p) => {
    const oldPrice = Number(p.price);
    const newPrice = Math.max(0.1, Number((oldPrice * factor).toFixed(2)));
    return {
      id: p.id,
      name: p.name,
      category: p.category?.name || 'General',
      oldPrice,
      newPrice,
    };
  });

  if (!dryRun) {
    await prisma.$transaction(
      changes.map((c) =>
        prisma.product.updateMany({
          where: { id: c.id, storeId },
          data: { price: c.newPrice },
        })
      )
    );
    invalidateStoreLookupCache(storeId);

    const nowIso = new Date().toISOString();
    for (const c of changes) {
      if (c.oldPrice !== c.newPrice) {
        void domainEventBus.emit(
          'product.price_changed',
          {
            storeId,
            productId: c.id,
            productName: c.name,
            oldPrice: c.oldPrice,
            newPrice: c.newPrice,
            reason: `Ajuste masivo ${percentDelta > 0 ? '+' : ''}${percentDelta}%`,
            actor: actorLabel,
            changedAt: nowIso,
          },
          'catalog'
        );
      }
    }
  }

  return {
    updatedCount: changes.length,
    dryRun,
    changes,
  };
}

/**
 * Actualiza disponibilidad (`isAvailable`) o stock (`stockQuantity`) de un producto por ID o nombre.
 */
export async function updateProductStatusOrStock(
  deps: Pick<CatalogServiceDeps, 'prisma' | 'invalidateStoreLookupCache'>,
  params: {
    storeId: string;
    productId?: string;
    productName?: string;
    isAvailable?: boolean;
    stockQuantity?: number;
    actorLabel?: string;
  }
) {
  const { prisma, invalidateStoreLookupCache } = deps;
  const { storeId, productId, productName, isAvailable, stockQuantity, actorLabel = 'Agente IA' } = params;

  const prod = productId
    ? await prisma.product.findFirst({ where: { id: productId, storeId } })
    : productName
      ? await prisma.product.findFirst({
          where: { storeId, isArchived: false, name: { contains: productName.trim(), mode: 'insensitive' } },
        })
      : null;

  if (!prod) {
    return null;
  }

  const updateData: Record<string, any> = {};
  if (typeof isAvailable === 'boolean') {
    updateData.isAvailable = isAvailable;
  }
  if (typeof stockQuantity === 'number' && Number.isFinite(stockQuantity) && stockQuantity >= 0) {
    const cleanQty = Math.trunc(stockQuantity);
    updateData.manageStock = true;
    updateData.hasStock = cleanQty > 0;
    updateData.stockQuantity = cleanQty;
  }

  if (Object.keys(updateData).length === 0) {
    return { product: prod, changed: false };
  }

  const updated = await prisma.product.update({
    where: { id: prod.id },
    data: updateData,
    select: {
      id: true,
      name: true,
      isAvailable: true,
      hasStock: true,
      manageStock: true,
      stockQuantity: true,
    },
  });

  invalidateStoreLookupCache(storeId);

  if (updateData.stockQuantity !== undefined && prod.stockQuantity !== updated.stockQuantity) {
    void domainEventBus.emit(
      'product.stock_changed',
      {
        storeId,
        productId: prod.id,
        productName: prod.name,
        oldStock: prod.stockQuantity ?? null,
        newStock: updated.stockQuantity ?? null,
        delta:
          prod.stockQuantity !== null && updated.stockQuantity !== null
            ? updated.stockQuantity - prod.stockQuantity
            : null,
        source: 'chatbot_agent',
        actor: actorLabel,
        changedAt: new Date().toISOString(),
      },
      'catalog'
    );
  }

  return { product: updated, changed: true };
}
