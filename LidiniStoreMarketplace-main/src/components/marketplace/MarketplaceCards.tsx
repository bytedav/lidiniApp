import React, { useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Globe,
  Heart,
  Lock,
  MoreHorizontal,
  Plus,
  Star,
  Store as StoreIcon,
  ThumbsDown,
  AlertCircle,
  X,
  Check,
} from 'lucide-react';
import type { MarketplaceProduct, MarketplaceStoreSummary } from '../../types/marketplace';
import { formatMarketplaceMoney } from '../../services/marketplaceData';
import { useMarketplace } from '../../context/MarketplaceContext';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

export const MarketplaceImage: React.FC<{
  src?: string | null;
  alt: string;
  className?: string;
}> = ({ src, alt, className = 'w-full h-full object-cover' }) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-neutral-100 to-neutral-200 text-neutral-400 ${className}`}
        aria-label={alt}
      >
        <StoreIcon className="w-7 h-7 opacity-40" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
      loading="lazy"
    />
  );
};

export const StarRatingRow: React.FC<{
  rating?: number;
  countLabel: string;
  darkStars?: boolean;
}> = ({ countLabel, darkStars = true }) => (
  <div className="flex items-center gap-1 text-[11px] leading-none text-neutral-700 tabular-nums">
    <div className="flex items-center gap-0.5">
      {[0, 1, 2, 3, 4].map((idx) => (
        <Star
          key={idx}
          className={`w-3 h-3 ${
            darkStars ? 'fill-neutral-950 text-neutral-950' : 'fill-white text-white'
          }`}
        />
      ))}
    </div>
    <span className="text-neutral-600 font-medium">({countLabel})</span>
  </div>
);

export const StoreMoreMenu: React.FC<{
  store: MarketplaceStoreSummary;
  onClose: () => void;
}> = ({ store, onClose }) => {
  const { navigate, hideStore, reportEntity } = useMarketplace();
  return (
    <div
      className="absolute right-0 top-10 z-30 w-56 rounded-2xl bg-white shadow-[0_12px_40px_rgba(0,0,0,0.14)] border border-black/5 p-2 text-left"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => {
          onClose();
          navigate(`/m/${encodeURIComponent(store.slug)}`);
        }}
        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-neutral-900 hover:bg-neutral-100 transition-colors"
      >
        <StoreIcon className="w-4 h-4 text-neutral-700 shrink-0" />
        <span>Visitar tienda</span>
      </button>
      <button
        type="button"
        onClick={() => {
          hideStore(store);
          onClose();
        }}
        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-neutral-900 hover:bg-neutral-100 transition-colors"
      >
        <ThumbsDown className="w-4 h-4 text-neutral-700 shrink-0" />
        <span>No me interesa</span>
      </button>
      <button
        type="button"
        onClick={() => {
          reportEntity(store.name);
          onClose();
        }}
        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-[#DC2626] hover:bg-red-50 transition-colors"
      >
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span>Reportar tienda</span>
      </button>
    </div>
  );
};

export const SaveCollectionPopover: React.FC<{
  product: MarketplaceProduct;
  onClose: () => void;
}> = ({ product, onClose }) => {
  const {
    isProductSaved,
    toggleSaveProduct,
    collections,
    toggleProductInCollection,
    openCreateCollectionModal,
    catalog,
  } = useMarketplace();

  const saved = isProductSaved(product.id);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end bg-black/35 backdrop-blur-[2px] sm:bg-transparent sm:backdrop-blur-none sm:block sm:inset-auto sm:right-2 sm:bottom-12 sm:w-64"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        className="w-full rounded-t-[28px] sm:rounded-2xl bg-white shadow-[0_-12px_40px_rgba(0,0,0,0.18)] sm:shadow-[0_14px_40px_rgba(0,0,0,0.16)] border border-black/5 p-5 pb-8 sm:p-2 text-left space-y-2 sm:space-y-0.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex items-center justify-between pb-2">
          <span className="text-[15px] font-bold text-neutral-950">Guardar en</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            toggleSaveProduct(product.id);
            onClose();
          }}
          className="w-full flex items-center justify-between gap-3 px-2 sm:px-3 py-2 rounded-xl text-[14px] sm:text-[13px] font-semibold text-neutral-900 hover:bg-neutral-100 transition-colors"
        >
          <span className="flex items-center gap-3 sm:gap-2">
            <span className="w-11 h-11 sm:w-7 sm:h-7 rounded-xl sm:rounded-lg bg-emerald-50 flex items-center justify-center shrink-0">
              <Heart className={`w-5 h-5 sm:w-4 sm:h-4 ${saved ? 'fill-[#1e5144] text-[#1e5144]' : 'text-[#1e5144]'}`} />
            </span>
            <span>Guardados</span>
            <Lock className="w-3.5 h-3.5 text-neutral-400" />
          </span>
          <span
            className={`w-7 h-7 sm:w-5 sm:h-5 rounded-full flex items-center justify-center shrink-0 ${
              saved ? 'bg-[#1e5144] text-white' : 'bg-neutral-100 text-neutral-600'
            }`}
          >
            {saved ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          </span>
        </button>

        {collections.map((col) => {
          const inCol = col.productIds.includes(product.id);
          const thumbProd = catalog.products.find((p) => p.id === col.productIds[0]);
          return (
            <button
              key={col.id}
              type="button"
              onClick={() => {
                toggleProductInCollection(col.id, product.id);
                onClose();
              }}
              className="w-full flex items-center justify-between gap-3 px-2 sm:px-3 py-2 rounded-xl text-[14px] sm:text-[13px] font-medium text-neutral-900 hover:bg-neutral-100 transition-colors"
            >
              <span className="flex items-center gap-3 sm:gap-2 truncate">
                <span className="w-11 h-11 sm:w-7 sm:h-7 rounded-xl sm:rounded-lg overflow-hidden bg-neutral-100 flex items-center justify-center shrink-0">
                  {thumbProd?.images?.[0] ? (
                    <MarketplaceImage src={thumbProd.images[0]} alt={col.name} />
                  ) : col.isPrivate ? (
                    <Lock className="w-4 h-4 text-neutral-500" />
                  ) : (
                    <Globe className="w-4 h-4 text-neutral-500" />
                  )}
                </span>
                <span className="truncate font-semibold sm:font-medium">{col.name}</span>
                {col.isPrivate && <Lock className="w-3 h-3 text-neutral-400 shrink-0" />}
              </span>
              <span
                className={`w-7 h-7 sm:w-5 sm:h-5 rounded-full flex items-center justify-center shrink-0 ${
                  inCol ? 'bg-[#1e5144] text-white' : 'bg-neutral-100 text-neutral-600'
                }`}
              >
                {inCol ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              </span>
            </button>
          );
        })}

        <div className="my-1.5 border-t border-neutral-100" />

        <button
          type="button"
          onClick={() => {
            onClose();
            openCreateCollectionModal(product);
          }}
          className="w-full flex items-center gap-3 sm:gap-2 px-2 sm:px-3 py-2 rounded-xl text-[14px] sm:text-[13px] font-semibold text-neutral-950 hover:bg-emerald-50 hover:text-[#1e5144] transition-colors"
        >
          <span className="w-11 h-11 sm:w-6 sm:h-6 rounded-xl sm:rounded-full bg-neutral-950 text-white flex items-center justify-center shrink-0">
            <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          </span>
          <span>Crear nueva colección</span>
        </button>
      </div>
    </div>
  );
};

export const MarketplaceProductCard: React.FC<{
  product: MarketplaceProduct;
  badgeTone?: 'red' | 'black';
  onDarkSurface?: boolean;
  hideStoreName?: boolean;
  compact?: boolean;
}> = ({
  product,
  badgeTone = 'red',
  onDarkSurface = false,
  hideStoreName = false,
  compact = false,
}) => {
  const { navigate, isProductSaved, toggleSaveProduct } = useMarketplace();
  const [popoverOpen, setPopoverOpen] = useState(false);

  const saved = isProductSaved(product.id);
  const hasDiscount =
    typeof product.discountPercent === 'number' && product.discountPercent > 0;

  return (
    <div
      className="group relative flex flex-col cursor-pointer select-none"
      onClick={() => navigate(`/products/${encodeURIComponent(product.id)}`)}
    >
      <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-[#F4F4F6]">
        <MarketplaceImage
          src={product.images[0]}
          alt={product.name}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />

        {hasDiscount && (
          <span
            className={`absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold text-white shadow-sm ${
              badgeTone === 'black' ? 'bg-neutral-950' : 'bg-[#DC2626]'
            }`}
          >
            {product.discountPercent}% de descuento
          </span>
        )}

        {!product.inStock && (
          <span className="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/90 text-neutral-800 backdrop-blur">
            Agotado
          </span>
        )}

        <button
          type="button"
          aria-label={saved ? 'Guardar en colección' : 'Guardar producto'}
          onClick={(e) => {
            e.stopPropagation();
            if (saved) {
              setPopoverOpen((v) => !v);
            } else {
              toggleSaveProduct(product.id);
              setPopoverOpen(true);
            }
          }}
          className={`absolute right-2.5 bottom-2.5 w-8 h-8 rounded-full flex items-center justify-center transition-all ${
            saved
              ? 'bg-[#1e5144] text-white opacity-100 shadow-md'
              : 'bg-black/30 text-white opacity-100 md:opacity-0 md:group-hover:opacity-100 backdrop-blur-sm hover:bg-black/45'
          }`}
        >
          <Heart className={`w-4 h-4 ${saved ? 'fill-white' : ''}`} />
        </button>

        {popoverOpen && (
          <SaveCollectionPopover
            product={product}
            onClose={() => setPopoverOpen(false)}
          />
        )}
      </div>

      <div className="mt-2 flex flex-col gap-0.5">
        {!hideStoreName && (
          <span
            className={`text-[11px] font-medium truncate ${
              onDarkSurface ? 'text-white/75' : 'text-neutral-500'
            }`}
          >
            {product.storeName}
          </span>
        )}
        <h3
          className={`text-[13px] font-semibold leading-snug line-clamp-1 ${
            onDarkSurface ? 'text-white' : 'text-neutral-950'
          }`}
        >
          {product.name}
        </h3>
        {!compact && (
          <StarRatingRow
            rating={product.rating}
            countLabel={product.reviewCountLabel}
            darkStars={!onDarkSurface}
          />
        )}
        <div className="flex items-center gap-1.5 mt-0.5 tabular-nums">
          <span
            className={`text-[13px] font-bold ${
              onDarkSurface ? 'text-white' : 'text-neutral-950'
            }`}
          >
            {formatMarketplaceMoney(
              product.price,
              product.currencyCode,
              product.currencySymbol
            )}
          </span>
          {product.previousPrice && product.previousPrice > product.price && (
            <span
              className={`text-[12px] line-through ${
                onDarkSurface ? 'text-white/55' : 'text-neutral-400'
              }`}
            >
              {formatMarketplaceMoney(
                product.previousPrice,
                product.currencyCode,
                product.currencySymbol
              )}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export const MarketplaceStoreShowcaseCard: React.FC<{
  store: MarketplaceStoreSummary;
}> = ({ store }) => {
  const { navigate } = useMarketplace();
  const [imgIdx, setImgIdx] = useState(0);
  const imgs = store.showcaseImages.length > 0 ? store.showcaseImages : [''];

  return (
    <div
      className="group flex flex-col cursor-pointer"
      onClick={() => navigate(`/m/${encodeURIComponent(store.slug)}`)}
    >
      <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-[#F4F4F6] border border-black/5 shadow-xs">
        <MarketplaceImage
          src={imgs[imgIdx % imgs.length]}
          alt={store.name}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />

        {imgs.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Imagen anterior"
              onClick={(e) => {
                e.stopPropagation();
                setImgIdx((prev) => (prev - 1 + imgs.length) % imgs.length);
              }}
              className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 backdrop-blur flex items-center justify-center text-neutral-900 opacity-0 group-hover:opacity-100 transition-opacity shadow"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Siguiente imagen"
              onClick={(e) => {
                e.stopPropagation();
                setImgIdx((prev) => (prev + 1) % imgs.length);
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 backdrop-blur flex items-center justify-center text-neutral-900 opacity-0 group-hover:opacity-100 transition-opacity shadow"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1">
              {imgs.slice(0, 4).map((_, i) => (
                <span
                  key={i}
                  className={`w-1.5 h-1.5 rounded-full transition-colors ${
                    i === imgIdx % Math.min(4, imgs.length) ? 'bg-white' : 'bg-white/50'
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>

      <div className="mt-2.5 flex items-center gap-2">
        <div className="w-7 h-7 rounded-full overflow-hidden bg-neutral-900 text-white flex items-center justify-center text-[11px] font-bold shrink-0">
          {store.logoUrl ? (
            <MarketplaceImage src={store.logoUrl} alt={store.name} className="w-full h-full object-cover" />
          ) : (
            store.name.slice(0, 2).toUpperCase()
          )}
        </div>
        <div className="flex items-center justify-between gap-2 flex-1 min-w-0">
          <span className="text-[13px] font-semibold text-neutral-950 truncate">
            {store.name}
          </span>
          <span className="text-[12px] font-semibold text-neutral-900 shrink-0 tabular-nums">
            {store.rating.toFixed(1)} ★
          </span>
        </div>
      </div>
    </div>
  );
};

export const MarketplaceStoreStripSection: React.FC<{
  store: MarketplaceStoreSummary;
  products: MarketplaceProduct[];
  subtitle?: string;
}> = ({ store, products, subtitle }) => {
  const { navigate } = useMarketplace();
  const [menuOpen, setMenuOpen] = useState(false);

  if (products.length === 0) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(`/m/${encodeURIComponent(store.slug)}`)}
          className="flex items-center gap-3 text-left group"
        >
          <div className="w-9 h-9 rounded-full overflow-hidden bg-neutral-950 text-white flex items-center justify-center text-xs font-bold shrink-0">
            {store.logoUrl ? (
              <MarketplaceImage src={store.logoUrl} alt={store.name} className="w-full h-full object-cover" />
            ) : (
              store.name.slice(0, 2).toUpperCase()
            )}
          </div>
          <div>
            <h3 className="text-[15px] font-bold text-neutral-950 group-hover:underline">
              {store.name}
            </h3>
            <p className="text-[12px] text-neutral-500 font-medium">
              {subtitle || store.discountBanner || `${store.rating.toFixed(1)} ★ (${store.reviewCountLabel})`}
            </p>
          </div>
        </button>

        <div className="relative">
          <button
            type="button"
            aria-label={`Opciones de ${store.name}`}
            onClick={() => setMenuOpen((v) => !v)}
            className="w-9 h-9 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-600 transition-colors"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>
          {menuOpen && (
            <StoreMoreMenu store={store} onClose={() => setMenuOpen(false)} />
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {products.slice(0, 6).map((prod) => (
          <MarketplaceProductCard key={prod.id} product={prod} hideStoreName />
        ))}
      </div>
    </section>
  );
};

export const CreateCollectionDialog: React.FC = () => {
  const {
    collectionModalProduct,
    closeCreateCollectionModal,
    createCollection,
  } = useMarketplace();

  const [openSignal, setOpenSignal] = useState(false);
  const [name, setName] = useState('');
  const [isPrivate, setIsPrivate] = useState(true);

  React.useEffect(() => {
    if (collectionModalProduct) {
      setOpenSignal(true);
      setName('');
      setIsPrivate(true);
    } else {
      setOpenSignal(false);
    }
  }, [collectionModalProduct]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    createCollection(
      name,
      isPrivate,
      collectionModalProduct?.id !== 'new-empty' ? collectionModalProduct?.id : undefined
    );
    closeCreateCollectionModal();
  };

  return (
    <Dialog
      open={openSignal}
      onOpenChange={(open) => {
        if (!open) closeCreateCollectionModal();
      }}
    >
      <DialogContent className="sm:max-w-[380px] rounded-[28px] p-6 border-0 shadow-[0_24px_60px_rgba(0,0,0,0.18)] bg-white [&>button]:hidden">
        <DialogTitle className="sr-only">Crear colección</DialogTitle>
        <div className="flex items-center justify-between mb-4">
          <button
            type="button"
            onClick={closeCreateCollectionModal}
            aria-label="Volver"
            className="w-9 h-9 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center text-neutral-800 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={closeCreateCollectionModal}
            aria-label="Cerrar"
            className="w-9 h-9 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center text-neutral-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col items-center gap-5">
          <div className="relative w-32 h-32 rounded-2xl bg-[#F4F4F6] overflow-visible">
            <div className="w-full h-full rounded-2xl overflow-hidden">
              {collectionModalProduct?.images?.[0] ? (
                <MarketplaceImage
                  src={collectionModalProduct.images[0]}
                  alt={collectionModalProduct.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-emerald-50 text-[#1e5144]">
                  <Heart className="w-8 h-8 fill-[#1e5144]" />
                </div>
              )}
            </div>
            <span className="absolute -bottom-2 -right-2 w-10 h-10 rounded-full bg-[#1e5144] text-white flex items-center justify-center shadow-lg border-2 border-white">
              <Heart className="w-4 h-4 fill-white" />
            </span>
          </div>

          <div className="w-full relative flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-4 py-1.5 focus-within:border-[#1e5144] focus-within:ring-2 focus-within:ring-[#1e5144]/15">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nombre de la colección"
              autoFocus
              className="flex-1 bg-transparent text-[14px] text-neutral-950 placeholder:text-neutral-400 outline-none py-1.5"
            />
            <div className="relative flex items-center gap-0.5 rounded-full bg-neutral-100 p-1 shrink-0">
              {isPrivate && (
                <div className="absolute -top-9 left-0 -translate-x-1/4 pointer-events-none">
                  <span className="inline-block px-2.5 py-1 rounded-xl bg-neutral-950 text-white text-[11px] font-semibold shadow-md whitespace-nowrap">
                    Privada
                  </span>
                </div>
              )}
              <button
                type="button"
                title="Privada"
                onClick={() => setIsPrivate(true)}
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-all ${
                  isPrivate ? 'bg-white text-neutral-950 shadow-sm' : 'text-neutral-500'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Pública"
                onClick={() => setIsPrivate(false)}
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-all ${
                  !isPrivate ? 'bg-white text-neutral-950 shadow-sm' : 'text-neutral-500'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={!name.trim()}
            className={`w-full py-3 rounded-full text-[14px] font-bold transition-all ${
              name.trim()
                ? 'bg-[#1e5144] hover:bg-[#163f35] text-white shadow-md cursor-pointer'
                : 'bg-neutral-100 text-neutral-400 cursor-not-allowed'
            }`}
          >
            Crear colección
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export const MarketplacePriceTileCard: React.FC<{
  product: MarketplaceProduct;
  className?: string;
  showHeart?: boolean;
}> = ({ product, className = '', showHeart = true }) => {
  const { navigate, isProductSaved, toggleSaveProduct } = useMarketplace();
  const saved = isProductSaved(product.id);

  return (
    <div
      onClick={() => navigate(`/products/${encodeURIComponent(product.id)}`)}
      className={`group relative aspect-square rounded-2xl overflow-hidden bg-[#F4F4F6] border border-black/5 shadow-xs cursor-pointer select-none ${className}`}
    >
      <MarketplaceImage
        src={product.images[0]}
        alt={product.name}
        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
      />
      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-neutral-950/60 backdrop-blur-sm text-white text-[11px] font-bold tabular-nums">
        {formatMarketplaceMoney(product.price, product.currencyCode, product.currencySymbol)}
      </span>
      {showHeart && (
        <button
          type="button"
          aria-label={saved ? 'Quitar de guardados' : 'Guardar producto'}
          onClick={(e) => {
            e.stopPropagation();
            toggleSaveProduct(product.id);
          }}
          className={`absolute right-2 bottom-2 w-7 h-7 rounded-full flex items-center justify-center transition-all ${
            saved
              ? 'bg-[#1e5144] text-white shadow-sm'
              : 'bg-black/30 text-white backdrop-blur-sm hover:bg-black/45'
          }`}
        >
          <Heart className={`w-3.5 h-3.5 ${saved ? 'fill-white' : ''}`} />
        </button>
      )}
    </div>
  );
};
