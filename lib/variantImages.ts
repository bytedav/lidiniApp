/**
 * Utilidad compartida (frontend + backend) para normalizar y sincronizar
 * múltiples fotos por opción de variante manteniendo compatibilidad con `imageUrl`.
 *
 * Regla:
 * - `images` guarda la lista ordenada y deduplicada de URLs válidas (sin `blob:` ni `data:`).
 * - `imageUrl` siempre refleja la primera foto (`images[0]`) como portada/principal.
 * - Si un registro legado solo trae `imageUrl` y `images` está vacío, se hidrata `[imageUrl]`.
 */

export const MAX_VARIANT_OPTION_IMAGES = 12;

export function sanitizeVariantOptionImageUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const clean = url.trim();
  if (!clean) return null;
  const lower = clean.toLowerCase();
  if (lower.startsWith('blob:') || lower.startsWith('data:')) return null;
  return clean;
}

export function resolveVariantOptionImages(
  option: { images?: unknown; imageUrl?: unknown } | null | undefined,
  maxCount = MAX_VARIANT_OPTION_IMAGES
): string[] {
  if (!option || typeof option !== 'object') return [];
  const rawList = Array.isArray(option.images) ? option.images : [];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of rawList) {
    const clean = sanitizeVariantOptionImageUrl(raw);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= maxCount) break;
    }
  }

  if (out.length === 0) {
    const fallback = sanitizeVariantOptionImageUrl(option.imageUrl);
    if (fallback) {
      out.push(fallback);
    }
  }

  return out;
}

export function resolveVariantOptionCoverImage(
  option: { images?: unknown; imageUrl?: unknown } | null | undefined
): string | null {
  const imgs = resolveVariantOptionImages(option, 1);
  return imgs[0] ?? null;
}

export interface ProductFallbackVariantOption {
  id?: unknown;
  name?: unknown;
  visible?: unknown;
  images?: unknown;
  imageUrl?: unknown;
}

export interface ProductFallbackVariant {
  title?: unknown;
  options?: Array<ProductFallbackVariantOption | null | undefined> | null;
}

export interface ProductFallbackSku {
  visible?: unknown;
  images?: unknown;
  imageUrl?: unknown;
}

export interface ProductWithVariantImages {
  imageUrl?: unknown;
  images?: unknown;
  variants?: Array<ProductFallbackVariant | null | undefined> | null;
  skus?: Array<ProductFallbackSku | null | undefined> | null;
}

export interface VariantCoverFallbackInfo {
  url: string;
  optionName: string;
  variantTitle: string;
}

export function resolveProductDirectImages(
  product: { imageUrl?: unknown; images?: unknown } | null | undefined,
  maxCount = 50
): string[] {
  if (!product || typeof product !== 'object') return [];
  const rawList = Array.isArray(product.images) ? product.images : [];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of rawList) {
    const clean = sanitizeVariantOptionImageUrl(raw);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= maxCount) break;
    }
  }

  if (out.length === 0) {
    const fallback = sanitizeVariantOptionImageUrl(product.imageUrl);
    if (fallback) out.push(fallback);
  }

  return out;
}

export function resolveProductFallbackVariantCover(
  variants: Array<ProductFallbackVariant | null | undefined> | null | undefined
): VariantCoverFallbackInfo | null {
  if (!Array.isArray(variants)) return null;
  for (const variant of variants) {
    if (!variant || !Array.isArray(variant.options)) continue;
    const variantTitle = typeof variant.title === 'string' ? variant.title.trim() : '';
    for (const option of variant.options) {
      if (!option || option.visible === false) continue;
      const url = resolveVariantOptionCoverImage(option);
      if (url) {
        const optionName = typeof option.name === 'string' ? option.name.trim() : '';
        return { url, optionName, variantTitle };
      }
    }
  }
  return null;
}

export function resolveProductFallbackVariantImages(
  variants: Array<ProductFallbackVariant | null | undefined> | null | undefined,
  maxCount = MAX_VARIANT_OPTION_IMAGES
): string[] {
  if (!Array.isArray(variants)) return [];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const variant of variants) {
    if (!variant || !Array.isArray(variant.options)) continue;
    for (const option of variant.options) {
      if (!option || option.visible === false) continue;
      const optImgs = resolveVariantOptionImages(option);
      for (const url of optImgs) {
        if (!seen.has(url)) {
          seen.add(url);
          out.push(url);
          if (out.length >= maxCount) return out;
        }
      }
    }
  }

  return out;
}

export function resolveProductFallbackSkuImages(
  skus: Array<ProductFallbackSku | null | undefined> | null | undefined,
  maxCount = MAX_VARIANT_OPTION_IMAGES
): string[] {
  if (!Array.isArray(skus)) return [];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const sku of skus) {
    if (!sku || sku.visible === false) continue;
    const skuImgs = resolveVariantOptionImages(sku);
    for (const url of skuImgs) {
      if (!seen.has(url)) {
        seen.add(url);
        out.push(url);
        if (out.length >= maxCount) return out;
      }
    }
  }

  return out;
}

export function resolveProductEffectiveImages(
  product: ProductWithVariantImages | null | undefined,
  maxCount = MAX_VARIANT_OPTION_IMAGES
): string[] {
  const direct = resolveProductDirectImages(product, maxCount);
  if (direct.length > 0) return direct;
  const varImgs = resolveProductFallbackVariantImages(product?.variants, maxCount);
  if (varImgs.length > 0) return varImgs;
  return resolveProductFallbackSkuImages(product?.skus, maxCount);
}

export function resolveProductCoverImage(
  product: ProductWithVariantImages | null | undefined
): string | null {
  const direct = resolveProductDirectImages(product, 1);
  if (direct.length > 0) return direct[0];
  const varCover = resolveProductFallbackVariantCover(product?.variants)?.url ?? null;
  if (varCover) return varCover;
  const skuImgs = resolveProductFallbackSkuImages(product?.skus, 1);
  return skuImgs[0] ?? null;
}

export function resolveSelectedVariantOptionCoverImage(
  variants: Array<ProductFallbackVariant | null | undefined> | null | undefined,
  selectedOptionIds: string[] | null | undefined
): string | null {
  if (!Array.isArray(variants) || !Array.isArray(selectedOptionIds) || selectedOptionIds.length === 0) {
    return null;
  }
  const wanted = new Set(selectedOptionIds.map((id) => String(id).trim()).filter(Boolean));
  if (wanted.size === 0) return null;
  for (const variant of variants) {
    if (!variant || !Array.isArray(variant.options)) continue;
    for (const option of variant.options) {
      if (!option) continue;
      const optId = typeof option.id === 'string' ? option.id.trim() : '';
      if (optId && wanted.has(optId)) {
        const url = resolveVariantOptionCoverImage(option);
        if (url) return url;
      }
    }
  }
  return null;
}

