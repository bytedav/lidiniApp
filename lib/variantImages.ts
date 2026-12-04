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
