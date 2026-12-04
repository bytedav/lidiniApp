import type { PrismaClient } from '@prisma/client';
import { measureDb } from '../../core';

export interface ExistingProductOwnerInfo {
  id: string;
  storeId: string;
  sortOrder: number;
  images: string[];
  price?: number | null;
  stockQuantity?: number | null;
  manageStock?: boolean | null;
}

export interface SyncStoreAndProductLookup {
  store: {
    id: string;
    userId: string;
    isDisabled: boolean;
    disabledReason: string | null;
    suspensionReason: string | null;
  } | null;
  existingProdOwner: ExistingProductOwnerInfo | null;
}

function hasDatabaseUrl(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

const REMOVED_PRODUCT_BADGES = new Set([
  'combo',
  'vegano',
  'vegana',
  'vegetariano',
  'vegetariana',
  'sin gluten',
  'sin lactosa',
  'sin azucar',
  'picante',
  'organico',
  'organica',
  'artesanal',
  'congelado',
  'congelada',
]);

function normalizeBadgeKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function sanitizeProductBadges(badges: unknown): string[] {
  if (!Array.isArray(badges)) return [];
  return badges
    .map((b) => String(b || '').trim())
    .filter((b) => b.length > 0 && !REMOVED_PRODUCT_BADGES.has(normalizeBadgeKey(b)));
}

export async function findProductForDeleteInRepo(prisma: PrismaClient, productId: string) {
  return prisma.product.findUnique({
    where: { id: productId },
    select: {
      storeId: true,
      images: true,
      variants: {
        select: {
          options: {
            select: { imageUrl: true },
          },
        },
      },
      store: {
        select: { userId: true, isDisabled: true, disabledReason: true, suspensionReason: true },
      },
    },
  });
}

export async function findStoreAndExistingProductForSyncInRepo(
  prisma: PrismaClient,
  cleanSlug: string,
  productId: string
): Promise<SyncStoreAndProductLookup> {
  const combinedRows = hasDatabaseUrl()
    ? await prisma.$queryRawUnsafe<any[]>(
        `SELECT
           s.id, s."userId", s."isDisabled", s."disabledReason", s."suspensionReason"::text AS "suspensionReason",
           p.id AS "existingProdId", p."storeId" AS "existingProdStoreId",
           p."sortOrder" AS "existingSortOrder", p."images" AS "existingImages",
           p."price" AS "existingPrice", p."stockQuantity" AS "existingStockQuantity"
         FROM stores s
         LEFT JOIN products p ON p.id = $2
         WHERE s.username = $1 OR s.id = $1
         LIMIT 1`,
        cleanSlug,
        productId
      )
    : await Promise.all([
        prisma.store.findFirst({
          where: { OR: [{ username: cleanSlug }, { id: cleanSlug }] },
          select: {
            id: true,
            userId: true,
            isDisabled: true,
            disabledReason: true,
            suspensionReason: true,
          },
        }),
        prisma.product.findUnique({
          where: { id: productId },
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
      );

  const row = combinedRows?.[0];
  if (!row) {
    return { store: null, existingProdOwner: null };
  }

  return {
    store: {
      id: row.id,
      userId: row.userId,
      isDisabled: Boolean(row.isDisabled),
      disabledReason: row.disabledReason || null,
      suspensionReason: row.suspensionReason || null,
    },
    existingProdOwner: row.existingProdId
      ? {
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
        }
      : null,
  };
}

export async function deleteProductAndCleanupCategoriesInRepo(
  prisma: PrismaClient,
  productId: string,
  resolvedStoreId: string
) {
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

  if (resolvedStoreId && hasDatabaseUrl()) {
    const deletedCats = await prisma
      .$queryRawUnsafe<Array<{ imageUrl: string | null }>>(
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
           )
         RETURNING c."imageUrl"`,
        resolvedStoreId
      )
      .catch(() => []);
    return (deletedCats || [])
      .map((c) => (typeof c?.imageUrl === 'string' ? c.imageUrl.trim() : ''))
      .filter(Boolean);
  }
  return [];
}

export async function upsertSingleProductRowInRepo(
  prisma: PrismaClient,
  params: {
    catSeedId: string;
    storeId: string;
    categoryName: string;
    productId: string;
    name: string;
    numericPrice: number;
    description: string;
    finalImgs: string[];
    productType: string;
    isAvailable: boolean;
    hasStock: boolean;
    nextStockQty: number | null;
    manageStock: boolean;
    previousPrice: number | null;
    isFeatured: boolean;
    badges: string[];
    isArchived: boolean;
    weight: string | null;
    depth: string | null;
    height: string | null;
    width: string | null;
    explicitSortOrder: number | null;
    sku: string | null;
    barcode: string | null;
    wholesaleMinQuantity: number;
    wholesaleMinMessage: string | null;
    wholesaleSumVariants: boolean;
  }
) {
  if (!hasDatabaseUrl()) {
    return prisma.product.upsert({
      where: { id: params.productId },
      update: {
        name: params.name,
        price: params.numericPrice,
        wholesaleMinQuantity: params.wholesaleMinQuantity,
        wholesaleMinMessage: params.wholesaleMinMessage,
        wholesaleSumVariants: params.wholesaleSumVariants,
      },
      create: {
        id: params.productId,
        storeId: params.storeId,
        name: params.name,
        price: params.numericPrice,
        wholesaleMinQuantity: params.wholesaleMinQuantity,
        wholesaleMinMessage: params.wholesaleMinMessage,
        wholesaleSumVariants: params.wholesaleSumVariants,
      },
    });
  }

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
       "badges", "isArchived", "weight", "depth", "height", "width", "sku", "barcode",
       "wholesaleMinQuantity", "wholesaleMinMessage", "wholesaleSumVariants",
       "sortOrder", "updatedAt"
     )
     SELECT
       $4, $2, cat.id, $5, $6::numeric(10,2), $7, $8::text[], $9,
       $10, $11, $12::int4, $13, $14::numeric(10,2), $15,
       $16::text[], $17, $18, $19, $20, $21, $23, $24,
       $25::int4, $26, $27::boolean,
       next_sort.val, NOW()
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
       "wholesaleMinQuantity" = EXCLUDED."wholesaleMinQuantity",
       "wholesaleMinMessage" = EXCLUDED."wholesaleMinMessage",
       "wholesaleSumVariants" = EXCLUDED."wholesaleSumVariants",
       "sortOrder" = COALESCE($22::int4, "products"."sortOrder"),
       "updatedAt" = NOW()
     RETURNING *`,
    params.catSeedId,
    params.storeId,
    params.categoryName,
    params.productId,
    params.name,
    params.numericPrice,
    params.description,
    params.finalImgs,
    params.productType,
    params.isAvailable,
    params.hasStock,
    params.nextStockQty,
    params.manageStock,
    params.previousPrice,
    params.isFeatured,
    params.badges,
    params.isArchived,
    params.weight,
    params.depth,
    params.height,
    params.width,
    params.explicitSortOrder,
    params.sku,
    params.barcode,
    params.wholesaleMinQuantity,
    params.wholesaleMinMessage,
    params.wholesaleSumVariants
  );
  return rows?.[0] || { id: params.productId, storeId: params.storeId, name: params.name };
}

export async function findProductVariantsSnapshotInRepo(
  prisma: PrismaClient,
  productId: string,
  incomingVarIds: string[],
  incomingOptIds: string[]
) {
  return Promise.all([
    prisma.productVariant.findMany({
      where: { productId },
      select: {
        id: true,
        title: true,
        options: { select: { id: true, name: true, imageUrl: true } },
      },
    }),
    incomingVarIds.length > 0
      ? prisma.productVariant.findMany({
          where: { id: { in: incomingVarIds }, productId: { not: productId } },
          select: { id: true },
        })
      : Promise.resolve([]),
    incomingOptIds.length > 0
      ? prisma.productVariantOption.findMany({
          where: { id: { in: incomingOptIds }, variant: { productId: { not: productId } } },
          select: { id: true },
        })
      : Promise.resolve([]),
  ]);
}

export async function syncProductPostOpsInRepo(
  prisma: PrismaClient,
  params: {
    storeId: string;
    productId: string;
    pruneMissingVariants?: boolean;
    variantsPayload?: {
      vIds: string[];
      vTitles: string[];
      vReq: boolean[];
      vSelType: string[];
      vMinSel: Array<number | null>;
      vMaxSel: Array<number | null>;
      vSort: number[];
      oIds: string[];
      oVarIds: string[];
      oNames: string[];
      oPrices: number[];
      oHasStk: boolean[];
      oMgrStk: boolean[];
      oStkQty: Array<number | null>;
      oVis: boolean[];
      oSort: number[];
      oSkus: Array<string | null>;
      oBarcodes: Array<string | null>;
      oImageUrls: Array<string | null>;
    } | null;
    wholesaleTiersPayload?: {
      tIds: string[];
      tMinQtys: number[];
      tUnitPrices: number[];
      tSorts: number[];
    } | null;
  }
) {
  const deletedCategoryImages: string[] = [];
  const postSaveOps: Promise<any>[] = [
    prisma
      .$executeRawUnsafe(`SELECT public.sync_store_product_limits($1::text)`, params.storeId)
      .catch(() => {}),
    prisma
      .$queryRawUnsafe<Array<{ imageUrl: string | null }>>(
        `DELETE FROM "categories" c
         WHERE c."storeId" = $1
           AND NOT EXISTS (
             SELECT 1 FROM "products" p
             WHERE p."storeId" = $1
               AND p."categoryId" = c.id
           )
         RETURNING c."imageUrl"`,
        params.storeId
      )
      .then((rows) => {
        for (const r of rows || []) {
          const u = typeof r?.imageUrl === 'string' ? r.imageUrl.trim() : '';
          if (u) deletedCategoryImages.push(u);
        }
      })
      .catch(() => {}),
  ];

  const v = params.variantsPayload;
  if (hasDatabaseUrl()) {
    if (v && v.vIds.length > 0) {
      postSaveOps.push(
        (async () => {
          if (params.pruneMissingVariants) {
            await prisma.$executeRawUnsafe(
              `DELETE FROM "product_variant_options" pvo
               USING "product_variants" pv
               WHERE pvo."variantId" = pv.id
                 AND pv."productId" = $1
                 AND (cardinality($2::text[]) = 0 OR pvo.id <> ALL($2::text[]))`,
              params.productId,
              v.oIds
            );
            await prisma.$executeRawUnsafe(
              `DELETE FROM "product_variants"
               WHERE "productId" = $1
                 AND id <> ALL($2::text[])`,
              params.productId,
              v.vIds
            );
          }

          await prisma.$executeRawUnsafe(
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
               "id", "variantId", "name", "price", "hasStock", "manageStock", "stockQuantity", "visible", "sortOrder", "sku", "barcode", "imageUrl"
             )
             SELECT
               o.id, v_up.id, o.name, o.price::numeric(10,2), o.has_stk, o.mgr_stk, o.stk_qty, o.vis, o.sort_ord, o.sku, o.barcode, o.image_url
             FROM unnest(
               $9::text[], $10::text[], $11::text[], $12::numeric[], $13::boolean[], $14::boolean[], $15::int4[], $16::boolean[], $17::int4[], $18::text[], $19::text[], $20::text[]
             ) AS o(id, var_id, name, price, has_stk, mgr_stk, stk_qty, vis, sort_ord, sku, barcode, image_url)
             JOIN v_up ON v_up.id = o.var_id
             ON CONFLICT ("id") DO UPDATE SET
               "name" = EXCLUDED."name",
               "price" = EXCLUDED."price",
               "hasStock" = EXCLUDED."hasStock",
               "manageStock" = EXCLUDED."manageStock",
               "stockQuantity" = EXCLUDED."stockQuantity",
               "visible" = EXCLUDED."visible",
               "sortOrder" = EXCLUDED."sortOrder",
               "sku" = EXCLUDED."sku",
               "barcode" = EXCLUDED."barcode",
               "imageUrl" = EXCLUDED."imageUrl"`,
            params.productId,
            v.vIds,
            v.vTitles,
            v.vReq,
            v.vSelType,
            v.vMinSel,
            v.vMaxSel,
            v.vSort,
            v.oIds,
            v.oVarIds,
            v.oNames,
            v.oPrices,
            v.oHasStk,
            v.oMgrStk,
            v.oStkQty,
            v.oVis,
            v.oSort,
            v.oSkus,
            v.oBarcodes,
            v.oImageUrls
          );
        })()
      );
    } else if (params.pruneMissingVariants) {
      postSaveOps.push(
        prisma.$executeRawUnsafe(
          `DELETE FROM "product_variants" WHERE "productId" = $1`,
          params.productId
        )
      );
    }

    if (params.wholesaleTiersPayload !== undefined) {
      const wt = params.wholesaleTiersPayload;
      postSaveOps.push(
        (async () => {
          if (!wt || wt.tIds.length === 0) {
            await prisma.$executeRawUnsafe(
              `DELETE FROM "product_wholesale_tiers" WHERE "productId" = $1`,
              params.productId
            );
            return;
          }
          await prisma.$executeRawUnsafe(
            `DELETE FROM "product_wholesale_tiers"
             WHERE "productId" = $1
               AND "minQuantity" <> ALL($2::int4[])`,
            params.productId,
            wt.tMinQtys
          );
          await prisma.$executeRawUnsafe(
            `INSERT INTO "product_wholesale_tiers" (
               "id", "productId", "minQuantity", "unitPrice", "sortOrder", "updatedAt"
             )
             SELECT
               t.id, $1, t.min_qty, t.unit_price::numeric(10,2), t.sort_ord, NOW()
             FROM unnest($2::text[], $3::int4[], $4::numeric[], $5::int4[])
               AS t(id, min_qty, unit_price, sort_ord)
             ON CONFLICT ("productId", "minQuantity") DO UPDATE SET
               "unitPrice" = EXCLUDED."unitPrice",
               "sortOrder" = EXCLUDED."sortOrder",
               "updatedAt" = NOW()`,
            params.productId,
            wt.tIds,
            wt.tMinQtys,
            wt.tUnitPrices,
            wt.tSorts
          );
        })()
      );
    }
  }

  await Promise.all(postSaveOps);
  return deletedCategoryImages;
}

export async function findExistingProductsForBulkInRepo(prisma: PrismaClient, prodIds: string[]) {
  return prisma.product.findMany({
    where: { id: { in: prodIds } },
    select: { id: true, storeId: true, images: true, price: true, stockQuantity: true, name: true },
  });
}

export async function upsertBulkCategoriesInRepo(
  prisma: PrismaClient,
  storeId: string,
  catSeedIds: string[],
  uniqueCatNames: string[]
) {
  return prisma.$queryRawUnsafe<Array<{ id: string; name: string }>>(
    `INSERT INTO "categories" ("id", "storeId", "name", "sortOrder")
     SELECT v.id, $1, v.name, 0
     FROM unnest($2::text[], $3::text[]) AS v(id, name)
     ON CONFLICT ("storeId", "name") DO UPDATE SET "name" = EXCLUDED."name"
     RETURNING "id", "name"`,
    storeId,
    catSeedIds,
    uniqueCatNames
  );
}

export interface BulkProductColumnArrays {
  ids: string[];
  catIds: Array<string | null>;
  names: string[];
  prices: number[];
  descs: string[];
  imgsJson: string[];
  pTypes: string[];
  avails: boolean[];
  hasStks: boolean[];
  stkQtys: Array<number | null>;
  mgrStks: boolean[];
  prevPrices: Array<number | null>;
  featFlags: boolean[];
  badgesJson: string[];
  archFlags: boolean[];
  weights: Array<string | null>;
  depths: Array<string | null>;
  heights: Array<string | null>;
  widths: Array<string | null>;
  skus: Array<string | null>;
  barcodes: Array<string | null>;
  sorts: Array<number | null>;
}

export async function executeBulkProductSyncSqlInRepo(
  prisma: PrismaClient,
  storeId: string,
  toUpdateArrays: BulkProductColumnArrays | null,
  toInsertArrays: BulkProductColumnArrays | null
) {
  const dbOps: Promise<any>[] = [];

  if (toUpdateArrays) {
    const u = toUpdateArrays;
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

  if (toInsertArrays) {
    const ins = toInsertArrays;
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

  const deletedCats = await prisma
    .$queryRawUnsafe<Array<{ imageUrl: string | null }>>(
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
         )
       RETURNING c."imageUrl"`,
      storeId
    )
    .catch(() => []);
  return (deletedCats || [])
    .map((c) => (typeof c?.imageUrl === 'string' ? c.imageUrl.trim() : ''))
    .filter(Boolean);
}

export async function reorderCatalogInRepo(
  prisma: PrismaClient,
  params: {
    storeId: string;
    catSeedIds: string[];
    finalCatNames: string[];
    catOrders: number[];
    prodIds: string[];
    prodCatLowers: string[];
    prodSortOrders: number[];
    keepCatLowerList: string[];
  }
) {
  if (!hasDatabaseUrl()) return [];
  const deletedCats = await prisma.$queryRawUnsafe<Array<{ imageUrl: string | null }>>(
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
       )
     RETURNING c."imageUrl"`,
    params.storeId,
    params.catSeedIds,
    params.finalCatNames,
    params.catOrders,
    params.prodIds,
    params.prodCatLowers,
    params.prodSortOrders,
    params.keepCatLowerList
  );
  return (deletedCats || [])
    .map((c) => (typeof c?.imageUrl === 'string' ? c.imageUrl.trim() : ''))
    .filter(Boolean);
}

export async function createCategoryInRepo(
  prisma: PrismaClient,
  storeId: string,
  newId: string,
  name: string
) {
  if (!hasDatabaseUrl()) return;
  await prisma.category.createMany({
    data: [{ id: newId, storeId, name, sortOrder: 0 }],
    skipDuplicates: true,
  });
}

export async function renameCategoryInRepo(
  prisma: PrismaClient,
  storeId: string,
  oldName: string,
  newName: string
) {
  await prisma.category.updateMany({
    where: { storeId, name: oldName },
    data: { name: newName },
  });
}

export async function updateCategoryInRepo(
  prisma: PrismaClient,
  params: {
    storeId: string;
    categoryId?: string | null;
    oldName: string;
    newName?: string;
    imageUrl?: string | null;
    newSeedId: string;
  }
) {
  const { storeId, categoryId, oldName, newName, imageUrl, newSeedId } = params;
  const cleanOld = oldName.trim();
  const cleanNew = newName ? newName.trim() : '';

  if (!hasDatabaseUrl()) {
    const fallbackCategory = {
      id: categoryId || newSeedId,
      storeId,
      name: cleanNew || cleanOld,
      sortOrder: 0,
      isVisible: true,
      imageUrl: imageUrl === undefined ? null : imageUrl,
    };
    return {
      category: fallbackCategory,
      previousImageUrls: [] as string[],
      categories: [fallbackCategory],
    };
  }

  let existing = categoryId
    ? await prisma.category.findFirst({
        where: { id: categoryId, storeId },
      })
    : null;
  if (!existing && cleanOld) {
    existing = await prisma.category.findFirst({
      where: {
        storeId,
        name: { equals: cleanOld, mode: 'insensitive' },
      },
    });
  }

  const targetByName =
    cleanNew && (!existing || cleanNew.toLowerCase() !== existing.name.trim().toLowerCase())
      ? await prisma.category.findFirst({
          where: {
            storeId,
            name: { equals: cleanNew, mode: 'insensitive' },
          },
        })
      : null;

  const previousImageUrls: string[] = [];
  let savedCategory: any;

  if (existing && targetByName && targetByName.id !== existing.id) {
    // Merge existing category into targetByName while preserving targetByName products/promos
    if (existing.imageUrl && existing.imageUrl.trim()) {
      previousImageUrls.push(existing.imageUrl.trim());
    }
    if (
      imageUrl !== undefined &&
      targetByName.imageUrl &&
      targetByName.imageUrl.trim() &&
      targetByName.imageUrl.trim() !== (imageUrl || '')
    ) {
      previousImageUrls.push(targetByName.imageUrl.trim());
    }

    savedCategory = await prisma.$transaction(async (tx) => {
      await tx.product.updateMany({
        where: { storeId, categoryId: existing!.id },
        data: { categoryId: targetByName.id },
      });

      const oldPromoCats = await tx.promotionCategory.findMany({
        where: { categoryId: existing!.id },
        select: { id: true, promotionId: true },
      });
      if (oldPromoCats.length > 0) {
        const existingTargetPromos = await tx.promotionCategory.findMany({
          where: {
            categoryId: targetByName.id,
            promotionId: { in: oldPromoCats.map((pc) => pc.promotionId) },
          },
          select: { promotionId: true },
        });
        const conflictPromoIds = new Set(existingTargetPromos.map((p) => p.promotionId));
        const toMove = oldPromoCats.filter((pc) => !conflictPromoIds.has(pc.promotionId));
        if (toMove.length > 0) {
          await tx.promotionCategory.updateMany({
            where: { id: { in: toMove.map((pc) => pc.id) } },
            data: { categoryId: targetByName.id },
          });
        }
        await tx.promotionCategory.deleteMany({
          where: { categoryId: existing!.id },
        });
      }

      await tx.category.delete({
        where: { id: existing!.id },
      });

      return tx.category.update({
        where: { id: targetByName.id },
        data: {
          name: cleanNew,
          ...(imageUrl !== undefined ? { imageUrl } : {}),
        },
      });
    });
  } else {
    const targetRow = existing || targetByName;
    if (targetRow) {
      if (
        imageUrl !== undefined &&
        targetRow.imageUrl &&
        targetRow.imageUrl.trim() &&
        targetRow.imageUrl.trim() !== (imageUrl || '')
      ) {
        previousImageUrls.push(targetRow.imageUrl.trim());
      }
      savedCategory = await prisma.category.update({
        where: { id: targetRow.id },
        data: {
          ...(cleanNew ? { name: cleanNew } : {}),
          ...(imageUrl !== undefined ? { imageUrl } : {}),
        },
      });
    } else {
      savedCategory = await prisma.category.create({
        data: {
          id: categoryId || newSeedId,
          storeId,
          name: cleanNew || cleanOld,
          sortOrder: 0,
          isVisible: true,
          imageUrl: imageUrl === undefined ? null : imageUrl,
        },
      });
    }
  }

  const categories = await prisma.category.findMany({
    where: { storeId },
    orderBy: { sortOrder: 'asc' },
  });

  return {
    category: savedCategory,
    previousImageUrls: Array.from(new Set(previousImageUrls)),
    categories,
  };
}

export async function findCatalogProductsInRepo(
  prisma: PrismaClient,
  storeId: string,
  filters: {
    search?: string;
    categoryName?: string;
    onlyAvailable?: boolean;
    take: number;
  }
) {
  return prisma.product.findMany({
    where: {
      storeId,
      isArchived: false,
      ...(filters.onlyAvailable ? { isAvailable: true } : {}),
      ...(filters.categoryName
        ? { category: { name: { equals: filters.categoryName, mode: 'insensitive' } } }
        : {}),
      ...(filters.search
        ? {
            OR: [
              { name: { contains: filters.search, mode: 'insensitive' } },
              { sku: { contains: filters.search, mode: 'insensitive' } },
              { barcode: { contains: filters.search, mode: 'insensitive' } },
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
      wholesaleTiers: {
        orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
      },
    },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    take: filters.take,
  });
}

export async function findProductsForPriceAdjustmentInRepo(
  prisma: PrismaClient,
  storeId: string,
  categoryName?: string,
  productIds?: string[]
) {
  return prisma.product.findMany({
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
}

export async function applyBulkProductPriceUpdatesInRepo(
  prisma: PrismaClient,
  storeId: string,
  changes: Array<{ id: string; newPrice: number }>
) {
  await prisma.$transaction(
    changes.map((c) =>
      prisma.product.updateMany({
        where: { id: c.id, storeId },
        data: { price: c.newPrice },
      })
    )
  );
}

export async function findProductForStatusOrStockInRepo(
  prisma: PrismaClient,
  storeId: string,
  productId?: string,
  productName?: string
) {
  if (productId) {
    return prisma.product.findFirst({ where: { id: productId, storeId } });
  }
  if (productName) {
    return prisma.product.findFirst({
      where: {
        storeId,
        isArchived: false,
        name: { contains: productName.trim(), mode: 'insensitive' },
      },
    });
  }
  return null;
}

export async function updateProductStatusOrStockInRepo(
  prisma: PrismaClient,
  productId: string,
  updateData: Record<string, any>
) {
  return prisma.product.update({
    where: { id: productId },
    data: updateData,
    select: {
      id: true,
      name: true,
      price: true,
      previousPrice: true,
      isAvailable: true,
      hasStock: true,
      manageStock: true,
      stockQuantity: true,
    },
  });
}

export async function recordProductPriceHistoryInRepo(
  prisma: PrismaClient,
  entries: Array<{
    storeId: string;
    productId: string;
    variantOptionId?: string | null;
    oldPrice: number;
    newPrice: number;
    actorType?: string;
    actorLabel?: string;
    reason?: string | null;
    batchId?: string | null;
  }>
) {
  if (
    entries.length === 0 ||
    !hasDatabaseUrl() ||
    typeof (prisma as any)?.productPriceHistory?.createMany !== 'function'
  ) {
    return;
  }
  await (prisma as any).productPriceHistory
    .createMany({
      data: entries.map((e) => ({
        storeId: e.storeId,
        productId: e.productId,
        variantOptionId: e.variantOptionId ?? null,
        oldPrice: e.oldPrice,
        newPrice: e.newPrice,
        actorType: e.actorType || 'panel',
        actorLabel: e.actorLabel || 'Tienda',
        reason: e.reason ?? null,
        batchId: e.batchId ?? null,
      })),
    })
    .catch(() => {});
}

export async function recordStockMovementsInRepo(
  prisma: PrismaClient,
  entries: Array<{
    storeId: string;
    productId: string;
    variantOptionId?: string | null;
    orderId?: string | null;
    delta: number;
    previousQty?: number | null;
    newQty?: number | null;
    movementType: string;
    actorType?: string;
    actorLabel?: string;
    notes?: string | null;
  }>
) {
  if (
    entries.length === 0 ||
    !hasDatabaseUrl() ||
    typeof (prisma as any)?.stockMovement?.createMany !== 'function'
  ) {
    return;
  }
  await (prisma as any).stockMovement
    .createMany({
      data: entries.map((e) => ({
        storeId: e.storeId,
        productId: e.productId,
        variantOptionId: e.variantOptionId ?? null,
        orderId: e.orderId ?? null,
        delta: Math.trunc(e.delta),
        previousQty: e.previousQty ?? null,
        newQty: e.newQty ?? null,
        movementType: e.movementType,
        actorType: e.actorType || 'panel',
        actorLabel: e.actorLabel || 'Tienda',
        notes: e.notes ?? null,
      })),
    })
    .catch(() => {});
}

export async function findPaginatedCatalogProductsInRepo(
  prisma: PrismaClient,
  storeId: string,
  opts: {
    limit: number;
    cursor?: string | null;
    search?: string | null;
    category?: string | null;
    includeArchived?: boolean;
  }
) {
  const safeLimit = Math.max(1, Math.min(500, Math.trunc(opts.limit || 50)));
  const cleanSearch = String(opts.search || '').trim();
  const cleanCategory = String(opts.category || '').trim();
  const includeArchived = opts.includeArchived !== false;

  const where: Record<string, any> = {
    storeId,
    ...(includeArchived ? {} : { isArchived: false }),
    ...(cleanCategory
      ? { category: { name: { equals: cleanCategory, mode: 'insensitive' } } }
      : {}),
    ...(cleanSearch
      ? {
          OR: [
            { name: { contains: cleanSearch, mode: 'insensitive' } },
            { sku: { contains: cleanSearch, mode: 'insensitive' } },
            { barcode: { contains: cleanSearch, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  return measureDb('catalogRepo.findPaginatedCatalogProducts', async () => {
    const [rows, categories, totalCount] = await Promise.all([
      prisma.product.findMany({
        where,
        include: {
          category: { select: { id: true, name: true } },
          variants: {
            orderBy: { sortOrder: 'asc' },
            include: { options: { orderBy: { sortOrder: 'asc' } } },
          },
          wholesaleTiers: {
            orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
          },
        },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        take: safeLimit + 1,
        ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
      }),
      !opts.cursor
        ? prisma.category.findMany({
            where: { storeId },
            orderBy: { sortOrder: 'asc' },
          })
        : Promise.resolve(null),
      !opts.cursor ? prisma.product.count({ where }) : Promise.resolve(null),
    ]);

    const hasMore = rows.length > safeLimit;
    const sliced = hasMore ? rows.slice(0, safeLimit) : rows;
    const nextCursor = hasMore && sliced.length > 0 ? sliced[sliced.length - 1].id : null;

    return {
      products: sliced.map((pr: any) => ({
        id: pr.id,
        storeId: pr.storeId,
        categoryId: pr.categoryId,
        name: pr.name,
        price: Number(pr.price),
        categoryName: pr.category?.name || 'General',
        description: pr.description || '',
        images: Array.isArray(pr.images) ? pr.images : [],
        productType: pr.productType || 'Disponible:',
        isAvailable: pr.isAvailable ?? true,
        hasStock: pr.hasStock ?? false,
        stockQuantity: pr.stockQuantity ?? null,
        manageStock: pr.manageStock ?? false,
        previousPrice: pr.previousPrice != null ? Number(pr.previousPrice) : null,
        isFeatured: Boolean(pr.isFeatured),
        badges: sanitizeProductBadges(pr.badges),
        isArchived: Boolean(pr.isArchived),
        weight: pr.weight || null,
        depth: pr.depth || null,
        height: pr.height || null,
        width: pr.width || null,
        sku: pr.sku || null,
        barcode: pr.barcode || null,
        wholesaleMinQuantity: Number(pr.wholesaleMinQuantity) || 1,
        wholesaleMinMessage: pr.wholesaleMinMessage || null,
        wholesaleSumVariants: pr.wholesaleSumVariants !== false,
        wholesaleTiers: Array.isArray(pr.wholesaleTiers)
          ? pr.wholesaleTiers.map((wt: any) => ({
              id: wt.id,
              minQuantity: Number(wt.minQuantity),
              unitPrice: Number(wt.unitPrice),
              sortOrder: wt.sortOrder ?? 0,
            }))
          : [],
        createdAt: pr.createdAt instanceof Date ? pr.createdAt.toISOString() : pr.createdAt,
        sortOrder: pr.sortOrder ?? 0,
        variants: Array.isArray(pr.variants)
          ? pr.variants.map((pv: any) => ({
              id: pv.id,
              title: pv.title,
              isRequired: Boolean(pv.isRequired),
              selectionType: pv.selectionType,
              minSelections: pv.minSelections ?? null,
              maxSelections: pv.maxSelections ?? null,
              sortOrder: pv.sortOrder ?? 0,
              options: Array.isArray(pv.options) ? pv.options : [],
            }))
          : [],
      })),
      categories: Array.isArray(categories) ? categories : undefined,
      nextCursor,
      hasMore,
      totalCount: typeof totalCount === 'number' ? totalCount : undefined,
    };
  });
}
