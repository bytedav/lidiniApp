import type { PrismaClient } from '@prisma/client';
import { resolveVariantOptionImages } from '../../../lib/variantImages';
import { buildSkuCombinationKey, resolveSkuImages } from '../../../lib/variantCombinations';
import { normalizeWholesaleTierList } from '../../../lib/wholesalePricing';
import { bumpStoreEtagVersion, domainEventBus } from '../../core';
import { publishStoreInvalidate } from '../../chatbot/chatbotRealtime';
import {
  applyBulkProductPriceUpdatesInRepo,
  type BulkProductColumnArrays,
  createBrandInRepo,
  createCategoryInRepo,
  deleteBrandInRepo,
  deleteCategoryInRepo,
  deleteProductAndCleanupCategoriesInRepo,
  deleteProductsBulkAndCleanupInRepo,
  executeBulkProductSyncSqlInRepo,
  type ExistingProductOwnerInfo,
  findCatalogProductsInRepo,
  findExistingProductsForBulkInRepo,
  findProductForStatusOrStockInRepo,
  findProductsForPriceAdjustmentInRepo,
  findProductVariantsSnapshotInRepo,
  recordProductPriceHistoryInRepo,
  recordStockMovementsInRepo,
  renameCategoryInRepo,
  reorderCatalogInRepo,
  resolveOrCreateBrandsInRepo,
  sanitizeProductBadges,
  syncBulkProductCategoriesInRepo,
  syncProductPostOpsInRepo,
  updateBrandInRepo,
  updateCategoryInRepo,
  updateProductStatusOrStockInRepo,
  upsertBulkCategoriesInRepo,
  upsertSingleProductRowInRepo,
} from './catalogRepo';

export { sanitizeProductBadges };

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

  const deletedCatImgs = await deleteProductAndCleanupCategoriesInRepo(
    prisma,
    productId,
    resolvedStoreId
  );

  const mediaToCleanup = [
    ...(Array.isArray(existingImages) ? existingImages : []),
    ...deletedCatImgs,
  ].filter(Boolean);
  if (mediaToCleanup.length > 0) {
    setImmediate(() => {
      void deleteUnreferencedMediaUrls(mediaToCleanup).catch(() => {});
    });
  }

  if (resolvedStoreId || cleanSlug) {
    invalidateStoreLookupCache(resolvedStoreId || cleanSlug);
  }
  if (resolvedStoreId) {
    publishStoreInvalidate(resolvedStoreId, ['catalog'], productId);
  }

  return { success: true, deleted: true, productId };
}

/**
 * Elimina múltiples productos de una tienda en una sola consulta SQL CTE,
 * desvincula order_items y programa limpieza de medios/límites post-respuesta.
 */
export async function deleteCatalogProductsBulk(
  deps: CatalogServiceDeps,
  params: {
    productIds: string[];
    resolvedStoreId: string;
    existingImages?: string[];
    cleanSlug?: string;
  }
) {
  const { prisma, invalidateStoreLookupCache, deleteUnreferencedMediaUrls } = deps;
  const uniqueIds = Array.from(new Set(params.productIds.filter(Boolean)));
  for (const id of uniqueIds) {
    deletedProductIds.add(id);
  }

  const deletedCatImgs = await deleteProductsBulkAndCleanupInRepo(
    prisma,
    uniqueIds,
    params.resolvedStoreId
  );

  const mediaToCleanup = [
    ...(Array.isArray(params.existingImages) ? params.existingImages : []),
    ...deletedCatImgs,
  ].filter(Boolean);
  if (mediaToCleanup.length > 0) {
    setImmediate(() => {
      void deleteUnreferencedMediaUrls(mediaToCleanup).catch(() => {});
    });
  }

  if (params.resolvedStoreId || params.cleanSlug) {
    invalidateStoreLookupCache(params.resolvedStoreId || params.cleanSlug);
  }
  if (params.resolvedStoreId) {
    publishStoreInvalidate(params.resolvedStoreId, ['catalog']);
  }

  return { success: true, deletedCount: uniqueIds.length, productIds: uniqueIds };
}

/**
 * Sincroniza (upsert) un producto individual con sus variantes, opciones, límites e imágenes.
 */
export async function syncCatalogProduct(
  deps: CatalogServiceDeps,
  params: {
    storeId: string;
    product: any;
    existingProdOwner: ExistingProductOwnerInfo | null;
    actorLabel?: string;
  }
) {
  const { prisma, invalidateStoreLookupCache, deleteUnreferencedMediaUrls } = deps;
  const { storeId, product, existingProdOwner, actorLabel = 'Tienda' } = params;
  const hasDatabase = hasDatabaseUrl();

  const categoryName = (product.category || 'General').trim() || 'General';
  const catSeedId = `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const hasBrandInput = 'brand' in product || 'brandId' in product;
  const cleanBrandName = typeof product.brand === 'string' ? product.brand.trim() : '';
  const requestedBrandId =
    typeof product.brandId === 'string' && product.brandId.trim() ? product.brandId.trim() : null;
  let resolvedBrandId: string | null = null;
  let resolvedBrandName: string | null = cleanBrandName || null;
  if (hasBrandInput) {
    if (cleanBrandName) {
      const { brands: storeBrands, brandIdByLower } = await resolveOrCreateBrandsInRepo(
        prisma,
        storeId,
        [cleanBrandName]
      );
      resolvedBrandId = brandIdByLower.get(cleanBrandName.toLowerCase()) || null;
      const matched = storeBrands.find((b) => b.id === resolvedBrandId);
      if (matched) resolvedBrandName = matched.name;
    } else if (requestedBrandId && hasDatabase) {
      const existingBrand = await prisma.brand.findFirst({
        where: { id: requestedBrandId, storeId },
        select: { id: true, name: true },
      });
      resolvedBrandId = existingBrand?.id || null;
      resolvedBrandName = existingBrand?.name || null;
    } else if (requestedBrandId) {
      resolvedBrandId = requestedBrandId;
    } else {
      resolvedBrandId = null;
      resolvedBrandName = null;
    }
  }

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

  const hasVariantsArray = Array.isArray(product.variants);
  const hasVariantsInput = hasVariantsArray && product.variants.length > 0;
  const hasSkusArray = Array.isArray(product.skus);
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
  const incomingSkuIds = hasSkusArray
    ? product.skus
        .map((s: any) => s?.id)
        .filter((id: any): id is string => typeof id === 'string' && id.length > 0)
    : [];

  const hasExplicitSortOrder =
    typeof product.sortOrder === 'number' && Number.isFinite(product.sortOrder);
  const explicitSortOrder = hasExplicitSortOrder ? Math.trunc(product.sortOrder) : null;
  const numericPrice = Number(product.price) || 0;
  const nextStockQty = tracksStock ? (product.stockQuantity ?? null) : null;

  const wholesaleMinQuantity =
    product.wholesaleMinQuantity !== undefined &&
    product.wholesaleMinQuantity !== null &&
    Number.isFinite(Number(product.wholesaleMinQuantity))
      ? Math.max(1, Math.min(100000, Math.trunc(Number(product.wholesaleMinQuantity))))
      : 1;
  const wholesaleStepQuantity =
    product.wholesaleStepQuantity !== undefined &&
    product.wholesaleStepQuantity !== null &&
    Number.isFinite(Number(product.wholesaleStepQuantity))
      ? Math.max(1, Math.min(100000, Math.trunc(Number(product.wholesaleStepQuantity))))
      : 1;
  const wholesaleMinMessage =
    typeof product.wholesaleMinMessage === 'string' && product.wholesaleMinMessage.trim()
      ? product.wholesaleMinMessage.trim().slice(0, 500)
      : null;
  const wholesaleSumVariants =
    product.wholesaleSumVariants !== undefined ? Boolean(product.wholesaleSumVariants) : true;

  const resolvedProductType = product.productType || 'Disponible:';
  const coercedIsAvailable =
    resolvedProductType === 'Oculto:' || resolvedProductType === 'Sin stock:'
      ? false
      : product.isAvailable ?? true;

  const shouldSnapshotVariants =
    hasVariantsInput || hasSkusArray || Boolean(existingProdOwner && hasVariantsArray);
  const [saved, variantsSnapshot] = await Promise.all([
    upsertSingleProductRowInRepo(prisma, {
      catSeedId,
      storeId,
      categoryName,
      brandId: resolvedBrandId,
      shouldUpdateBrand: hasBrandInput,
      productId: product.id,
      name: product.name,
      numericPrice,
      description: product.description || '',
      finalImgs,
      productType: resolvedProductType,
      isAvailable: coercedIsAvailable,
      hasStock: tracksStock ? (nextStockQty !== null ? nextStockQty > 0 : Boolean(hasStk)) : hasStk,
      nextStockQty,
      manageStock: tracksStock ? (product.manageStock ?? false) : false,
      previousPrice:
        isPromo &&
        product.previousPrice !== undefined &&
        product.previousPrice !== null &&
        Number.isFinite(Number(product.previousPrice))
          ? Number(product.previousPrice)
          : null,
      isFeatured: Boolean(product.isFeatured),
      badges: sanitizeProductBadges(product.badges),
      isArchived: product.isArchived ?? false,
      weight: product.weight || null,
      depth: product.depth || null,
      height: product.height || null,
      width: product.width || null,
      explicitSortOrder,
      sku: product.sku ? String(product.sku).trim() : null,
      barcode: product.barcode ? String(product.barcode).trim() : null,
      wholesaleMinQuantity,
      wholesaleStepQuantity,
      wholesaleMinMessage,
      wholesaleSumVariants,
    }),
    shouldSnapshotVariants
      ? findProductVariantsSnapshotInRepo(
          prisma,
          product.id,
          incomingVarIds,
          incomingOptIds,
          incomingSkuIds
        )
      : Promise.resolve([[], [], [], [], []] as const),
  ]);

  const [existingVariants, foreignVariants, foreignOptions, existingSkus, foreignSkus] =
    variantsSnapshot;

  let variantsPayload: Parameters<typeof syncProductPostOpsInRepo>[1]['variantsPayload'] = null;
  let skusPayload: Parameters<typeof syncProductPostOpsInRepo>[1]['skusPayload'] = null;
  const keptVariantImageUrls: string[] = [];
  const keptSkuImageUrls: string[] = [];
  const optIdRemap = new Map<string, string>();
  const combinableOptionNameMap = new Map<string, string>();
  let combinableAxesCount = 0;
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
    const vCombinable: boolean[] = [];
    const vSelType: string[] = [];
    const vMinSel: Array<number | null> = [];
    const vMaxSel: Array<number | null> = [];
    const vSort: number[] = [];

    const oIds: string[] = [];
    const oVarIds: string[] = [];
    const oNames: string[] = [];
    const oPrices: number[] = [];
    const oHasStk: boolean[] = [];
    const oMgrStk: boolean[] = [];
    const oStkQty: Array<number | null> = [];
    const oVis: boolean[] = [];
    const oSort: number[] = [];
    const oSkus: Array<string | null> = [];
    const oBarcodes: Array<string | null> = [];
    const oImageUrls: Array<string | null> = [];
    const oImagesJson: string[] = [];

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
      const selType = v.selectionType || 'una';
      const isComb = Boolean(v.isCombinable) && selType === 'una';
      if (isComb && Array.isArray(v.options) && v.options.length > 0) {
        combinableAxesCount += 1;
      }

      vIds.push(resolvedVId);
      vTitles.push(safeTitle);
      vReq.push(isComb ? true : v.isRequired ?? false);
      vCombinable.push(isComb);
      vSelType.push(selType);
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

          const originalOptId = typeof opt?.id === 'string' ? opt.id.trim() : '';
          const rawOptId =
            originalOptId && !foreignOptIdSet.has(originalOptId)
              ? originalOptId
              : `opt_${nowTs}_${rand}_${vIdx}_${oIdx}`;
          const resolvedOptId = optById.get(rawOptId) || optByName.get(safeOptName) || rawOptId;
          if (originalOptId) {
            optIdRemap.set(originalOptId, resolvedOptId);
          }
          optIdRemap.set(resolvedOptId, resolvedOptId);
          if (isComb) {
            combinableOptionNameMap.set(resolvedOptId, safeOptName);
          }

          const optManageStk =
            opt.manageStock !== undefined
              ? Boolean(opt.manageStock)
              : Boolean(opt.hasStock && opt.stockQuantity !== undefined && opt.stockQuantity !== null);
          const optQty = optManageStk
            ? opt.stockQuantity !== undefined && opt.stockQuantity !== null && Number.isFinite(Number(opt.stockQuantity))
              ? Math.max(0, Math.trunc(Number(opt.stockQuantity)))
              : 0
            : null;
          const optHasStk = optManageStk ? (optQty ?? 0) > 0 : opt.hasStock ?? true;
          const cleanOptImgs = resolveVariantOptionImages(opt);
          const cleanOptImg = cleanOptImgs[0] ?? null;
          for (const imgUrl of cleanOptImgs) {
            keptVariantImageUrls.push(imgUrl);
          }

          oIds.push(resolvedOptId);
          oVarIds.push(resolvedVId);
          oNames.push(safeOptName);
          oPrices.push(Number(opt.price) || 0);
          oHasStk.push(optHasStk);
          oMgrStk.push(optManageStk);
          oStkQty.push(optQty);
          oVis.push(opt.visible ?? true);
          oSort.push(oIdx);
          oSkus.push(opt.sku ? String(opt.sku).trim() : null);
          oBarcodes.push(opt.barcode ? String(opt.barcode).trim() : null);
          oImageUrls.push(cleanOptImg);
          oImagesJson.push(JSON.stringify(cleanOptImgs));
        });
      }
    });

    if (vIds.length > 0) {
      variantsPayload = {
        vIds,
        vTitles,
        vReq,
        vCombinable,
        vSelType,
        vMinSel,
        vMaxSel,
        vSort,
        oIds,
        oVarIds,
        oNames,
        oPrices,
        oHasStk,
        oMgrStk,
        oStkQty,
        oVis,
        oSort,
        oSkus,
        oBarcodes,
        oImageUrls,
        oImagesJson,
      };
    }
  }

  let skuWholesaleTiersPayload:
    | Parameters<typeof syncProductPostOpsInRepo>[1]['skuWholesaleTiersPayload']
    | undefined = undefined;
  if (hasSkusArray && hasDatabase && combinableAxesCount > 0) {
    const nowTsSku = Date.now();
    const randSku = Math.random().toString(36).slice(2, 6);
    const foreignSkuIdSet = new Set((foreignSkus || []).map((fs: any) => fs.id));
    const existingSkuById = new Map((existingSkus || []).map((es: any) => [es.id, es.id]));
    const existingSkuByKey = new Map(
      (existingSkus || []).map((es: any) => [es.combinationKey, es.id])
    );
    const seenCombKeys = new Set<string>();

    const sIds: string[] = [];
    const sCombKeys: string[] = [];
    const sOptIdsJson: string[] = [];
    const sLabels: string[] = [];
    const sPrices: number[] = [];
    const sHasStk: boolean[] = [];
    const sMgrStk: boolean[] = [];
    const sStkQty: Array<number | null> = [];
    const sVis: boolean[] = [];
    const sSkus: Array<string | null> = [];
    const sBarcodes: Array<string | null> = [];
    const sImageUrls: Array<string | null> = [];
    const sImagesJson: string[] = [];
    const sSorts: number[] = [];

    const syncSkuIds: string[] = [];
    const stIds: string[] = [];
    const stSkuIds: string[] = [];
    const stMinQtys: number[] = [];
    const stDiscountTypes: Array<'fixed' | 'percent'> = [];
    const stUnitPrices: number[] = [];
    const stDiscountPercents: Array<number | null> = [];
    const stSorts: number[] = [];

    product.skus.forEach((rawSku: any, sIdx: number) => {
      if (!rawSku) return;
      const rawOptIds = Array.isArray(rawSku.optionIds)
        ? rawSku.optionIds.map((id: any) => String(id || '').trim()).filter(Boolean)
        : [];
      const mappedOptIds = rawOptIds
        .map((id: string) => optIdRemap.get(id) || id)
        .filter((id: string) => combinableOptionNameMap.has(id));
      const uniqueMappedOptIds = Array.from(new Set<string>(mappedOptIds));
      if (uniqueMappedOptIds.length !== combinableAxesCount) return;

      const combKey = buildSkuCombinationKey(uniqueMappedOptIds);
      if (!combKey || seenCombKeys.has(combKey)) return;
      seenCombKeys.add(combKey);

      const rawSkuId =
        typeof rawSku.id === 'string' && rawSku.id.trim() && !foreignSkuIdSet.has(rawSku.id.trim())
          ? rawSku.id.trim()
          : `sku_${nowTsSku}_${randSku}_${sIdx}`;
      const resolvedSkuId =
        existingSkuById.get(rawSkuId) || existingSkuByKey.get(combKey) || rawSkuId;

      const derivedLabel = uniqueMappedOptIds
        .map((oid) => combinableOptionNameMap.get(oid) || oid)
        .join(' / ');
      const skuManageStk =
        rawSku.manageStock !== undefined
          ? Boolean(rawSku.manageStock)
          : Boolean(
              rawSku.hasStock &&
                rawSku.stockQuantity !== undefined &&
                rawSku.stockQuantity !== null
            );
      const skuQty = skuManageStk
        ? rawSku.stockQuantity !== undefined &&
          rawSku.stockQuantity !== null &&
          Number.isFinite(Number(rawSku.stockQuantity))
          ? Math.max(0, Math.trunc(Number(rawSku.stockQuantity)))
          : 0
        : null;
      const skuHasStk = skuManageStk ? (skuQty ?? 0) > 0 : rawSku.hasStock !== false;
      const cleanSkuImgs = resolveSkuImages(rawSku);
      for (const imgUrl of cleanSkuImgs) {
        keptSkuImageUrls.push(imgUrl);
      }

      sIds.push(resolvedSkuId);
      sCombKeys.push(combKey);
      sOptIdsJson.push(JSON.stringify(uniqueMappedOptIds));
      sLabels.push(String(rawSku.label || derivedLabel || '').trim() || derivedLabel);
      sPrices.push(Math.max(0, Number(rawSku.price) || 0));
      sHasStk.push(skuHasStk);
      sMgrStk.push(skuManageStk);
      sStkQty.push(skuQty);
      sVis.push(rawSku.visible !== false);
      sSkus.push(rawSku.sku ? String(rawSku.sku).trim() : null);
      sBarcodes.push(rawSku.barcode ? String(rawSku.barcode).trim() : null);
      sImageUrls.push(cleanSkuImgs[0] ?? null);
      sImagesJson.push(JSON.stringify(cleanSkuImgs));
      sSorts.push(sIdx);

      if (Array.isArray(rawSku.wholesaleTiers)) {
        syncSkuIds.push(resolvedSkuId);
        const normSkuTiers = normalizeWholesaleTierList(rawSku.wholesaleTiers);
        normSkuTiers.forEach((tier, tIdx) => {
          const tierId = tier.id || `swt_${nowTsSku}_${randSku}_${sIdx}_${tIdx}`;
          stIds.push(tierId);
          stSkuIds.push(resolvedSkuId);
          stMinQtys.push(tier.minQuantity);
          stDiscountTypes.push(tier.discountType);
          stUnitPrices.push(tier.unitPrice);
          stDiscountPercents.push(tier.discountPercent);
          stSorts.push(tIdx);
        });
      }
    });

    if (sIds.length > 0) {
      skusPayload = {
        sIds,
        sCombKeys,
        sOptIdsJson,
        sLabels,
        sPrices,
        sHasStk,
        sMgrStk,
        sStkQty,
        sVis,
        sSkus,
        sBarcodes,
        sImageUrls,
        sImagesJson,
        sSorts,
      };
      if (syncSkuIds.length > 0) {
        skuWholesaleTiersPayload = {
          syncSkuIds,
          stIds,
          stSkuIds,
          stMinQtys,
          stDiscountTypes,
          stUnitPrices,
          stDiscountPercents,
          stSorts,
        };
      }
    }
  }

  let wholesaleTiersPayload:
    | Parameters<typeof syncProductPostOpsInRepo>[1]['wholesaleTiersPayload']
    | undefined = undefined;
  if (Array.isArray(product.wholesaleTiers) && hasDatabase) {
    const nowTs = Date.now();
    const rand = Math.random().toString(36).slice(2, 6);
    const sortedTiers = normalizeWholesaleTierList(product.wholesaleTiers).map((t, idx) => ({
      ...t,
      id: t.id || `wt_${nowTs}_${rand}_${idx}`,
      sortOrder: idx,
    }));
    wholesaleTiersPayload = {
      tIds: sortedTiers.map((t) => t.id),
      tMinQtys: sortedTiers.map((t) => t.minQuantity),
      tDiscountTypes: sortedTiers.map((t) => t.discountType),
      tUnitPrices: sortedTiers.map((t) => t.unitPrice),
      tDiscountPercents: sortedTiers.map((t) => t.discountPercent),
      tSorts: sortedTiers.map((t) => t.sortOrder),
    };
  }

  const extraCategoryIds: string[] = Array.isArray(product.categoryIds)
    ? product.categoryIds.map((id: any) => String(id || '').trim()).filter(Boolean)
    : [];
  const extraCategoryNames: string[] = Array.isArray(product.categories)
    ? product.categories.map((n: any) => String(n || '').trim()).filter(Boolean)
    : [];

  const shouldPruneSkus =
    hasSkusArray || (hasVariantsArray && combinableAxesCount === 0);

  const deletedCatImgs = await syncProductPostOpsInRepo(prisma, {
    storeId,
    productId: product.id,
    primaryCategoryId: (saved as any)?.categoryId ? String((saved as any).categoryId) : null,
    extraCategoryIds,
    extraCategoryNames,
    pruneMissingVariants: hasVariantsArray,
    variantsPayload,
    pruneMissingSkus: shouldPruneSkus,
    skusPayload,
    wholesaleTiersPayload,
    skuWholesaleTiersPayload,
  });

  const removedMediaUrls: string[] = [...deletedCatImgs];
  if (existingProdOwner?.images?.length) {
    const keptImageSet = new Set(finalImgs.map((u: string) => u.trim()));
    for (const u of existingProdOwner.images) {
      if (typeof u === 'string' && u.trim() && !keptImageSet.has(u.trim())) {
        removedMediaUrls.push(u.trim());
      }
    }
  }
  if (hasVariantsArray && existingVariants.length > 0) {
    const keptVarImgSet = new Set(keptVariantImageUrls.map((u) => u.trim()));
    for (const ev of existingVariants) {
      for (const eo of ev.options || []) {
        for (const oldUrl of resolveVariantOptionImages(eo as any)) {
          if (oldUrl && !keptVarImgSet.has(oldUrl)) {
            removedMediaUrls.push(oldUrl);
          }
        }
      }
    }
  }
  if (shouldPruneSkus && Array.isArray(existingSkus) && existingSkus.length > 0) {
    const keptSkuImgSet = new Set(keptSkuImageUrls.map((u) => u.trim()));
    for (const es of existingSkus) {
      for (const oldUrl of resolveSkuImages(es as any)) {
        if (oldUrl && !keptSkuImgSet.has(oldUrl)) {
          removedMediaUrls.push(oldUrl);
        }
      }
    }
  }
  if (removedMediaUrls.length > 0) {
    setImmediate(() => {
      void deleteUnreferencedMediaUrls(removedMediaUrls).catch(() => {});
    });
  }

  invalidateStoreLookupCache(storeId);

  const nowIso = new Date().toISOString();
  if (
    existingProdOwner &&
    existingProdOwner.price !== undefined &&
    existingProdOwner.price !== null &&
    Number(existingProdOwner.price) !== numericPrice
  ) {
    void recordProductPriceHistoryInRepo(prisma, [
      {
        storeId,
        productId: product.id,
        oldPrice: Number(existingProdOwner.price),
        newPrice: numericPrice,
        actorType: actorLabel.toLowerCase().includes('ia') ? 'agent' : 'panel',
        actorLabel,
        reason: 'Edición de producto',
      },
    ]);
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
    const delta = oldStk !== null && newStk !== null ? newStk - oldStk : Number(newStk || 0);
    void recordStockMovementsInRepo(prisma, [
      {
        storeId,
        productId: product.id,
        delta,
        previousQty: oldStk,
        newQty: newStk,
        movementType: 'manual_edit',
        actorType: actorLabel.toLowerCase().includes('ia') ? 'agent' : 'panel',
        actorLabel,
        notes: 'Edición de producto',
      },
    ]);
    void domainEventBus.emit(
      'product.stock_changed',
      {
        storeId,
        productId: product.id,
        productName: String(product.name || ''),
        oldStock: oldStk,
        newStock: nextStockQty ?? null,
        delta: oldStk !== null && nextStockQty !== null ? nextStockQty - oldStk : null,
        source: 'manual',
        actor: actorLabel,
        changedAt: nowIso,
      },
      'catalog'
    );
  } else if (
    !(
      existingProdOwner &&
      existingProdOwner.price !== undefined &&
      existingProdOwner.price !== null &&
      Number(existingProdOwner.price) !== numericPrice
    )
  ) {
    publishStoreInvalidate(storeId, ['catalog'], product.id);
  }

  return {
    success: true,
    product: {
      ...saved,
      categoryName,
      categories: Array.from(new Set([categoryName, ...extraCategoryNames])),
      ...(hasBrandInput ? { brandId: resolvedBrandId, brandName: resolvedBrandName } : {}),
    },
  };
}

function buildBulkProductArrays(
  list: any[],
  catIdByName: Map<string, string>,
  brandOpts: {
    brandIdByLower: Map<string, string>;
    validStoreBrandIds: Set<string>;
    existingById: Map<string, { brandId?: string | null }>;
  }
): BulkProductColumnArrays {
  const ids: string[] = [];
  const catIds: Array<string | null> = [];
  const brandIds: Array<string | null> = [];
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

  const catIdByLower = new Map<string, string>();
  for (const [name, id] of catIdByName.entries()) {
    catIdByLower.set(name.trim().toLowerCase(), id);
  }

  for (const p of list) {
    const catName = String(p.category || 'General').trim() || 'General';
    let resolvedBulkBrandId: string | null = null;
    if ('brand' in p || 'brandId' in p) {
      const cleanB = typeof p.brand === 'string' ? p.brand.trim() : '';
      const rawBId = typeof p.brandId === 'string' ? p.brandId.trim() : '';
      if (cleanB) {
        resolvedBulkBrandId = brandOpts.brandIdByLower.get(cleanB.toLowerCase()) || null;
      } else if (rawBId && brandOpts.validStoreBrandIds.has(rawBId)) {
        resolvedBulkBrandId = rawBId;
      } else {
        resolvedBulkBrandId = null;
      }
    } else {
      resolvedBulkBrandId = brandOpts.existingById.get(String(p.id))?.brandId ?? null;
    }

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

    const resolvedBulkType = p.productType || 'Disponible:';
    const coercedBulkAvail =
      resolvedBulkType === 'Oculto:' || resolvedBulkType === 'Sin stock:'
        ? false
        : p.isAvailable ?? true;
    const bulkQty = tracksStock ? (p.stockQuantity ?? null) : null;

    ids.push(String(p.id));
    catIds.push(catIdByName.get(catName) || catIdByLower.get(catName.toLowerCase()) || null);
    brandIds.push(resolvedBulkBrandId);
    names.push(String(p.name || 'Producto'));
    prices.push(Number(p.price) || 0);
    descs.push(p.description || '');
    imgsJson.push(JSON.stringify(finalImgs));
    pTypes.push(resolvedBulkType);
    avails.push(coercedBulkAvail);
    hasStks.push(tracksStock ? (bulkQty !== null ? Number(bulkQty) > 0 : Boolean(hasStk)) : hasStk);
    stkQtys.push(bulkQty);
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
    badgesJson.push(JSON.stringify(sanitizeProductBadges(p.badges)));
    archFlags.push(p.isArchived ?? false);
    weights.push(p.weight || null);
    depths.push(p.depth || null);
    heights.push(p.height || null);
    widths.push(p.width || null);
    skus.push(typeof p.sku === 'string' && p.sku.trim() ? p.sku.trim() : null);
    barcodes.push(typeof p.barcode === 'string' && p.barcode.trim() ? p.barcode.trim() : null);
    sorts.push(
      typeof p.sortOrder === 'number' && Number.isFinite(p.sortOrder)
        ? Math.trunc(p.sortOrder)
        : null
    );
  }

  return {
    ids,
    catIds,
    brandIds,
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
  const existingProds = await findExistingProductsForBulkInRepo(prisma, prodIds);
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

  const uniqueCatNamesByLower = new Map<string, string>();
  for (const p of filtered) {
    const primaryName = String(p.category || 'General').trim() || 'General';
    if (!uniqueCatNamesByLower.has(primaryName.toLowerCase())) {
      uniqueCatNamesByLower.set(primaryName.toLowerCase(), primaryName);
    }
    if (Array.isArray(p.categories)) {
      for (const extraName of p.categories) {
        const cleanExtra = String(extraName || '').trim();
        if (cleanExtra && !uniqueCatNamesByLower.has(cleanExtra.toLowerCase())) {
          uniqueCatNamesByLower.set(cleanExtra.toLowerCase(), cleanExtra);
        }
      }
    }
  }
  const uniqueCatNames = Array.from(uniqueCatNamesByLower.values());

  if (hasDatabaseUrl()) {
    const catSeedIds = uniqueCatNames.map(
      (_, idx) => `cat_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`
    );
    const catRows = await upsertBulkCategoriesInRepo(prisma, storeId, catSeedIds, uniqueCatNames);
    const catIdByName = new Map(catRows.map((c) => [c.name, c.id]));
    const catIdByLower = new Map(catRows.map((c) => [c.name.trim().toLowerCase(), c.id]));

    const hasExplicitCategoryIds = filtered.some(
      (p: any) => Array.isArray(p.categoryIds) && p.categoryIds.length > 0
    );
    const validStoreCategoryIds = hasExplicitCategoryIds
      ? new Set(
          (
            await prisma.category.findMany({
              where: { storeId },
              select: { id: true },
            })
          ).map((c) => c.id)
        )
      : new Set<string>(catRows.map((c) => c.id));

    const uniqueBrandNames = Array.from(
      new Set(
        filtered
          .map((p: any) => (typeof p.brand === 'string' ? p.brand.trim() : ''))
          .filter(Boolean)
      )
    );
    const { brands: storeBrands, brandIdByLower } = await resolveOrCreateBrandsInRepo(
      prisma,
      storeId,
      uniqueBrandNames
    );
    const validStoreBrandIds = new Set(storeBrands.map((b) => b.id));
    const brandOpts = { brandIdByLower, validStoreBrandIds, existingById };

    const toUpdate = filtered.filter((p: any) => existingIdSet.has(String(p.id)));
    const toInsert = filtered.filter((p: any) => !existingIdSet.has(String(p.id)));

    const deletedBulkCatImgs = await executeBulkProductSyncSqlInRepo(
      prisma,
      storeId,
      toUpdate.length > 0 ? buildBulkProductArrays(toUpdate, catIdByName, brandOpts) : null,
      toInsert.length > 0 ? buildBulkProductArrays(toInsert, catIdByName, brandOpts) : null
    );

    const bulkCategoryLinks: Array<{ productId: string; categoryId: string; sortOrder: number }> =
      [];
    for (const p of filtered) {
      const prodId = String(p.id);
      const primaryName = String(p.category || 'General').trim() || 'General';
      const primaryId = catIdByName.get(primaryName) || catIdByLower.get(primaryName.toLowerCase());
      const orderedIds: string[] = [];
      const seenIds = new Set<string>();
      const pushId = (cid: string | undefined) => {
        if (cid && !seenIds.has(cid)) {
          seenIds.add(cid);
          orderedIds.push(cid);
        }
      };
      pushId(primaryId);
      if (Array.isArray(p.categoryIds)) {
        for (const rawId of p.categoryIds) {
          const cleanId = String(rawId || '').trim();
          if (cleanId && validStoreCategoryIds.has(cleanId)) pushId(cleanId);
        }
      }
      if (Array.isArray(p.categories)) {
        for (const rawName of p.categories) {
          const cleanName = String(rawName || '').trim().toLowerCase();
          if (cleanName) pushId(catIdByLower.get(cleanName));
        }
      }
      orderedIds.forEach((cid, idx) => {
        bulkCategoryLinks.push({ productId: prodId, categoryId: cid, sortOrder: idx });
      });
    }
    if (bulkCategoryLinks.length > 0) {
      await syncBulkProductCategoriesInRepo(prisma, bulkCategoryLinks);
    }

    const removedBulkImages: string[] = [...deletedBulkCatImgs];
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
      setImmediate(() => {
        void deleteUnreferencedMediaUrls(removedBulkImages).catch(() => {});
      });
    }

    const nowIso = new Date().toISOString();
    const bulkPriceLogs: Parameters<typeof recordProductPriceHistoryInRepo>[1] = [];
    const bulkStockLogs: Parameters<typeof recordStockMovementsInRepo>[1] = [];
    const bulkBatchId = `bulk_${Date.now()}`;

    for (const p of toUpdate) {
      const prev = existingById.get(String(p.id));
      if (!prev) continue;
      const oldPrice = Number(prev.price || 0);
      const newPrice = Number(p.price) || 0;
      if (oldPrice !== newPrice) {
        bulkPriceLogs.push({
          storeId,
          productId: prev.id,
          oldPrice,
          newPrice,
          actorType: actorLabel.toLowerCase().includes('ia') ? 'agent' : 'panel',
          actorLabel,
          reason: 'Sincronización masiva',
          batchId: bulkBatchId,
        });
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
        const delta = oldStk !== null && newStk !== null ? newStk - oldStk : Number(newStk || 0);
        bulkStockLogs.push({
          storeId,
          productId: prev.id,
          delta,
          previousQty: oldStk,
          newQty: newStk,
          movementType: 'bulk_sync',
          actorType: actorLabel.toLowerCase().includes('ia') ? 'agent' : 'panel',
          actorLabel,
          notes: 'Sincronización masiva',
        });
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

    if (bulkPriceLogs.length > 0) {
      void recordProductPriceHistoryInRepo(prisma, bulkPriceLogs);
    }
    if (bulkStockLogs.length > 0) {
      void recordStockMovementsInRepo(prisma, bulkStockLogs);
    }
  }

  invalidateStoreLookupCache(storeId);
  publishStoreInvalidate(storeId, ['catalog']);
  return { status: 200, body: { success: true, count: filtered.length } };
}

/**
 * Persiste orden de categorías y orden/categoría de productos.
 */
export async function reorderCatalog(
  deps: Pick<CatalogServiceDeps, 'prisma' | 'invalidateStoreLookupCache'> &
    Partial<Pick<CatalogServiceDeps, 'deleteUnreferencedMediaUrls'>>,
  params: {
    storeId: string;
    orderedCategories?: any[];
    orderedProducts?: any[];
  }
) {
  const { prisma, invalidateStoreLookupCache, deleteUnreferencedMediaUrls } = deps;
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

  const nowTs = Date.now();
  const deletedCatImgs = await reorderCatalogInRepo(prisma, {
    storeId,
    catSeedIds: finalCatNames.map(
      (_, idx) => `cat_${nowTs}_${idx}_${Math.random().toString(36).slice(2, 5)}`
    ),
    finalCatNames,
    catOrders: finalCatNames.map((_, idx) => idx),
    prodIds: prodList.map((p) => p.id),
    prodCatLowers: prodList.map((p) => p.category.toLowerCase()),
    prodSortOrders: prodList.map((p) => p.sortOrder),
    keepCatLowerList: finalCatNames.map((c) => c.toLowerCase()),
  });

  if (deletedCatImgs.length > 0 && deleteUnreferencedMediaUrls) {
    setImmediate(() => {
      void deleteUnreferencedMediaUrls(deletedCatImgs).catch(() => {});
    });
  }

  invalidateStoreLookupCache(storeId);
  publishStoreInvalidate(storeId, ['catalog']);
  return { success: true };
}

/**
 * Crea una categoría o subcategoría idempotente para la tienda.
 */
export async function createCategory(
  prisma: PrismaClient,
  storeId: string,
  name: string,
  opts?: {
    parentId?: string | null;
    imageUrl?: string | null;
  }
) {
  let normalizedImageUrl: string | null | undefined = undefined;
  if (opts?.imageUrl !== undefined) {
    if (opts.imageUrl === null) {
      normalizedImageUrl = null;
    } else {
      const trimmed = String(opts.imageUrl).trim();
      if (!trimmed) {
        normalizedImageUrl = null;
      } else {
        const sanitized = sanitizeProductImageUrl(trimmed);
        if (!sanitized) {
          throw new Error('URL de imagen de categoría inválida');
        }
        normalizedImageUrl = sanitized;
      }
    }
  }

  const newId = `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const res = await createCategoryInRepo(prisma, storeId, newId, name, {
    parentId: opts?.parentId,
    imageUrl: normalizedImageUrl,
  });
  publishStoreInvalidate(storeId, ['catalog']);
  return {
    success: true,
    category: res.category,
    categories: res.categories,
  };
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
  await renameCategoryInRepo(prisma, storeId, oldName, newName);
  publishStoreInvalidate(storeId, ['catalog']);
  return { success: true };
}

/**
 * Actualiza el nombre, imagen y/o categoría padre de una categoría existente en la tienda,
 * limpiando la imagen anterior en R2 si fue reemplazada o quitada.
 */
export async function updateCategory(
  deps: CatalogServiceDeps,
  params: {
    storeId: string;
    categoryId?: string | null;
    oldName: string;
    newName?: string;
    imageUrl?: string | null;
    parentId?: string | null;
  }
) {
  const { prisma, invalidateStoreLookupCache, deleteUnreferencedMediaUrls } = deps;
  const { storeId, categoryId, oldName, newName, imageUrl, parentId } = params;

  let normalizedImageUrl: string | null | undefined = undefined;
  if (imageUrl !== undefined) {
    if (imageUrl === null) {
      normalizedImageUrl = null;
    } else {
      const trimmed = String(imageUrl).trim();
      if (!trimmed) {
        normalizedImageUrl = null;
      } else {
        const sanitized = sanitizeProductImageUrl(trimmed);
        if (!sanitized) {
          throw new Error('URL de imagen de categoría inválida');
        }
        normalizedImageUrl = sanitized;
      }
    }
  }

  const newSeedId = `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const res = await updateCategoryInRepo(prisma, {
    storeId,
    categoryId,
    oldName,
    newName,
    imageUrl: normalizedImageUrl,
    parentId,
    newSeedId,
  });

  if (res.previousImageUrls.length > 0) {
    const urlsToClean = [...res.previousImageUrls];
    setImmediate(() => {
      void deleteUnreferencedMediaUrls(urlsToClean).catch(() => {});
    });
  }

  invalidateStoreLookupCache(storeId);
  publishStoreInvalidate(storeId, ['catalog']);

  return {
    success: true,
    category: res.category,
    categories: res.categories,
  };
}

/**
 * Elimina una categoría o subcategoría de forma segura:
 * promueve sus hijas al padre superior, reasigna productos y limpia su imagen en R2.
 */
export async function deleteCategory(
  deps: CatalogServiceDeps,
  params: {
    storeId: string;
    categoryId?: string | null;
    name?: string | null;
  }
) {
  const { prisma, invalidateStoreLookupCache, deleteUnreferencedMediaUrls } = deps;
  const { storeId, categoryId, name } = params;

  const res = await deleteCategoryInRepo(prisma, { storeId, categoryId, name });

  if (res.deletedImageUrl) {
    const urlToClean = res.deletedImageUrl;
    setImmediate(() => {
      void deleteUnreferencedMediaUrls([urlToClean]).catch(() => {});
    });
  }

  invalidateStoreLookupCache(storeId);
  publishStoreInvalidate(storeId, ['catalog']);

  return {
    success: true,
    deletedId: res.deletedId,
    deletedName: res.deletedName,
    categories: res.categories,
  };
}

/**
 * Crea una marca idempotente para la tienda.
 */
export async function createBrand(
  prisma: PrismaClient,
  storeId: string,
  name: string,
  opts?: {
    imageUrl?: string | null;
  }
) {
  let normalizedImageUrl: string | null | undefined = undefined;
  if (opts?.imageUrl !== undefined) {
    if (opts.imageUrl === null) {
      normalizedImageUrl = null;
    } else {
      const trimmed = String(opts.imageUrl).trim();
      if (!trimmed) {
        normalizedImageUrl = null;
      } else {
        const sanitized = sanitizeProductImageUrl(trimmed);
        if (!sanitized) {
          throw new Error('URL de imagen de marca inválida');
        }
        normalizedImageUrl = sanitized;
      }
    }
  }

  const newId = `brand_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const res = await createBrandInRepo(prisma, storeId, newId, name, {
    imageUrl: normalizedImageUrl,
  });
  publishStoreInvalidate(storeId, ['catalog']);
  return {
    success: true,
    brand: res.brand,
    brands: res.brands,
  };
}

/**
 * Actualiza el nombre e imagen de una marca existente en la tienda,
 * limpiando la imagen anterior en R2 si fue reemplazada o quitada.
 */
export async function updateBrand(
  deps: CatalogServiceDeps,
  params: {
    storeId: string;
    brandId?: string | null;
    oldName: string;
    newName?: string;
    imageUrl?: string | null;
  }
) {
  const { prisma, invalidateStoreLookupCache, deleteUnreferencedMediaUrls } = deps;
  const { storeId, brandId, oldName, newName, imageUrl } = params;

  let normalizedImageUrl: string | null | undefined = undefined;
  if (imageUrl !== undefined) {
    if (imageUrl === null) {
      normalizedImageUrl = null;
    } else {
      const trimmed = String(imageUrl).trim();
      if (!trimmed) {
        normalizedImageUrl = null;
      } else {
        const sanitized = sanitizeProductImageUrl(trimmed);
        if (!sanitized) {
          throw new Error('URL de imagen de marca inválida');
        }
        normalizedImageUrl = sanitized;
      }
    }
  }

  const newSeedId = `brand_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const res = await updateBrandInRepo(prisma, {
    storeId,
    brandId,
    oldName,
    newName,
    imageUrl: normalizedImageUrl,
    newSeedId,
  });

  if (res.previousImageUrls.length > 0) {
    const urlsToClean = [...res.previousImageUrls];
    setImmediate(() => {
      void deleteUnreferencedMediaUrls(urlsToClean).catch(() => {});
    });
  }

  invalidateStoreLookupCache(storeId);
  publishStoreInvalidate(storeId, ['catalog']);

  return {
    success: true,
    brand: res.brand,
    brands: res.brands,
  };
}

/**
 * Elimina una marca de forma segura: desvincula brandId en productos (null) y limpia su imagen en R2.
 */
export async function deleteBrand(
  deps: CatalogServiceDeps,
  params: {
    storeId: string;
    brandId?: string | null;
    name?: string | null;
  }
) {
  const { prisma, invalidateStoreLookupCache, deleteUnreferencedMediaUrls } = deps;
  const { storeId, brandId, name } = params;

  const res = await deleteBrandInRepo(prisma, { storeId, brandId, name });

  if (res.deletedImageUrl) {
    const urlToClean = res.deletedImageUrl;
    setImmediate(() => {
      void deleteUnreferencedMediaUrls([urlToClean]).catch(() => {});
    });
  }

  invalidateStoreLookupCache(storeId);
  publishStoreInvalidate(storeId, ['catalog']);

  return {
    success: true,
    deletedId: res.deletedId,
    deletedName: res.deletedName,
    brands: res.brands,
  };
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
  const products = await findCatalogProductsInRepo(prisma, storeId, {
    search: filters?.search?.trim(),
    categoryName: filters?.categoryName?.trim(),
    onlyAvailable: filters?.onlyAvailable,
    take,
  });

  return products.map((p: any) => ({
    id: p.id,
    name: p.name,
    category: p.category?.name || 'General',
    brand: p.brand?.name || null,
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

  const targets = await findProductsForPriceAdjustmentInRepo(
    prisma,
    storeId,
    categoryName,
    productIds
  );

  if (targets.length === 0) {
    return {
      updatedCount: 0,
      dryRun,
      changes: [] as Array<{ id: string; name: string; oldPrice: number; newPrice: number }>,
    };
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
    await applyBulkProductPriceUpdatesInRepo(prisma, storeId, changes);
    invalidateStoreLookupCache(storeId);

    const nowIso = new Date().toISOString();
    const batchId = `pct_${Date.now()}`;
    const reasonText = `Ajuste masivo ${percentDelta > 0 ? '+' : ''}${percentDelta}%`;
    const priceLogs: Parameters<typeof recordProductPriceHistoryInRepo>[1] = [];
    for (const c of changes) {
      if (c.oldPrice !== c.newPrice) {
        priceLogs.push({
          storeId,
          productId: c.id,
          oldPrice: c.oldPrice,
          newPrice: c.newPrice,
          actorType: actorLabel.toLowerCase().includes('ia') ? 'agent' : 'panel',
          actorLabel,
          reason: reasonText,
          batchId,
        });
        void domainEventBus.emit(
          'product.price_changed',
          {
            storeId,
            productId: c.id,
            productName: c.name,
            oldPrice: c.oldPrice,
            newPrice: c.newPrice,
            reason: reasonText,
            actor: actorLabel,
            changedAt: nowIso,
          },
          'catalog'
        );
      }
    }
    if (priceLogs.length > 0) {
      void recordProductPriceHistoryInRepo(prisma, priceLogs);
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
  const {
    storeId,
    productId,
    productName,
    isAvailable,
    stockQuantity,
    actorLabel = 'Agente IA',
  } = params;

  const prod = await findProductForStatusOrStockInRepo(prisma, storeId, productId, productName);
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

  const updated = await updateProductStatusOrStockInRepo(prisma, prod.id, updateData);

  invalidateStoreLookupCache(storeId);

  if (updateData.stockQuantity !== undefined && prod.stockQuantity !== updated.stockQuantity) {
    const oldStk = prod.stockQuantity ?? null;
    const newStk = updated.stockQuantity ?? null;
    const delta = oldStk !== null && newStk !== null ? newStk - oldStk : Number(newStk || 0);
    void recordStockMovementsInRepo(prisma, [
      {
        storeId,
        productId: prod.id,
        delta,
        previousQty: oldStk,
        newQty: newStk,
        movementType: 'agent_adjustment',
        actorType: actorLabel.toLowerCase().includes('ia') ? 'agent' : 'panel',
        actorLabel,
        notes: 'Ajuste de stock / disponibilidad',
      },
    ]);
    void domainEventBus.emit(
      'product.stock_changed',
      {
        storeId,
        productId: prod.id,
        productName: prod.name,
        oldStock: oldStk,
        newStock: newStk,
        delta: oldStk !== null && newStk !== null ? newStk - oldStk : null,
        source: 'chatbot_agent',
        actor: actorLabel,
        changedAt: new Date().toISOString(),
      },
      'catalog'
    );
  }

  return { product: updated, changed: true };
}

/**
 * Actualiza stock, disponibilidad y/o precio de un producto individual dentro de la tienda
 * (consumible por MCP IA), registrando historial de stock/precios, eventos y caché/ETag.
 */
export async function updateProductCatalogAttributes(
  deps: Pick<CatalogServiceDeps, 'prisma' | 'invalidateStoreLookupCache'>,
  params: {
    storeId: string;
    productId?: string;
    productName?: string;
    isAvailable?: boolean;
    stockQuantity?: number;
    price?: number;
    previousPrice?: number | null;
    actorLabel?: string;
  }
) {
  const { prisma, invalidateStoreLookupCache } = deps;
  const {
    storeId,
    productId,
    productName,
    isAvailable,
    stockQuantity,
    price,
    previousPrice,
    actorLabel = 'MCP (IA)',
  } = params;

  const prod = await findProductForStatusOrStockInRepo(prisma, storeId, productId, productName);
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
  if (typeof price === 'number' && Number.isFinite(price) && price >= 0) {
    updateData.price = Number(price.toFixed(2));
  }
  if (previousPrice === null) {
    updateData.previousPrice = null;
  } else if (
    typeof previousPrice === 'number' &&
    Number.isFinite(previousPrice) &&
    previousPrice >= 0
  ) {
    updateData.previousPrice = Number(previousPrice.toFixed(2));
  }

  if (Object.keys(updateData).length === 0) {
    return {
      product: {
        id: prod.id,
        name: prod.name,
        price: Number(prod.price),
        previousPrice: prod.previousPrice != null ? Number(prod.previousPrice) : null,
        isAvailable: prod.isAvailable,
        hasStock: prod.hasStock,
        manageStock: prod.manageStock,
        stockQuantity: prod.stockQuantity,
      },
      changed: false,
    };
  }

  const updated = await updateProductStatusOrStockInRepo(prisma, prod.id, updateData);

  invalidateStoreLookupCache(storeId);
  bumpStoreEtagVersion(`products:${storeId}`);
  publishStoreInvalidate(storeId, ['catalog'], prod.id);

  if (updateData.stockQuantity !== undefined && prod.stockQuantity !== updated.stockQuantity) {
    const oldStk = prod.stockQuantity ?? null;
    const newStk = updated.stockQuantity ?? null;
    const delta = oldStk !== null && newStk !== null ? newStk - oldStk : Number(newStk || 0);
    void recordStockMovementsInRepo(prisma, [
      {
        storeId,
        productId: prod.id,
        delta,
        previousQty: oldStk,
        newQty: newStk,
        movementType: 'agent_adjustment',
        actorType: 'agent',
        actorLabel,
        notes: 'Ajuste vía MCP IA',
      },
    ]);
    void domainEventBus.emit(
      'product.stock_changed',
      {
        storeId,
        productId: prod.id,
        productName: prod.name,
        oldStock: oldStk,
        newStock: newStk,
        delta: oldStk !== null && newStk !== null ? newStk - oldStk : null,
        source: 'chatbot_agent',
        actor: actorLabel,
        changedAt: new Date().toISOString(),
      },
      'catalog'
    );
  }

  const oldPrice = Number(prod.price);
  const newPrice = Number((updated as any).price ?? prod.price);
  if (updateData.price !== undefined && oldPrice !== newPrice) {
    const nowIso = new Date().toISOString();
    void recordProductPriceHistoryInRepo(prisma, [
      {
        storeId,
        productId: prod.id,
        oldPrice,
        newPrice,
        actorType: 'agent',
        actorLabel,
        reason: 'Actualización puntual vía MCP IA',
      },
    ]);
    void domainEventBus.emit(
      'product.price_changed',
      {
        storeId,
        productId: prod.id,
        productName: prod.name,
        oldPrice,
        newPrice,
        reason: 'Actualización puntual vía MCP IA',
        actor: actorLabel,
        changedAt: nowIso,
      },
      'catalog'
    );
  }

  return {
    product: {
      id: updated.id,
      name: updated.name,
      price: Number((updated as any).price ?? prod.price),
      previousPrice:
        (updated as any).previousPrice != null ? Number((updated as any).previousPrice) : null,
      isAvailable: updated.isAvailable,
      hasStock: updated.hasStock,
      manageStock: updated.manageStock,
      stockQuantity: updated.stockQuantity,
    },
    changed: true,
  };
}
