import type { PrismaClient } from '@prisma/client';
import { measureDb } from '../../core';
import { resolveVariantOptionImages } from '../../../lib/variantImages';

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
            select: { imageUrl: true, images: true },
          },
        },
      },
      skus: {
        select: { imageUrl: true, images: true },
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

export async function findProductsForBulkDeleteInRepo(prisma: PrismaClient, productIds: string[]) {
  if (productIds.length === 0) return [];
  return prisma.product.findMany({
    where: { id: { in: productIds } },
    select: {
      id: true,
      storeId: true,
      images: true,
      variants: {
        select: {
          options: {
            select: { imageUrl: true, images: true },
          },
        },
      },
      skus: {
        select: { imageUrl: true, images: true },
      },
      store: {
        select: { userId: true, isDisabled: true, disabledReason: true, suspensionReason: true },
      },
    },
  });
}

export async function deleteProductAndCleanupCategoriesInRepo(
  prisma: PrismaClient,
  productId: string,
  resolvedStoreId: string
) {
  if (hasDatabaseUrl()) {
    await prisma
      .$executeRawUnsafe(
        `WITH unlinked AS (
           UPDATE "order_items"
           SET "productId" = NULL
           WHERE "productId" = $1
         )
         DELETE FROM "products"
         WHERE "id" = $1`,
        productId
      )
      .catch((e: any) => {
        console.warn(
          `[API] El producto ${productId} no se encontró en DB o ya fue eliminado:`,
          e?.message
        );
      });

    return [] as string[];
  }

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

  return [] as string[];
}

export async function deleteProductsBulkAndCleanupInRepo(
  prisma: PrismaClient,
  productIds: string[],
  resolvedStoreId: string
) {
  const uniqueIds = Array.from(new Set(productIds.filter(Boolean)));
  if (uniqueIds.length === 0) return [] as string[];

  if (hasDatabaseUrl()) {
    await prisma.$executeRawUnsafe(
      `WITH unlinked AS (
         UPDATE "order_items"
         SET "productId" = NULL
         WHERE "productId" = ANY($1::text[])
       )
       DELETE FROM "products"
       WHERE "id" = ANY($1::text[])
         ${resolvedStoreId ? 'AND "storeId" = $2' : ''}`,
      ...(resolvedStoreId ? [uniqueIds, resolvedStoreId] : [uniqueIds])
    );

    return [] as string[];
  }

  await prisma.orderItem
    .updateMany({
      where: { productId: { in: uniqueIds } },
      data: { productId: null },
    })
    .catch(() => {});

  await prisma.product.deleteMany({
    where: {
      id: { in: uniqueIds },
      ...(resolvedStoreId ? { storeId: resolvedStoreId } : {}),
    },
  });

  return [] as string[];
}

export async function upsertSingleProductRowInRepo(
  prisma: PrismaClient,
  params: {
    catSeedId: string;
    storeId: string;
    categoryName: string;
    brandId?: string | null;
    shouldUpdateBrand?: boolean;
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
    wholesaleStepQuantity: number;
    wholesaleMinMessage: string | null;
    wholesaleSumVariants: boolean;
  }
) {
  if (!hasDatabaseUrl()) {
    return prisma.product.upsert({
      where: { id: params.productId },
      update: {
        ...(params.shouldUpdateBrand ? { brandId: params.brandId ?? null } : {}),
        name: params.name,
        price: params.numericPrice,
        wholesaleMinQuantity: params.wholesaleMinQuantity,
        wholesaleStepQuantity: params.wholesaleStepQuantity,
        wholesaleMinMessage: params.wholesaleMinMessage,
        wholesaleSumVariants: params.wholesaleSumVariants,
      },
      create: {
        id: params.productId,
        storeId: params.storeId,
        brandId: params.brandId ?? null,
        name: params.name,
        price: params.numericPrice,
        wholesaleMinQuantity: params.wholesaleMinQuantity,
        wholesaleStepQuantity: params.wholesaleStepQuantity,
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
       "id", "storeId", "categoryId", "brandId", "name", "price", "description", "images", "productType",
       "isAvailable", "hasStock", "stockQuantity", "manageStock", "previousPrice", "isFeatured",
       "badges", "isArchived", "weight", "depth", "height", "width", "sku", "barcode",
       "wholesaleMinQuantity", "wholesaleStepQuantity", "wholesaleMinMessage", "wholesaleSumVariants",
       "sortOrder", "updatedAt"
     )
     SELECT
       $4, $2, cat.id, $28::text, $5, $6::numeric(10,2), $7, $8::text[], $9,
       $10, $11, $12::int4, $13, $14::numeric(10,2), $15,
       $16::text[], $17, $18, $19, $20, $21, $23, $24,
       $25::int4, $30::int4, $26, $27::boolean,
       next_sort.val, NOW()
     FROM cat, next_sort
     ON CONFLICT ("id") DO UPDATE SET
       "categoryId" = EXCLUDED."categoryId",
       "brandId" = CASE WHEN $29::boolean THEN EXCLUDED."brandId" ELSE "products"."brandId" END,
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
       "wholesaleStepQuantity" = EXCLUDED."wholesaleStepQuantity",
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
    params.wholesaleSumVariants,
    params.brandId ?? null,
    params.shouldUpdateBrand !== false,
    params.wholesaleStepQuantity
  );
  return rows?.[0] || { id: params.productId, storeId: params.storeId, name: params.name };
}

export async function findProductVariantsSnapshotInRepo(
  prisma: PrismaClient,
  productId: string,
  incomingVarIds: string[],
  incomingOptIds: string[],
  incomingSkuIds: string[] = []
) {
  return Promise.all([
    prisma.productVariant.findMany({
      where: { productId },
      select: {
        id: true,
        title: true,
        options: { select: { id: true, name: true, imageUrl: true, images: true } },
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
    hasDatabaseUrl() && typeof (prisma as any)?.productSku?.findMany === 'function'
      ? (prisma as any).productSku.findMany({
          where: { productId },
          select: { id: true, combinationKey: true, imageUrl: true, images: true },
        })
      : Promise.resolve([]),
    hasDatabaseUrl() && incomingSkuIds.length > 0 && typeof (prisma as any)?.productSku?.findMany === 'function'
      ? (prisma as any).productSku.findMany({
          where: { id: { in: incomingSkuIds }, productId: { not: productId } },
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
    primaryCategoryId?: string | null;
    extraCategoryIds?: string[];
    extraCategoryNames?: string[];
    pruneMissingVariants?: boolean;
    variantsPayload?: {
      vIds: string[];
      vTitles: string[];
      vReq: boolean[];
      vCombinable?: boolean[];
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
      oImagesJson: string[];
    } | null;
    pruneMissingSkus?: boolean;
    skusPayload?: {
      sIds: string[];
      sCombKeys: string[];
      sOptIdsJson: string[];
      sLabels: string[];
      sPrices: number[];
      sHasStk: boolean[];
      sMgrStk: boolean[];
      sStkQty: Array<number | null>;
      sVis: boolean[];
      sSkus: Array<string | null>;
      sBarcodes: Array<string | null>;
      sImageUrls: Array<string | null>;
      sImagesJson: string[];
      sSorts: number[];
    } | null;
    wholesaleTiersPayload?: {
      tIds: string[];
      tMinQtys: number[];
      tDiscountTypes: Array<'fixed' | 'percent'>;
      tUnitPrices: number[];
      tDiscountPercents: Array<number | null>;
      tSorts: number[];
    } | null;
    skuWholesaleTiersPayload?: {
      syncSkuIds: string[];
      stIds: string[];
      stSkuIds: string[];
      stMinQtys: number[];
      stDiscountTypes: Array<'fixed' | 'percent'>;
      stUnitPrices: number[];
      stDiscountPercents: Array<number | null>;
      stSorts: number[];
    } | null;
  }
) {
  const deletedCategoryImages: string[] = [];
  const postSaveOps: Promise<any>[] = [];

  if (
    hasDatabaseUrl() &&
    (params.primaryCategoryId ||
      (Array.isArray(params.extraCategoryIds) && params.extraCategoryIds.length > 0) ||
      (Array.isArray(params.extraCategoryNames) && params.extraCategoryNames.length > 0))
  ) {
    postSaveOps.push(
      syncSingleProductCategoriesInRepo(prisma, {
        storeId: params.storeId,
        productId: params.productId,
        primaryCategoryId: params.primaryCategoryId || null,
        extraCategoryIds: params.extraCategoryIds || [],
        extraCategoryNames: params.extraCategoryNames || [],
      })
    );
  }

  const v = params.variantsPayload;
  if (hasDatabaseUrl()) {
    if (v && v.vIds.length > 0) {
      const vCombFlags =
        Array.isArray(v.vCombinable) && v.vCombinable.length === v.vIds.length
          ? v.vCombinable
          : v.vIds.map(() => false);
      postSaveOps.push(
        prisma.$executeRawUnsafe(
          `WITH del_opt AS (
             DELETE FROM "product_variant_options" pvo
             USING "product_variants" pv
             WHERE $23::boolean
               AND pvo."variantId" = pv.id
               AND pv."productId" = $1
               AND pv.id = ANY($2::text[])
               AND (cardinality($9::text[]) = 0 OR pvo.id <> ALL($9::text[]))
           ),
           del_var AS (
             DELETE FROM "product_variants"
             WHERE $23::boolean
               AND "productId" = $1
               AND id <> ALL($2::text[])
           ),
           v_up AS (
             INSERT INTO "product_variants" (
               "id", "productId", "title", "isRequired", "isCombinable", "selectionType", "minSelections", "maxSelections", "sortOrder"
             )
             SELECT
               v.id, $1, v.title, v.is_req, v.is_comb, v.sel_type::"VariantSelectionType", v.min_sel, v.max_sel, v.sort_ord
             FROM unnest(
               $2::text[], $3::text[], $4::boolean[], $5::text[], $6::int4[], $7::int4[], $8::int4[], $22::boolean[]
             ) AS v(id, title, is_req, sel_type, min_sel, max_sel, sort_ord, is_comb)
             ON CONFLICT ("id") DO UPDATE SET
               "title" = EXCLUDED."title",
               "isRequired" = EXCLUDED."isRequired",
               "isCombinable" = EXCLUDED."isCombinable",
               "selectionType" = EXCLUDED."selectionType",
               "minSelections" = EXCLUDED."minSelections",
               "maxSelections" = EXCLUDED."maxSelections",
               "sortOrder" = EXCLUDED."sortOrder"
             RETURNING "id"
           )
           INSERT INTO "product_variant_options" (
             "id", "variantId", "name", "price", "hasStock", "manageStock", "stockQuantity", "visible", "sortOrder", "sku", "barcode", "imageUrl", "images"
           )
           SELECT
             o.id,
             v_up.id,
             o.name,
             o.price::numeric(10,2),
             o.has_stk,
             o.mgr_stk,
             o.stk_qty,
             o.vis,
             o.sort_ord,
             o.sku,
             o.barcode,
             o.image_url,
             COALESCE(
               ARRAY(SELECT jsonb_array_elements_text(COALESCE(NULLIF(o.images_json, ''), '[]')::jsonb)),
               ARRAY[]::text[]
             )
           FROM unnest(
             $9::text[], $10::text[], $11::text[], $12::numeric[], $13::boolean[], $14::boolean[], $15::int4[], $16::boolean[], $17::int4[], $18::text[], $19::text[], $20::text[], $21::text[]
           ) AS o(id, var_id, name, price, has_stk, mgr_stk, stk_qty, vis, sort_ord, sku, barcode, image_url, images_json)
           JOIN v_up ON v_up.id = o.var_id
           ON CONFLICT ("id") DO UPDATE SET
             "variantId" = EXCLUDED."variantId",
             "name" = EXCLUDED."name",
             "price" = EXCLUDED."price",
             "hasStock" = EXCLUDED."hasStock",
             "manageStock" = EXCLUDED."manageStock",
             "stockQuantity" = EXCLUDED."stockQuantity",
             "visible" = EXCLUDED."visible",
             "sortOrder" = EXCLUDED."sortOrder",
             "sku" = EXCLUDED."sku",
             "barcode" = EXCLUDED."barcode",
             "imageUrl" = EXCLUDED."imageUrl",
             "images" = EXCLUDED."images"`,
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
          v.oImageUrls,
          v.oImagesJson,
          vCombFlags,
          Boolean(params.pruneMissingVariants)
        )
      );
    } else if (params.pruneMissingVariants) {
      postSaveOps.push(
        prisma.$executeRawUnsafe(
          `DELETE FROM "product_variants" WHERE "productId" = $1`,
          params.productId
        )
      );
    }

    const sk = params.skusPayload;
    if (sk && sk.sIds.length > 0) {
      const st = params.skuWholesaleTiersPayload;
      if (st && st.syncSkuIds.length > 0) {
        postSaveOps.push(
          prisma.$executeRawUnsafe(
            `WITH del_sku AS (
               DELETE FROM "product_skus"
               WHERE "productId" = $1
                 AND id <> ALL($2::text[])
             ),
             sku_up AS (
               INSERT INTO "product_skus" (
                 "id", "productId", "combinationKey", "optionIds", "label", "price",
                 "hasStock", "manageStock", "stockQuantity", "visible",
                 "sku", "barcode", "imageUrl", "images", "sortOrder", "updatedAt"
               )
               SELECT
                 s.id,
                 $1,
                 s.comb_key,
                 COALESCE(
                   ARRAY(SELECT jsonb_array_elements_text(COALESCE(NULLIF(s.opt_ids_json, ''), '[]')::jsonb)),
                   ARRAY[]::text[]
                 ),
                 s.label,
                 s.price::numeric(10,2),
                 s.has_stk,
                 s.mgr_stk,
                 s.stk_qty,
                 s.vis,
                 s.sku,
                 s.barcode,
                 s.image_url,
                 COALESCE(
                   ARRAY(SELECT jsonb_array_elements_text(COALESCE(NULLIF(s.images_json, ''), '[]')::jsonb)),
                   ARRAY[]::text[]
                 ),
                 s.sort_ord,
                 NOW()
               FROM unnest(
                 $2::text[], $3::text[], $4::text[], $5::text[], $6::numeric[],
                 $7::boolean[], $8::boolean[], $9::int4[], $10::boolean[],
                 $11::text[], $12::text[], $13::text[], $14::text[], $15::int4[]
               ) AS s(id, comb_key, opt_ids_json, label, price, has_stk, mgr_stk, stk_qty, vis, sku, barcode, image_url, images_json, sort_ord)
               ON CONFLICT ("id") DO UPDATE SET
                 "combinationKey" = EXCLUDED."combinationKey",
                 "optionIds" = EXCLUDED."optionIds",
                 "label" = EXCLUDED."label",
                 "price" = EXCLUDED."price",
                 "hasStock" = EXCLUDED."hasStock",
                 "manageStock" = EXCLUDED."manageStock",
                 "stockQuantity" = EXCLUDED."stockQuantity",
                 "visible" = EXCLUDED."visible",
                 "sku" = EXCLUDED."sku",
                 "barcode" = EXCLUDED."barcode",
                 "imageUrl" = EXCLUDED."imageUrl",
                 "images" = EXCLUDED."images",
                 "sortOrder" = EXCLUDED."sortOrder",
                 "updatedAt" = NOW()
               RETURNING "id"
             ),
             del_st AS (
               DELETE FROM "product_sku_wholesale_tiers" st
               WHERE st."productSkuId" = ANY($16::text[])
                 AND NOT EXISTS (
                   SELECT 1
                   FROM unnest($18::text[], $19::int4[]) AS keep(sku_id, min_qty)
                   WHERE keep.sku_id = st."productSkuId" AND keep.min_qty = st."minQuantity"
                 )
             )
             INSERT INTO "product_sku_wholesale_tiers" (
               "id", "productSkuId", "minQuantity", "discountType", "unitPrice", "discountPercent", "sortOrder", "updatedAt"
             )
             SELECT
               t.id, sku_up.id, t.min_qty, t.disc_type::"WholesaleDiscountType", t.unit_price::numeric(10,2), t.disc_pct::numeric(5,2), t.sort_ord, NOW()
             FROM unnest($17::text[], $18::text[], $19::int4[], $20::text[], $21::numeric[], $22::numeric[], $23::int4[])
               AS t(id, sku_id, min_qty, disc_type, unit_price, disc_pct, sort_ord)
             JOIN sku_up ON sku_up.id = t.sku_id
             ON CONFLICT ("productSkuId", "minQuantity") DO UPDATE SET
               "discountType" = EXCLUDED."discountType",
               "unitPrice" = EXCLUDED."unitPrice",
               "discountPercent" = EXCLUDED."discountPercent",
               "sortOrder" = EXCLUDED."sortOrder",
               "updatedAt" = NOW()`,
            params.productId,
            sk.sIds,
            sk.sCombKeys,
            sk.sOptIdsJson,
            sk.sLabels,
            sk.sPrices,
            sk.sHasStk,
            sk.sMgrStk,
            sk.sStkQty,
            sk.sVis,
            sk.sSkus,
            sk.sBarcodes,
            sk.sImageUrls,
            sk.sImagesJson,
            sk.sSorts,
            st.syncSkuIds,
            st.stIds,
            st.stSkuIds,
            st.stMinQtys,
            st.stDiscountTypes,
            st.stUnitPrices,
            st.stDiscountPercents,
            st.stSorts
          )
        );
      } else {
        postSaveOps.push(
          prisma.$executeRawUnsafe(
            `WITH del_sku AS (
               DELETE FROM "product_skus"
               WHERE "productId" = $1
                 AND id <> ALL($2::text[])
             )
             INSERT INTO "product_skus" (
               "id", "productId", "combinationKey", "optionIds", "label", "price",
               "hasStock", "manageStock", "stockQuantity", "visible",
               "sku", "barcode", "imageUrl", "images", "sortOrder", "updatedAt"
             )
             SELECT
               s.id,
               $1,
               s.comb_key,
               COALESCE(
                 ARRAY(SELECT jsonb_array_elements_text(COALESCE(NULLIF(s.opt_ids_json, ''), '[]')::jsonb)),
                 ARRAY[]::text[]
               ),
               s.label,
               s.price::numeric(10,2),
               s.has_stk,
               s.mgr_stk,
               s.stk_qty,
               s.vis,
               s.sku,
               s.barcode,
               s.image_url,
               COALESCE(
                 ARRAY(SELECT jsonb_array_elements_text(COALESCE(NULLIF(s.images_json, ''), '[]')::jsonb)),
                 ARRAY[]::text[]
               ),
               s.sort_ord,
               NOW()
             FROM unnest(
               $2::text[], $3::text[], $4::text[], $5::text[], $6::numeric[],
               $7::boolean[], $8::boolean[], $9::int4[], $10::boolean[],
               $11::text[], $12::text[], $13::text[], $14::text[], $15::int4[]
             ) AS s(id, comb_key, opt_ids_json, label, price, has_stk, mgr_stk, stk_qty, vis, sku, barcode, image_url, images_json, sort_ord)
             ON CONFLICT ("id") DO UPDATE SET
               "combinationKey" = EXCLUDED."combinationKey",
               "optionIds" = EXCLUDED."optionIds",
               "label" = EXCLUDED."label",
               "price" = EXCLUDED."price",
               "hasStock" = EXCLUDED."hasStock",
               "manageStock" = EXCLUDED."manageStock",
               "stockQuantity" = EXCLUDED."stockQuantity",
               "visible" = EXCLUDED."visible",
               "sku" = EXCLUDED."sku",
               "barcode" = EXCLUDED."barcode",
               "imageUrl" = EXCLUDED."imageUrl",
               "images" = EXCLUDED."images",
               "sortOrder" = EXCLUDED."sortOrder",
               "updatedAt" = NOW()`,
            params.productId,
            sk.sIds,
            sk.sCombKeys,
            sk.sOptIdsJson,
            sk.sLabels,
            sk.sPrices,
            sk.sHasStk,
            sk.sMgrStk,
            sk.sStkQty,
            sk.sVis,
            sk.sSkus,
            sk.sBarcodes,
            sk.sImageUrls,
            sk.sImagesJson,
            sk.sSorts
          )
        );
      }
    } else if (params.pruneMissingSkus || (params.pruneMissingVariants && (!v || v.vIds.length === 0))) {
      postSaveOps.push(
        prisma.$executeRawUnsafe(
          `DELETE FROM "product_skus" WHERE "productId" = $1`,
          params.productId
        )
      );
    }

    if (params.wholesaleTiersPayload !== undefined) {
      const wt = params.wholesaleTiersPayload;
      if (!wt || wt.tIds.length === 0) {
        postSaveOps.push(
          prisma.$executeRawUnsafe(
            `DELETE FROM "product_wholesale_tiers" WHERE "productId" = $1`,
            params.productId
          )
        );
      } else {
        postSaveOps.push(
          prisma.$executeRawUnsafe(
            `WITH del_wt AS (
               DELETE FROM "product_wholesale_tiers"
               WHERE "productId" = $1
                 AND "minQuantity" <> ALL($3::int4[])
             )
             INSERT INTO "product_wholesale_tiers" (
               "id", "productId", "minQuantity", "discountType", "unitPrice", "discountPercent", "sortOrder", "updatedAt"
             )
             SELECT
               t.id, $1, t.min_qty, t.disc_type::"WholesaleDiscountType", t.unit_price::numeric(10,2), t.disc_pct::numeric(5,2), t.sort_ord, NOW()
             FROM unnest($2::text[], $3::int4[], $4::text[], $5::numeric[], $6::numeric[], $7::int4[])
               AS t(id, min_qty, disc_type, unit_price, disc_pct, sort_ord)
             ON CONFLICT ("productId", "minQuantity") DO UPDATE SET
               "discountType" = EXCLUDED."discountType",
               "unitPrice" = EXCLUDED."unitPrice",
               "discountPercent" = EXCLUDED."discountPercent",
               "sortOrder" = EXCLUDED."sortOrder",
               "updatedAt" = NOW()`,
            params.productId,
            wt.tIds,
            wt.tMinQtys,
            wt.tDiscountTypes,
            wt.tUnitPrices,
            wt.tDiscountPercents,
            wt.tSorts
          )
        );
      }
    }
  }

  if (postSaveOps.length > 0) {
    await Promise.all(postSaveOps);
  }
  return deletedCategoryImages;
}

export async function findExistingProductsForBulkInRepo(prisma: PrismaClient, prodIds: string[]) {
  return prisma.product.findMany({
    where: { id: { in: prodIds } },
    select: {
      id: true,
      storeId: true,
      brandId: true,
      images: true,
      price: true,
      stockQuantity: true,
      name: true,
    },
  });
}

export async function upsertBulkCategoriesInRepo(
  prisma: PrismaClient,
  storeId: string,
  catSeedIds: string[],
  uniqueCatNames: string[]
) {
  const existingCats = await prisma.category.findMany({
    where: { storeId },
    select: { id: true, name: true },
  });
  const existingByLower = new Map(existingCats.map((c) => [c.name.trim().toLowerCase(), c]));
  const missingIds: string[] = [];
  const missingNames: string[] = [];
  const seenMissingLower = new Set<string>();

  for (let i = 0; i < uniqueCatNames.length; i++) {
    const clean = String(uniqueCatNames[i] || '').trim();
    if (!clean) continue;
    const low = clean.toLowerCase();
    if (!existingByLower.has(low) && !seenMissingLower.has(low)) {
      seenMissingLower.add(low);
      missingIds.push(catSeedIds[i] || `cat_${Date.now()}_${i}`);
      missingNames.push(clean);
    }
  }

  let inserted: Array<{ id: string; name: string }> = [];
  if (missingNames.length > 0) {
    inserted = await prisma.$queryRawUnsafe<Array<{ id: string; name: string }>>(
      `INSERT INTO "categories" ("id", "storeId", "name", "sortOrder")
       SELECT v.id, $1, v.name, 0
       FROM unnest($2::text[], $3::text[]) AS v(id, name)
       ON CONFLICT ("storeId", "name") DO UPDATE SET "name" = EXCLUDED."name"
       RETURNING "id", "name"`,
      storeId,
      missingIds,
      missingNames
    );
  }

  const merged = new Map<string, { id: string; name: string }>();
  for (const c of existingCats) merged.set(c.id, c);
  for (const c of inserted || []) merged.set(c.id, c);
  return Array.from(merged.values());
}

export async function resolveOrCreateBrandsInRepo(
  prisma: PrismaClient,
  storeId: string,
  brandNames: string[]
): Promise<{
  brands: Array<{ id: string; storeId: string; name: string; sortOrder: number; isVisible: boolean; imageUrl: string | null }>;
  brandIdByLower: Map<string, string>;
}> {
  const cleanUniqueNames: string[] = [];
  const seenLower = new Set<string>();
  for (const raw of brandNames) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const low = clean.toLowerCase();
    if (!seenLower.has(low)) {
      seenLower.add(low);
      cleanUniqueNames.push(clean);
    }
  }

  if (!hasDatabaseUrl()) {
    const brandIdByLower = new Map<string, string>();
    const brands = cleanUniqueNames.map((name, idx) => {
      const id = `brand_${Date.now()}_${idx}`;
      brandIdByLower.set(name.toLowerCase(), id);
      return { id, storeId, name, sortOrder: idx, isVisible: true, imageUrl: null };
    });
    return { brands, brandIdByLower };
  }

  const existingBrands = await prisma.brand.findMany({
    where: { storeId },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
  const brandIdByLower = new Map<string, string>(
    existingBrands.map((b) => [b.name.trim().toLowerCase(), b.id])
  );
  const missingNames = cleanUniqueNames.filter((n) => !brandIdByLower.has(n.toLowerCase()));

  if (missingNames.length > 0) {
    const maxSort = existingBrands.reduce((acc, b) => Math.max(acc, b.sortOrder ?? 0), -1);
    const seedIds = missingNames.map(
      (_, idx) => `brand_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`
    );
    const sortOrders = missingNames.map((_, idx) => maxSort + 1 + idx);
    const inserted = await prisma.$queryRawUnsafe<
      Array<{ id: string; storeId: string; name: string; sortOrder: number; isVisible: boolean; imageUrl: string | null }>
    >(
      `INSERT INTO "brands" ("id", "storeId", "name", "sortOrder")
       SELECT v.id, $1, v.name, v.sort_ord
       FROM unnest($2::text[], $3::text[], $4::int4[]) AS v(id, name, sort_ord)
       ON CONFLICT ("storeId", "name") DO UPDATE SET "name" = EXCLUDED."name"
       RETURNING "id", "storeId", "name", "sortOrder", "isVisible", "imageUrl"`,
      storeId,
      seedIds,
      missingNames,
      sortOrders
    );
    const mergedById = new Map(existingBrands.map((b) => [b.id, b]));
    for (const row of inserted || []) {
      mergedById.set(row.id, row);
    }
    const merged = Array.from(mergedById.values()).sort(
      (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name)
    );
    return {
      brands: merged,
      brandIdByLower: new Map(merged.map((b) => [b.name.trim().toLowerCase(), b.id])),
    };
  }

  return { brands: existingBrands, brandIdByLower };
}

export interface BulkProductColumnArrays {
  ids: string[];
  catIds: Array<string | null>;
  brandIds: Array<string | null>;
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
           "brandId" = v.brand_id,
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
           $21::text[], $22::int4[], $24::text[]
         ) AS v(id, cat_id, name, price, descr, imgs, ptype, avail, has_stk, stk_qty, mgr_stk, prev_price, feat, badges, arch, weight, depth, height, width, sku, barcode, sort_ord, brand_id)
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
        storeId,
        u.brandIds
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
           "id", "storeId", "categoryId", "brandId", "name", "price", "description", "images", "productType",
           "isAvailable", "hasStock", "stockQuantity", "manageStock", "previousPrice", "isFeatured",
           "badges", "isArchived", "weight", "depth", "height", "width", "sku", "barcode", "sortOrder", "updatedAt"
         )
         SELECT
           v.id, $23, v.cat_id, v.brand_id, v.name, v.price::numeric(10,2), v.descr,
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
           $21::text[], $22::int4[], $24::text[]
         ) WITH ORDINALITY AS v(id, cat_id, name, price, descr, imgs, ptype, avail, has_stk, stk_qty, mgr_stk, prev_price, feat, badges, arch, weight, depth, height, width, sku, barcode, sort_ord, brand_id, rn),
         base_sort
         ON CONFLICT ("id") DO UPDATE SET
           "categoryId" = EXCLUDED."categoryId",
           "brandId" = EXCLUDED."brandId",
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
        storeId,
        ins.brandIds
      )
    );
  }

  if (dbOps.length > 0) {
    await Promise.all(dbOps);
  }

  return [] as string[];
}

export async function syncSingleProductCategoriesInRepo(
  prisma: PrismaClient,
  params: {
    storeId: string;
    productId: string;
    primaryCategoryId: string | null;
    extraCategoryIds: string[];
    extraCategoryNames: string[];
  }
): Promise<string[]> {
  if (!hasDatabaseUrl()) {
    return params.primaryCategoryId ? [params.primaryCategoryId] : [];
  }

  const orderedCatIds: string[] = [];
  const seenCatIds = new Set<string>();
  const pushCatId = (id: string | null | undefined) => {
    const clean = typeof id === 'string' ? id.trim() : '';
    if (clean && !seenCatIds.has(clean)) {
      seenCatIds.add(clean);
      orderedCatIds.push(clean);
    }
  };

  pushCatId(params.primaryCategoryId);

  const cleanExtraIds = Array.from(
    new Set(params.extraCategoryIds.map((id) => String(id || '').trim()).filter(Boolean))
  );
  const cleanExtraNames = Array.from(
    new Set(params.extraCategoryNames.map((n) => String(n || '').trim()).filter(Boolean))
  );

  const [validExtraCats, upsertedExtraCats] = await Promise.all([
    cleanExtraIds.length > 0
      ? prisma.category.findMany({
          where: { storeId: params.storeId, id: { in: cleanExtraIds } },
          select: { id: true },
        })
      : Promise.resolve([] as Array<{ id: string }>),
    cleanExtraNames.length > 0
      ? (() => {
          const nowTs = Date.now();
          const seedIds = cleanExtraNames.map(
            (_, idx) => `cat_${nowTs}_${idx}_${Math.random().toString(36).slice(2, 6)}`
          );
          return upsertBulkCategoriesInRepo(prisma, params.storeId, seedIds, cleanExtraNames);
        })()
      : Promise.resolve([] as Array<{ id: string; name: string }>),
  ]);

  const validIdSet = new Set(validExtraCats.map((c) => c.id));
  for (const id of cleanExtraIds) {
    if (validIdSet.has(id)) pushCatId(id);
  }
  const idByLower = new Map(upsertedExtraCats.map((c) => [c.name.trim().toLowerCase(), c.id]));
  for (const name of cleanExtraNames) {
    pushCatId(idByLower.get(name.toLowerCase()));
  }

  if (orderedCatIds.length === 0) {
    await prisma.productCategory.deleteMany({ where: { productId: params.productId } });
    return orderedCatIds;
  }

  const linkIds = orderedCatIds.map(
    (_, idx) => `pc_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`
  );
  const sortOrders = orderedCatIds.map((_, idx) => idx);
  await prisma.$executeRawUnsafe(
    `WITH del_pc AS (
       DELETE FROM "product_categories"
       WHERE "productId" = $1
         AND "categoryId" <> ALL($3::text[])
     )
     INSERT INTO "product_categories" ("id", "productId", "categoryId", "sortOrder")
     SELECT v.id, $1, v.cat_id, v.sort_ord
     FROM unnest($2::text[], $3::text[], $4::int4[]) AS v(id, cat_id, sort_ord)
     ON CONFLICT ("productId", "categoryId") DO UPDATE SET
       "sortOrder" = EXCLUDED."sortOrder"`,
    params.productId,
    linkIds,
    orderedCatIds,
    sortOrders
  );

  return orderedCatIds;
}

export async function syncBulkProductCategoriesInRepo(
  prisma: PrismaClient,
  links: Array<{ productId: string; categoryId: string; sortOrder: number }>
) {
  if (!hasDatabaseUrl() || links.length === 0) return;
  const prodIds = Array.from(new Set(links.map((l) => l.productId)));
  const linkIds = links.map(
    (_, idx) => `pc_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`
  );
  const pIds = links.map((l) => l.productId);
  const cIds = links.map((l) => l.categoryId);
  const sOrds = links.map((l) => l.sortOrder);

  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `DELETE FROM "product_categories"
       WHERE "productId" = ANY($1::text[])`,
      prodIds
    );
    await tx.$executeRawUnsafe(
      `INSERT INTO "product_categories" ("id", "productId", "categoryId", "sortOrder")
       SELECT v.id, v.prod_id, v.cat_id, v.sort_ord
       FROM unnest($1::text[], $2::text[], $3::text[], $4::int4[]) AS v(id, prod_id, cat_id, sort_ord)
       ON CONFLICT ("productId", "categoryId") DO UPDATE SET
         "sortOrder" = EXCLUDED."sortOrder"`,
      linkIds,
      pIds,
      cIds,
      sOrds
    );
  });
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
       AND NOT EXISTS (
         SELECT 1 FROM "product_categories" pc
         WHERE pc."categoryId" = c.id
       )
       AND NOT EXISTS (
         SELECT 1 FROM "categories" child
         WHERE child."storeId" = $1
           AND child."parentId" = c.id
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
  name: string,
  opts?: { parentId?: string | null; imageUrl?: string | null }
) {
  const cleanName = name.trim();
  const requestedParentId = opts?.parentId ? String(opts.parentId).trim() : null;
  const cleanImageUrl = opts?.imageUrl === undefined ? null : opts.imageUrl;

  if (!hasDatabaseUrl()) {
    const fallbackCat = {
      id: newId,
      storeId,
      parentId: requestedParentId,
      name: cleanName,
      sortOrder: 0,
      isVisible: true,
      imageUrl: cleanImageUrl,
    };
    return { category: fallbackCat, categories: [fallbackCat] };
  }

  let verifiedParentId: string | null = null;
  if (requestedParentId) {
    const parentRow = await prisma.category.findFirst({
      where: { id: requestedParentId, storeId },
      select: { id: true },
    });
    if (!parentRow) {
      throw new Error('La categoría padre seleccionada no existe en esta tienda.');
    }
    verifiedParentId = parentRow.id;
  }

  const existing = await prisma.category.findFirst({
    where: { storeId, name: { equals: cleanName, mode: 'insensitive' } },
  });

  let savedCategory: any;
  if (existing) {
    savedCategory = await prisma.category.update({
      where: { id: existing.id },
      data: {
        ...(opts?.parentId !== undefined ? { parentId: verifiedParentId } : {}),
        ...(opts?.imageUrl !== undefined ? { imageUrl: cleanImageUrl } : {}),
      },
    });
  } else {
    const maxSortRow = await prisma.category.aggregate({
      where: { storeId },
      _max: { sortOrder: true },
    });
    const nextSortOrder = (maxSortRow._max.sortOrder ?? -1) + 1;
    savedCategory = await prisma.category.create({
      data: {
        id: newId,
        storeId,
        parentId: verifiedParentId,
        name: cleanName,
        sortOrder: nextSortOrder,
        isVisible: true,
        imageUrl: cleanImageUrl,
      },
    });
  }

  const categories = await prisma.category.findMany({
    where: { storeId },
    orderBy: { sortOrder: 'asc' },
  });

  return { category: savedCategory, categories };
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

async function assertValidCategoryParent(
  prisma: PrismaClient,
  storeId: string,
  categoryId: string | null,
  requestedParentId: string | null
): Promise<string | null> {
  const cleanParentId = requestedParentId ? requestedParentId.trim() : '';
  if (!cleanParentId) return null;
  if (categoryId && cleanParentId === categoryId) {
    throw new Error('Una categoría no puede ser subcategoría de sí misma.');
  }
  const storeCategories = await prisma.category.findMany({
    where: { storeId },
    select: { id: true, parentId: true },
  });
  const byId = new Map(storeCategories.map((c) => [c.id, c.parentId || null]));
  if (!byId.has(cleanParentId)) {
    throw new Error('La categoría padre seleccionada no pertenece a esta tienda.');
  }
  if (categoryId) {
    let cursor: string | null = cleanParentId;
    const visited = new Set<string>();
    while (cursor) {
      if (cursor === categoryId) {
        throw new Error(
          'No puedes mover una categoría dentro de una de sus propias subcategorías.'
        );
      }
      if (visited.has(cursor)) break;
      visited.add(cursor);
      cursor = byId.get(cursor) ?? null;
    }
  }
  return cleanParentId;
}

export async function updateCategoryInRepo(
  prisma: PrismaClient,
  params: {
    storeId: string;
    categoryId?: string | null;
    oldName: string;
    newName?: string;
    imageUrl?: string | null;
    parentId?: string | null;
    newSeedId: string;
  }
) {
  const { storeId, categoryId, oldName, newName, imageUrl, parentId, newSeedId } = params;
  const cleanOld = oldName.trim();
  const cleanNew = newName ? newName.trim() : '';

  if (!hasDatabaseUrl()) {
    const fallbackCategory = {
      id: categoryId || newSeedId,
      storeId,
      parentId: parentId === undefined ? null : parentId,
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

  let resolvedParentId: string | null | undefined = undefined;
  if (parentId !== undefined) {
    const selfIdForCycle =
      existing && targetByName && targetByName.id !== existing.id
        ? targetByName.id
        : (existing || targetByName)?.id || null;
    resolvedParentId = await assertValidCategoryParent(prisma, storeId, selfIdForCycle, parentId);
  }

  const previousImageUrls: string[] = [];
  let savedCategory: any;

  if (existing && targetByName && targetByName.id !== existing.id) {
    // Merge existing category into targetByName while preserving products, product_categories, children & promos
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

      // Merge M:N product_categories links without duplicates
      const oldProdCats = await tx.productCategory.findMany({
        where: { categoryId: existing!.id },
        select: { id: true, productId: true },
      });
      if (oldProdCats.length > 0) {
        const existingTargetLinks = await tx.productCategory.findMany({
          where: {
            categoryId: targetByName.id,
            productId: { in: oldProdCats.map((pc) => pc.productId) },
          },
          select: { productId: true },
        });
        const conflictProdIds = new Set(existingTargetLinks.map((pc) => pc.productId));
        const toMove = oldProdCats.filter((pc) => !conflictProdIds.has(pc.productId));
        if (toMove.length > 0) {
          await tx.productCategory.updateMany({
            where: { id: { in: toMove.map((pc) => pc.id) } },
            data: { categoryId: targetByName.id },
          });
        }
        await tx.productCategory.deleteMany({
          where: { categoryId: existing!.id },
        });
      }

      // Reparent children from existing to targetByName (excluding targetByName itself)
      await tx.category.updateMany({
        where: {
          storeId,
          parentId: existing!.id,
          id: { not: targetByName.id },
        },
        data: { parentId: targetByName.id },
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
          ...(resolvedParentId !== undefined ? { parentId: resolvedParentId } : {}),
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
          ...(resolvedParentId !== undefined ? { parentId: resolvedParentId } : {}),
        },
      });
    } else {
      const maxSortRow = await prisma.category.aggregate({
        where: { storeId },
        _max: { sortOrder: true },
      });
      savedCategory = await prisma.category.create({
        data: {
          id: categoryId || newSeedId,
          storeId,
          parentId: resolvedParentId ?? null,
          name: cleanNew || cleanOld,
          sortOrder: (maxSortRow._max.sortOrder ?? -1) + 1,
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

export async function deleteCategoryInRepo(
  prisma: PrismaClient,
  params: {
    storeId: string;
    categoryId?: string | null;
    name?: string | null;
  }
) {
  const { storeId, categoryId, name } = params;
  const cleanId = categoryId ? categoryId.trim() : '';
  const cleanName = name ? name.trim() : '';

  if (!hasDatabaseUrl()) {
    return {
      deletedId: cleanId || null,
      deletedName: cleanName || null,
      deletedImageUrl: null as string | null,
      categories: [] as any[],
    };
  }

  let target = cleanId
    ? await prisma.category.findFirst({ where: { id: cleanId, storeId } })
    : null;
  if (!target && cleanName) {
    target = await prisma.category.findFirst({
      where: { storeId, name: { equals: cleanName, mode: 'insensitive' } },
    });
  }

  if (!target) {
    const categories = await prisma.category.findMany({
      where: { storeId },
      orderBy: { sortOrder: 'asc' },
    });
    return {
      deletedId: null,
      deletedName: cleanName || null,
      deletedImageUrl: null as string | null,
      categories,
    };
  }

  const deletedImageUrl =
    typeof target.imageUrl === 'string' && target.imageUrl.trim() ? target.imageUrl.trim() : null;

  await prisma.$transaction(async (tx) => {
    // Promover subcategorías hijas al padre del nodo eliminado para no dejar subcategorías huérfanas
    await tx.category.updateMany({
      where: { storeId, parentId: target!.id },
      data: { parentId: target!.parentId ?? null },
    });

    // Productos cuya categoría principal es la eliminada: reasignar a su siguiente categoría secundaria o NULL
    const affectedProducts = await tx.product.findMany({
      where: { storeId, categoryId: target!.id },
      select: {
        id: true,
        productCategories: {
          where: { categoryId: { not: target!.id } },
          orderBy: { sortOrder: 'asc' },
          take: 1,
          select: { categoryId: true },
        },
      },
    });
    for (const ap of affectedProducts) {
      const nextPrimaryId = ap.productCategories?.[0]?.categoryId || null;
      await tx.product.update({
        where: { id: ap.id },
        data: { categoryId: nextPrimaryId },
      });
    }

    await tx.productCategory.deleteMany({
      where: { categoryId: target!.id },
    });
    await tx.promotionCategory.deleteMany({
      where: { categoryId: target!.id },
    });
    await tx.category.delete({
      where: { id: target!.id },
    });
  });

  const categories = await prisma.category.findMany({
    where: { storeId },
    orderBy: { sortOrder: 'asc' },
  });

  return {
    deletedId: target.id,
    deletedName: target.name,
    deletedImageUrl,
    categories,
  };
}

export async function createBrandInRepo(
  prisma: PrismaClient,
  storeId: string,
  newId: string,
  name: string,
  opts?: { imageUrl?: string | null }
) {
  const cleanName = name.trim();
  const cleanImageUrl = opts?.imageUrl === undefined ? null : opts.imageUrl;

  if (!hasDatabaseUrl()) {
    const fallbackBrand = {
      id: newId,
      storeId,
      name: cleanName,
      sortOrder: 0,
      isVisible: true,
      imageUrl: cleanImageUrl,
    };
    return { brand: fallbackBrand, brands: [fallbackBrand] };
  }

  const existing = await prisma.brand.findFirst({
    where: { storeId, name: { equals: cleanName, mode: 'insensitive' } },
  });

  let savedBrand: any;
  if (existing) {
    savedBrand =
      opts?.imageUrl !== undefined
        ? await prisma.brand.update({
            where: { id: existing.id },
            data: { imageUrl: cleanImageUrl },
          })
        : existing;
  } else {
    const maxSortRow = await prisma.brand.aggregate({
      where: { storeId },
      _max: { sortOrder: true },
    });
    const nextSortOrder = (maxSortRow._max.sortOrder ?? -1) + 1;
    savedBrand = await prisma.brand.create({
      data: {
        id: newId,
        storeId,
        name: cleanName,
        sortOrder: nextSortOrder,
        isVisible: true,
        imageUrl: cleanImageUrl,
      },
    });
  }

  const brands = await prisma.brand.findMany({
    where: { storeId },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });

  return { brand: savedBrand, brands };
}

export async function updateBrandInRepo(
  prisma: PrismaClient,
  params: {
    storeId: string;
    brandId?: string | null;
    oldName: string;
    newName?: string;
    imageUrl?: string | null;
    newSeedId: string;
  }
) {
  const { storeId, brandId, oldName, newName, imageUrl, newSeedId } = params;
  const cleanOld = oldName.trim();
  const cleanNew = newName ? newName.trim() : '';

  if (!hasDatabaseUrl()) {
    const fallbackBrand = {
      id: brandId || newSeedId,
      storeId,
      name: cleanNew || cleanOld,
      sortOrder: 0,
      isVisible: true,
      imageUrl: imageUrl === undefined ? null : imageUrl,
    };
    return {
      brand: fallbackBrand,
      previousImageUrls: [] as string[],
      brands: [fallbackBrand],
    };
  }

  let existing = brandId
    ? await prisma.brand.findFirst({
        where: { id: brandId, storeId },
      })
    : null;
  if (!existing && cleanOld) {
    existing = await prisma.brand.findFirst({
      where: {
        storeId,
        name: { equals: cleanOld, mode: 'insensitive' },
      },
    });
  }

  const targetByName =
    cleanNew && (!existing || cleanNew.toLowerCase() !== existing.name.trim().toLowerCase())
      ? await prisma.brand.findFirst({
          where: {
            storeId,
            name: { equals: cleanNew, mode: 'insensitive' },
          },
        })
      : null;

  const previousImageUrls: string[] = [];
  let savedBrand: any;

  if (existing && targetByName && targetByName.id !== existing.id) {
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

    savedBrand = await prisma.$transaction(async (tx) => {
      await tx.product.updateMany({
        where: { storeId, brandId: existing!.id },
        data: { brandId: targetByName.id },
      });

      await tx.brand.delete({
        where: { id: existing!.id },
      });

      return tx.brand.update({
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
      savedBrand = await prisma.brand.update({
        where: { id: targetRow.id },
        data: {
          ...(cleanNew ? { name: cleanNew } : {}),
          ...(imageUrl !== undefined ? { imageUrl } : {}),
        },
      });
    } else {
      const maxSortRow = await prisma.brand.aggregate({
        where: { storeId },
        _max: { sortOrder: true },
      });
      savedBrand = await prisma.brand.create({
        data: {
          id: brandId || newSeedId,
          storeId,
          name: cleanNew || cleanOld,
          sortOrder: (maxSortRow._max.sortOrder ?? -1) + 1,
          isVisible: true,
          imageUrl: imageUrl === undefined ? null : imageUrl,
        },
      });
    }
  }

  const brands = await prisma.brand.findMany({
    where: { storeId },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });

  return {
    brand: savedBrand,
    previousImageUrls: Array.from(new Set(previousImageUrls)),
    brands,
  };
}

export async function deleteBrandInRepo(
  prisma: PrismaClient,
  params: {
    storeId: string;
    brandId?: string | null;
    name?: string | null;
  }
) {
  const { storeId, brandId, name } = params;
  const cleanId = brandId ? brandId.trim() : '';
  const cleanName = name ? name.trim() : '';

  if (!hasDatabaseUrl()) {
    return {
      deletedId: cleanId || null,
      deletedName: cleanName || null,
      deletedImageUrl: null as string | null,
      brands: [] as any[],
    };
  }

  let target = cleanId
    ? await prisma.brand.findFirst({ where: { id: cleanId, storeId } })
    : null;
  if (!target && cleanName) {
    target = await prisma.brand.findFirst({
      where: { storeId, name: { equals: cleanName, mode: 'insensitive' } },
    });
  }

  if (!target) {
    const brands = await prisma.brand.findMany({
      where: { storeId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return {
      deletedId: null,
      deletedName: cleanName || null,
      deletedImageUrl: null as string | null,
      brands,
    };
  }

  const deletedImageUrl =
    typeof target.imageUrl === 'string' && target.imageUrl.trim() ? target.imageUrl.trim() : null;

  await prisma.$transaction(async (tx) => {
    await tx.product.updateMany({
      where: { storeId, brandId: target!.id },
      data: { brandId: null },
    });
    await tx.brand.delete({
      where: { id: target!.id },
    });
  });

  const brands = await prisma.brand.findMany({
    where: { storeId },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });

  return {
    deletedId: target.id,
    deletedName: target.name,
    deletedImageUrl,
    brands,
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
              { brand: { name: { contains: filters.search, mode: 'insensitive' } } },
              {
                skus: {
                  some: {
                    OR: [
                      { sku: { contains: filters.search, mode: 'insensitive' } },
                      { barcode: { contains: filters.search, mode: 'insensitive' } },
                    ],
                  },
                },
              },
            ],
          }
        : {}),
    },
    include: {
      category: { select: { id: true, name: true } },
      brand: { select: { id: true, name: true, imageUrl: true } },
      variants: {
        orderBy: { sortOrder: 'asc' },
        include: { options: { orderBy: { sortOrder: 'asc' } } },
      },
      skus: {
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        include: {
          wholesaleTiers: {
            orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
          },
        },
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

export async function resolveCategorySubtreeIdsInRepo(
  prisma: PrismaClient,
  storeId: string,
  categoryName: string
): Promise<string[]> {
  const cleanName = categoryName.trim().toLowerCase();
  if (!cleanName || !hasDatabaseUrl()) return [];
  const allCats = await prisma.category.findMany({
    where: { storeId },
    select: { id: true, name: true, parentId: true },
  });
  const root = allCats.find((c) => c.name.trim().toLowerCase() === cleanName);
  if (!root) return [];
  const ids = new Set<string>([root.id]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const c of allCats) {
      if (c.parentId && ids.has(c.parentId) && !ids.has(c.id)) {
        ids.add(c.id);
        expanded = true;
      }
    }
  }
  return Array.from(ids);
}

export async function findPaginatedCatalogProductsInRepo(
  prisma: PrismaClient,
  storeId: string,
  opts: {
    limit: number;
    cursor?: string | null;
    productId?: string | null;
    search?: string | null;
    category?: string | null;
    includeArchived?: boolean;
  }
) {
  const safeLimit = Math.max(1, Math.min(500, Math.trunc(opts.limit || 50)));
  const cleanProductId = String(opts.productId || '').trim();
  const cleanSearch = String(opts.search || '').trim();
  const cleanCategory = String(opts.category || '').trim();
  const includeArchived = opts.includeArchived !== false;

  const categorySubtreeIds = cleanCategory
    ? await resolveCategorySubtreeIdsInRepo(prisma, storeId, cleanCategory)
    : [];

  const categoryFilterWhere = cleanCategory
    ? categorySubtreeIds.length > 0
      ? {
          OR: [
            { categoryId: { in: categorySubtreeIds } },
            { productCategories: { some: { categoryId: { in: categorySubtreeIds } } } },
          ],
        }
      : {
          OR: [
            { category: { name: { equals: cleanCategory, mode: 'insensitive' } } },
            {
              productCategories: {
                some: { category: { name: { equals: cleanCategory, mode: 'insensitive' } } },
              },
            },
          ],
        }
    : {};

  const searchWhere = cleanSearch
    ? {
        OR: [
          { name: { contains: cleanSearch, mode: 'insensitive' } },
          { sku: { contains: cleanSearch, mode: 'insensitive' } },
          { barcode: { contains: cleanSearch, mode: 'insensitive' } },
          { brand: { name: { contains: cleanSearch, mode: 'insensitive' } } },
          {
            skus: {
              some: {
                OR: [
                  { sku: { contains: cleanSearch, mode: 'insensitive' } },
                  { barcode: { contains: cleanSearch, mode: 'insensitive' } },
                ],
              },
            },
          },
        ],
      }
    : {};

  const where: Record<string, any> = cleanProductId
    ? { storeId, id: cleanProductId }
    : {
        storeId,
        ...(includeArchived ? {} : { isArchived: false }),
        ...((cleanCategory && cleanSearch)
          ? { AND: [categoryFilterWhere, searchWhere] }
          : { ...categoryFilterWhere, ...searchWhere }),
      };

  return measureDb('catalogRepo.findPaginatedCatalogProducts', async () => {
    const [rows, categories, brands, totalCount] = await Promise.all([
      prisma.product.findMany({
        where,
        include: {
          category: { select: { id: true, name: true, parentId: true } },
          brand: { select: { id: true, name: true, imageUrl: true } },
          productCategories: {
            orderBy: { sortOrder: 'asc' },
            include: { category: { select: { id: true, name: true, parentId: true } } },
          },
          variants: {
            orderBy: { sortOrder: 'asc' },
            include: { options: { orderBy: { sortOrder: 'asc' } } },
          },
          skus: {
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            include: {
              wholesaleTiers: {
                orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
              },
            },
          },
          wholesaleTiers: {
            orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
          },
        },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        take: safeLimit + 1,
        ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
      }),
      !opts.cursor && !cleanProductId
        ? prisma.category.findMany({
            where: { storeId },
            orderBy: { sortOrder: 'asc' },
          })
        : Promise.resolve(null),
      !opts.cursor && !cleanProductId
        ? prisma.brand.findMany({
            where: { storeId },
            orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          })
        : Promise.resolve(null),
      !opts.cursor && !cleanProductId ? prisma.product.count({ where }) : Promise.resolve(null),
    ]);

    const hasMore = rows.length > safeLimit;
    const sliced = hasMore ? rows.slice(0, safeLimit) : rows;
    const nextCursor = hasMore && sliced.length > 0 ? sliced[sliced.length - 1].id : null;

    return {
      products: sliced.map((pr: any) => {
        const primaryCatId = pr.categoryId ? String(pr.categoryId) : null;
        const primaryCatName = pr.category?.name || 'General';
        const pcLinks: Array<{ categoryId: string; name: string }> = Array.isArray(pr.productCategories)
          ? pr.productCategories
              .map((pc: any) => ({
                categoryId: String(pc?.categoryId || pc?.category?.id || ''),
                name: String(pc?.category?.name || ''),
              }))
              .filter((x: any) => x.categoryId && x.name)
          : [];
        const categoryIds = Array.from(
          new Set([primaryCatId, ...pcLinks.map((x) => x.categoryId)].filter(Boolean) as string[])
        );
        const categoryNames = Array.from(
          new Set([primaryCatName, ...pcLinks.map((x) => x.name)].filter(Boolean))
        );
        return {
          id: pr.id,
          storeId: pr.storeId,
          categoryId: primaryCatId,
          categoryIds,
          categoryNames,
          brandId: pr.brandId ? String(pr.brandId) : null,
          brandName: pr.brand?.name || null,
          name: pr.name,
          price: Number(pr.price),
          categoryName: primaryCatName,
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
          wholesaleStepQuantity: Number(pr.wholesaleStepQuantity) || 1,
          wholesaleMinMessage: pr.wholesaleMinMessage || null,
          wholesaleSumVariants: pr.wholesaleSumVariants !== false,
          wholesaleTiers: Array.isArray(pr.wholesaleTiers)
            ? pr.wholesaleTiers.map((wt: any) => ({
                id: wt.id,
                minQuantity: Number(wt.minQuantity),
                discountType: wt.discountType === 'percent' ? 'percent' : 'fixed',
                unitPrice: Number(wt.unitPrice),
                discountPercent: wt.discountPercent != null ? Number(wt.discountPercent) : null,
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
                isCombinable: Boolean(pv.isCombinable) && pv.selectionType === 'una',
                selectionType: pv.selectionType,
                minSelections: pv.minSelections ?? null,
                maxSelections: pv.maxSelections ?? null,
                sortOrder: pv.sortOrder ?? 0,
                options: Array.isArray(pv.options)
                  ? pv.options.map((opt: any) => {
                      const optImgs = resolveVariantOptionImages(opt);
                      return {
                        ...opt,
                        images: optImgs,
                        imageUrl: optImgs[0] ?? null,
                      };
                    })
                  : [],
              }))
            : [],
          skus: Array.isArray(pr.skus)
            ? pr.skus.map((ps: any) => {
                const skuImgs = resolveVariantOptionImages(ps);
                return {
                  id: ps.id,
                  combinationKey: ps.combinationKey,
                  optionIds: Array.isArray(ps.optionIds) ? ps.optionIds : [],
                  label: ps.label || '',
                  price: Number(ps.price) || 0,
                  hasStock: ps.hasStock !== false,
                  manageStock: Boolean(ps.manageStock),
                  stockQuantity: ps.stockQuantity ?? null,
                  visible: ps.visible !== false,
                  sku: ps.sku || null,
                  barcode: ps.barcode || null,
                  images: skuImgs,
                  imageUrl: skuImgs[0] ?? null,
                  sortOrder: ps.sortOrder ?? 0,
                  wholesaleTiers: Array.isArray(ps.wholesaleTiers)
                    ? ps.wholesaleTiers.map((wt: any) => ({
                        id: wt.id,
                        minQuantity: Number(wt.minQuantity),
                        discountType: wt.discountType === 'percent' ? 'percent' : 'fixed',
                        unitPrice: Number(wt.unitPrice),
                        discountPercent: wt.discountPercent != null ? Number(wt.discountPercent) : null,
                        sortOrder: wt.sortOrder ?? 0,
                      }))
                    : [],
                };
              })
            : [],
        };
      }),
      categories: Array.isArray(categories) ? categories : undefined,
      brands: Array.isArray(brands) ? brands : undefined,
      nextCursor,
      hasMore,
      totalCount: typeof totalCount === 'number' ? totalCount : undefined,
    };
  });
}
