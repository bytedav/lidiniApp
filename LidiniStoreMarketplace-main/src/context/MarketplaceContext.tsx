import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import type {
  MarketplaceCartItem,
  MarketplaceCatalogPayload,
  MarketplaceOrder,
  MarketplaceParsedRoute,
  MarketplaceProduct,
  MarketplaceProductVariantOption,
  MarketplaceProfile,
  MarketplaceStoreSummary,
  MarketplaceVisualSearchResult,
  UserCollection,
} from '../types/marketplace';
import {
  fetchMarketplaceCatalog,
  parseMarketplaceRoute,
} from '../services/marketplaceData';

const STORAGE_PREFIX = 'lidini_mp_v1:';

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

const DEFAULT_PROFILE: MarketplaceProfile = {
  email: 'comprador@lidini.com',
  firstName: '',
  lastName: '',
  phone: '',
  gender: '',
  birthDate: '',
  shoeSize: '',
  topSize: '',
  bottomSize: '',
  skincareEnabled: false,
  haircareEnabled: false,
  skinTypes: [],
  skinUndertone: '',
  hairTypes: [],
  shoppingForOthers: [],
  gmailConnected: false,
  outlookConnected: false,
  privacyAdOptOut: false,
};

interface AddToCartOptions {
  variant?: MarketplaceProductVariantOption;
  quantity?: number;
}

interface MarketplaceContextValue {
  route: MarketplaceParsedRoute;
  navigate: (path: string) => void;
  navigateToStorefrontSlug: (slug: string) => void;
  catalog: MarketplaceCatalogPayload;
  isLoadingCatalog: boolean;
  // Cart
  cartItems: MarketplaceCartItem[];
  cartTotalCount: number;
  addToCart: (product: MarketplaceProduct, opts?: AddToCartOptions) => void;
  updateCartItemQty: (itemId: string, delta: number) => void;
  removeCartItem: (itemId: string) => void;
  clearStoreCart: (storeSlug: string) => void;
  saveCartItemForLater: (itemId: string) => void;
  saveStoreCartForLater: (storeSlug: string) => void;
  // Saved & Collections
  savedProductIds: string[];
  collections: UserCollection[];
  isProductSaved: (productId: string) => boolean;
  toggleSaveProduct: (productId: string) => void;
  toggleProductInCollection: (collectionId: string, productId: string) => void;
  createCollection: (
    name: string,
    isPrivate: boolean,
    initialProductId?: string
  ) => UserCollection;
  deleteCollection: (collectionId: string) => void;
  // Active modal for creating / picking collection
  collectionModalProduct: MarketplaceProduct | null;
  openCreateCollectionModal: (product?: MarketplaceProduct | null) => void;
  closeCreateCollectionModal: () => void;
  // Stores feedback & follow
  followedStoreIds: string[];
  hiddenStoreIds: string[];
  toggleFollowStore: (store: MarketplaceStoreSummary) => void;
  hideStore: (store: MarketplaceStoreSummary) => void;
  reportEntity: (label: string) => void;
  // Recently viewed
  recentlyViewedIds: string[];
  markProductViewed: (productId: string) => void;
  // Orders
  orders: MarketplaceOrder[];
  addManualOrder: (input: {
    trackingNumber: string;
    packageName: string;
    carrier: string;
  }) => void;
  addPlacedOrder: (order: MarketplaceOrder) => void;
  toggleArchiveOrder: (orderId: string, archived: boolean) => void;
  // Profile
  profile: MarketplaceProfile;
  updateProfile: (patch: Partial<MarketplaceProfile>) => void;
  resetAccount: () => void;
  // Search & Visual Search
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  executeSearch: (q: string) => void;
  searchHistory: string[];
  addSearchHistory: (q: string) => void;
  clearSearchHistory: () => void;
  mobileSearchOpen: boolean;
  mobileSearchMode: 'default' | 'history';
  setMobileSearchMode: (mode: 'default' | 'history') => void;
  openMobileSearch: (mode?: 'default' | 'history') => void;
  closeMobileSearch: () => void;
  visualSearchImage: string | null;
  setVisualSearchImage: (dataUrl: string | null) => void;
  visualSearchResult: MarketplaceVisualSearchResult | null;
  isVisualSearching: boolean;
  visualSearchError: string | null;
  clearVisualSearch: () => void;
  executeVisualSearch: (imageDataUrl: string, textQuery?: string) => Promise<void>;
  // Global Express Checkout dialog
  checkoutStoreSlug: string | null;
  openStoreCheckout: (storeSlug: string) => void;
  closeStoreCheckout: () => void;
}

const MarketplaceContext = createContext<MarketplaceContextValue | undefined>(undefined);

export const MarketplaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [route, setRoute] = useState<MarketplaceParsedRoute>(() => parseMarketplaceRoute());
  const [cartItems, setCartItems] = useState<MarketplaceCartItem[]>(() =>
    readJson<MarketplaceCartItem[]>('cart', [])
  );
  const [savedProductIds, setSavedProductIds] = useState<string[]>(() =>
    readJson<string[]>('saved', [])
  );
  const [collections, setCollections] = useState<UserCollection[]>(() =>
    readJson<UserCollection[]>('collections', [])
  );
  const [followedStoreIds, setFollowedStoreIds] = useState<string[]>(() =>
    readJson<string[]>('followed_stores', [])
  );
  const [hiddenStoreIds, setHiddenStoreIds] = useState<string[]>(() =>
    readJson<string[]>('hidden_stores', [])
  );
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() =>
    readJson<string[]>('recent_products', [])
  );
  const [orders, setOrders] = useState<MarketplaceOrder[]>(() =>
    readJson<MarketplaceOrder[]>('orders', [])
  );
  const [profile, setProfile] = useState<MarketplaceProfile>(() => ({
    ...DEFAULT_PROFILE,
    ...readJson<Partial<MarketplaceProfile>>('profile', {}),
  }));

  const [collectionModalProduct, setCollectionModalProduct] =
    useState<MarketplaceProduct | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHistory, setSearchHistory] = useState<string[]>(() =>
    readJson<string[]>('search_history', [])
  );
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileSearchMode, setMobileSearchMode] = useState<'default' | 'history'>('default');
  const [visualSearchImage, setVisualSearchImageState] = useState<string | null>(null);
  const [visualSearchResult, setVisualSearchResult] =
    useState<MarketplaceVisualSearchResult | null>(null);
  const [isVisualSearching, setIsVisualSearching] = useState(false);
  const [visualSearchError, setVisualSearchError] = useState<string | null>(null);
  const [checkoutStoreSlug, setCheckoutStoreSlug] = useState<string | null>(null);

  const { data: catalogData, isLoading: isLoadingCatalog } = useQuery<MarketplaceCatalogPayload>({
    queryKey: ['lidini-marketplace-catalog'],
    queryFn: fetchMarketplaceCatalog,
    staleTime: 60_000,
    gcTime: 1000 * 60 * 15,
  });

  const catalog: MarketplaceCatalogPayload = useMemo(
    () =>
      catalogData || {
        categories: [],
        curations: [],
        heroSlides: [],
        stores: [],
        products: [],
      },
    [catalogData]
  );

  // Persist changes
  useEffect(() => writeJson('cart', cartItems), [cartItems]);
  useEffect(() => writeJson('saved', savedProductIds), [savedProductIds]);
  useEffect(() => writeJson('collections', collections), [collections]);
  useEffect(() => writeJson('followed_stores', followedStoreIds), [followedStoreIds]);
  useEffect(() => writeJson('hidden_stores', hiddenStoreIds), [hiddenStoreIds]);
  useEffect(() => writeJson('recent_products', recentlyViewedIds), [recentlyViewedIds]);
  useEffect(() => writeJson('orders', orders), [orders]);
  useEffect(() => writeJson('profile', profile), [profile]);
  useEffect(() => writeJson('search_history', searchHistory), [searchHistory]);

  // Listen to browser navigation
  useEffect(() => {
    const handlePop = () => {
      setRoute(parseMarketplaceRoute());
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  // Sync dynamic document title for Marketplace sections
  useEffect(() => {
    if (!route.isMarketplace || typeof document === 'undefined') return;
    const titles: Record<string, string> = {
      home: 'Lidini Marketplace — Descubre y compra en tiendas independientes',
      explore: 'Explorar categorías — Lidini Marketplace',
      deals: 'Ofertas — Lidini Marketplace',
      cart: 'Tu carrito — Lidini Marketplace',
      saved: 'Guardados — Lidini Marketplace',
      orders: 'Pedidos — Lidini Marketplace',
      orders_archived: 'Archivo de pedidos — Lidini Marketplace',
      account: 'Cuenta — Lidini Marketplace',
      account_profile: 'Perfil — Lidini Marketplace',
      account_security: 'Inicio de sesión y seguridad — Lidini Marketplace',
      account_connections: 'Conexiones — Lidini Marketplace',
      account_privacy: 'Datos y privacidad — Lidini Marketplace',
      account_help: 'Ayuda — Lidini Marketplace',
      delete_account: 'Eliminar cuenta — Lidini Marketplace',
      search: 'Búsqueda — Lidini Marketplace',
    };
    if (titles[route.section]) {
      document.title = titles[route.section];
    }
  }, [route]);

  const navigate = useCallback((path: string) => {
    if (typeof window === 'undefined') return;
    const normalized = path.startsWith('/') ? path : `/${path}`;
    window.history.pushState({}, '', normalized);
    const nextRoute = parseMarketplaceRoute();
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateToStorefrontSlug = useCallback((slug: string) => {
    if (typeof window === 'undefined' || !slug) return;
    const clean = slug.replace(/^\/+|\/+$/g, '');
    window.location.assign(`/${encodeURIComponent(clean)}`);
  }, []);

  const cartTotalCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  const addToCart = useCallback((product: MarketplaceProduct, opts?: AddToCartOptions) => {
    const qty = Math.max(1, opts?.quantity ?? 1);
    const variant = opts?.variant;
    const unitPrice = variant ? variant.price : product.price;
    const previousPrice = variant ? variant.previousPrice : product.previousPrice;
    const itemId = `${product.id}::${variant?.id || 'default'}`;

    setCartItems((prev) => {
      const existing = prev.find((it) => it.id === itemId);
      if (existing) {
        return prev.map((it) =>
          it.id === itemId ? { ...it, quantity: it.quantity + qty } : it
        );
      }
      return [
        ...prev,
        {
          id: itemId,
          productId: product.id,
          storeId: product.storeId,
          storeSlug: product.storeSlug,
          storeName: product.storeName,
          variantId: variant?.id,
          variantName: variant?.name,
          name: product.name,
          imageUrl: variant?.imageUrl || product.images[0] || '',
          unitPrice,
          previousPrice: previousPrice ?? null,
          currencyCode: product.currencyCode,
          currencySymbol: product.currencySymbol,
          monthlyPurchasesLabel: product.monthlyPurchasesLabel,
          quantity: qty,
        },
      ];
    });
  }, []);

  const updateCartItemQty = useCallback((itemId: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((it) => (it.id === itemId ? { ...it, quantity: it.quantity + delta } : it))
        .filter((it) => it.quantity > 0)
    );
  }, []);

  const removeCartItem = useCallback((itemId: string) => {
    setCartItems((prev) => prev.filter((it) => it.id !== itemId));
  }, []);

  const clearStoreCart = useCallback((storeSlug: string) => {
    setCartItems((prev) => prev.filter((it) => it.storeSlug !== storeSlug));
  }, []);

  const isProductSaved = useCallback(
    (productId: string) => savedProductIds.includes(productId),
    [savedProductIds]
  );

  const toggleSaveProduct = useCallback((productId: string) => {
    setSavedProductIds((prev) => {
      const exists = prev.includes(productId);
      if (exists) {
        toast('Eliminado de Guardados');
        return prev.filter((id) => id !== productId);
      }
      toast.success('Guardado en Guardados');
      return [productId, ...prev];
    });
  }, []);

  const saveCartItemForLater = useCallback(
    (itemId: string) => {
      const item = cartItems.find((it) => it.id === itemId);
      if (!item) return;
      setSavedProductIds((prev) =>
        prev.includes(item.productId) ? prev : [item.productId, ...prev]
      );
      setCartItems((prev) => prev.filter((it) => it.id !== itemId));
      toast.success('Guardado para más tarde');
    },
    [cartItems]
  );

  const saveStoreCartForLater = useCallback(
    (storeSlug: string) => {
      const targetItems = cartItems.filter((it) => it.storeSlug === storeSlug);
      if (targetItems.length === 0) return;
      setSavedProductIds((prev) => {
        const nextSet = new Set(prev);
        targetItems.forEach((it) => nextSet.add(it.productId));
        return Array.from(nextSet);
      });
      setCartItems((prev) => prev.filter((it) => it.storeSlug !== storeSlug));
      toast.success('Productos guardados para más tarde');
    },
    [cartItems]
  );

  const toggleProductInCollection = useCallback((collectionId: string, productId: string) => {
    setCollections((prev) =>
      prev.map((col) => {
        if (col.id !== collectionId) return col;
        const exists = col.productIds.includes(productId);
        const nextIds = exists
          ? col.productIds.filter((id) => id !== productId)
          : [productId, ...col.productIds];
        toast.success(exists ? `Eliminado de ${col.name}` : `Guardado en ${col.name}`);
        return { ...col, productIds: nextIds };
      })
    );
    setSavedProductIds((prev) => (prev.includes(productId) ? prev : [productId, ...prev]));
  }, []);

  const createCollection = useCallback(
    (name: string, isPrivate: boolean, initialProductId?: string): UserCollection => {
      const trimmed = name.trim() || 'Nueva colección';
      const created: UserCollection = {
        id: `col-${Date.now().toString(36)}`,
        name: trimmed,
        isPrivate,
        productIds: initialProductId ? [initialProductId] : [],
        createdAt: new Date().toISOString(),
      };
      setCollections((prev) => [created, ...prev]);
      if (initialProductId) {
        setSavedProductIds((prev) =>
          prev.includes(initialProductId) ? prev : [initialProductId, ...prev]
        );
        toast.success(`Guardado en ${trimmed}`);
      } else {
        toast.success(`Colección "${trimmed}" creada`);
      }
      return created;
    },
    []
  );

  const deleteCollection = useCallback((collectionId: string) => {
    setCollections((prev) => prev.filter((c) => c.id !== collectionId));
    toast('Colección eliminada');
  }, []);

  const openCreateCollectionModal = useCallback((product?: MarketplaceProduct | null) => {
    setCollectionModalProduct(product ?? null);
  }, []);

  const closeCreateCollectionModal = useCallback(() => {
    setCollectionModalProduct(null);
  }, []);

  const toggleFollowStore = useCallback((store: MarketplaceStoreSummary) => {
    setFollowedStoreIds((prev) => {
      const exists = prev.includes(store.id);
      if (exists) {
        toast(`Dejaste de seguir a ${store.name}`);
        return prev.filter((id) => id !== store.id);
      }
      toast.success(`Ahora sigues a ${store.name}`);
      return [store.id, ...prev];
    });
  }, []);

  const hideStore = useCallback((store: MarketplaceStoreSummary) => {
    setHiddenStoreIds((prev) => (prev.includes(store.id) ? prev : [...prev, store.id]));
    toast(`Ocultamos recomendaciones de ${store.name}`);
  }, []);

  const reportEntity = useCallback((label: string) => {
    toast.success(`Reporte enviado sobre "${label}". Nuestro equipo lo revisará.`);
  }, []);

  const markProductViewed = useCallback((productId: string) => {
    setRecentlyViewedIds((prev) => {
      const filtered = prev.filter((id) => id !== productId);
      return [productId, ...filtered].slice(0, 16);
    });
  }, []);

  const addManualOrder = useCallback(
    (input: { trackingNumber: string; packageName: string; carrier: string }) => {
      const created: MarketplaceOrder = {
        id: `ord-man-${Date.now().toString(36)}`,
        orderNumber: input.trackingNumber.trim().toUpperCase(),
        trackingNumber: input.trackingNumber.trim().toUpperCase(),
        packageName: input.packageName.trim() || 'Paquete sin nombre',
        carrier: input.carrier.trim() || 'Olva Courier',
        storeName: input.carrier.trim() || 'Seguimiento externo',
        status: 'En tránsito',
        statusDetail: 'En camino hacia tu dirección registrada',
        createdAt: new Date().toISOString(),
        archived: false,
        estimatedDelivery: 'Entrega estimada en 2 días hábiles',
        destinationLabel: 'Lima, Perú',
      };
      setOrders((prev) => [created, ...prev]);
      toast.success('Pedido agregado al seguimiento');
    },
    []
  );

  const addPlacedOrder = useCallback((order: MarketplaceOrder) => {
    setOrders((prev) => [order, ...prev]);
  }, []);

  const toggleArchiveOrder = useCallback((orderId: string, archived: boolean) => {
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, archived } : o)));
    toast(archived ? 'Pedido movido al archivo' : 'Pedido restaurado a activos');
  }, []);

  const updateProfile = useCallback((patch: Partial<MarketplaceProfile>) => {
    setProfile((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetAccount = useCallback(() => {
    setCartItems([]);
    setSavedProductIds([]);
    setCollections([]);
    setFollowedStoreIds([]);
    setHiddenStoreIds([]);
    setRecentlyViewedIds([]);
    setOrders([]);
    setProfile(DEFAULT_PROFILE);
    toast.success('Cuenta y preferencias eliminadas');
    navigate('/marketplace');
  }, [navigate]);

  const addSearchHistory = useCallback((q: string) => {
    const clean = q.trim();
    if (!clean) return;
    setSearchHistory((prev) => {
      const filtered = prev.filter((item) => item.toLowerCase() !== clean.toLowerCase());
      return [clean, ...filtered].slice(0, 12);
    });
  }, []);

  const clearSearchHistory = useCallback(() => {
    setSearchHistory([]);
    toast('Historial de búsqueda borrado');
  }, []);

  const openMobileSearch = useCallback((mode: 'default' | 'history' = 'default') => {
    setMobileSearchMode(mode);
    setMobileSearchOpen(true);
  }, []);

  const closeMobileSearch = useCallback(() => {
    setMobileSearchOpen(false);
  }, []);

  const executeSearch = useCallback(
    (q: string) => {
      const clean = q.trim();
      setSearchQuery(clean);
      if (clean) {
        addSearchHistory(clean);
        setVisualSearchResult(null);
        setVisualSearchError(null);
        setMobileSearchOpen(false);
        navigate(`/search?q=${encodeURIComponent(clean)}`);
      }
    },
    [addSearchHistory, navigate]
  );

  const setVisualSearchImage = useCallback((dataUrl: string | null) => {
    setVisualSearchImageState(dataUrl);
    if (!dataUrl) {
      setVisualSearchResult(null);
      setVisualSearchError(null);
    }
  }, []);

  const clearVisualSearch = useCallback(() => {
    setVisualSearchImageState(null);
    setVisualSearchResult(null);
    setVisualSearchError(null);
    setIsVisualSearching(false);
  }, []);

  const executeVisualSearch = useCallback(
    async (imageDataUrl: string, textQuery = '') => {
      const cleanQuery = textQuery.trim();
      setSearchQuery(cleanQuery);
      setVisualSearchImageState(imageDataUrl);
      setVisualSearchResult(null);
      setVisualSearchError(null);
      setIsVisualSearching(true);

      const searchPath = cleanQuery
        ? `/search?q=${encodeURIComponent(cleanQuery)}&visual=1`
        : '/search?visual=1';
      navigate(searchPath);

      try {
        const candidates = catalog.products
          .filter((p) => !hiddenStoreIds.includes(p.storeId))
          .slice(0, 60)
          .map((p) => ({
            id: p.id,
            name: p.name,
            storeName: p.storeName,
            categoryId: p.categoryId,
            description: p.description,
          }));

        const res = await fetch('/api/marketplace/visual-search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageDataUrl,
            query: cleanQuery,
            candidates,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            data?.error || 'No se pudo completar la búsqueda visual. Intenta de nuevo.'
          );
        }

        setVisualSearchResult({
          detectedLabel: String(data?.detectedLabel || 'Búsqueda visual'),
          keywords: Array.isArray(data?.keywords) ? data.keywords : [],
          matchedProductIds: Array.isArray(data?.matchedProductIds)
            ? data.matchedProductIds
            : [],
        });
      } catch (err: any) {
        const msg =
          err?.message || 'Ocurrió un error al analizar la imagen. Intenta de nuevo.';
        setVisualSearchError(msg);
        toast.error(msg);
      } finally {
        setIsVisualSearching(false);
      }
    },
    [catalog.products, hiddenStoreIds, navigate]
  );

  const openStoreCheckout = useCallback((storeSlug: string) => {
    setCheckoutStoreSlug(storeSlug);
  }, []);

  const closeStoreCheckout = useCallback(() => {
    setCheckoutStoreSlug(null);
  }, []);

  const value: MarketplaceContextValue = {
    route,
    navigate,
    navigateToStorefrontSlug,
    catalog,
    isLoadingCatalog,
    cartItems,
    cartTotalCount,
    addToCart,
    updateCartItemQty,
    removeCartItem,
    clearStoreCart,
    saveCartItemForLater,
    saveStoreCartForLater,
    savedProductIds,
    collections,
    isProductSaved,
    toggleSaveProduct,
    toggleProductInCollection,
    createCollection,
    deleteCollection,
    collectionModalProduct,
    openCreateCollectionModal,
    closeCreateCollectionModal,
    followedStoreIds,
    hiddenStoreIds,
    toggleFollowStore,
    hideStore,
    reportEntity,
    recentlyViewedIds,
    markProductViewed,
    orders,
    addManualOrder,
    addPlacedOrder,
    toggleArchiveOrder,
    profile,
    updateProfile,
    resetAccount,
    searchQuery,
    setSearchQuery,
    executeSearch,
    searchHistory,
    addSearchHistory,
    clearSearchHistory,
    mobileSearchOpen,
    mobileSearchMode,
    setMobileSearchMode,
    openMobileSearch,
    closeMobileSearch,
    visualSearchImage,
    setVisualSearchImage,
    visualSearchResult,
    isVisualSearching,
    visualSearchError,
    clearVisualSearch,
    executeVisualSearch,
    checkoutStoreSlug,
    openStoreCheckout,
    closeStoreCheckout,
  };

  return <MarketplaceContext.Provider value={value}>{children}</MarketplaceContext.Provider>;
};

export async function readAndResizeImageFile(file: File, maxDim = 1024): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecciona un archivo de imagen válido (PNG, JPG o WEBP).');
  }
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined') return rawDataUrl;

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const width = Math.max(1, Math.round((img.width || 1) * scale));
      const height = Math.max(1, Math.round((img.height || 1) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      try {
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export function useMarketplace(): MarketplaceContextValue {
  const ctx = useContext(MarketplaceContext);
  if (!ctx) {
    throw new Error('useMarketplace must be used inside MarketplaceProvider');
  }
  return ctx;
}
