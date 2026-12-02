import React, {
  Suspense,
  lazy,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ReactLenis } from 'lenis/react';
import { useQueryClient } from '@tanstack/react-query';
import { Store, Product, Category } from './types/store';
import {
  fetchStoreCatalogFast,
  fetchStoreByHost,
  fetchStoreCatalogVersioned,
  fetchStoreCheckoutExtras,
  fetchStoreCheckoutExtrasVersioned,
  fetchStoreShellById,
  fetchSingleProductById,
  fetchStoreCategories,
  fetchStoreProducts,
  fetchStoreSchedules,
  fetchStorePayments,
  fetchStoreShippingZones,
  fetchStorePromotions,
  subscribeToStoreGranular,
  recordStoreVisit,
  StoreNotFoundError,
  StoreDisabledError,
  type StoreCheckoutExtras,
} from './services/api';
import {
  extractLidiniSubdomainSlug,
  isCustomStoreDomain,
  isPlatformRootHost,
  isStoreHostDomain,
  normalizeHostname,
} from './utils/host';
import { useInstantQuery, resolveInstantSeed } from './hooks/useInstantQuery';
import { readPersistedData, writePersistedData } from './lib/persistedCache';
import { readSsrInitialStore } from './lib/ssrBootstrap';
import { ThemeProvider } from './context/ThemeContext';
import { CartProvider, useCart } from './context/CartContext';
import { Header } from './components/Header';
import { SearchBar } from './components/SearchBar';
import { CatalogView } from './components/CatalogView';
import { FloatingCartBar } from './components/FloatingCartBar';
import { WelcomeNotification } from './components/WelcomeNotification';
import { Toaster } from 'sonner';
import { AlertCircle, Store as StoreIcon, RefreshCw } from 'lucide-react';

import { slugify, getCurrencyInfo } from './utils/formatters';
import { applyStoreSeo, applyNoIndexSeo } from './utils/seo';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ScrollToTopButton } from '@/components/ui/scroll-to-top-button';
import { StoreSkeleton } from './components/StoreSkeleton';

import { parseMarketplaceRoute } from './services/marketplaceData';

const ProductModal = lazy(() =>
  import('./components/ProductModal').then((m) => ({ default: m.ProductModal }))
);
const CartDrawer = lazy(() =>
  import('./components/CartDrawer').then((m) => ({ default: m.CartDrawer }))
);
const CheckoutModal = lazy(() =>
  import('./components/CheckoutModal').then((m) => ({ default: m.CheckoutModal }))
);
const MarketplaceApp = lazy(() => import('./components/marketplace/MarketplaceApp'));

// Solo redirige "/" cuando el host es el dominio raíz de la plataforma (lidini.com / www.lidini.com).
// Nunca redirige en subdominios de tiendas (*.lidini.com) ni en dominios propios.
const RAW_ROOT_REDIRECT = import.meta.env.VITE_ROOT_REDIRECT_URL;
const HAS_EXPLICIT_ROOT_REDIRECT = typeof RAW_ROOT_REDIRECT === 'string';
const ROOT_REDIRECT_URL = (
  HAS_EXPLICIT_ROOT_REDIRECT ? RAW_ROOT_REDIRECT : 'https://web.lidini.com'
).trim();

function isPreviewHost(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname.toLowerCase();
  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }
  return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.run.app') || inIframe;
}

function shouldRedirectRoot(): boolean {
  if (!ROOT_REDIRECT_URL || typeof window === 'undefined' || isPreviewHost()) return false;
  return isPlatformRootHost(window.location.hostname);
}

interface ParsedRoute {
  slug: string;
  host: string | null;
  isHostMode: boolean;
  subParam: string | null;
  categoryQuery: string | null;
  productQuery: string | null;
}

// Extract store host or slug, product, and category from URL path or query params
function parseRoute(): ParsedRoute {
  const path = window.location.pathname.replace(/^\/+/g, '').replace(/\/+$/g, '');
  const searchParams = new URLSearchParams(window.location.search);
  const querySlug = searchParams.get('slug');
  const queryHost = normalizeHostname(searchParams.get('host'));
  const hashSlug = window.location.hash.replace(/^#\/?/, '');
  const currentHostname = normalizeHostname(window.location.hostname);

  const activeHost = queryHost || (isStoreHostDomain(currentHostname) ? currentHostname : '');
  const isHostMode = Boolean(activeHost) && !querySlug;

  const categoryQuery = searchParams.get('category');
  const productQuery = searchParams.get('product') || searchParams.get('id');

  if (isHostMode) {
    let subParam: string | null = null;
    if (path) {
      const segments = path.split('/');
      if (segments[0] && segments[0] !== 'pedido' && segments[0] !== 'orders') {
        subParam =
          segments.length >= 2
            ? decodeURIComponent(segments[1])
            : decodeURIComponent(segments[0]);
      }
    }
    return {
      slug: extractLidiniSubdomainSlug(activeHost) || '',
      host: activeHost,
      isHostMode: true,
      subParam,
      categoryQuery,
      productQuery,
    };
  }

  let slug = '';
  let subParam: string | null = null;

  if (path) {
    const segments = path.split('/');
    if (segments[0] && segments[0] !== 'pedido' && segments[0] !== 'orders') {
      slug = segments[0];
      if (segments[1]) {
        subParam = decodeURIComponent(segments[1]);
      }
    }
  } else if (querySlug) {
    slug = querySlug;
  } else if (hashSlug) {
    slug = hashSlug;
  }

  if (!slug && typeof window !== 'undefined' && !shouldRedirectRoot() && !parseMarketplaceRoute().isMarketplace) {
    slug = 'lidini';
  }

  return { slug, host: null, isHostMode: false, subParam, categoryQuery, productQuery };
}

function matchRouteEntities(
  storeData: Store,
  route: ParsedRoute
): { matchedProduct: Product | null; matchedCategoryId: string | null } {
  const { subParam, categoryQuery, productQuery } = route;

  let matchedProduct: Product | null = null;
  const targetProdKey = productQuery || subParam;

  if (targetProdKey && storeData.products && storeData.products.length > 0) {
    matchedProduct = storeData.products.find((p) => p.id === targetProdKey) || null;

    if (!matchedProduct) {
      matchedProduct =
        storeData.products.find(
          (p) => targetProdKey.endsWith(`-${p.id}`) || targetProdKey.endsWith(p.id)
        ) || null;
    }

    if (!matchedProduct) {
      const targetSlug = slugify(targetProdKey);
      matchedProduct =
        storeData.products.find((p) => slugify(p.name) === targetSlug) || null;
    }
  }

  let matchedCategoryId: string | null = null;
  const targetCatKey = categoryQuery || (!matchedProduct && subParam ? subParam : null);
  if (targetCatKey && storeData.categories && storeData.categories.length > 0) {
    const targetSlug = slugify(targetCatKey);
    const matchedCategory = storeData.categories.find(
      (c) =>
        c.id === targetCatKey ||
        slugify(c.name) === targetSlug ||
        c.name.toLowerCase() === targetCatKey.toLowerCase()
    );
    if (matchedCategory) {
      matchedCategoryId = matchedCategory.id;
    }
  }

  return { matchedProduct, matchedCategoryId };
}

function resolveRoute(
  storeData: Store,
  route: ParsedRoute,
  setSelectedProd: (p: Product | null) => void,
  setSelectedCat: (catId: string) => void
) {
  const { matchedProduct, matchedCategoryId } = matchRouteEntities(storeData, route);
  if (matchedProduct) {
    setSelectedProd(matchedProduct);
  }
  if (matchedCategoryId) {
    setSelectedCat(matchedCategoryId);
  }
}

interface LazyStoreOverlaysProps {
  store: Store;
  activeSelectedProduct: Product | null;
  onCloseProductModal: () => void;
  ensureCheckoutExtras: (storeId: string) => Promise<void>;
}

const LazyStoreOverlays: React.FC<LazyStoreOverlaysProps> = React.memo(({
  store,
  activeSelectedProduct,
  onCloseProductModal,
  ensureCheckoutExtras,
}) => {
  const { isCartOpen, isCheckoutOpen } = useCart();
  const [hasMountedProductModal, setHasMountedProductModal] = useState(
    () => Boolean(activeSelectedProduct)
  );
  const [hasMountedCartDrawer, setHasMountedCartDrawer] = useState(false);
  const [hasMountedCheckoutModal, setHasMountedCheckoutModal] = useState(false);

  useEffect(() => {
    if (activeSelectedProduct) {
      setHasMountedProductModal(true);
    }
  }, [activeSelectedProduct]);

  useEffect(() => {
    if (isCartOpen) {
      setHasMountedCartDrawer(true);
      void ensureCheckoutExtras(store.id);
    }
  }, [isCartOpen, store.id, ensureCheckoutExtras]);

  useEffect(() => {
    if (isCheckoutOpen) {
      setHasMountedCheckoutModal(true);
      void ensureCheckoutExtras(store.id);
    }
  }, [isCheckoutOpen, store.id, ensureCheckoutExtras]);

  const currencySymbol = getCurrencyInfo(store.currency, store.country).symbol;
  const hideDecimals = Boolean(store.hideDecimals);

  return (
    <>
      <FloatingCartBar hideDecimals={hideDecimals} currencySymbol={currencySymbol} />

      {(hasMountedProductModal || Boolean(activeSelectedProduct)) && (
        <Suspense fallback={null}>
          <ProductModal
            product={activeSelectedProduct}
            onClose={onCloseProductModal}
            hideDecimals={hideDecimals}
            currencySymbol={currencySymbol}
            storeSlug={store.username}
            whatsappNumber={store.whatsappNumber}
            storeName={store.businessName}
            isWholesaleEnabled={store.moduleMayoristas !== false}
          />
        </Suspense>
      )}

      {(hasMountedCartDrawer || isCartOpen) && (
        <Suspense fallback={null}>
          <CartDrawer store={store} />
        </Suspense>
      )}

      {(hasMountedCheckoutModal || isCheckoutOpen) && (
        <Suspense fallback={null}>
          <CheckoutModal store={store} />
        </Suspense>
      )}

      <WelcomeNotification
        storeId={store.id}
        suppressInitial={Boolean(activeSelectedProduct)}
      />

      <ScrollToTopButton
        label="Volver arriba"
        showAfter={420}
        className="bottom-20 right-4 sm:right-6"
      />
    </>
  );
});

const STORE_CACHE_SCHEMA_VERSION = 3;

export default function App() {
  const queryClient = useQueryClient();
  const isMarketplaceMode = useMemo(() => parseMarketplaceRoute().isMarketplace, []);
  const initialRoute = useMemo(() => parseRoute(), []);
  const [currentSlug, setCurrentSlug] = useState<string>(() => initialRoute.slug);
  const [currentHost, setCurrentHost] = useState<string | null>(() => initialRoute.host);
  const cleanSlug = useMemo(() => currentSlug.trim().toLowerCase(), [currentSlug]);
  const cleanHost = useMemo(() => normalizeHostname(currentHost), [currentHost]);
  const isHostMode = Boolean(cleanHost);
  const isCustomDomain = useMemo(
    () => isHostMode && isCustomStoreDomain(cleanHost),
    [isHostMode, cleanHost]
  );
  const routeKey = useMemo(
    () => (isHostMode ? `host:${cleanHost}` : cleanSlug),
    [isHostMode, cleanHost, cleanSlug]
  );
  const catalogPersistKey = useMemo(() => `store_catalog:${routeKey}`, [routeKey]);
  const catalogQueryKey = useMemo(
    () =>
      (isHostMode
        ? ['store-catalog', 'host', cleanHost]
        : ['store-catalog', cleanSlug]) as readonly unknown[],
    [isHostMode, cleanHost, cleanSlug]
  );

  const ssrBootstrap = useMemo(
    () => readSsrInitialStore(cleanSlug, cleanHost),
    [cleanSlug, cleanHost]
  );
  const initialBootSeed = useMemo(() => {
    const initSlug = initialRoute.slug.trim().toLowerCase();
    const initHost = normalizeHostname(initialRoute.host);
    const initKey = initHost ? `host:${initHost}` : initSlug;
    return resolveInstantSeed<Store>(
      `store_catalog:${initKey}`,
      STORE_CACHE_SCHEMA_VERSION,
      undefined,
      readSsrInitialStore(initSlug, initHost)?.store
    );
  }, [initialRoute]);

  const [realtimeTerminalState, setRealtimeTerminalState] = useState<
    'disabled' | 'not_found' | null
  >(null);

  // Search & Category Filters (resolved synchronously when SSR or local cache exists)
  const [searchTerm, setSearchTerm] = useState('');
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const [selectedCategory, setSelectedCategory] = useState(() => {
    if (!initialBootSeed?.data) return 'all';
    return matchRouteEntities(initialBootSeed.data, initialRoute).matchedCategoryId || 'all';
  });

  // Modals & Drawers State (resolved synchronously on frame 0 when cached/SSR store exists)
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(() => {
    if (!initialBootSeed?.data) return null;
    return matchRouteEntities(initialBootSeed.data, initialRoute).matchedProduct;
  });

  const resolvedRouteSlugRef = useRef<string>('');
  const recordedVisitStoreIdsRef = useRef<Set<string>>(new Set());
  const extrasLoadedStoreIdsRef = useRef<Set<string>>(new Set());
  const categoriesRef = useRef<Category[]>([]);
  const knownZoneIdsRef = useRef<Set<string>>(new Set());
  const knownDeliveryTypeIdsRef = useRef<Set<string>>(new Set());
  const knownPickupDayIdsRef = useRef<Set<string>>(new Set());
  const knownProductIdsRef = useRef<Set<string>>(new Set());
  const knownVariantToProductRef = useRef<Map<string, string>>(new Map());
  const knownScheduleIdsRef = useRef<Set<string>>(new Set());
  const knownPromotionIdsRef = useRef<Set<string>>(new Set());
  const hasBusinessHoursRef = useRef<boolean>(false);
  const lastShellEtagRef = useRef<string | null>(null);
  const lastCatalogEtagRef = useRef<string | null>(null);
  const lastExtrasEtagRef = useRef<string | null>(null);

  // Reset per-tenant transient flags when changing tenant
  useEffect(() => {
    setRealtimeTerminalState(null);
    resolvedRouteSlugRef.current = '';
    lastShellEtagRef.current = null;
    lastCatalogEtagRef.current = null;
    lastExtrasEtagRef.current = null;
  }, [routeKey]);

  // Redirect root "/" ONLY on the platform apex host (lidini.com / www.lidini.com)
  useEffect(() => {
    if (isMarketplaceMode) return;
    if (!currentSlug && !currentHost) {
      if (shouldRedirectRoot()) {
        window.location.replace(ROOT_REDIRECT_URL);
      } else {
        setCurrentSlug('lidini');
      }
    }
  }, [isMarketplaceMode, currentSlug, currentHost]);

  // Phase 1 (Instant SWR): Renders SSR or persisted store at t=0ms without skeleton, revalidating in background
  const {
    data: store,
    showInitialSkeleton,
    error: queryError,
    refetch: refetchCatalog,
  } = useInstantQuery<Store, Error>({
    queryKey: catalogQueryKey,
    persistKey: catalogPersistKey,
    schemaVersion: STORE_CACHE_SCHEMA_VERSION,
    ssrInitialData: ssrBootstrap?.store,
    ssrUpdatedAt: ssrBootstrap?.generatedAt,
    queryFn: () => (isHostMode ? fetchStoreByHost(cleanHost) : fetchStoreCatalogFast(cleanSlug)),
    enabled: !isMarketplaceMode && Boolean(isHostMode ? cleanHost : cleanSlug),
    staleTime: 2_000,
    gcTime: 1000 * 60 * 30,
    retry: (failureCount, err) => {
      if (
        err instanceof StoreDisabledError ||
        err?.name === 'StoreDisabledError' ||
        err instanceof StoreNotFoundError ||
        err?.name === 'StoreNotFoundError'
      ) {
        return false;
      }
      return failureCount < 1;
    },
  });

  const effectiveSlug = useMemo(
    () => (store?.username || cleanSlug || '').trim().toLowerCase(),
    [store?.username, cleanSlug]
  );

  const isDisabled =
    realtimeTerminalState === 'disabled' ||
    queryError instanceof StoreDisabledError ||
    queryError?.name === 'StoreDisabledError';

  const notFound =
    !isDisabled &&
    (realtimeTerminalState === 'not_found' ||
      queryError instanceof StoreNotFoundError ||
      queryError?.name === 'StoreNotFoundError');

  const errorMessage =
    !isDisabled && !notFound && queryError && !store
      ? queryError.message || 'No se pudo cargar la tienda. Verifica el nombre de usuario.'
      : null;

  // Apply noindex SEO when store is disabled or missing
  useEffect(() => {
    if (isDisabled) {
      applyNoIndexSeo('Lidini - Tienda deshabilitada temporalmente');
    } else if (notFound) {
      applyNoIndexSeo('Lidini - Esta tienda no existe');
    }
  }, [isDisabled, notFound]);

  // Keep refs synchronized for granular Realtime callbacks without re-subscribing channels
  useEffect(() => {
    categoriesRef.current = store?.categories || [];
    hasBusinessHoursRef.current = Boolean(store?.hasBusinessHours);

    const zones = store?.shippingZones || [];
    knownZoneIdsRef.current = new Set(zones.map((z) => z.id));
    const deliveryTypeIds = new Set<string>();
    const pickupDayIds = new Set<string>();
    for (const zone of zones) {
      for (const dt of zone.deliveryTypes || []) {
        deliveryTypeIds.add(dt.id);
        for (const ph of dt.pickupHours || []) {
          pickupDayIds.add(ph.id);
        }
      }
    }
    knownDeliveryTypeIdsRef.current = deliveryTypeIds;
    knownPickupDayIdsRef.current = pickupDayIds;

    const products = store?.products || [];
    knownProductIdsRef.current = new Set(products.map((p) => p.id));
    const variantToProduct = new Map<string, string>();
    for (const p of products) {
      for (const v of p.variants || []) {
        variantToProduct.set(v.id, p.id);
      }
    }
    knownVariantToProductRef.current = variantToProduct;

    knownScheduleIdsRef.current = new Set(
      (store?.schedules || []).map((s: any) => String(s?.id || '')).filter(Boolean)
    );
    knownPromotionIdsRef.current = new Set((store?.promotions || []).map((p) => p.id));
  }, [
    store?.categories,
    store?.hasBusinessHours,
    store?.shippingZones,
    store?.products,
    store?.schedules,
    store?.promotions,
  ]);

  // One-time route resolution & visit tracking per loaded store
  useEffect(() => {
    if (!store || !effectiveSlug) return;

    document.title = `${store.businessName} - Catálogo Online`;

    if (resolvedRouteSlugRef.current !== routeKey) {
      resolvedRouteSlugRef.current = routeKey;

      if (store.id && !recordedVisitStoreIdsRef.current.has(store.id)) {
        recordedVisitStoreIdsRef.current.add(store.id);
        void recordStoreVisit(store.username || effectiveSlug, store.id);
      }

      const currentRoute = parseRoute();
      resolveRoute(store, currentRoute, setSelectedProduct, setSelectedCategory);
    }
  }, [store, effectiveSlug, routeKey]);

  // Phase 2 (Instant seed + Background revalidation): payment methods, shipping zones, and promotions
  const ensureCheckoutExtras = useCallback(
    async (storeId: string) => {
      if (!storeId) return;
      const checkoutPersistKey = `store_checkout:${storeId}`;
      const cachedExtras = readPersistedData<StoreCheckoutExtras>(checkoutPersistKey, 1, undefined, {
        allowStaleFallback: true,
      });

      if (cachedExtras?.data) {
        queryClient.setQueryData<Store>(catalogQueryKey, (prev) => {
          if (!prev || prev.id !== storeId) return prev;
          if (
            prev.paymentConfig ||
            (prev.manualPaymentMethods && prev.manualPaymentMethods.length > 0) ||
            (prev.shippingZones && prev.shippingZones.length > 0) ||
            (prev.promotions && prev.promotions.length > 0)
          ) {
            return prev;
          }
          return {
            ...prev,
            paymentConfig: cachedExtras.data.paymentConfig,
            manualPaymentMethods: cachedExtras.data.manualPaymentMethods,
            shippingZones: cachedExtras.data.shippingZones,
            promotions: cachedExtras.data.promotions,
          };
        });
      }

      try {
        const forceRefresh = Boolean(cachedExtras?.isExpired || cachedExtras?.isSchemaMismatch);
        const extras = await queryClient.fetchQuery({
          queryKey: ['store-checkout', storeId],
          queryFn: () => fetchStoreCheckoutExtras(storeId),
          initialData: cachedExtras?.data,
          initialDataUpdatedAt: forceRefresh ? 0 : cachedExtras?.updatedAt,
          staleTime: 30_000,
        });
        extrasLoadedStoreIdsRef.current.add(storeId);
        writePersistedData(checkoutPersistKey, extras, 1);

        queryClient.setQueryData<Store>(catalogQueryKey, (prev) => {
          if (!prev || prev.id !== storeId) return prev;
          const next = {
            ...prev,
            paymentConfig: extras.paymentConfig,
            manualPaymentMethods: extras.manualPaymentMethods,
            shippingZones: extras.shippingZones,
            promotions: extras.promotions,
          };
          writePersistedData(catalogPersistKey, next, STORE_CACHE_SCHEMA_VERSION);
          return next;
        });
      } catch (err) {
        console.warn('[Lidini] Failed loading deferred checkout extras:', err);
      }
    },
    [queryClient, catalogQueryKey, catalogPersistKey]
  );

  // Schedule Phase 2 checkout extras in background once Phase 1 catalog paints
  useEffect(() => {
    if (!store?.id || isDisabled || notFound) return;
    if (extrasLoadedStoreIdsRef.current.has(store.id)) return;

    const storeId = store.id;
    let cancelled = false;

    const runPrefetch = () => {
      if (!cancelled) {
        void ensureCheckoutExtras(storeId);
        void import('./components/ProductModal');
        void import('./components/CartDrawer');
        void import('./components/CheckoutModal');
      }
    };

    const win = typeof window !== 'undefined' ? (window as any) : null;
    if (win && typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(runPrefetch, { timeout: 600 });
      return () => {
        cancelled = true;
        win.cancelIdleCallback?.(idleId);
      };
    }

    const timerId = globalThis.setTimeout(runPrefetch, 45);
    return () => {
      cancelled = true;
      globalThis.clearTimeout(timerId);
    };
  }, [store?.id, isDisabled, notFound, ensureCheckoutExtras]);

  const buildStoreHistoryPath = useCallback(
    (subPath?: string) => {
      const hostParam = new URLSearchParams(window.location.search).get('host');
      const hostQuery = hostParam ? `?host=${encodeURIComponent(hostParam)}` : '';
      const cleanSub = subPath ? subPath.replace(/^\/+/, '') : '';
      if (isHostMode) {
        return `${cleanSub ? `/${cleanSub}` : '/'}${hostQuery}`;
      }
      const slugSeg = store?.username ? encodeURIComponent(store.username) : '';
      return `/${slugSeg}${cleanSub ? `/${cleanSub}` : ''}`;
    },
    [isHostMode, store?.username]
  );

  // Handle URL history push when opening product
  const handleOpenProductModal = useCallback(
    (prod: Product) => {
      setSelectedProduct(prod);
      if (store) {
        const newPath = buildStoreHistoryPath(encodeURIComponent(prod.id));
        window.history.pushState({ productId: prod.id }, '', newPath);
      }
    },
    [store, buildStoreHistoryPath]
  );

  // Handle URL history push when closing product
  const handleCloseProductModal = useCallback(() => {
    setSelectedProduct(null);
    if (store) {
      const catObj = store.categories.find((c) => c.id === selectedCategory);
      const catSegment =
        catObj && selectedCategory !== 'all' ? encodeURIComponent(slugify(catObj.name)) : '';
      window.history.pushState({}, '', buildStoreHistoryPath(catSegment));
    }
  }, [store, selectedCategory, buildStoreHistoryPath]);

  // Handle URL history push when choosing category
  const handleSelectCategory = useCallback(
    (catId: string) => {
      setSelectedCategory(catId);
      if (store) {
        if (catId === 'all') {
          window.history.pushState({}, '', buildStoreHistoryPath());
        } else {
          const catObj = store.categories.find((c) => c.id === catId);
          if (catObj) {
            window.history.pushState(
              {},
              '',
              buildStoreHistoryPath(encodeURIComponent(slugify(catObj.name)))
            );
          }
        }
      }
    },
    [store, buildStoreHistoryPath]
  );

  // Listen to popstate (browser back/forward buttons)
  useEffect(() => {
    const handlePopState = () => {
      const route = parseRoute();
      if (route.host && normalizeHostname(route.host) !== cleanHost) {
        setCurrentHost(route.host);
        setCurrentSlug(route.slug);
      } else if (!route.isHostMode && route.slug && route.slug.toLowerCase() !== cleanSlug) {
        setCurrentHost(null);
        setCurrentSlug(route.slug);
      } else if (store) {
        resolveRoute(store, route, setSelectedProduct, setSelectedCategory);
        if (!route.subParam && !route.productQuery) {
          setSelectedProduct(null);
        }
        if (!route.subParam && !route.categoryQuery) {
          setSelectedCategory('all');
        }
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [cleanSlug, cleanHost, store]);

  // Surgical Supabase Realtime + live shell ETag sync for instant backend updates
  useEffect(() => {
    const storeId = store?.id;
    if (!storeId || !effectiveSlug) return;

    let isDisposed = false;
    const pendingProductIds = new Set<string>();
    let productTimer: ReturnType<typeof setTimeout> | null = null;
    let categoriesTimer: ReturnType<typeof setTimeout> | null = null;
    let paymentsTimer: ReturnType<typeof setTimeout> | null = null;
    let shippingTimer: ReturnType<typeof setTimeout> | null = null;
    let schedulesTimer: ReturnType<typeof setTimeout> | null = null;
    let promotionsTimer: ReturnType<typeof setTimeout> | null = null;
    let shellTimer: ReturnType<typeof setTimeout> | null = null;

    const persistUpdatedStore = (next: Store) => {
      writePersistedData(catalogPersistKey, next, STORE_CACHE_SCHEMA_VERSION);
    };

    const applyShellSnapshot = async (
      shellRes:
        | { status: 'ok'; shell: Partial<Store>; etag?: string | null }
        | { status: 'disabled' }
        | { status: 'not_found' }
        | { status: 'unchanged'; etag?: string | null }
    ) => {
      if (isDisposed) return;

      if (shellRes.status === 'unchanged') {
        if (shellRes.etag) lastShellEtagRef.current = shellRes.etag;
        return;
      }
      if (shellRes.status === 'disabled') {
        setRealtimeTerminalState('disabled');
        setSelectedProduct(null);
        return;
      }
      if (shellRes.status === 'not_found') {
        setRealtimeTerminalState('not_found');
        setSelectedProduct(null);
        return;
      }

      if (shellRes.etag) {
        lastShellEtagRef.current = shellRes.etag;
      }

      let nextSchedules: any[] | undefined;
      if (shellRes.shell.hasBusinessHours && knownScheduleIdsRef.current.size === 0) {
        nextSchedules = await fetchStoreSchedules(storeId);
        if (isDisposed) return;
      }

      setRealtimeTerminalState(null);
      queryClient.setQueryData<Store>(catalogQueryKey, (prev) => {
        if (!prev || prev.id !== storeId) return prev;
        const next: Store = {
          ...prev,
          ...shellRes.shell,
          ...(nextSchedules ? { schedules: nextSchedules } : {}),
        };
        persistUpdatedStore(next);
        return next;
      });
    };

    const flushProductBatch = async () => {
      if (isDisposed || pendingProductIds.size === 0) return;
      const batchIds = Array.from(pendingProductIds);
      pendingProductIds.clear();

      try {
        const fetched = await Promise.all(
          batchIds.map((id) => fetchSingleProductById(id, categoriesRef.current))
        );
        if (isDisposed) return;

        queryClient.setQueryData<Store>(catalogQueryKey, (prev) => {
          if (!prev || prev.id !== storeId) return prev;
          const byId = new Map<string, Product | null>();
          batchIds.forEach((id, idx) => byId.set(id, fetched[idx]));

          const nextProducts = prev.products
            .map((p) => (byId.has(p.id) ? byId.get(p.id) : p))
            .filter(Boolean) as Product[];

          const existingIds = new Set(nextProducts.map((p) => p.id));
          let added = false;
          for (const prod of fetched) {
            if (prod && !existingIds.has(prod.id)) {
              nextProducts.push(prod);
              added = true;
            }
          }
          if (added) {
            nextProducts.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
          }

          const next = {
            ...prev,
            products: nextProducts,
          };
          persistUpdatedStore(next);
          return next;
        });
      } catch (err) {
        console.warn('[Lidini Realtime] Error updating products:', err);
      }
    };

    const unsubscribe = subscribeToStoreGranular(storeId, {
      getKnownZoneIds: () => knownZoneIdsRef.current,
      getKnownDeliveryTypeIds: () => knownDeliveryTypeIdsRef.current,
      getKnownPickupDayIds: () => knownPickupDayIdsRef.current,
      getKnownProductIds: () => knownProductIdsRef.current,
      getProductIdByVariantId: (variantId) => knownVariantToProductRef.current.get(variantId),
      getKnownScheduleIds: () => knownScheduleIdsRef.current,
      getKnownPromotionIds: () => knownPromotionIdsRef.current,

      onProductEvent: (eventType, productId) => {
        if (eventType === 'DELETE') {
          pendingProductIds.delete(productId);
          queryClient.setQueryData<Store>(catalogQueryKey, (prev) => {
            if (!prev || prev.id !== storeId) return prev;
            if (!prev.products.some((p) => p.id === productId)) return prev;
            const next = {
              ...prev,
              products: prev.products.filter((p) => p.id !== productId),
            };
            persistUpdatedStore(next);
            return next;
          });
          return;
        }

        pendingProductIds.add(productId);
        if (productTimer) clearTimeout(productTimer);
        productTimer = setTimeout(() => {
          void flushProductBatch();
        }, 120);
      },

      onCategoriesChange: () => {
        if (categoriesTimer) clearTimeout(categoriesTimer);
        categoriesTimer = setTimeout(async () => {
          try {
            const nextCategories = await fetchStoreCategories(storeId);
            const nextProducts = await fetchStoreProducts(storeId, nextCategories);
            if (isDisposed) return;

            queryClient.setQueryData<Store>(catalogQueryKey, (prev) => {
              if (!prev || prev.id !== storeId) return prev;
              const next = {
                ...prev,
                categories: nextCategories,
                products: nextProducts,
              };
              persistUpdatedStore(next);
              return next;
            });

            setSelectedCategory((prevCat) =>
              prevCat !== 'all' && !nextCategories.some((c) => c.id === prevCat) ? 'all' : prevCat
            );
          } catch (err) {
            console.warn('[Lidini Realtime] Error updating categories:', err);
          }
        }, 150);
      },

      onPaymentsChange: () => {
        if (!extrasLoadedStoreIdsRef.current.has(storeId)) return;
        if (paymentsTimer) clearTimeout(paymentsTimer);
        paymentsTimer = setTimeout(async () => {
          try {
            const payments = await fetchStorePayments(storeId);
            if (isDisposed) return;
            queryClient.setQueryData(['store-checkout', storeId], (prev: any) => {
              const nextExtras = prev ? { ...prev, ...payments } : prev;
              if (nextExtras) writePersistedData(`store_checkout:${storeId}`, nextExtras, 1);
              return nextExtras;
            });
            queryClient.setQueryData<Store>(catalogQueryKey, (prev) => {
              if (!prev || prev.id !== storeId) return prev;
              const next = { ...prev, ...payments };
              persistUpdatedStore(next);
              return next;
            });
          } catch (err) {
            console.warn('[Lidini Realtime] Error updating payments:', err);
          }
        }, 150);
      },

      onShippingChange: () => {
        if (!extrasLoadedStoreIdsRef.current.has(storeId)) return;
        if (shippingTimer) clearTimeout(shippingTimer);
        shippingTimer = setTimeout(async () => {
          try {
            const shippingZones = await fetchStoreShippingZones(storeId);
            if (isDisposed) return;
            queryClient.setQueryData(['store-checkout', storeId], (prev: any) => {
              const nextExtras = prev ? { ...prev, shippingZones } : prev;
              if (nextExtras) writePersistedData(`store_checkout:${storeId}`, nextExtras, 1);
              return nextExtras;
            });
            queryClient.setQueryData<Store>(catalogQueryKey, (prev) => {
              if (!prev || prev.id !== storeId) return prev;
              const next = { ...prev, shippingZones };
              persistUpdatedStore(next);
              return next;
            });
          } catch (err) {
            console.warn('[Lidini Realtime] Error updating shipping:', err);
          }
        }, 150);
      },

      onSchedulesChange: () => {
        if (!hasBusinessHoursRef.current) return;
        if (schedulesTimer) clearTimeout(schedulesTimer);
        schedulesTimer = setTimeout(async () => {
          try {
            const schedules = await fetchStoreSchedules(storeId);
            if (isDisposed) return;
            queryClient.setQueryData<Store>(catalogQueryKey, (prev) => {
              if (!prev || prev.id !== storeId) return prev;
              const next = { ...prev, schedules };
              persistUpdatedStore(next);
              return next;
            });
          } catch (err) {
            console.warn('[Lidini Realtime] Error updating schedules:', err);
          }
        }, 150);
      },

      onPromotionsChange: () => {
        if (!extrasLoadedStoreIdsRef.current.has(storeId)) return;
        if (promotionsTimer) clearTimeout(promotionsTimer);
        promotionsTimer = setTimeout(async () => {
          try {
            const promotions = await fetchStorePromotions(storeId);
            if (isDisposed) return;
            queryClient.setQueryData(['store-checkout', storeId], (prev: any) => {
              const nextExtras = prev ? { ...prev, promotions } : prev;
              if (nextExtras) writePersistedData(`store_checkout:${storeId}`, nextExtras, 1);
              return nextExtras;
            });
            queryClient.setQueryData<Store>(catalogQueryKey, (prev) => {
              if (!prev || prev.id !== storeId) return prev;
              const next = { ...prev, promotions };
              persistUpdatedStore(next);
              return next;
            });
          } catch (err) {
            console.warn('[Lidini Realtime] Error updating promotions:', err);
          }
        }, 150);
      },

      onStoreShellChange: () => {
        if (shellTimer) clearTimeout(shellTimer);
        shellTimer = setTimeout(async () => {
          try {
            const shellRes = await fetchStoreShellById(storeId);
            await applyShellSnapshot(shellRes);
          } catch (err) {
            console.warn('[Lidini Realtime] Error updating store shell:', err);
          }
        }, 150);
      },
    });

    // Unified versioned ETag sync for ALL storefront data (products, images, variants, categories,
    // schedules, theme, dark mode, colors, layout, banners, and checkout extras).
    // Uses coalesced server RAM cache + HTTP 304 Not Modified so unchanged checks cost 0 bytes and 0 re-renders.
    let liveSyncInFlight = false;
    let syncTick = 0;

    const pollFullStoreVersioned = async () => {
      if (isDisposed || liveSyncInFlight || document.visibilityState !== 'visible') return;
      liveSyncInFlight = true;
      syncTick += 1;

      try {
        const shouldCheckExtras =
          extrasLoadedStoreIdsRef.current.has(storeId) && syncTick % 2 === 0;

        const [catalogRes, extrasRes] = await Promise.all([
          fetchStoreCatalogVersioned(effectiveSlug, lastCatalogEtagRef.current),
          shouldCheckExtras
            ? fetchStoreCheckoutExtrasVersioned(storeId, lastExtrasEtagRef.current)
            : Promise.resolve(null),
        ]);

        if (isDisposed) return;

        if (catalogRes.status === 'disabled') {
          setRealtimeTerminalState('disabled');
          setSelectedProduct(null);
          return;
        }
        if (catalogRes.status === 'not_found') {
          setRealtimeTerminalState('not_found');
          setSelectedProduct(null);
          return;
        }
        if (catalogRes.status === 'unchanged') {
          if (catalogRes.etag) lastCatalogEtagRef.current = catalogRes.etag;
        } else if (catalogRes.status === 'ok') {
          if (catalogRes.etag) lastCatalogEtagRef.current = catalogRes.etag;
          setRealtimeTerminalState(null);
        }

        if (extrasRes?.status === 'unchanged') {
          if (extrasRes.etag) lastExtrasEtagRef.current = extrasRes.etag;
        } else if (extrasRes?.status === 'ok') {
          if (extrasRes.etag) lastExtrasEtagRef.current = extrasRes.etag;
          writePersistedData(`store_checkout:${storeId}`, extrasRes.extras, 1);
          queryClient.setQueryData(['store-checkout', storeId], extrasRes.extras);
        }

        const hasCatalogUpdate = catalogRes.status === 'ok';
        const hasExtrasUpdate = extrasRes?.status === 'ok';

        if (hasCatalogUpdate || hasExtrasUpdate) {
          queryClient.setQueryData<Store>(catalogQueryKey, (prev) => {
            if (!prev && !hasCatalogUpdate) return prev;
            const nextCore = hasCatalogUpdate ? catalogRes.store : prev!;
            const nextExtras = hasExtrasUpdate
              ? extrasRes.extras
              : {
                  paymentConfig: prev?.paymentConfig ?? nextCore.paymentConfig ?? null,
                  manualPaymentMethods:
                    prev?.manualPaymentMethods ?? nextCore.manualPaymentMethods ?? [],
                  shippingZones: prev?.shippingZones ?? nextCore.shippingZones ?? [],
                  promotions: prev?.promotions ?? nextCore.promotions ?? [],
                };

            const next: Store = {
              ...nextCore,
              ...nextExtras,
            };
            persistUpdatedStore(next);
            return next;
          });
        }
      } catch {
        // Ignore transient network errors
      } finally {
        liveSyncInFlight = false;
      }
    };

    const liveSyncIntervalId = window.setInterval(() => {
      void pollFullStoreVersioned();
    }, 2_500);

    return () => {
      isDisposed = true;
      window.clearInterval(liveSyncIntervalId);
      if (productTimer) clearTimeout(productTimer);
      if (categoriesTimer) clearTimeout(categoriesTimer);
      if (paymentsTimer) clearTimeout(paymentsTimer);
      if (shippingTimer) clearTimeout(shippingTimer);
      if (schedulesTimer) clearTimeout(schedulesTimer);
      if (promotionsTimer) clearTimeout(promotionsTimer);
      if (shellTimer) clearTimeout(shellTimer);
      unsubscribe();
    };
  }, [store?.id, effectiveSlug, catalogQueryKey, catalogPersistKey, queryClient]);

  // Fast fresh resync when returning to tab, focusing window, or reconnecting
  useEffect(() => {
    if (!store?.id || !effectiveSlug) return;

    let lastResyncAt = Date.now();
    const storeId = store.id;

    const performSilentResync = async () => {
      const now = Date.now();
      if (now - lastResyncAt < 1_500) return;
      lastResyncAt = now;

      try {
        const [catalogRes, extrasRes] = await Promise.all([
          fetchStoreCatalogVersioned(effectiveSlug, null, { fresh: true }),
          extrasLoadedStoreIdsRef.current.has(storeId)
            ? fetchStoreCheckoutExtrasVersioned(storeId, null, { fresh: true })
            : Promise.resolve(null),
        ]);

        if (catalogRes.status === 'disabled') {
          setRealtimeTerminalState('disabled');
          setSelectedProduct(null);
          return;
        }
        if (catalogRes.status === 'not_found') {
          setRealtimeTerminalState('not_found');
          setSelectedProduct(null);
          return;
        }
        if (catalogRes.status !== 'ok') return;

        if (catalogRes.etag) lastCatalogEtagRef.current = catalogRes.etag;
        const core = catalogRes.store;
        const extras = extrasRes?.status === 'ok' ? extrasRes.extras : null;
        if (extrasRes?.status === 'ok' && extrasRes.etag) {
          lastExtrasEtagRef.current = extrasRes.etag;
        }

        if (extras) {
          writePersistedData(`store_checkout:${storeId}`, extras, 1);
          queryClient.setQueryData(['store-checkout', storeId], extras);
        }

        setRealtimeTerminalState(null);
        queryClient.setQueryData<Store>(catalogQueryKey, (prev) => {
          const base = extras
            ? { ...core, ...extras }
            : prev
            ? {
                ...prev,
                ...core,
                paymentConfig: prev.paymentConfig,
                manualPaymentMethods: prev.manualPaymentMethods,
                shippingZones: prev.shippingZones,
                promotions: prev.promotions,
              }
            : core;
          writePersistedData(catalogPersistKey, base, STORE_CACHE_SCHEMA_VERSION);
          return base;
        });
      } catch (err: any) {
        if (err instanceof StoreDisabledError || err?.name === 'StoreDisabledError') {
          setRealtimeTerminalState('disabled');
        } else if (err instanceof StoreNotFoundError || err?.name === 'StoreNotFoundError') {
          setRealtimeTerminalState('not_found');
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void performSilentResync();
      }
    };

    const handleFocus = () => {
      void performSilentResync();
    };

    const handleOnline = () => {
      void performSilentResync();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
    };
  }, [store?.id, effectiveSlug, catalogQueryKey, catalogPersistKey, queryClient]);

  const activeSelectedProduct = useMemo(() => {
    if (!selectedProduct || !store) return null;
    return store.products.find((p) => p.id === selectedProduct.id) || null;
  }, [selectedProduct, store]);

  useEffect(() => {
    if (selectedProduct && store && !activeSelectedProduct) {
      setSelectedProduct(null);
    }
  }, [selectedProduct, store, activeSelectedProduct]);

  // Dynamic SEO per store, category, and product
  useEffect(() => {
    if (!store || isDisabled || notFound) return;
    applyStoreSeo({
      store,
      selectedCategory,
      selectedProduct: activeSelectedProduct,
      isHostScoped: isHostMode,
      isCustomDomain,
    });
  }, [store, selectedCategory, activeSelectedProduct, isDisabled, notFound, isHostMode, isCustomDomain]);

  const visibleStore = !isDisabled && !notFound ? store : undefined;

  const mainStorefrontContent = useMemo(() => {
    if (!visibleStore) return null;
    return (
      <>
        <Header store={visibleStore} />

        <SearchBar
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          selectedCategory={selectedCategory}
          onSelectCategory={handleSelectCategory}
          categories={visibleStore.categories || []}
          hasTopAnnouncement={Boolean(
            visibleStore.webBuilderPublished?.sections?.announcement?.visible !== false &&
              (visibleStore.highlightMessage ||
                visibleStore.webBuilderPublished?.sections?.announcement?.text)
          )}
          searchPlaceholder={
            visibleStore.webBuilderPublished?.sections?.catalog?.searchPlaceholder ||
            'Buscar...'
          }
        />

        <main className="flex-1">
          <CatalogView
            store={visibleStore}
            products={visibleStore.products || []}
            categories={visibleStore.categories || []}
            searchTerm={deferredSearchTerm}
            selectedCategory={selectedCategory}
            layoutBlock={visibleStore.layoutBlock || 'horizontal'}
            groupingMode={visibleStore.groupingMode || 'fluida'}
            onOpenProductModal={handleOpenProductModal}
          />
        </main>
      </>
    );
  }, [
    visibleStore,
    searchTerm,
    deferredSearchTerm,
    selectedCategory,
    handleSelectCategory,
    handleOpenProductModal,
  ]);

  if (isMarketplaceMode) {
    return (
      <ReactLenis root options={{ lerp: 0.22, duration: 0.45 }}>
        <TooltipProvider>
          <Toaster position="top-center" richColors />
          <Suspense
            fallback={
              <div className="min-h-screen bg-white flex items-center justify-center">
                <div className="w-8 h-8 rounded-full border-2 border-[#1e5144] border-t-transparent animate-spin" />
              </div>
            }
          >
            <MarketplaceApp />
          </Suspense>
        </TooltipProvider>
      </ReactLenis>
    );
  }

  // Sin tienda en la URL ni dominio de tienda: no se dibuja nada mientras redirige a la landing.
  if (!currentSlug && !currentHost) return null;

  const themeAndCartSlug = effectiveSlug || cleanHost;

  return (
    <ReactLenis root options={{ lerp: 0.22, duration: 0.45 }}>
      <TooltipProvider>
      <ThemeProvider
        storeSlug={themeAndCartSlug}
        hostKey={cleanHost || undefined}
        hasLiveStore={Boolean(visibleStore)}
        initialDarkMode={visibleStore?.isDarkMode ?? false}
        initialPrimaryColor={visibleStore?.primaryColor || '#1e5144'}
      >
        <CartProvider store={visibleStore} routeSlug={themeAndCartSlug}>
          <div
            className={`min-h-screen bg-slate-50 dark:bg-[#1b1b1b] text-slate-900 dark:text-neutral-100 flex flex-col font-sans transition-colors ${
              visibleStore ? 'pb-24' : ''
            }`}
          >
            <Toaster position="top-center" richColors />

            {/* Loading Skeleton ONLY on true cold start with zero SSR and zero local cache */}
            {showInitialSkeleton ? (
              <StoreSkeleton />
            ) : isDisabled ? (
              /* Store Disabled Screen (unpaid plan or disabled by business) */
              <div className="flex-1 flex items-center justify-center p-6">
                <EmptyState
                  className="max-w-md w-full bg-white/70 dark:bg-[#242424]/70 border-slate-200 dark:border-neutral-700/70"
                  icon={<StoreIcon className="size-5 text-teal-600 dark:text-teal-400" />}
                  title="Esta tienda está deshabilitada temporalmente"
                />
              </div>
            ) : notFound ? (
              /* Store Not Found Screen */
              <div className="flex-1 flex items-center justify-center p-6">
                <EmptyState
                  className="max-w-md w-full bg-white/70 dark:bg-[#242424]/70 border-slate-200 dark:border-neutral-700/70"
                  icon={<StoreIcon className="size-5 text-teal-600 dark:text-teal-400" />}
                  title="Algo no salió bien"
                  description="Esta tienda no existe"
                />
              </div>
            ) : errorMessage || !visibleStore ? (
              /* Connection Error Screen */
              <div className="min-h-[70vh] flex items-center justify-center p-6">
                <EmptyState
                  className="max-w-md w-full bg-white/80 dark:bg-[#242424]/80 border-slate-200 dark:border-neutral-700/70"
                  icon={<AlertCircle className="size-5 text-rose-600 dark:text-rose-400" />}
                  title="No pudimos cargar la tienda"
                  description={
                    errorMessage ||
                    `La tienda "@${currentSlug}" no fue encontrada en la plataforma.`
                  }
                  actions={
                    <Button
                      type="button"
                      onClick={() => void refetchCatalog()}
                      className="rounded-xl bg-slate-800 dark:bg-neutral-700 text-white font-bold text-xs gap-1.5 hover:bg-slate-700 dark:hover:bg-neutral-600"
                    >
                      <RefreshCw className="size-3.5" />
                      <span>Reintentar</span>
                    </Button>
                  }
                />
              </div>
            ) : (
              /* Main Store Content */
              <>
                {mainStorefrontContent}

                <LazyStoreOverlays
                  store={visibleStore}
                  activeSelectedProduct={activeSelectedProduct}
                  onCloseProductModal={handleCloseProductModal}
                  ensureCheckoutExtras={ensureCheckoutExtras}
                />
              </>
            )}

          {/* Minimalist Footer */}
          {!notFound && !isDisabled && (
            <footer className="mt-auto py-6 border-t border-slate-200 dark:border-neutral-800 text-center text-xs text-slate-500 dark:text-neutral-400">
              <p>
                Plataforma desarrollada con{' '}
                <span
                  className="font-bold"
                  style={{ color: visibleStore?.primaryColor || '#1e5144' }}
                >
                  LIDINI
                </span>{' '}
                · Catálogo Online & Pedidos por WhatsApp
              </p>
            </footer>
          )}
        </div>
      </CartProvider>
    </ThemeProvider>
    </TooltipProvider>
    </ReactLenis>
  );
}

