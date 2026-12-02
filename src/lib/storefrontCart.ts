export interface StorefrontCartItem {
  key: string; // `${productId}:${sortedOptionIds.join(',')}`
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  imageUrl?: string | null;
  variantOptionIds: string[];
  variantLabel?: string;
}

const CART_STORAGE_PREFIX = 'lidini_sf_cart_v1:';
const CART_EVENT = 'lidini:storefront-cart-changed';

export function buildCartItemKey(productId: string, variantOptionIds: string[] = []): string {
  const sorted = [...variantOptionIds].map((s) => String(s).trim()).filter(Boolean).sort();
  return `${productId}:${sorted.join(',')}`;
}

export function readStorefrontCart(storeSlug: string): StorefrontCartItem[] {
  if (typeof window === 'undefined' || !storeSlug) return [];
  try {
    const raw = window.localStorage.getItem(`${CART_STORAGE_PREFIX}${storeSlug.toLowerCase()}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((it) => it && typeof it.productId === 'string' && Number(it.quantity) > 0)
      .map((it) => ({
        key: String(it.key || buildCartItemKey(it.productId, it.variantOptionIds)),
        productId: String(it.productId),
        name: String(it.name || 'Producto'),
        unitPrice: Math.max(0, Number(it.unitPrice) || 0),
        quantity: Math.max(1, Math.min(1000, Math.floor(Number(it.quantity) || 1))),
        imageUrl: typeof it.imageUrl === 'string' ? it.imageUrl : null,
        variantOptionIds: Array.isArray(it.variantOptionIds)
          ? it.variantOptionIds.map((id: any) => String(id))
          : [],
        variantLabel: typeof it.variantLabel === 'string' ? it.variantLabel : '',
      }));
  } catch {
    return [];
  }
}

export function writeStorefrontCart(storeSlug: string, items: StorefrontCartItem[]): void {
  if (typeof window === 'undefined' || !storeSlug) return;
  try {
    const key = `${CART_STORAGE_PREFIX}${storeSlug.toLowerCase()}`;
    if (items.length === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(items));
    }
    window.dispatchEvent(new CustomEvent(CART_EVENT, { detail: { storeSlug: storeSlug.toLowerCase(), items } }));
  } catch {
    // ignore storage errors
  }
}

export function addToStorefrontCart(
  storeSlug: string,
  item: Omit<StorefrontCartItem, 'key'>
): StorefrontCartItem[] {
  const current = readStorefrontCart(storeSlug);
  const key = buildCartItemKey(item.productId, item.variantOptionIds);
  const existingIdx = current.findIndex((x) => x.key === key);
  let next: StorefrontCartItem[];
  if (existingIdx >= 0) {
    next = current.map((x, idx) =>
      idx === existingIdx
        ? { ...x, quantity: Math.min(1000, x.quantity + Math.max(1, item.quantity)), unitPrice: item.unitPrice }
        : x
    );
  } else {
    next = [...current, { ...item, key, quantity: Math.max(1, item.quantity) }];
  }
  writeStorefrontCart(storeSlug, next);
  return next;
}

export function updateStorefrontCartQuantity(
  storeSlug: string,
  itemKey: string,
  quantity: number
): StorefrontCartItem[] {
  const current = readStorefrontCart(storeSlug);
  const next =
    quantity <= 0
      ? current.filter((x) => x.key !== itemKey)
      : current.map((x) =>
          x.key === itemKey ? { ...x, quantity: Math.min(1000, Math.floor(quantity)) } : x
        );
  writeStorefrontCart(storeSlug, next);
  return next;
}

export function clearStorefrontCart(storeSlug: string): void {
  writeStorefrontCart(storeSlug, []);
}

export function subscribeStorefrontCart(
  storeSlug: string,
  callback: (items: StorefrontCartItem[]) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const cleanSlug = storeSlug.toLowerCase();
  const onEvent = (ev: Event) => {
    const detail = (ev as CustomEvent<{ storeSlug: string; items: StorefrontCartItem[] }>)?.detail;
    if (detail?.storeSlug === cleanSlug) {
      callback(detail.items);
    }
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === `${CART_STORAGE_PREFIX}${cleanSlug}`) {
      callback(readStorefrontCart(cleanSlug));
    }
  };
  window.addEventListener(CART_EVENT, onEvent);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CART_EVENT, onEvent);
    window.removeEventListener('storage', onStorage);
  };
}
