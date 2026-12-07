import { z } from 'zod';

export const deleteProductRequestSchema = z.object({
  productId: z.string().trim().min(1),
  storeSlug: z.string().optional().nullable(),
});

export const bulkDeleteProductsRequestSchema = z.object({
  productIds: z.array(z.string().trim().min(1)).min(1),
  storeSlug: z.string().optional().nullable(),
});

export const syncProductRequestSchema = z.object({
  product: z
    .object({
      id: z.string().trim().min(1),
    })
    .passthrough(),
  storeSlug: z.string().optional().nullable(),
});

export const bulkSyncProductsRequestSchema = z.object({
  products: z.array(z.any()).optional(),
  storeSlug: z.string().optional().nullable(),
});

export const reorderCatalogRequestSchema = z
  .object({
    storeSlug: z.string().trim().min(1),
    categories: z.array(z.any()).optional(),
    products: z.array(z.any()).optional(),
  })
  .refine((v) => Array.isArray(v.categories) || Array.isArray(v.products), {
    message: 'Faltan datos de ordenamiento',
  });

export const createCategoryRequestSchema = z.object({
  storeSlug: z.string().trim().min(1),
  name: z.string().trim().min(1).max(120),
  parentId: z.string().trim().optional().nullable(),
  imageUrl: z.string().trim().max(1000).optional().nullable(),
});

export const renameCategoryRequestSchema = z.object({
  storeSlug: z.string().trim().min(1),
  oldName: z.string().trim().min(1),
  newName: z.string().trim().min(1),
});

export const updateCategoryRequestSchema = z.object({
  storeSlug: z.string().trim().min(1),
  categoryId: z.string().trim().optional().nullable(),
  oldName: z.string().trim().min(1),
  newName: z.string().trim().min(1).max(120).optional(),
  imageUrl: z.string().trim().max(1000).optional().nullable(),
  parentId: z.string().trim().optional().nullable(),
});

export const deleteCategoryRequestSchema = z
  .object({
    storeSlug: z.string().trim().min(1),
    categoryId: z.string().trim().optional().nullable(),
    name: z.string().trim().optional().nullable(),
  })
  .refine((v) => Boolean(v.categoryId?.trim() || v.name?.trim()), {
    message: 'Debes indicar categoryId o name.',
  });

export const createBrandRequestSchema = z.object({
  storeSlug: z.string().trim().min(1),
  name: z.string().trim().min(1).max(120),
  imageUrl: z.string().trim().max(1000).optional().nullable(),
});

export const updateBrandRequestSchema = z.object({
  storeSlug: z.string().trim().min(1),
  brandId: z.string().trim().optional().nullable(),
  oldName: z.string().trim().min(1),
  newName: z.string().trim().min(1).max(120).optional(),
  imageUrl: z.string().trim().max(1000).optional().nullable(),
});

export const deleteBrandRequestSchema = z
  .object({
    storeSlug: z.string().trim().min(1),
    brandId: z.string().trim().optional().nullable(),
    name: z.string().trim().optional().nullable(),
  })
  .refine((v) => Boolean(v.brandId?.trim() || v.name?.trim()), {
    message: 'Debes indicar brandId o name.',
  });

export const catalogListProductsToolArgsSchema = z.object({
  search: z.string().optional(),
  categoryName: z.string().optional(),
  onlyAvailable: z.boolean().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const catalogUpdatePricesPercentToolArgsSchema = z.object({
  percentDelta: z.coerce.number().gt(-95).lte(500),
  categoryName: z.string().optional(),
  productIds: z.array(z.string()).optional(),
  dryRun: z.boolean().optional(),
});

export const catalogSetProductStatusOrStockToolArgsSchema = z
  .object({
    productId: z.string().optional(),
    productName: z.string().optional(),
    isAvailable: z.boolean().optional(),
    stockQuantity: z.coerce.number().int().min(0).optional(),
  })
  .refine((v) => Boolean(v.productId?.trim() || v.productName?.trim()), {
    message: 'Debes indicar productId o productName.',
  });
