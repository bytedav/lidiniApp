import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpLeft,
  Camera,
  ChevronDown,
  Clock,
  Heart,
  Home,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Package,
  Search,
  ShoppingCart,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { readAndResizeImageFile, useMarketplace } from '../../context/MarketplaceContext';
import { formatMarketplaceMoney } from '../../services/marketplaceData';
import { CreateCollectionDialog, MarketplaceImage } from './MarketplaceCards';

const SUGGESTED_QUERIES = [
  'Altavoz Bluetooth impermeable para exteriores',
  'Juegos divertidos y fáciles de aprender para preadolescentes',
  'Utensilios de cocina esenciales para llevar mi cocina a otro nivel',
];

export const LidiniMarketplaceEmblem: React.FC<{
  inverted?: boolean;
  className?: string;
}> = ({ inverted = false, className = 'w-8 h-8' }) => (
  <svg
    viewBox="0 0 36 36"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M18 6C11.373 6 6 11.373 6 18C6 24.627 11.373 30 18 30C24.627 30 30 24.627 30 18C30 13.5 27.6 9.6 24 7.5V15.4C24 19.8 21.3 23.2 17.5 23.2C14.1 23.2 11.6 20.8 11.6 17.6C11.6 14.5 14.1 12.1 17.3 12.1C18.8 12.1 20.1 12.6 21 13.5"
      stroke={inverted ? '#FFFFFF' : '#1e5144'}
      strokeWidth="4.6"
      strokeLinecap="round"
    />
  </svg>
);

export const MarketplaceSearchPopover: React.FC<{
  query: string;
  onChangeQuery: (val: string) => void;
  onSubmit: (val: string) => void;
  onClose: () => void;
  placement: 'top' | 'bottom';
}> = ({ query, onChangeQuery, onSubmit, onClose, placement }) => {
  const { catalog, navigate } = useMarketplace();
  const trimmed = query.trim().toLowerCase();

  const quickResults = useMemo(() => {
    if (!trimmed) return { products: [], stores: [] };
    const products = catalog.products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(trimmed) ||
          p.storeName.toLowerCase().includes(trimmed) ||
          p.description.toLowerCase().includes(trimmed)
      )
      .slice(0, 4);
    const stores = catalog.stores
      .filter((s) => s.name.toLowerCase().includes(trimmed))
      .slice(0, 3);
    return { products, stores };
  }, [catalog.products, catalog.stores, trimmed]);

  return (
    <div
      className={`absolute left-1/2 -translate-x-1/2 w-[min(92vw,540px)] rounded-[28px] bg-white/82 backdrop-blur-2xl shadow-[0_24px_70px_rgba(0,0,0,0.16)] border border-white/60 p-5 z-50 ${
        placement === 'top' ? 'top-full mt-2.5' : 'bottom-full mb-3'
      }`}
    >
      {trimmed ? (
        <div className="space-y-3">
          {quickResults.stores.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wide mb-1.5">
                Tiendas
              </p>
              <div className="flex flex-wrap gap-2">
                {quickResults.stores.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate(`/m/${encodeURIComponent(s.slug)}`);
                    }}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/[0.06] hover:bg-black/[0.1] text-[13px] font-semibold text-neutral-900 transition-colors"
                  >
                    <span>{s.name}</span>
                    <span className="text-[11px] text-neutral-500">{s.rating.toFixed(1)} ★</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <p className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wide mb-1.5">
              Productos
            </p>
            {quickResults.products.length === 0 ? (
              <p className="text-[13px] text-neutral-600 py-2">
                Presiona Enter para buscar “{query}” en todo el Marketplace.
              </p>
            ) : (
              <div className="space-y-1.5">
                {quickResults.products.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate(`/products/${encodeURIComponent(p.id)}`);
                    }}
                    className="w-full flex items-center gap-3 p-2 rounded-2xl hover:bg-black/[0.05] text-left transition-colors"
                  >
                    <div className="w-10 h-10 rounded-xl overflow-hidden bg-neutral-100 shrink-0">
                      <MarketplaceImage src={p.images[0]} alt={p.name} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-semibold text-neutral-950 truncate">
                        {p.name}
                      </p>
                      <p className="text-[11px] text-neutral-500 truncate">{p.storeName}</p>
                    </div>
                    <span className="text-[13px] font-bold text-neutral-950 tabular-nums shrink-0">
                      {formatMarketplaceMoney(p.price, p.currencyCode, p.currencySymbol)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end pt-1">
            <button
              type="button"
              aria-label="Buscar"
              onClick={() => {
                onSubmit(query);
                onClose();
              }}
              className="w-9 h-9 rounded-full bg-black/[0.07] hover:bg-black/[0.12] flex items-center justify-center text-neutral-800 transition-colors"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <div className="relative">
          <p className="text-[13px] font-medium text-neutral-500 mb-3">Sugerencias</p>
          <div className="flex flex-col items-start gap-2">
            {SUGGESTED_QUERIES.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => {
                  onChangeQuery(suggestion);
                  onSubmit(suggestion);
                  onClose();
                }}
                className="px-4 py-2 rounded-full bg-black/[0.06] hover:bg-black/[0.1] text-[13px] font-medium text-neutral-900 text-left transition-colors"
              >
                {suggestion}
              </button>
            ))}
          </div>
          <div className="mt-4 flex items-end justify-between gap-4">
            <p className="text-[11px] text-neutral-500 leading-relaxed">
              Más información sobre cómo usamos tus datos para personalizar tu experiencia. Las Recomendaciones solo tienen fines informativos.
            </p>
            <button
              type="button"
              aria-label="Buscar"
              onClick={() => {
                onSubmit(query || SUGGESTED_QUERIES[0]);
                onClose();
              }}
              className="w-9 h-9 rounded-full bg-black/[0.07] hover:bg-black/[0.12] flex items-center justify-center text-neutral-800 transition-colors shrink-0"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const MarketplaceVisualSearchCard: React.FC<{
  imageSrc: string;
  query: string;
  onChangeQuery: (val: string) => void;
  onRemoveImage: () => void;
  onSubmit: () => void;
  onReplaceImage?: (file: File) => void;
  isSubmitting?: boolean;
  className?: string;
}> = ({
  imageSrc,
  query,
  onChangeQuery,
  onRemoveImage,
  onSubmit,
  onReplaceImage,
  isSubmitting = false,
  className = '',
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!isSubmitting) onSubmit();
      }}
      onDragOver={(e) => {
        if (onReplaceImage) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!onReplaceImage) return;
        e.preventDefault();
        const file = e.dataTransfer.files?.[0];
        if (file && file.type.startsWith('image/')) {
          onReplaceImage(file);
        }
      }}
      className={`rounded-[28px] bg-white/86 backdrop-blur-2xl shadow-[0_24px_70px_rgba(0,0,0,0.16)] border border-white/75 p-4 sm:p-5 ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="relative w-[122px] h-[122px] sm:w-[132px] sm:h-[132px] rounded-2xl overflow-hidden bg-neutral-100 shadow-xs shrink-0">
          <img
            src={imageSrc}
            alt="Imagen para búsqueda visual"
            className="w-full h-full object-cover"
          />
          <button
            type="button"
            aria-label="Quitar imagen"
            onClick={onRemoveImage}
            className="absolute top-2 right-2 w-6 h-6 rounded-full bg-neutral-900/80 hover:bg-neutral-950 text-white flex items-center justify-center shadow-sm transition-transform hover:scale-105"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div
        onClick={() => inputRef.current?.focus()}
        className="mt-5 flex items-center gap-3 pt-1 cursor-text"
      >
        <Search className="w-4 h-4 text-neutral-600 shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => onChangeQuery(e.target.value)}
          aria-label="Añadir texto opcional para búsqueda por imagen"
          placeholder=" "
          className="flex-1 bg-transparent text-[14px] text-neutral-950 placeholder:text-neutral-400 outline-none"
        />
        <button
          type="submit"
          disabled={isSubmitting}
          aria-label="Buscar por imagen"
          className="w-10 h-10 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white flex items-center justify-center shadow-[0_6px_18px_rgba(30,81,68,0.35)] transition-all hover:scale-105 active:scale-95 disabled:opacity-60 shrink-0"
        >
          {isSubmitting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <ArrowRight className="w-4 h-4" />
          )}
        </button>
      </div>
    </form>
  );
};

const QR_MATRIX_PATTERN = [
  1, 1, 1, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1,
  1, 0, 0, 0, 1, 0, 1, 1, 1, 0, 0, 0, 1,
  1, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1,
  1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 1,
  1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1,
  0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0,
  1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1, 0, 1,
  0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 1, 0,
  1, 1, 1, 1, 1, 0, 0, 1, 0, 1, 0, 1, 1,
  1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1,
  1, 0, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 0,
  1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 1,
  1, 1, 1, 1, 1, 0, 1, 0, 1, 1, 0, 0, 1,
];

export const MarketplaceShell: React.FC<{
  children: React.ReactNode;
  hideFooter?: boolean;
  hideFloatingSearch?: boolean;
  immersiveBackgroundColor?: string;
}> = ({
  children,
  hideFooter = false,
  hideFloatingSearch = false,
  immersiveBackgroundColor,
}) => {
  const {
    route,
    navigate,
    cartTotalCount,
    profile,
    searchQuery,
    setSearchQuery,
    executeSearch,
    searchHistory,
    clearSearchHistory,
    mobileSearchOpen,
    mobileSearchMode,
    setMobileSearchMode,
    openMobileSearch,
    closeMobileSearch,
    visualSearchImage,
    setVisualSearchImage,
    clearVisualSearch,
    executeVisualSearch,
    isVisualSearching,
    catalog,
    hiddenStoreIds,
  } = useMarketplace();

  const [bottomInputFocused, setBottomInputFocused] = useState(false);
  const [locale, setLocale] = useState('Español');
  const bottomSearchWrapperRef = useRef<HTMLDivElement>(null);
  const bottomFileInputRef = useRef<HTMLInputElement>(null);
  const mobileCameraInputRef = useRef<HTMLInputElement>(null);
  const mobileGalleryInputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);

  const handleBottomImageFile = async (file?: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await readAndResizeImageFile(file);
      setVisualSearchImage(dataUrl);
      setBottomInputFocused(true);
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo cargar la imagen seleccionada.');
    }
  };

  const handleMobileImageFile = async (file?: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await readAndResizeImageFile(file);
      setVisualSearchImage(dataUrl);
      openMobileSearch('default');
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo cargar la imagen seleccionada.');
    }
  };

  useEffect(() => {
    if (mobileSearchOpen) {
      const timer = setTimeout(() => {
        mobileInputRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [mobileSearchOpen]);

  const mobileQuickMatches = useMemo(() => {
    const t = searchQuery.trim().toLowerCase();
    if (!t) return { stores: [], products: [] };
    const visibleStores = catalog.stores.filter((s) => !hiddenStoreIds.includes(s.id));
    const visibleProds = catalog.products.filter((p) => !hiddenStoreIds.includes(p.storeId));
    return {
      stores: visibleStores.filter((s) => s.name.toLowerCase().includes(t)).slice(0, 4),
      products: visibleProds
        .filter(
          (p) =>
            p.name.toLowerCase().includes(t) ||
            p.storeName.toLowerCase().includes(t) ||
            p.description.toLowerCase().includes(t)
        )
        .slice(0, 5),
    };
  }, [catalog.products, catalog.stores, hiddenStoreIds, searchQuery]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        bottomSearchWrapperRef.current &&
        !bottomSearchWrapperRef.current.contains(e.target as Node)
      ) {
        setBottomInputFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const avatarInitial = (
    profile.firstName?.trim()?.[0] ||
    profile.email?.trim()?.[0] ||
    'B'
  ).toUpperCase();

  const isHome = route.section === 'home';
  const isExplore =
    route.section === 'explore' ||
    route.section === 'category' ||
    route.section === 'curation';
  const isCart = route.section === 'cart';
  const isDeals = route.section === 'deals';
  const isOrders =
    route.section === 'orders' || route.section === 'orders_archived';
  const isSaved = route.section === 'saved';
  const isAccount = route.section.startsWith('account') || route.section === 'delete_account';

  return (
    <div
      className="min-h-screen flex flex-col text-neutral-950 transition-colors duration-300"
      style={{
        backgroundColor: immersiveBackgroundColor || '#FFFFFF',
      }}
    >
      {/* Top-Left Brand Badge (Desktop/Tablet) */}
      <button
        type="button"
        onClick={() => navigate('/marketplace')}
        aria-label="Ir al inicio de Lidini Marketplace"
        className="hidden md:flex fixed top-4 left-4 z-40 w-10 h-10 rounded-full bg-white/95 backdrop-blur-md shadow-[0_4px_16px_rgba(0,0,0,0.08)] border border-black/5 items-center justify-center hover:scale-105 transition-transform"
      >
        <LidiniMarketplaceEmblem className="w-7 h-7" />
      </button>

      {/* Left Floating 2-Pill Dock (Desktop/Tablet) */}
      <aside
        aria-label="Navegación principal"
        className="hidden md:flex fixed left-4 top-1/2 -translate-y-1/2 z-40 flex-col items-center gap-3"
      >
        {/* Top Pill */}
        <nav className="flex flex-col items-center gap-1.5 p-1.5 rounded-full bg-white/92 backdrop-blur-xl shadow-[0_8px_30px_rgba(0,0,0,0.09)] border border-black/5">
          <button
            type="button"
            title="Inicio"
            aria-label="Inicio"
            onClick={() => navigate('/marketplace')}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
              isHome
                ? 'bg-neutral-100 text-neutral-950 shadow-xs'
                : 'text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100/70'
            }`}
          >
            <Home className="w-5 h-5" />
          </button>

          <button
            type="button"
            title="Explorar"
            aria-label="Explorar"
            onClick={() => navigate('/categories')}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
              isExplore
                ? 'bg-neutral-100 text-neutral-950 shadow-xs'
                : 'text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100/70'
            }`}
          >
            <LayoutGrid className="w-5 h-5" />
          </button>

          <button
            type="button"
            title="Carrito"
            aria-label="Carrito"
            onClick={() => navigate('/cart')}
            className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-all ${
              isCart || cartTotalCount > 0
                ? 'bg-[#1e5144] text-white shadow-[0_4px_14px_rgba(30,81,68,0.4)]'
                : 'text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100/70'
            }`}
          >
            <ShoppingCart className="w-5 h-5" />
            {cartTotalCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-neutral-950 text-white text-[10px] font-bold flex items-center justify-center tabular-nums border border-white">
                {cartTotalCount}
              </span>
            )}
          </button>

          <button
            type="button"
            title="Ofertas"
            aria-label="Ofertas"
            onClick={() => navigate('/deals')}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
              isDeals
                ? 'bg-neutral-100 text-neutral-950 shadow-xs'
                : 'text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100/70'
            }`}
          >
            <Tag className="w-5 h-5" />
          </button>

          <button
            type="button"
            title="Pedidos"
            aria-label="Pedidos"
            onClick={() => navigate('/orders')}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
              isOrders
                ? 'bg-neutral-100 text-neutral-950 shadow-xs'
                : 'text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100/70'
            }`}
          >
            <Package className="w-5 h-5" />
          </button>
        </nav>

        {/* Bottom Pill */}
        <div className="flex flex-col items-center gap-1.5 p-1.5 rounded-full bg-white/92 backdrop-blur-xl shadow-[0_8px_30px_rgba(0,0,0,0.09)] border border-black/5">
          <button
            type="button"
            title="Guardados"
            aria-label="Guardados"
            onClick={() => navigate('/saved')}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
              isSaved
                ? 'bg-neutral-100 text-neutral-950 shadow-xs'
                : 'text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100/70'
            }`}
          >
            <Heart className={`w-5 h-5 ${isSaved ? 'fill-neutral-950' : ''}`} />
          </button>

          <button
            type="button"
            title="Cuenta"
            aria-label="Cuenta"
            onClick={() => navigate('/account')}
            className={`w-10 h-10 rounded-full flex items-center justify-center text-[13px] font-bold text-white transition-transform hover:scale-105 ${
              isAccount ? 'ring-2 ring-[#1e5144] ring-offset-2' : ''
            }`}
            style={{
              background: 'linear-gradient(135deg, #34D399 0%, #1e5144 100%)',
            }}
          >
            {avatarInitial}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 w-full md:pl-20 md:pr-6 pb-28">{children}</main>

      {/* Floating Bottom Search Bar (when not on Home top-bar only or always accessible) */}
      {!hideFloatingSearch && (
        <div
          ref={bottomSearchWrapperRef}
          className={`hidden md:block fixed bottom-5 left-1/2 -translate-x-1/2 z-40 ${
            bottomInputFocused && visualSearchImage
              ? 'w-[min(92vw,540px)]'
              : 'w-[min(92vw,440px)]'
          }`}
        >
          <input
            ref={bottomFileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              void handleBottomImageFile(file);
            }}
          />

          {bottomInputFocused && visualSearchImage ? (
            <MarketplaceVisualSearchCard
              imageSrc={visualSearchImage}
              query={searchQuery}
              onChangeQuery={setSearchQuery}
              onRemoveImage={() => clearVisualSearch()}
              onReplaceImage={(file) => void handleBottomImageFile(file)}
              isSubmitting={isVisualSearching}
              onSubmit={() => {
                setBottomInputFocused(false);
                void executeVisualSearch(visualSearchImage, searchQuery);
              }}
            />
          ) : (
            <>
              {bottomInputFocused && (
                <MarketplaceSearchPopover
                  query={searchQuery}
                  onChangeQuery={setSearchQuery}
                  onSubmit={executeSearch}
                  onClose={() => setBottomInputFocused(false)}
                  placement="bottom"
                />
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (visualSearchImage) {
                    setBottomInputFocused(false);
                    void executeVisualSearch(visualSearchImage, searchQuery);
                  } else if (searchQuery.trim()) {
                    executeSearch(searchQuery);
                    setBottomInputFocused(false);
                  }
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file && file.type.startsWith('image/')) {
                    void handleBottomImageFile(file);
                  }
                }}
                className="flex items-center gap-2 pl-5 pr-2 py-2 rounded-full bg-white/88 backdrop-blur-2xl shadow-[0_12px_36px_rgba(0,0,0,0.12)] border border-black/8"
              >
                {bottomInputFocused && (
                  <Search className="w-4 h-4 text-neutral-400 shrink-0" />
                )}
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setBottomInputFocused(true)}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onPaste={(e) => {
                    const imgItem = Array.from(e.clipboardData?.items || []).find((it) =>
                      it.type.startsWith('image/')
                    );
                    if (imgItem) {
                      const file = imgItem.getAsFile();
                      if (file) {
                        e.preventDefault();
                        void handleBottomImageFile(file);
                      }
                    }
                  }}
                  placeholder="¿Qué quieres comprar hoy?"
                  className="flex-1 bg-transparent text-[14px] text-neutral-950 placeholder:text-neutral-500 outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Limpiar búsqueda"
                    onClick={() => setSearchQuery('')}
                    className="p-1 text-neutral-400 hover:text-neutral-700"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  title="Buscar por imagen"
                  aria-label="Buscar por imagen"
                  onClick={() => bottomFileInputRef.current?.click()}
                  className="p-1.5 rounded-full text-neutral-500 hover:text-neutral-950 hover:bg-black/[0.05] transition-colors shrink-0"
                >
                  <ImageIcon className="w-4 h-4" />
                </button>
                <button
                  type="submit"
                  aria-label="Enviar búsqueda"
                  className="w-9 h-9 rounded-full bg-neutral-200/80 hover:bg-neutral-300 flex items-center justify-center text-neutral-800 transition-colors shrink-0"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* Mobile Floating Search FAB */}
      {!hideFloatingSearch && !mobileSearchOpen && (
        <button
          type="button"
          onClick={() => openMobileSearch('default')}
          aria-label="Abrir búsqueda"
          className="md:hidden fixed bottom-[84px] right-4 z-40 w-11 h-11 rounded-full bg-white/95 backdrop-blur-xl shadow-[0_6px_24px_rgba(0,0,0,0.14)] border border-black/5 flex items-center justify-center text-neutral-900 active:scale-95 transition-transform"
        >
          <Search className="w-5 h-5" />
        </button>
      )}

      {/* Full-Screen Frosted Mobile Search Overlay */}
      {mobileSearchOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-white/82 backdrop-blur-2xl flex flex-col">
          <input
            ref={mobileCameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              void handleMobileImageFile(file);
            }}
          />
          <input
            ref={mobileGalleryInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              void handleMobileImageFile(file);
            }}
          />

          {/* Overlay Top Bar */}
          <div className="flex items-center justify-between px-4 pt-4 pb-2">
            <button
              type="button"
              aria-label="Historial de búsqueda"
              onClick={() =>
                setMobileSearchMode(mobileSearchMode === 'history' ? 'default' : 'history')
              }
              className={`w-10 h-10 rounded-full flex items-center justify-center shadow-sm border transition-colors ${
                mobileSearchMode === 'history'
                  ? 'bg-neutral-950 text-white border-neutral-950'
                  : 'bg-white text-neutral-800 border-black/5'
              }`}
            >
              <Clock className="w-4 h-4" />
            </button>

            <button
              type="button"
              aria-label="Cerrar búsqueda"
              onClick={closeMobileSearch}
              className="w-10 h-10 rounded-full bg-white text-neutral-800 shadow-sm border border-black/5 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Overlay Body */}
          <div className="flex-1 overflow-y-auto px-4 pt-3 pb-6 space-y-5">
            {visualSearchImage ? (
              <MarketplaceVisualSearchCard
                imageSrc={visualSearchImage}
                query={searchQuery}
                onChangeQuery={setSearchQuery}
                onRemoveImage={() => clearVisualSearch()}
                onReplaceImage={(file) => void handleMobileImageFile(file)}
                isSubmitting={isVisualSearching}
                onSubmit={() => {
                  closeMobileSearch();
                  void executeVisualSearch(visualSearchImage, searchQuery);
                }}
              />
            ) : mobileSearchMode === 'history' ? (
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-[16px] font-bold text-neutral-950">
                    Historial de búsqueda
                  </h2>
                  {searchHistory.length > 0 && (
                    <button
                      type="button"
                      onClick={clearSearchHistory}
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-neutral-500 hover:text-neutral-900"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Borrar</span>
                    </button>
                  )}
                </div>

                {searchHistory.length === 0 ? (
                  <p className="text-[13px] text-neutral-500">
                    Aún no tienes búsquedas recientes. Prueba una sugerencia o busca con una foto.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {searchHistory.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => executeSearch(item)}
                        className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white/85 border border-black/5 text-left"
                      >
                        <span className="flex items-center gap-2.5 text-[14px] font-medium text-neutral-900 truncate">
                          <Clock className="w-4 h-4 text-neutral-400 shrink-0" />
                          <span className="truncate">{item}</span>
                        </span>
                        <ArrowUpLeft className="w-4 h-4 text-neutral-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-2.5 pt-2">
                  <p className="text-[13px] font-semibold text-neutral-500">Sugerencias</p>
                  <div className="flex flex-col items-start gap-2">
                    {SUGGESTED_QUERIES.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => executeSearch(s)}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-black/[0.06] hover:bg-black/[0.1] text-[13px] font-medium text-neutral-900 text-left"
                      >
                        <ArrowDown className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                        <span>{s}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : searchQuery.trim() ? (
              <div className="space-y-4">
                {mobileQuickMatches.stores.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[12px] font-bold text-neutral-500 uppercase tracking-wide">
                      Tiendas
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {mobileQuickMatches.stores.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            closeMobileSearch();
                            navigate(`/m/${encodeURIComponent(s.slug)}`);
                          }}
                          className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-white shadow-xs border border-black/5 text-[13px] font-semibold text-neutral-950"
                        >
                          <span>{s.name}</span>
                          <span className="text-[11px] text-neutral-500">
                            {s.rating.toFixed(1)} ★
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-[12px] font-bold text-neutral-500 uppercase tracking-wide">
                    Productos
                  </p>
                  {mobileQuickMatches.products.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => executeSearch(searchQuery)}
                      className="w-full p-4 rounded-2xl bg-white border border-black/5 text-left text-[13px] font-medium text-neutral-700"
                    >
                      Buscar “{searchQuery}” en todo el Marketplace →
                    </button>
                  ) : (
                    <div className="space-y-2">
                      {mobileQuickMatches.products.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            closeMobileSearch();
                            navigate(`/products/${encodeURIComponent(p.id)}`);
                          }}
                          className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-white/90 border border-black/5 text-left"
                        >
                          <div className="w-11 h-11 rounded-xl overflow-hidden bg-neutral-100 shrink-0">
                            <MarketplaceImage src={p.images[0]} alt={p.name} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-[13px] font-semibold text-neutral-950 truncate">
                              {p.name}
                            </p>
                            <p className="text-[11px] text-neutral-500 truncate">{p.storeName}</p>
                          </div>
                          <span className="text-[13px] font-bold text-neutral-950 tabular-nums shrink-0">
                            {formatMarketplaceMoney(p.price, p.currencyCode, p.currencySymbol)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-[13px] font-semibold text-neutral-500">Sugerencias</p>
                <div className="flex flex-col items-start gap-2.5">
                  {SUGGESTED_QUERIES.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => executeSearch(suggestion)}
                      className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-black/[0.06] hover:bg-black/[0.1] text-[13px] font-medium text-neutral-900 text-left transition-colors"
                    >
                      <ArrowDown className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                      <span>{suggestion}</span>
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-neutral-500 leading-relaxed pt-1">
                  Más información sobre cómo usamos tus datos para personalizar tu experiencia. Las Recomendaciones solo tienen fines informativos.
                </p>
              </div>
            )}
          </div>

          {/* Overlay Bottom Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (visualSearchImage) {
                closeMobileSearch();
                void executeVisualSearch(visualSearchImage, searchQuery);
              } else if (searchQuery.trim()) {
                executeSearch(searchQuery);
              }
            }}
            className="px-4 pb-5 pt-2"
          >
            <div className="flex items-center gap-2 pl-4 pr-2.5 py-2.5 rounded-full bg-white shadow-[0_12px_36px_rgba(0,0,0,0.12)] border border-black/8">
              <Search className="w-4 h-4 text-neutral-500 shrink-0" />
              <input
                ref={mobileInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="¿Qué quieres comprar hoy?"
                className="flex-1 bg-transparent text-[14px] text-neutral-950 placeholder:text-neutral-500 outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Limpiar"
                  onClick={() => setSearchQuery('')}
                  className="p-1 text-neutral-400"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                aria-label="Tomar foto"
                onClick={() => mobileCameraInputRef.current?.click()}
                className="p-1.5 rounded-full text-neutral-600 hover:text-[#1e5144]"
              >
                <Camera className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Subir imagen"
                onClick={() => mobileGalleryInputRef.current?.click()}
                className="p-1.5 rounded-full text-neutral-600 hover:text-[#1e5144]"
              >
                <ImageIcon className="w-4 h-4" />
              </button>
              {searchQuery.trim() && (
                <button
                  type="submit"
                  aria-label="Buscar"
                  className="w-8 h-8 rounded-full bg-[#1e5144] text-white flex items-center justify-center shrink-0"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Mobile Floating Dock Navigation (5 items with center green Cart FAB) */}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 rounded-t-[28px] bg-white/95 backdrop-blur-xl shadow-[0_-6px_30px_rgba(0,0,0,0.09)] border-t border-black/5 px-4 h-[68px] flex items-center justify-around"
      >
        <button
          type="button"
          onClick={() => navigate('/marketplace')}
          aria-label="Inicio"
          className={`px-3.5 py-2 rounded-2xl transition-colors ${
            isHome ? 'bg-neutral-100 text-neutral-950' : 'text-neutral-400 hover:text-neutral-700'
          }`}
        >
          <Home className={`w-5 h-5 ${isHome ? 'stroke-[2.3]' : ''}`} />
        </button>

        <button
          type="button"
          onClick={() => navigate('/categories')}
          aria-label="Explorar"
          className={`px-3.5 py-2 rounded-2xl transition-colors ${
            isExplore
              ? 'bg-neutral-100 text-neutral-950'
              : 'text-neutral-400 hover:text-neutral-700'
          }`}
        >
          <LayoutGrid className={`w-5 h-5 ${isExplore ? 'stroke-[2.3]' : ''}`} />
        </button>

        <button
          type="button"
          onClick={() => navigate('/cart')}
          aria-label="Carrito"
          className={`relative w-13 h-13 -mt-3 rounded-full flex items-center justify-center transition-all ${
            cartTotalCount > 0 || isCart
              ? 'bg-[#1e5144] text-white shadow-[0_8px_22px_rgba(30,81,68,0.42)]'
              : 'bg-neutral-100 text-neutral-900 shadow-sm border border-black/5'
          }`}
        >
          <ShoppingCart className="w-5 h-5" />
          {cartTotalCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[19px] h-[19px] px-1 rounded-full bg-white text-[#1e5144] text-[10px] font-extrabold flex items-center justify-center tabular-nums shadow-sm border border-[#1e5144]/20">
              {cartTotalCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => navigate('/orders')}
          aria-label="Pedidos"
          className={`px-3.5 py-2 rounded-2xl transition-colors ${
            isOrders
              ? 'bg-neutral-100 text-neutral-950'
              : 'text-neutral-400 hover:text-neutral-700'
          }`}
        >
          <Package className={`w-5 h-5 ${isOrders ? 'stroke-[2.3]' : ''}`} />
        </button>

        <button
          type="button"
          onClick={() => navigate('/account')}
          aria-label="Cuenta"
          className={`w-8 h-8 rounded-full text-[12px] font-bold text-white flex items-center justify-center transition-transform ${
            isAccount ? 'ring-2 ring-[#1e5144] ring-offset-2 scale-105' : ''
          }`}
          style={{
            background: 'linear-gradient(135deg, #34D399 0%, #1e5144 100%)',
          }}
        >
          {avatarInitial}
        </button>
      </nav>

      {/* Marketplace Footer */}
      {!hideFooter && (
        <footer
          className={`w-full border-t pt-12 pb-24 px-6 md:pl-24 md:pr-10 ${
            immersiveBackgroundColor
              ? 'border-white/15 bg-white text-neutral-950 mt-14'
              : 'border-neutral-100 bg-white text-neutral-950 mt-12'
          }`}
        >
          <div className="max-w-[1360px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10">
            {/* Brand + QR Column */}
            <div className="lg:col-span-5 flex flex-col justify-between gap-8">
              <div className="space-y-4">
                <div className="w-20 h-20 rounded-2xl bg-neutral-950 p-2.5 grid grid-cols-13 gap-0.5 shadow-sm relative">
                  {QR_MATRIX_PATTERN.map((cell, i) => (
                    <span
                      key={i}
                      className={`rounded-[1px] ${cell ? 'bg-white' : 'bg-transparent'}`}
                    />
                  ))}
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="w-6 h-6 rounded-full bg-neutral-950 flex items-center justify-center">
                      <LidiniMarketplaceEmblem inverted className="w-4 h-4" />
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-[30px] font-extrabold tracking-tight leading-none text-[#1e5144]">
                    lidini
                  </div>
                  <p className="mt-2 text-[14px] text-neutral-500">
                    Compras diseñadas pensando en ti.
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex items-center gap-5 text-[12px] text-neutral-500">
                  <span>© Lidini Inc. 2026</span>
                  <button
                    type="button"
                    onClick={() =>
                      setLocale((prev) => (prev === 'Español' ? 'English' : 'Español'))
                    }
                    className="inline-flex items-center gap-1 hover:text-neutral-900 font-medium"
                  >
                    <span>{locale}</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Links Columns */}
            <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-8 text-[13px]">
              <div className="space-y-3">
                <h4 className="font-bold text-neutral-950">Más información</h4>
                <ul className="space-y-2.5 text-neutral-600">
                  <li>
                    <button
                      type="button"
                      onClick={() => navigate('/marketplace')}
                      className="hover:text-neutral-950 transition-colors text-left"
                    >
                      ¿Qué es Lidini Shop?
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => navigate('/account/privacy')}
                      className="hover:text-neutral-950 transition-colors text-left"
                    >
                      ¿Por qué confiar en Lidini?
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => navigate('/orders')}
                      className="hover:text-neutral-950 transition-colors text-left"
                    >
                      Seguimiento en vivo
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => navigate('/account/connections')}
                      className="hover:text-neutral-950 transition-colors text-left"
                    >
                      Centro de ayuda
                    </button>
                  </li>
                </ul>
              </div>

              <div className="space-y-3">
                <h4 className="font-bold text-neutral-950">Comenzar</h4>
                <ul className="space-y-2.5 text-neutral-600">
                  <li>
                    <button
                      type="button"
                      onClick={() => navigate('/categories')}
                      className="hover:text-neutral-950 transition-colors text-left"
                    >
                      Para marcas
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => navigate('/deals')}
                      className="hover:text-neutral-950 transition-colors text-left"
                    >
                      Ofertas activas
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => navigate('/saved')}
                      className="hover:text-neutral-950 transition-colors text-left"
                    >
                      Colecciones
                    </button>
                  </li>
                  <li>
                    <a
                      href="https://web.lidini.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-neutral-950 transition-colors inline-block"
                    >
                      Crea tu tienda
                    </a>
                  </li>
                </ul>
              </div>

              <div className="space-y-3">
                <h4 className="font-bold text-neutral-950">Redes sociales</h4>
                <ul className="space-y-2.5 text-neutral-600">
                  <li>
                    <a
                      href="https://instagram.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-neutral-950 transition-colors inline-block"
                    >
                      Instagram
                    </a>
                  </li>
                </ul>
              </div>

              <div className="space-y-3">
                <h4 className="font-bold text-neutral-950">Legal</h4>
                <ul className="space-y-2.5 text-neutral-600">
                  <li>
                    <button
                      type="button"
                      onClick={() => navigate('/account/privacy')}
                      className="hover:text-neutral-950 transition-colors text-left"
                    >
                      Términos del Servicio
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => navigate('/account/privacy')}
                      className="hover:text-neutral-950 transition-colors text-left"
                    >
                      Política de privacidad
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => navigate('/account/privacy')}
                      className="hover:text-neutral-950 transition-colors inline-flex items-center gap-1.5 text-left"
                    >
                      <span>Tus opciones de privacidad</span>
                      <span className="inline-flex items-center justify-center w-6 h-3.5 rounded-full bg-[#1e5144] text-white text-[9px] font-bold">
                        ✓×
                      </span>
                    </button>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="max-w-[1360px] mx-auto mt-10 pt-6 border-t border-neutral-100 flex items-center justify-end text-[12px] text-neutral-500">
            <span>
              Con tecnología de <strong className="text-neutral-950">LIDINI</strong>
            </span>
          </div>
        </footer>
      )}

      <CreateCollectionDialog />
    </div>
  );
};
