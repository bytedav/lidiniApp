import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  AtSign,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Flag,
  Globe,
  Mail,
  Menu,
  MessageCircle,
  Search,
  Share2,
  SlidersHorizontal,
  Star,
  Store as StoreIcon,
  ThumbsUp,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useMarketplace } from '../../context/MarketplaceContext';
import { isSafeHttpUrl } from '../../services/marketplaceData';
import type { MarketplaceProduct, MarketplaceStoreSummary } from '../../types/marketplace';
import { MarketplaceImage, MarketplaceProductCard } from './MarketplaceCards';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

type SortOption = 'bestsellers' | 'newest' | 'price_asc' | 'price_desc';

const SORT_LABELS: Record<SortOption, string> = {
  bestsellers: 'Más vendido',
  newest: 'Más nuevo',
  price_asc: 'Precio: Bajo a Alto',
  price_desc: 'Precio: Alto a Bajo',
};

function computeStoreBgTint(hexColor: string): string {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hexColor || '') ? hexColor : '#334155';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  // Subtle muted merchant backdrop matching screenshots (soft darkened atmospheric wash)
  const mr = Math.round(r * 0.48 + 38);
  const mg = Math.round(g * 0.48 + 40);
  const mb = Math.round(b * 0.48 + 44);
  return `rgb(${mr}, ${mg}, ${mb})`;
}

function resolveStoreWebUrl(store: MarketplaceStoreSummary): string | null {
  const rawWebsite = (store.websiteUrl || store.liveStore?.websiteUrl || '').trim();
  if (rawWebsite) {
    const candidate = /^https?:\/\//i.test(rawWebsite)
      ? rawWebsite
      : !/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(rawWebsite)
      ? `https://${rawWebsite.replace(/^\/+/, '')}`
      : '';
    if (candidate) {
      try {
        const parsed = new URL(candidate);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          return parsed.toString();
        }
      } catch {
        // Fallback to store subdomain below
      }
    }
  }
  const slug = (store.liveStore?.username || store.slug || '').trim().toLowerCase();
  return slug ? `https://${encodeURIComponent(slug)}.lidini.com` : null;
}

export const MarketplaceStoreView: React.FC = () => {
  const {
    route,
    catalog,
    isLoadingCatalog,
    navigate,
    navigateToStorefrontSlug,
    followedStoreIds,
    toggleFollowStore,
    reportEntity,
  } = useMarketplace();

  const store: MarketplaceStoreSummary | undefined = useMemo(() => {
    const slug = (route.storeSlug || '').toLowerCase();
    if (!slug) return catalog.stores[0];
    return catalog.stores.find((s) => s.slug.toLowerCase() === slug);
  }, [catalog.stores, route.storeSlug]);

  const [storeQuery, setStoreQuery] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [reviewsOpen, setReviewsOpen] = useState(false);
  const [reviewQuery, setReviewQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('bestsellers');
  const [onlyOnSale, setOnlyOnSale] = useState(false);
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [helpfulVotes, setHelpfulVotes] = useState<Record<string, boolean>>({});
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [mobileSortSheetOpen, setMobileSortSheetOpen] = useState(false);

  const activeCollectionSlug =
    route.section === 'store_collection' ? route.collectionSlug || 'all' : null;

  const storeProducts = useMemo(() => {
    if (!store) return [];
    return catalog.products.filter((p) => p.storeSlug === store.slug);
  }, [catalog.products, store]);

  const filteredProducts = useMemo(() => {
    let list = [...storeProducts];
    if (activeCollectionSlug && activeCollectionSlug !== 'all') {
      const matched = list.filter((p) => p.collectionSlugs.includes(activeCollectionSlug));
      if (matched.length > 0) list = matched;
    }
    const q = storeQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)
      );
    }
    if (onlyOnSale) {
      list = list.filter((p) => typeof p.discountPercent === 'number' && p.discountPercent > 0);
    }
    if (onlyInStock) {
      list = list.filter((p) => p.inStock);
    }
    if (sortBy === 'price_asc') {
      list.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price_desc') {
      list.sort((a, b) => b.price - a.price);
    } else if (sortBy === 'newest') {
      list.sort((a, b) => Number(Boolean(b.isNewDrop)) - Number(Boolean(a.isNewDrop)));
    } else {
      list.sort((a, b) => Number(Boolean(b.isBestseller)) - Number(Boolean(a.isBestseller)));
    }
    return list;
  }, [storeProducts, activeCollectionSlug, storeQuery, onlyOnSale, onlyInStock, sortBy]);

  const filteredReviews = useMemo(() => {
    const base = store?.reviews || [];
    const t = reviewQuery.trim().toLowerCase();
    if (!t) return base;
    return base.filter(
      (r) =>
        r.comment.toLowerCase().includes(t) ||
        r.author.toLowerCase().includes(t) ||
        r.productName.toLowerCase().includes(t)
    );
  }, [store?.reviews, reviewQuery]);

  if (!store) {
    if (isLoadingCatalog) {
      return (
        <div className="max-w-[960px] mx-auto px-4 py-20 text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-full border-2 border-[#1e5144]/25 border-t-[#1e5144] animate-spin" />
          <p className="text-[14px] text-neutral-500">Cargando tienda...</p>
        </div>
      );
    }
    return (
      <div className="max-w-[960px] mx-auto px-4 py-20 text-center">
        <h1 className="text-[22px] font-bold text-neutral-950">Tienda no encontrada</h1>
        <button
          type="button"
          onClick={() => navigate('/marketplace')}
          className="mt-4 px-5 py-2.5 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[14px] font-semibold"
        >
          Volver al Marketplace
        </button>
      </div>
    );
  }

  const isFollowing = followedStoreIds.includes(store.id);
  const bgColor = computeStoreBgTint(store.themeColor);
  const activeCollection = store.collections.find((c) => c.slug === activeCollectionSlug);
  const heroReview = store.reviews[0];
  const storeWebUrl = resolveStoreWebUrl(store);

  const handleShareStore = async () => {
    const shareUrl = `${window.location.origin}/m/${encodeURIComponent(store.slug)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('Enlace de tienda copiado');
    } catch {
      toast('Enlace listo para compartir');
    }
  };

  const handleCopyValue = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      toast.success(`${label} copiado`);
    } catch {
      toast(val);
    }
  };

  return (
    <div
      className="min-h-screen -mx-0 md:-ml-20 md:-mr-6 md:pl-20 md:pr-6 pb-20 text-white transition-colors"
      style={{ backgroundColor: bgColor }}
    >
      <div className="max-w-[1160px] mx-auto px-4 sm:px-6 pt-5 space-y-6">
        {/* Top Merchant Pill Bar */}
        <div className="flex items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2 flex-1 max-w-[460px] min-w-0">
            <button
              type="button"
              onClick={() => navigate('/marketplace')}
              aria-label="Volver"
              className="md:hidden w-9 h-9 rounded-full bg-black/25 hover:bg-black/35 backdrop-blur-md text-white flex items-center justify-center shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={`Abrir información y menú de ${store.name}`}
              className="flex items-center gap-2 px-2.5 sm:px-3 py-2 rounded-full bg-black/25 hover:bg-black/35 backdrop-blur-md text-white transition-colors shrink-0"
            >
              <div className="w-6 h-6 rounded-full overflow-hidden bg-white text-neutral-950 flex items-center justify-center text-[10px] font-extrabold">
                {store.logoUrl ? (
                  <MarketplaceImage src={store.logoUrl} alt={store.name} />
                ) : (
                  store.name.slice(0, 2).toUpperCase()
                )}
              </div>
              <Menu className="w-4 h-4" />
            </button>

            <div className="flex-1 flex items-center gap-2 px-4 py-2 rounded-full bg-white/15 backdrop-blur-md border border-white/15 focus-within:bg-white/22 transition-colors">
              <Search className="w-4 h-4 text-white/75 shrink-0" />
              <input
                type="text"
                value={storeQuery}
                onChange={(e) => setStoreQuery(e.target.value)}
                placeholder={`Buscar en ${store.name}...`}
                className="w-full bg-transparent text-[13px] text-white placeholder:text-white/70 outline-none"
              />
              {storeQuery && (
                <button
                  type="button"
                  onClick={() => setStoreQuery('')}
                  aria-label="Limpiar búsqueda"
                  className="text-white/70 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {store.liveStore && storeWebUrl && (
              <button
                type="button"
                onClick={() => {
                  window.location.assign(storeWebUrl);
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur text-[13px] font-semibold text-white transition-colors"
              >
                <StoreIcon className="w-3.5 h-3.5" />
                <span>Tienda web</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => toggleFollowStore(store)}
              className={`px-5 py-2 rounded-full text-[13px] font-bold transition-all ${
                isFollowing
                  ? 'bg-white text-neutral-950 shadow-sm'
                  : 'bg-white/20 hover:bg-white/30 text-white backdrop-blur'
              }`}
            >
              {isFollowing ? 'Siguiendo' : 'Seguir'}
            </button>
          </div>
        </div>

        {/* Store Header Identity */}
        {!activeCollectionSlug ? (
          <div className="pt-2 pb-1 text-center space-y-2">
            <h1 className="text-[36px] sm:text-[44px] font-black tracking-tight leading-none">
              {store.name}
            </h1>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-white/90 hover:text-white"
            >
              <span>{store.rating.toFixed(1)}</span>
              <Star className="w-3.5 h-3.5 fill-white text-white" />
              <span>({store.reviewCountLabel})</span>
            </button>
            {store.discountBanner && (
              <div>
                <span className="inline-block px-3.5 py-1 rounded-full bg-white/15 text-[12px] font-semibold text-white">
                  {store.discountBanner}
                </span>
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate(`/m/${encodeURIComponent(store.slug)}`)}
                className="px-3.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-[13px] font-semibold text-white transition-colors"
              >
                ← {store.name}
              </button>
              <h1 className="text-[26px] font-extrabold tracking-tight">
                {activeCollection?.name || 'Colección'}
              </h1>
            </div>
            <span className="text-[13px] text-white/75 font-medium">
              {filteredProducts.length} artículos
            </span>
          </div>
        )}

        {/* Horizontal Circular Collections Pills */}
        <div className="flex items-start justify-start sm:justify-center gap-5 overflow-x-auto pb-2 no-scrollbar">
          {store.collections.map((col) => {
            const isSelected = activeCollectionSlug === col.slug;
            return (
              <button
                key={col.id}
                type="button"
                onClick={() =>
                  navigate(
                    `/m/${encodeURIComponent(store.slug)}/collections/${encodeURIComponent(col.slug)}`
                  )
                }
                className="flex flex-col items-center gap-2 shrink-0 group w-[78px]"
              >
                <div
                  className={`w-16 h-16 rounded-full overflow-hidden bg-white/90 p-0.5 transition-transform group-hover:scale-105 ${
                    isSelected ? 'ring-2 ring-white ring-offset-2 ring-offset-black/20' : ''
                  }`}
                >
                  <div className="w-full h-full rounded-full overflow-hidden">
                    <MarketplaceImage src={col.imageUrl} alt={col.name} />
                  </div>
                </div>
                <span className="text-[12px] font-semibold text-white/95 text-center leading-tight line-clamp-2">
                  {col.name}
                </span>
              </button>
            );
          })}
        </div>

        {/* If on store root and not searching, show "Para ti" Spotlight + Collections Preview */}
        {!activeCollectionSlug && !storeQuery.trim() ? (
          <div className="space-y-8">
            <section className="relative rounded-[28px] bg-black/18 backdrop-blur-md p-5 sm:p-6 border border-white/10 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-[18px] font-bold text-white">Para ti</h2>
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/m/${encodeURIComponent(store.slug)}/collections/all`)
                  }
                  className="text-[13px] font-semibold text-white/85 hover:text-white inline-flex items-center gap-1"
                >
                  <span>Ver todo</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <div className="relative">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                  {storeProducts.slice(0, 6).map((prod: MarketplaceProduct) => (
                    <MarketplaceProductCard
                      key={prod.id}
                      product={prod}
                      hideStoreName
                      onDarkSurface
                      badgeTone="black"
                    />
                  ))}
                </div>
                {storeProducts.length > 0 && (
                  <button
                    type="button"
                    aria-label="Ver más en Para ti"
                    onClick={() =>
                      navigate(`/m/${encodeURIComponent(store.slug)}/collections/all`)
                    }
                    className="hidden lg:flex absolute -right-3 top-[38%] -translate-y-1/2 w-9 h-9 rounded-full bg-neutral-950/90 hover:bg-neutral-950 text-white shadow-lg items-center justify-center transition-transform hover:scale-105"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </section>

            {/* All Store Catalog with quick filter bar */}
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <h2 className="text-[18px] font-bold text-white">Catálogo completo</h2>
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                  <button
                    type="button"
                    aria-label="Abrir filtros"
                    onClick={() => setFilterOpen(true)}
                    className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0"
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileSortSheetOpen(true)}
                    className="sm:hidden px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 text-[13px] font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
                  >
                    <span>Ordenar por</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlyOnSale((v) => !v)}
                    className={`px-3.5 py-2 rounded-full text-[13px] font-semibold transition-colors shrink-0 ${
                      onlyOnSale
                        ? 'bg-white text-neutral-950'
                        : 'bg-white/15 hover:bg-white/25 text-white'
                    }`}
                  >
                    En oferta
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlyInStock((v) => !v)}
                    className={`px-3.5 py-2 rounded-full text-[13px] font-semibold transition-colors shrink-0 ${
                      onlyInStock
                        ? 'bg-white text-neutral-950'
                        : 'bg-white/15 hover:bg-white/25 text-white'
                    }`}
                  >
                    En existencias
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                {filteredProducts.map((prod) => (
                  <MarketplaceProductCard
                    key={prod.id}
                    product={prod}
                    hideStoreName
                    onDarkSurface
                    badgeTone="black"
                  />
                ))}
              </div>
            </section>
          </div>
        ) : (
          /* Filtered Collection / Search Grid */
          <section className="space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 relative">
                <button
                  type="button"
                  onClick={() => setFilterOpen(true)}
                  aria-label="Abrir filtros"
                  className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white shrink-0"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setMobileSortSheetOpen(true)}
                  className="sm:hidden px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-[13px] font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
                >
                  <span>Ordenar por</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>

                <div className="hidden sm:block relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setSortMenuOpen((v) => !v)}
                    className="px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-[13px] font-semibold text-white inline-flex items-center gap-1.5"
                  >
                    <span>Ordenar por: {SORT_LABELS[sortBy]}</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  {sortMenuOpen && (
                    <div className="absolute left-0 top-11 z-30 w-52 rounded-2xl bg-white text-neutral-950 shadow-xl p-1.5">
                      {(Object.keys(SORT_LABELS) as SortOption[]).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            setSortBy(opt);
                            setSortMenuOpen(false);
                          }}
                          className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-semibold hover:bg-neutral-100"
                        >
                          <span>{SORT_LABELS[opt]}</span>
                          {sortBy === opt && <Check className="w-4 h-4 text-[#1e5144]" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setOnlyOnSale((v) => !v)}
                  className={`px-4 py-2 rounded-full text-[13px] font-semibold transition-colors shrink-0 ${
                    onlyOnSale
                      ? 'bg-white text-neutral-950'
                      : 'bg-white/15 hover:bg-white/25 text-white'
                  }`}
                >
                  En oferta
                </button>
                <button
                  type="button"
                  onClick={() => setOnlyInStock((v) => !v)}
                  className={`px-4 py-2 rounded-full text-[13px] font-semibold transition-colors shrink-0 ${
                    onlyInStock
                      ? 'bg-white text-neutral-950'
                      : 'bg-white/15 hover:bg-white/25 text-white'
                  }`}
                >
                  En existencias
                </button>
              </div>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="rounded-3xl bg-black/20 p-12 text-center space-y-3">
                <p className="text-[16px] font-bold">
                  No encontramos artículos con estos filtros
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setStoreQuery('');
                    setOnlyOnSale(false);
                    setOnlyInStock(false);
                    setSortBy('bestsellers');
                  }}
                  className="px-5 py-2 rounded-full bg-white text-neutral-950 text-[13px] font-bold"
                >
                  Restablecer filtros
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                {filteredProducts.map((prod) => (
                  <MarketplaceProductCard
                    key={prod.id}
                    product={prod}
                    hideStoreName
                    onDarkSurface
                    badgeTone="black"
                  />
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Left Slide-Over Store Menu, Reviews & Contact Drawer (Tinted Glass) */}
      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent
          side="left"
          showCloseButton={false}
          style={{ backgroundColor: bgColor }}
          className="w-full sm:max-w-[390px] text-white p-5 overflow-y-auto border-r-0"
        >
          <SheetTitle className="sr-only">Menú de {store.name}</SheetTitle>
          <div className="flex items-center justify-between mb-5">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Cerrar menú"
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur flex items-center justify-center text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleShareStore}
              aria-label="Compartir tienda"
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur flex items-center justify-center text-white transition-colors"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-4">
            {/* Store Identity Header */}
            <div className="flex items-center gap-3 px-1 pb-1">
              <div className="w-11 h-11 rounded-full overflow-hidden bg-white text-neutral-950 text-[13px] font-extrabold flex items-center justify-center shrink-0">
                {store.logoUrl ? (
                  <MarketplaceImage src={store.logoUrl} alt={store.name} />
                ) : (
                  store.name.slice(0, 2).toUpperCase()
                )}
              </div>
              <div className="min-w-0">
                <h2 className="text-[18px] font-extrabold text-white truncate">
                  {store.name}
                </h2>
                <p className="text-[12px] text-white/80 font-medium inline-flex items-center gap-1 tabular-nums">
                  <span>{store.rating.toFixed(1)}</span>
                  <Star className="w-3 h-3 fill-white text-white" />
                  <span>({store.reviewCountLabel})</span>
                </p>
              </div>
            </div>

            {/* Store Collections Nav */}
            <div className="rounded-3xl bg-white/12 backdrop-blur-md border border-white/10 p-2.5 space-y-1">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  navigate(`/m/${encodeURIComponent(store.slug)}`);
                }}
                className="w-full text-left px-3 py-2.5 rounded-2xl text-[14px] font-bold text-white hover:bg-white/12 transition-colors"
              >
                Inicio de {store.name}
              </button>
              {store.collections.map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    navigate(
                      `/m/${encodeURIComponent(store.slug)}/collections/${encodeURIComponent(col.slug)}`
                    );
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-2xl text-[13.5px] font-semibold text-white/90 hover:bg-white/12 transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="w-7 h-7 rounded-full overflow-hidden bg-white/20 shrink-0">
                      <MarketplaceImage src={col.imageUrl} alt={col.name} />
                    </span>
                    <span className="truncate">{col.name}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-white/60 shrink-0" />
                </button>
              ))}
            </div>

            {/* Reseñas Card */}
            <div className="rounded-3xl bg-white/12 backdrop-blur-md border border-white/10 p-4 space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-[16px] font-bold text-white">Reseñas</h3>
                  <div className="flex items-center gap-1.5 mt-0.5 text-[12px] text-white/85 tabular-nums">
                    <span className="font-bold text-white">{store.rating.toFixed(1)}</span>
                    <div className="flex items-center gap-0.5">
                      {[0, 1, 2, 3, 4].map((idx) => (
                        <Star key={idx} className="w-3 h-3 fill-white text-white" />
                      ))}
                    </div>
                    <span>{store.reviewCountLabel} calificaciones</span>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Ver todas las reseñas"
                  onClick={() => {
                    setDrawerOpen(false);
                    setReviewsOpen(true);
                  }}
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white shrink-0"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {store.showcaseImages.length > 0 && (
                <div className="grid grid-cols-4 gap-2">
                  {store.showcaseImages.slice(0, 4).map((img, i) => (
                    <div
                      key={i}
                      className="aspect-square rounded-xl overflow-hidden bg-white/10"
                    >
                      <MarketplaceImage src={img} alt={`Foto cliente ${i + 1}`} />
                    </div>
                  ))}
                </div>
              )}

              {heroReview && (
                <div className="rounded-2xl bg-black/22 border border-white/10 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-full bg-white text-neutral-950 text-[11px] font-bold flex items-center justify-center">
                        {heroReview.initial}
                      </span>
                      <div>
                        <p className="text-[13px] font-bold text-white">
                          {heroReview.author}
                        </p>
                        <p className="text-[11px] text-white/65">{heroReview.timeAgo}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5">
                      {[0, 1, 2, 3, 4].map((idx) => (
                        <Star
                          key={idx}
                          className="w-3 h-3 fill-white text-white"
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-[13px] text-white/90 leading-relaxed">
                    {heroReview.comment}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setHelpfulVotes((prev) => ({
                        ...prev,
                        [heroReview.id]: !prev[heroReview.id],
                      }))
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-semibold transition-colors ${
                      helpfulVotes[heroReview.id]
                        ? 'bg-[#1e5144] text-white'
                        : 'bg-white/15 text-white/90 hover:bg-white/25'
                    }`}
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                    <span>
                      Útil (
                      {heroReview.helpfulCount + (helpfulVotes[heroReview.id] ? 1 : 0)})
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Contactar Card */}
            <div className="rounded-3xl bg-white/12 backdrop-blur-md border border-white/10 p-4 space-y-3">
              <h3 className="text-[16px] font-bold text-white">Contactar</h3>

              {store.websiteUrl && isSafeHttpUrl(store.websiteUrl) && (
                <div className="flex items-center justify-between gap-2 py-1">
                  <a
                    href={store.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2.5 text-[13px] font-medium text-white/90 hover:underline truncate"
                  >
                    <Globe className="w-4 h-4 text-white/70 shrink-0" />
                    <span className="truncate">{store.websiteUrl}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleCopyValue(store.websiteUrl || '', 'Sitio web')}
                    className="p-1.5 rounded-full hover:bg-white/15 text-white/75"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {store.instagramUser && (
                <div className="flex items-center justify-between gap-2 py-1">
                  <div className="flex items-center gap-2.5 text-[13px] font-medium text-white/90">
                    <AtSign className="w-4 h-4 text-white/70 shrink-0" />
                    <span>@{store.instagramUser.replace(/^@/, '')}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyValue(store.instagramUser || '', 'Instagram')
                    }
                    className="p-1.5 rounded-full hover:bg-white/15 text-white/75"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {store.whatsappNumber && (
                <div className="flex items-center justify-between gap-2 py-1">
                  <div className="flex items-center gap-2.5 text-[13px] font-medium text-white/90">
                    <MessageCircle className="w-4 h-4 text-white/70 shrink-0" />
                    <span>{store.whatsappNumber}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyValue(store.whatsappNumber || '', 'WhatsApp')
                    }
                    className="p-1.5 rounded-full hover:bg-white/15 text-white/75"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {store.email && (
                <div className="flex items-center justify-between gap-2 py-1">
                  <div className="flex items-center gap-2.5 text-[13px] font-medium text-white/90 truncate">
                    <Mail className="w-4 h-4 text-white/70 shrink-0" />
                    <span className="truncate">{store.email}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyValue(store.email || '', 'Correo')}
                    className="p-1.5 rounded-full hover:bg-white/15 text-white/75"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {store.liveStore && (
                <button
                  type="button"
                  onClick={() => navigateToStorefrontSlug(store.slug)}
                  className="w-full py-2.5 rounded-full bg-white text-neutral-950 hover:bg-white/90 text-[13px] font-bold transition-colors"
                >
                  Visitar tienda online
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  reportEntity(store.name);
                  setDrawerOpen(false);
                }}
                className="w-full py-2.5 rounded-full bg-white/12 hover:bg-white/20 flex items-center justify-center gap-2 text-[13px] font-semibold text-white/90 transition-colors"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Reportar tienda</span>
              </button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Filtros Dialog (Centered & scrollable within viewport) */}
      <Dialog open={filterOpen} onOpenChange={setFilterOpen}>
        <DialogContent className="w-full max-w-[calc(100%-1rem)] sm:max-w-[440px] rounded-[28px] p-0 gap-0 overflow-hidden border-0 bg-white text-neutral-950 [&>button]:hidden shadow-[0_24px_60px_rgba(0,0,0,0.22)]">
          <div className="flex flex-col max-h-[calc(100dvh-2rem)] overflow-hidden">
            <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-neutral-100 shrink-0">
              <DialogTitle className="text-[18px] font-bold">Filtros</DialogTitle>
              <button
                type="button"
                onClick={() => setFilterOpen(false)}
                className="w-8 h-8 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-5">
              <div className="space-y-2">
                <p className="text-[12px] font-bold text-neutral-500 uppercase tracking-wide">
                  Disponibilidad y ofertas
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setOnlyOnSale((v) => !v)}
                    className={`px-4 py-2 rounded-full text-[13px] font-semibold transition-colors ${
                      onlyOnSale
                        ? 'bg-[#1e5144] text-white'
                        : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-800'
                    }`}
                  >
                    En oferta
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlyInStock((v) => !v)}
                    className={`px-4 py-2 rounded-full text-[13px] font-semibold transition-colors ${
                      onlyInStock
                        ? 'bg-[#1e5144] text-white'
                        : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-800'
                    }`}
                  >
                    En existencias
                  </button>
                </div>
              </div>

              {store.collections.length > 0 && (
                <div className="border-t border-neutral-100 pt-4 space-y-2.5">
                  <p className="text-[12px] font-bold text-neutral-500 uppercase tracking-wide">
                    Colecciones
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {store.collections.map((col) => {
                      const active = activeCollectionSlug === col.slug;
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => {
                            navigate(
                              `/m/${encodeURIComponent(store.slug)}/collections/${encodeURIComponent(col.slug)}`
                            );
                            setFilterOpen(false);
                          }}
                          className={`px-3.5 py-2 rounded-full text-[13px] font-semibold transition-colors text-left ${
                            active
                              ? 'bg-[#1e5144] text-white'
                              : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-800'
                          }`}
                        >
                          {col.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="border-t border-neutral-100 pt-4 space-y-2.5">
                <p className="text-[12px] font-bold text-neutral-500 uppercase tracking-wide">
                  Ordenar por
                </p>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(SORT_LABELS) as SortOption[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setSortBy(opt)}
                      className={`px-3.5 py-2 rounded-full text-[13px] font-semibold transition-colors ${
                        sortBy === opt
                          ? 'bg-[#1e5144] text-white'
                          : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-800'
                      }`}
                    >
                      {SORT_LABELS[opt]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 px-6 py-4 border-t border-neutral-100 bg-white shrink-0">
              <button
                type="button"
                onClick={() => {
                  setOnlyOnSale(false);
                  setOnlyInStock(false);
                  setSortBy('bestsellers');
                }}
                className="py-3 rounded-full bg-neutral-100 hover:bg-neutral-200 text-[14px] font-bold text-neutral-900"
              >
                Restablecer
              </button>
              <button
                type="button"
                onClick={() => setFilterOpen(false)}
                className="py-3 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-[14px] font-bold text-white"
              >
                Listo
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Mobile "Ordenar por" Bottom Sheet */}
      <Sheet open={mobileSortSheetOpen} onOpenChange={setMobileSortSheetOpen}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="rounded-t-[28px] bg-white text-neutral-950 p-6 pb-8 border-0"
        >
          <div className="flex items-center justify-between mb-4">
            <SheetTitle className="text-[18px] font-bold">Ordenar por</SheetTitle>
            <button
              type="button"
              onClick={() => setMobileSortSheetOpen(false)}
              className="w-8 h-8 rounded-full bg-neutral-100 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="space-y-1">
            {(Object.keys(SORT_LABELS) as SortOption[]).map((opt) => {
              const selected = sortBy === opt;
              return (
                <button
                  key={`ms-${opt}`}
                  type="button"
                  onClick={() => setSortBy(opt)}
                  className="w-full flex items-center justify-between py-3 px-2 rounded-2xl hover:bg-neutral-50 text-left"
                >
                  <span className="text-[15px] font-semibold text-neutral-900">
                    {SORT_LABELS[opt]}
                  </span>
                  <span
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                      selected ? 'border-[#1e5144] bg-[#1e5144]' : 'border-neutral-300'
                    }`}
                  >
                    {selected && <span className="w-2 h-2 rounded-full bg-white" />}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-3 pt-5">
            <button
              type="button"
              onClick={() => setSortBy('bestsellers')}
              className="py-3 rounded-full bg-neutral-100 text-[14px] font-bold text-neutral-900"
            >
              Restablecer
            </button>
            <button
              type="button"
              onClick={() => setMobileSortSheetOpen(false)}
              className="py-3 rounded-full bg-[#1e5144] text-[14px] font-bold text-white"
            >
              Listo
            </button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Full Store Reviews Sheet */}
      <Sheet open={reviewsOpen} onOpenChange={setReviewsOpen}>
        <SheetContent
          side="right"
          showCloseButton={false}
          className="w-full sm:max-w-[460px] bg-white text-neutral-950 p-6 overflow-y-auto"
        >
          <div className="flex items-center justify-between mb-5">
            <SheetTitle className="text-[18px] font-bold">
              Reseñas de {store.name}
            </SheetTitle>
            <button
              type="button"
              onClick={() => setReviewsOpen(false)}
              className="w-9 h-9 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-5">
            <div className="rounded-3xl bg-[#F7F7F8] p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-3xl font-extrabold text-neutral-950 tabular-nums">
                  {store.rating.toFixed(1)}
                </p>
                <div className="flex items-center gap-0.5 mt-1">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <Star key={idx} className="w-3.5 h-3.5 fill-neutral-950 text-neutral-950" />
                  ))}
                </div>
                <p className="text-[12px] text-neutral-500 mt-1">
                  {store.reviewCountLabel} calificaciones
                </p>
              </div>
              <div className="flex-1 space-y-1">
                {[5, 4, 3, 2, 1].map((stars, idx) => {
                  const pct = [84, 11, 3, 1, 1][idx];
                  return (
                    <div key={stars} className="flex items-center gap-2 text-[11px] text-neutral-600">
                      <span className="w-3 font-semibold">{stars}</span>
                      <div className="flex-1 h-1.5 rounded-full bg-neutral-200 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#1e5144]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-neutral-100">
              <Search className="w-4 h-4 text-neutral-500 shrink-0" />
              <input
                type="text"
                value={reviewQuery}
                onChange={(e) => setReviewQuery(e.target.value)}
                placeholder="Buscar reseñas..."
                className="flex-1 bg-transparent text-[13px] text-neutral-950 outline-none"
              />
            </div>

            <div className="space-y-3">
              {filteredReviews.map((rev) => (
                <div
                  key={rev.id}
                  className="rounded-2xl border border-neutral-200/80 p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-full bg-[#1e5144] text-white text-[11px] font-bold flex items-center justify-center">
                        {rev.initial}
                      </span>
                      <div>
                        <p className="text-[13px] font-bold text-neutral-950">{rev.author}</p>
                        <p className="text-[11px] text-neutral-500">{rev.timeAgo}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5">
                      {[0, 1, 2, 3, 4].map((idx) => (
                        <Star
                          key={idx}
                          className={`w-3 h-3 ${
                            idx < rev.rating
                              ? 'fill-neutral-950 text-neutral-950'
                              : 'text-neutral-300'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-[13px] text-neutral-700 leading-relaxed">{rev.comment}</p>
                  <button
                    type="button"
                    onClick={() =>
                      setHelpfulVotes((prev) => ({ ...prev, [rev.id]: !prev[rev.id] }))
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-semibold transition-colors ${
                      helpfulVotes[rev.id]
                        ? 'bg-[#1e5144] text-white'
                        : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                    }`}
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                    <span>
                      Útil ({rev.helpfulCount + (helpfulVotes[rev.id] ? 1 : 0)})
                    </span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
};
