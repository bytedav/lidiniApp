import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Minus,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Store,
  User,
  X,
} from 'lucide-react';
import {
  addToStorefrontCart,
  readStorefrontCart,
  subscribeStorefrontCart,
  updateStorefrontCartQuantity,
  type StorefrontCartItem,
} from '../../lib/storefrontCart';
import {
  fetchPublicStoreCatalog,
  fetchPublicStoreOverview,
  resolvePublicStoreByHost,
  type PublicCatalogCategory,
  type PublicCatalogProduct,
  type PublicStoreOverview,
} from '../../services/storefrontCustomerService';
import { StorefrontAccountView } from './StorefrontAccountView';
import { StorefrontCheckoutView } from './StorefrontCheckoutView';
import { formatStorefrontMoney } from './storefrontHelpers';

type StorefrontPageKind = 'catalog' | 'checkout' | 'account-orders' | 'account-profile';

interface StorefrontShellViewProps {
  explicitSlug?: string | null;
  basePathPrefix?: string; // '' when on *.lidini.com / custom domain, '/tienda/<slug>' when previewing
}

function resolvePageKindFromPath(pathname: string, basePrefix: string): StorefrontPageKind {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  const sub = basePrefix && clean.toLowerCase().startsWith(basePrefix.toLowerCase())
    ? clean.slice(basePrefix.length) || '/'
    : clean;
  const low = sub.toLowerCase();

  if (low === '/checkout' || low.startsWith('/checkout/')) return 'checkout';
  if (low === '/account/profile' || low === '/perfil' || low.startsWith('/perfil/')) {
    return 'account-profile';
  }
  if (
    low === '/account' ||
    low === '/account/orders' ||
    low === '/pedidos' ||
    low.startsWith('/account/') ||
    low.startsWith('/pedidos/')
  ) {
    return 'account-orders';
  }
  return 'catalog';
}

export const StorefrontShellView: React.FC<StorefrontShellViewProps> = ({
  explicitSlug,
  basePathPrefix = '',
}) => {
  const [resolvedSlug, setResolvedSlug] = useState<string | null>(
    explicitSlug ? explicitSlug.toLowerCase().trim() : null
  );
  const [store, setStore] = useState<PublicStoreOverview | null>(null);
  const [products, setProducts] = useState<PublicCatalogProduct[]>([]);
  const [categories, setCategories] = useState<PublicCatalogCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const normalizedPrefix = useMemo(() => {
    if (basePathPrefix) return basePathPrefix.replace(/\/+$/, '');
    return '';
  }, [basePathPrefix]);

  const [pageKind, setPageKind] = useState<StorefrontPageKind>(() =>
    typeof window !== 'undefined'
      ? resolvePageKindFromPath(window.location.pathname, normalizedPrefix)
      : 'catalog'
  );

  useEffect(() => {
    const onPopState = () => {
      setPageKind(resolvePageKindFromPath(window.location.pathname, normalizedPrefix));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [normalizedPrefix]);

  const navigateTo = useCallback(
    (nextKind: StorefrontPageKind) => {
      setPageKind(nextKind);
      if (typeof window === 'undefined') return;
      const suffix =
        nextKind === 'checkout'
          ? '/checkout'
          : nextKind === 'account-orders'
            ? '/account/orders'
            : nextKind === 'account-profile'
              ? '/account/profile'
              : '';
      const target = `${normalizedPrefix}${suffix}` || '/';
      if (window.location.pathname !== target) {
        window.history.pushState(null, '', target);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [normalizedPrefix]
  );

  // Resolve store slug by host if needed, then fetch overview & catalog
  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError(null);
      let targetSlug = explicitSlug ? explicitSlug.toLowerCase().trim() : '';
      if (!targetSlug) {
        const hostRes = await resolvePublicStoreByHost();
        if (!active) return;
        if (!hostRes.success || !hostRes.store?.username) {
          setError(hostRes.error || 'No se encontró la tienda solicitada.');
          setLoading(false);
          return;
        }
        targetSlug = hostRes.store.username;
      }
      setResolvedSlug(targetSlug);

      const [overviewRes, catalogRes] = await Promise.all([
        fetchPublicStoreOverview(targetSlug),
        fetchPublicStoreCatalog(targetSlug),
      ]);
      if (!active) return;
      if (!overviewRes.success || !overviewRes.store) {
        setError(overviewRes.error || 'No se pudo cargar esta tienda.');
        setLoading(false);
        return;
      }
      setStore(overviewRes.store);
      if (catalogRes.success) {
        setProducts(catalogRes.products);
        setCategories(catalogRes.categories);
      }
      document.title = overviewRes.store.businessName;
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [explicitSlug]);

  // Catalog filters & Cart Drawer
  const [cartItems, setCartItems] = useState<StorefrontCartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todas');
  const [variantModalProduct, setVariantModalProduct] = useState<PublicCatalogProduct | null>(null);
  const [selectedVariantOptions, setSelectedVariantOptions] = useState<Record<string, string[]>>({});
  const [variantModalQty, setVariantModalQty] = useState(1);

  useEffect(() => {
    if (!resolvedSlug) return;
    setCartItems(readStorefrontCart(resolvedSlug));
    return subscribeStorefrontCart(resolvedSlug, setCartItems);
  }, [resolvedSlug]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'Todas' && p.categoryName !== selectedCategory) return false;
      if (q) {
        const hay = `${p.name} ${p.description || ''} ${p.categoryName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, searchQuery, selectedCategory]);

  const totalCartUnits = useMemo(
    () => cartItems.reduce((sum, it) => sum + it.quantity, 0),
    [cartItems]
  );
  const cartSubtotal = useMemo(
    () => cartItems.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0),
    [cartItems]
  );

  const handleProductPrimaryAction = (product: PublicCatalogProduct) => {
    if (!resolvedSlug) return;
    if (product.variants && product.variants.length > 0) {
      const defaults: Record<string, string[]> = {};
      for (const v of product.variants) {
        if (v.isRequired && v.options[0]) {
          defaults[v.id] = [v.options[0].id];
        } else {
          defaults[v.id] = [];
        }
      }
      setSelectedVariantOptions(defaults);
      setVariantModalQty(1);
      setVariantModalProduct(product);
      return;
    }

    addToStorefrontCart(resolvedSlug, {
      productId: product.id,
      name: product.name,
      unitPrice: product.price,
      quantity: 1,
      imageUrl: product.images?.[0] || null,
      variantOptionIds: [],
      variantLabel: '',
    });
    setCartOpen(true);
  };

  const handleConfirmVariantProduct = () => {
    if (!resolvedSlug || !variantModalProduct) return;
    const optionIds: string[] = [];
    const labels: string[] = [];
    let delta = 0;

    for (const v of variantModalProduct.variants) {
      const chosenIds = selectedVariantOptions[v.id] || [];
      for (const oid of chosenIds) {
        const opt = v.options.find((o) => o.id === oid);
        if (opt) {
          optionIds.push(opt.id);
          labels.push(opt.name);
          delta += opt.priceDelta;
        }
      }
    }

    addToStorefrontCart(resolvedSlug, {
      productId: variantModalProduct.id,
      name: variantModalProduct.name,
      unitPrice: Math.max(0, variantModalProduct.price + delta),
      quantity: variantModalQty,
      imageUrl: variantModalProduct.images?.[0] || null,
      variantOptionIds: optionIds,
      variantLabel: labels.join(' / '),
    });
    setVariantModalProduct(null);
    setCartOpen(true);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="w-7 h-7 rounded-full border-2 border-slate-200 border-t-[#005bd3] animate-spin" />
      </div>
    );
  }

  if (error || !store || !resolvedSlug) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center px-5 text-center">
        <span className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
          <Store className="w-7 h-7" />
        </span>
        <h1 className="text-lg font-bold text-slate-900">Tienda no disponible</h1>
        <p className="text-sm text-slate-500 mt-1 max-w-sm">
          {error || 'Verifica la dirección de la tienda e intenta nuevamente.'}
        </p>
      </div>
    );
  }

  if (pageKind === 'checkout') {
    return (
      <StorefrontCheckoutView
        store={store}
        onGoToShop={() => navigateTo('catalog')}
        onGoToAccount={(tab) => navigateTo(tab === 'profile' ? 'account-profile' : 'account-orders')}
      />
    );
  }

  if (pageKind === 'account-orders' || pageKind === 'account-profile') {
    return (
      <StorefrontAccountView
        store={store}
        products={products}
        initialTab={pageKind === 'account-profile' ? 'profile' : 'orders'}
        onTabRouteChange={(tab) =>
          navigateTo(tab === 'profile' ? 'account-profile' : 'account-orders')
        }
        onGoToShop={() => navigateTo('catalog')}
        onGoToCheckout={() => navigateTo('checkout')}
      />
    );
  }

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Storefront Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {store.logoUrl && (
              <img
                src={store.logoUrl}
                alt={store.businessName}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-xl object-cover border border-slate-200 shrink-0"
              />
            )}
            <span className="text-[19px] font-bold tracking-tight text-slate-900 truncate">
              {store.businessName}
            </span>
          </div>

          <div className="hidden md:flex items-center flex-1 max-w-md mx-4">
            <div className="relative w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar productos..."
                className="w-full h-10 pl-10 pr-4 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#005bd3]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigateTo('account-orders')}
              aria-label="Mi cuenta y pedidos"
              className="h-10 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center gap-2 text-sm font-medium text-slate-700 transition-colors"
            >
              <User className="w-4 h-4 text-slate-600" />
              <span className="hidden sm:inline">Mi cuenta</span>
            </button>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label="Abrir carrito"
              className="relative h-10 px-3.5 rounded-xl bg-[#005bd3] hover:bg-[#004ab0] text-white flex items-center gap-2 text-sm font-semibold transition-colors"
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="tabular-nums">{totalCartUnits}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Catalog Main */}
      <main className="flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-8 py-6 sm:py-8">
        {/* Mobile search */}
        <div className="md:hidden mb-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar productos..."
              className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-[#005bd3]"
            />
          </div>
        </div>

        {/* Category Filter Tabs */}
        {categories.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-4 mb-2">
            {['Todas', ...categories.filter((c) => c.isVisible !== false).map((c) => c.name)].map(
              (cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`shrink-0 px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${
                    selectedCategory === cat
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {cat}
                </button>
              )
            )}
          </div>
        )}

        {/* Product Grid */}
        {filteredProducts.length === 0 ? (
          <div className="py-16 text-center rounded-2xl border border-slate-200 bg-slate-50/50">
            <Package className="w-10 h-10 text-slate-400 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-700">
              No se encontraron productos disponibles.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
            {filteredProducts.map((product) => {
              const outOfStock =
                product.productType === 'Sin stock:' ||
                (product.manageStock && typeof product.stockQuantity === 'number' && product.stockQuantity <= 0);
              return (
                <div
                  key={product.id}
                  className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden flex flex-col justify-between shadow-2xs hover:shadow-md transition-shadow"
                >
                  <div>
                    <div className="aspect-square bg-slate-50 flex items-center justify-center p-3 overflow-hidden">
                      {product.images?.[0] ? (
                        <img
                          src={product.images[0]}
                          alt={product.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <Package className="w-10 h-10 text-slate-300" />
                      )}
                    </div>
                    <div className="p-3.5 space-y-1">
                      <p className="text-xs text-slate-500 truncate">{product.categoryName}</p>
                      <h3 className="text-sm font-semibold text-slate-900 line-clamp-2 leading-snug">
                        {product.name}
                      </h3>
                    </div>
                  </div>

                  <div className="px-3.5 pb-3.5 pt-1 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[15px] font-bold text-slate-900 tabular-nums">
                        {formatStorefrontMoney(product.price, store.currency, store.hideDecimals)}
                      </p>
                      {product.previousPrice != null && product.previousPrice > product.price && (
                        <p className="text-xs text-slate-400 line-through tabular-nums">
                          {formatStorefrontMoney(product.previousPrice, store.currency, store.hideDecimals)}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={() => handleProductPrimaryAction(product)}
                      className="h-9 px-3.5 rounded-xl bg-[#005bd3] hover:bg-[#004ab0] disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold transition-colors shrink-0"
                    >
                      {outOfStock ? 'Agotado' : product.variants.length > 0 ? 'Elegir' : 'Agregar'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Variant Picker Modal */}
      {variantModalProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setVariantModalProduct(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{variantModalProduct.name}</h2>
                <p className="text-sm font-semibold text-[#005bd3] tabular-nums">
                  {formatStorefrontMoney(variantModalProduct.price, store.currency, store.hideDecimals)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVariantModalProduct(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {variantModalProduct.variants.map((v) => {
              const selected = selectedVariantOptions[v.id] || [];
              const multi = v.selectionType === 'ilimitadas' || v.selectionType === 'definir';
              return (
                <div key={v.id} className="space-y-2">
                  <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                    {v.title}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {v.options.map((opt) => {
                      const active = selected.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setSelectedVariantOptions((prev) => {
                              const cur = prev[v.id] || [];
                              if (!multi) return { ...prev, [v.id]: [opt.id] };
                              return {
                                ...prev,
                                [v.id]: active ? cur.filter((id) => id !== opt.id) : [...cur, opt.id],
                              };
                            });
                          }}
                          className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                            active
                              ? 'border-[#005bd3] bg-[#f0f7ff] text-[#005bd3]'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {opt.name}
                          {opt.priceDelta !== 0
                            ? ` (+${formatStorefrontMoney(opt.priceDelta, store.currency, store.hideDecimals)})`
                            : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <div className="flex items-center justify-between pt-2">
              <div className="flex items-center gap-2 border border-slate-200 rounded-xl px-2 py-1">
                <button
                  type="button"
                  onClick={() => setVariantModalQty((q) => Math.max(1, q - 1))}
                  className="w-8 h-8 flex items-center justify-center text-slate-600"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-6 text-center text-sm font-semibold tabular-nums">
                  {variantModalQty}
                </span>
                <button
                  type="button"
                  onClick={() => setVariantModalQty((q) => q + 1)}
                  className="w-8 h-8 flex items-center justify-center text-slate-600"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleConfirmVariantProduct}
                className="px-5 h-11 rounded-xl bg-[#005bd3] hover:bg-[#004ab0] text-white text-sm font-semibold"
              >
                Agregar al carrito
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-over Cart Drawer */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/45"
          onClick={() => setCartOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white h-full flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Tu carrito ({totalCartUnits})
              </h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {cartItems.length === 0 ? (
                <div className="py-16 text-center text-sm text-slate-500">
                  Aún no tienes productos en tu carrito.
                </div>
              ) : (
                cartItems.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-14 h-14 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0 overflow-hidden">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain p-1"
                          />
                        ) : (
                          <Package className="w-5 h-5 text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{item.name}</p>
                        {item.variantLabel && (
                          <p className="text-xs text-slate-500 truncate">{item.variantLabel}</p>
                        )}
                        <div className="mt-1.5 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              updateStorefrontCartQuantity(resolvedSlug, item.key, item.quantity - 1)
                            }
                            className="w-6 h-6 rounded border border-slate-200 flex items-center justify-center text-xs"
                          >
                            -
                          </button>
                          <span className="text-xs font-semibold tabular-nums">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() =>
                              updateStorefrontCartQuantity(resolvedSlug, item.key, item.quantity + 1)
                            }
                            className="w-6 h-6 rounded border border-slate-200 flex items-center justify-center text-xs"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>

                    <span className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                      {formatStorefrontMoney(
                        item.unitPrice * item.quantity,
                        store.currency,
                        store.hideDecimals
                      )}
                    </span>
                  </div>
                ))
              )}
            </div>

            {cartItems.length > 0 && (
              <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between text-sm font-bold text-slate-900">
                  <span>Subtotal</span>
                  <span className="tabular-nums">
                    {formatStorefrontMoney(cartSubtotal, store.currency, store.hideDecimals)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCartOpen(false);
                    navigateTo('checkout');
                  }}
                  className="w-full h-12 rounded-xl bg-[#005bd3] hover:bg-[#004ab0] text-white text-sm font-semibold transition-colors"
                >
                  Finalizar compra
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
