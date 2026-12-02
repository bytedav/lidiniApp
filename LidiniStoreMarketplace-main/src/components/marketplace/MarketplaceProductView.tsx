import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Flag,
  Heart,
  Mail,
  Minus,
  MoreHorizontal,
  Plus,
  Search,
  Share2,
  Star,
  Store as StoreIcon,
  ThumbsUp,
  Truck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useMarketplace } from '../../context/MarketplaceContext';
import { formatMarketplaceMoney } from '../../services/marketplaceData';
import type { MarketplaceProductVariantOption } from '../../types/marketplace';
import {
  MarketplaceImage,
  MarketplaceProductCard,
  SaveCollectionPopover,
} from './MarketplaceCards';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';

export const MarketplaceProductView: React.FC = () => {
  const {
    route,
    catalog,
    isLoadingCatalog,
    navigate,
    addToCart,
    isProductSaved,
    toggleSaveProduct,
    openCreateCollectionModal,
    followedStoreIds,
    toggleFollowStore,
    reportEntity,
    markProductViewed,
    openStoreCheckout,
  } = useMarketplace();

  const product = useMemo(() => {
    if (!route.productId) return catalog.products[0];
    return catalog.products.find((p) => p.id === route.productId);
  }, [catalog.products, route.productId]);

  const store = useMemo(
    () => catalog.stores.find((s) => s.slug === product?.storeSlug),
    [catalog.stores, product]
  );

  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [selectedVariant, setSelectedVariant] =
    useState<MarketplaceProductVariantOption | undefined>(undefined);
  const [quantity, setQuantity] = useState(1);
  const [justAdded, setJustAdded] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [savePopoverOpen, setSavePopoverOpen] = useState(false);
  const [descExpanded, setDescExpanded] = useState(true);
  const [descSheetOpen, setDescSheetOpen] = useState(false);
  const [reviewsSheetOpen, setReviewsSheetOpen] = useState(false);
  const [reviewSearch, setReviewSearch] = useState('');
  const [reviewStarFilter, setReviewStarFilter] = useState<number | null>(null);
  const [reviewSort, setReviewSort] = useState<'helpful' | 'recent'>('helpful');
  const [helpfulVotes, setHelpfulVotes] = useState<Record<string, boolean>>({});
  const [policySheetMode, setPolicySheetMode] = useState<'return' | 'shipping' | null>(
    null
  );

  useEffect(() => {
    if (!product) return;
    markProductViewed(product.id);
    setActiveImageIdx(0);
    setQuantity(1);
    setJustAdded(false);
    setSavePopoverOpen(false);
    const matchingVar =
      (route.variantId && product.variants?.find((v) => v.id === route.variantId)) ||
      product.variants?.[0];
    setSelectedVariant(matchingVar);
  }, [product, route.variantId, markProductViewed]);

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    return catalog.products
      .filter((p) => p.id !== product.id)
      .sort(
        (a, b) =>
          Number(b.categoryId === product.categoryId) -
          Number(a.categoryId === product.categoryId)
      )
      .slice(0, 10);
  }, [catalog.products, product]);

  const gallery = useMemo(() => {
    if (!product) return [''];
    const base = [...product.images];
    if (selectedVariant?.imageUrl && !base.includes(selectedVariant.imageUrl)) {
      base.unshift(selectedVariant.imageUrl);
    }
    return base.length > 0 ? base : [''];
  }, [product, selectedVariant]);

  const productReviews = useMemo(() => {
    if (!product) return [];
    const storeReviews = store?.reviews || [];
    if (storeReviews.length >= 2) return storeReviews;
    return [
      ...storeReviews,
      {
        id: `rev-p1-${product.id}`,
        author: 'Camila R.',
        initial: 'C',
        timeAgo: 'Hace 3 días',
        rating: 5,
        productName: product.name,
        productImage: product.images[0] || '',
        comment: `Excelente calidad y acabado de ${product.name}. Llegó súper rápido y bien protegido.`,
        helpfulCount: 14,
      },
      {
        id: `rev-p2-${product.id}`,
        author: 'Diego M.',
        initial: 'D',
        timeAgo: 'Hace 1 semana',
        rating: 5,
        productName: product.name,
        productImage: product.images[0] || '',
        comment: 'Tal como en las fotos, definitivamente volvería a comprar en esta tienda.',
        helpfulCount: 9,
      },
    ];
  }, [product, store?.reviews]);

  const filteredModalReviews = useMemo(() => {
    let list = [...productReviews];
    const t = reviewSearch.trim().toLowerCase();
    if (t) {
      list = list.filter(
        (r) => r.comment.toLowerCase().includes(t) || r.author.toLowerCase().includes(t)
      );
    }
    if (reviewStarFilter !== null) {
      list = list.filter((r) => r.rating === reviewStarFilter);
    }
    if (reviewSort === 'helpful') {
      list.sort((a, b) => b.helpfulCount - a.helpfulCount);
    }
    return list;
  }, [productReviews, reviewSearch, reviewStarFilter, reviewSort]);

  if (!product) {
    if (isLoadingCatalog) {
      return (
        <div className="max-w-[960px] mx-auto px-4 py-20 text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-full border-2 border-[#1e5144]/25 border-t-[#1e5144] animate-spin" />
          <p className="text-[14px] text-neutral-500">Cargando producto...</p>
        </div>
      );
    }
    return (
      <div className="max-w-[960px] mx-auto px-4 py-20 text-center">
        <h1 className="text-[22px] font-bold">Producto no disponible</h1>
        <button
          type="button"
          onClick={() => navigate('/marketplace')}
          className="mt-4 px-5 py-2.5 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[14px] font-semibold"
        >
          Explorar Marketplace
        </button>
      </div>
    );
  }

  const activePrice = selectedVariant ? selectedVariant.price : product.price;
  const activePrevPrice = selectedVariant
    ? selectedVariant.previousPrice
    : product.previousPrice;
  const activeInStock = selectedVariant ? selectedVariant.inStock : product.inStock;
  const saved = isProductSaved(product.id);
  const isFollowing = store ? followedStoreIds.includes(store.id) : false;

  const handleAdd = () => {
    addToCart(product, { variant: selectedVariant, quantity });
    setJustAdded(true);
    toast.success('Agregado al carrito');
    window.setTimeout(() => setJustAdded(false), 2400);
  };

  const handleBuyNow = () => {
    addToCart(product, { variant: selectedVariant, quantity });
    openStoreCheckout(product.storeSlug);
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/products/${encodeURIComponent(product.id)}`
      );
      toast.success('Enlace del producto copiado');
    } catch {
      toast('Enlace listo para compartir');
    }
  };

  return (
    <div className="max-w-[1220px] mx-auto px-4 sm:px-6 pt-4 sm:pt-6 space-y-12">
      {/* Mobile Top Store Bar ("Visitar tienda") */}
      <div className="lg:hidden flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(`/m/${encodeURIComponent(product.storeSlug)}`)}
          className="flex items-center gap-2.5 min-w-0 text-left"
        >
          <div className="w-10 h-10 rounded-full overflow-hidden bg-neutral-950 text-white text-[12px] font-bold flex items-center justify-center shrink-0 border border-black/5">
            {product.storeLogoUrl ? (
              <MarketplaceImage src={product.storeLogoUrl} alt={product.storeName} />
            ) : (
              product.storeName.slice(0, 2).toUpperCase()
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[14px] font-bold text-neutral-950 truncate">{product.storeName}</p>
            <p className="text-[12px] font-semibold text-neutral-700 inline-flex items-center gap-1 tabular-nums">
              <span>{product.storeRating.toFixed(1)}</span>
              <Star className="w-3 h-3 fill-neutral-950 text-neutral-950" />
              <span className="text-neutral-500">({product.storeReviewCountLabel})</span>
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate(`/m/${encodeURIComponent(product.storeSlug)}`)}
          className="px-4 py-1.5 rounded-full border border-neutral-200 bg-white hover:bg-neutral-50 text-[13px] font-bold text-neutral-950 shrink-0"
        >
          Visitar tienda
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-12 items-start">
        {/* Mobile Horizontal Peeking Gallery */}
        <div className="lg:hidden -mx-4 px-4 flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-1">
          {gallery.map((img, i) => (
            <div
              key={`mgal-${img}-${i}`}
              className="w-[78vw] shrink-0 snap-center aspect-square rounded-[26px] overflow-hidden bg-[#F4F4F6] border border-black/5"
            >
              <MarketplaceImage src={img} alt={`${product.name} vista ${i + 1}`} />
            </div>
          ))}
        </div>

        {/* Desktop Left Gallery: Vertical Thumbnails + Main Rounded Viewer */}
        <div className="hidden lg:flex lg:col-span-7 flex-row gap-4 lg:sticky lg:top-8">
          {gallery.length > 1 && (
            <div className="flex flex-col gap-2.5">
              {gallery.map((img, i) => (
                <button
                  key={`${img}-${i}`}
                  type="button"
                  onClick={() => setActiveImageIdx(i)}
                  className={`w-[70px] h-[70px] rounded-2xl overflow-hidden bg-[#F4F4F6] shrink-0 transition-all ${
                    i === activeImageIdx
                      ? 'ring-2 ring-neutral-950 ring-offset-2'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  <MarketplaceImage src={img} alt={`${product.name} vista ${i + 1}`} />
                </button>
              ))}
            </div>
          )}

          <div className="relative flex-1 aspect-square rounded-[28px] overflow-hidden bg-[#F4F4F6]">
            <MarketplaceImage
              src={gallery[activeImageIdx % gallery.length]}
              alt={product.name}
            />
            {gallery.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Imagen anterior"
                  onClick={() =>
                    setActiveImageIdx(
                      (prev) => (prev - 1 + gallery.length) % gallery.length
                    )
                  }
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white shadow-md flex items-center justify-center text-neutral-900"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label="Siguiente imagen"
                  onClick={() =>
                    setActiveImageIdx((prev) => (prev + 1) % gallery.length)
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white shadow-md flex items-center justify-center text-neutral-900"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Right Details Column */}
        <div className="lg:col-span-5 space-y-5">
          {/* Store Row (Desktop) + More Menu */}
          <div className="flex items-center justify-between gap-3 relative">
            <button
              type="button"
              onClick={() => navigate(`/m/${encodeURIComponent(product.storeSlug)}`)}
              className="hidden lg:flex items-center gap-2.5 group"
            >
              <div className="w-8 h-8 rounded-full overflow-hidden bg-neutral-950 text-white text-[11px] font-bold flex items-center justify-center">
                {product.storeLogoUrl ? (
                  <MarketplaceImage
                    src={product.storeLogoUrl}
                    alt={product.storeName}
                  />
                ) : (
                  product.storeName.slice(0, 2).toUpperCase()
                )}
              </div>
              <span className="text-[14px] font-bold text-neutral-950 group-hover:underline">
                {product.storeName}
              </span>
            </button>

            <h1 className="lg:hidden text-[22px] font-extrabold tracking-tight leading-tight text-neutral-950 flex-1">
              {product.name}
            </h1>

            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Más opciones"
              className="w-9 h-9 rounded-full bg-neutral-100 lg:bg-transparent hover:bg-neutral-100 flex items-center justify-center text-neutral-700 shrink-0"
            >
              <MoreHorizontal className="w-5 h-5" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-10 z-30 w-60 rounded-2xl bg-white shadow-[0_14px_40px_rgba(0,0,0,0.15)] border border-black/5 p-2">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    navigate(`/m/${encodeURIComponent(product.storeSlug)}`);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-neutral-900 hover:bg-neutral-100"
                >
                  <Mail className="w-4 h-4 text-neutral-600" />
                  <span>Contactar a {product.storeName}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    reportEntity(product.name);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-[#DC2626] hover:bg-red-50"
                >
                  <Flag className="w-4 h-4" />
                  <span>Denunciar producto</span>
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <h1 className="hidden lg:block text-[30px] font-extrabold tracking-tight leading-tight text-neutral-950">
              {product.name}
            </h1>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setReviewsSheetOpen(true)}
                className="flex items-center gap-1.5"
              >
                <div className="flex items-center gap-0.5">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <Star
                      key={idx}
                      className="w-3.5 h-3.5 fill-neutral-950 text-neutral-950"
                    />
                  ))}
                </div>
                <span className="text-[13px] font-semibold text-neutral-900 underline underline-offset-2">
                  {product.reviewCountLabel} calificaciones
                </span>
              </button>

              {product.monthlyPurchasesLabel && (
                <span className="px-2.5 py-1 rounded-full bg-neutral-100 text-[11px] font-semibold text-neutral-700">
                  {product.monthlyPurchasesLabel}
                </span>
              )}
            </div>
          </div>

          {/* Price Row */}
          <div className="flex flex-wrap items-center gap-2.5 tabular-nums">
            <span className="text-[22px] font-extrabold text-neutral-950">
              {formatMarketplaceMoney(
                activePrice,
                product.currencyCode,
                product.currencySymbol
              )}
            </span>
            {activePrevPrice && activePrevPrice > activePrice && (
              <span className="text-[16px] text-neutral-400 line-through">
                {formatMarketplaceMoney(
                  activePrevPrice,
                  product.currencyCode,
                  product.currencySymbol
                )}
              </span>
            )}
            {typeof product.discountPercent === 'number' &&
              product.discountPercent > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-neutral-950 text-white text-[11px] font-bold">
                  {product.discountPercent}% de descuento
                </span>
              )}
            {!activeInStock && (
              <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-[#DC2626] text-[11px] font-bold">
                Agotado
              </span>
            )}
          </div>

          {/* Variant Selector */}
          {product.variants && product.variants.length > 0 && (
            <div className="space-y-2.5 pt-1">
              <div className="text-[13px] font-bold text-neutral-900">
                {product.variantLabel || 'Opción'}:{' '}
                <span className="font-medium text-neutral-600">
                  {selectedVariant?.name}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((v) => {
                  const isActive = selectedVariant?.id === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVariant(v)}
                      className={`flex items-center gap-2 px-3.5 py-2 rounded-full border text-[13px] font-semibold transition-all ${
                        isActive
                          ? 'border-neutral-950 bg-neutral-950 text-white'
                          : 'border-neutral-200 bg-white text-neutral-800 hover:border-neutral-400'
                      }`}
                    >
                      {v.swatchColor && (
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                          style={{ backgroundColor: v.swatchColor }}
                        />
                      )}
                      <span>{v.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quantity + Primary CTAs */}
          {activeInStock ? (
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-bold text-neutral-900">Cantidad</span>
                <div className="inline-flex items-center gap-3 rounded-full border border-neutral-200 bg-white px-2.5 py-1">
                  <button
                    type="button"
                    aria-label="Reducir cantidad"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="w-7 h-7 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-800"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[14px] font-bold tabular-nums min-w-[20px] text-center">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Aumentar cantidad"
                    onClick={() => setQuantity((q) => Math.min(25, q + 1))}
                    className="w-7 h-7 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleBuyNow}
                  className="py-3.5 px-5 rounded-full bg-neutral-950 hover:bg-neutral-800 text-white text-[14px] font-bold transition-colors"
                >
                  Comprar ahora
                </button>
                <button
                  type="button"
                  onClick={handleAdd}
                  className={`py-3.5 px-5 rounded-full text-[14px] font-bold transition-all inline-flex items-center justify-center gap-1.5 ${
                    justAdded
                      ? 'bg-[#163f35] text-white shadow-md'
                      : 'bg-[#1e5144] hover:bg-[#163f35] text-white shadow-sm'
                  }`}
                >
                  {justAdded ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Agregado al carrito</span>
                    </>
                  ) : (
                    <span>Agregar al carrito</span>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              <div className="rounded-2xl bg-neutral-100 p-4 text-[13px] text-neutral-700 leading-relaxed">
                Este producto está temporalmente agotado. Guárdalo en tus colecciones para recibir novedades de reposición.
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!saved) toggleSaveProduct(product.id);
                  openCreateCollectionModal(product);
                }}
                className="w-full py-3.5 px-5 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[14px] font-bold"
              >
                Agregar a artículos guardados
              </button>
            </div>
          )}

          {/* Secondary Actions (Full-width subscribe + 2 equal pills below) */}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => {
                setSubscribed((v) => !v);
                toast.success(
                  subscribed
                    ? `Suscripción cancelada en ${product.storeName}`
                    : `Suscrito a novedades de ${product.storeName}`
                );
              }}
              className={`w-full py-2.5 px-4 rounded-full text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                subscribed
                  ? 'border border-[#1e5144] bg-emerald-50 text-[#1e5144]'
                  : 'bg-[#F4F4F6] hover:bg-neutral-200/80 text-neutral-900'
              }`}
            >
              <Bell className="w-4 h-4" />
              <span>
                {subscribed
                  ? `Suscrito en ${product.storeName}`
                  : `Suscribirse en ${product.storeName}`}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2.5 relative">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    if (!saved) toggleSaveProduct(product.id);
                    setSavePopoverOpen((v) => !v);
                  }}
                  className={`w-full py-2.5 px-4 rounded-full text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    saved
                      ? 'bg-[#1e5144] text-white'
                      : 'bg-[#F4F4F6] hover:bg-neutral-200/80 text-neutral-900'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${saved ? 'fill-white' : 'fill-neutral-900 text-neutral-900'}`} />
                  <span>{saved ? 'Guardados' : 'Guardar'}</span>
                </button>

                {savePopoverOpen && (
                  <div className="relative">
                    <SaveCollectionPopover
                      product={product}
                      onClose={() => setSavePopoverOpen(false)}
                    />
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleShare}
                className="w-full py-2.5 px-4 rounded-full bg-[#F4F4F6] hover:bg-neutral-200/80 text-[13px] font-semibold text-neutral-900 inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Share2 className="w-4 h-4" />
                <span>Compartir</span>
              </button>
            </div>
          </div>

          {/* Description Accordion Card */}
          <div className="rounded-3xl bg-[#F7F7F8] p-5 space-y-2.5">
            <button
              type="button"
              onClick={() => setDescExpanded((v) => !v)}
              className="w-full flex items-center justify-between text-left"
            >
              <h2 className="text-[15px] font-bold text-neutral-950">Descripción</h2>
              <ChevronDown
                className={`w-4 h-4 text-neutral-600 transition-transform ${
                  descExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>
            {descExpanded && (
              <>
                <p className="text-[13px] text-neutral-700 leading-relaxed line-clamp-3">
                  {product.description}
                </p>
                <button
                  type="button"
                  onClick={() => setDescSheetOpen(true)}
                  className="text-[13px] font-bold text-neutral-950 underline underline-offset-2"
                >
                  Leer más
                </button>
              </>
            )}
          </div>

          {/* Inline Reseñas Histogram & Preview Card */}
          <div className="rounded-3xl bg-[#F7F7F8] p-5 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-[15px] font-bold text-neutral-950">Reseñas</h2>
                <p className="text-2xl font-extrabold text-neutral-950 tabular-nums mt-0.5">
                  {product.rating.toFixed(1)}
                </p>
                <div className="flex items-center gap-0.5 mt-0.5">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <Star key={idx} className="w-3 h-3 fill-neutral-950 text-neutral-950" />
                  ))}
                </div>
                <p className="text-[11px] text-neutral-500 mt-1">
                  {product.reviewCountLabel} calificaciones
                </p>
              </div>
              <div className="flex-1 space-y-1 max-w-[200px]">
                {[5, 4, 3, 2, 1].map((stars, idx) => {
                  const pct = [82, 12, 4, 1, 1][idx];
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

            <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
              {productReviews.slice(0, 3).map((rev) => (
                <div
                  key={`inl-${rev.id}`}
                  className="w-[220px] shrink-0 rounded-2xl bg-white p-3.5 border border-black/5 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-bold text-neutral-950">{rev.author}</span>
                    <span className="text-[11px] text-neutral-400">{rev.timeAgo}</span>
                  </div>
                  <div className="flex items-center gap-0.5">
                    {[0, 1, 2, 3, 4].map((idx) => (
                      <Star
                        key={idx}
                        className={`w-3 h-3 ${
                          idx < rev.rating ? 'fill-neutral-950 text-neutral-950' : 'text-neutral-300'
                        }`}
                      />
                    ))}
                  </div>
                  <p className="text-[12px] text-neutral-700 line-clamp-2">{rev.comment}</p>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setReviewsSheetOpen(true)}
              className="w-full py-2.5 rounded-full bg-white hover:bg-neutral-100 text-[13px] font-bold text-neutral-950 border border-black/5 transition-colors"
            >
              Leer más reseñas
            </button>
          </div>

          {/* Shipping & Returns Card */}
          <div className="rounded-3xl bg-[#F7F7F8] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-neutral-700" />
              <h2 className="text-[15px] font-bold text-neutral-950">
                Entrega y devoluciones
              </h2>
            </div>
            <p className="text-[13px] text-neutral-600 leading-relaxed">
              Vendido y enviado directamente por{' '}
              <strong className="text-neutral-900">{product.storeName}</strong> con seguimiento en vivo.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPolicySheetMode('return')}
                className="px-3.5 py-1.5 rounded-full bg-white hover:bg-neutral-100 text-[12px] font-semibold text-neutral-900 shadow-2xs"
              >
                Política de devolución
              </button>
              <button
                type="button"
                onClick={() => setPolicySheetMode('shipping')}
                className="px-3.5 py-1.5 rounded-full bg-white hover:bg-neutral-100 text-[12px] font-semibold text-neutral-900 shadow-2xs"
              >
                Política de envío
              </button>
            </div>
          </div>

          {/* Store Card */}
          {store && (
            <div className="rounded-3xl border border-neutral-200/80 bg-white p-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => navigate(`/m/${encodeURIComponent(store.slug)}`)}
                className="flex items-center gap-3 text-left min-w-0"
              >
                <div className="w-11 h-11 rounded-full overflow-hidden bg-neutral-950 text-white text-[13px] font-bold flex items-center justify-center shrink-0">
                  {store.logoUrl ? (
                    <MarketplaceImage src={store.logoUrl} alt={store.name} />
                  ) : (
                    store.name.slice(0, 2).toUpperCase()
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-[14px] font-bold text-neutral-950 truncate">
                    {store.name}
                  </p>
                  <p className="text-[12px] text-neutral-500">
                    {store.rating.toFixed(1)} ★ ({store.reviewCountLabel})
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleFollowStore(store)}
                  className={`px-4 py-2 rounded-full text-[12px] font-bold transition-colors ${
                    isFollowing
                      ? 'bg-[#1e5144] text-white'
                      : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-900'
                  }`}
                >
                  {isFollowing ? 'Siguiendo' : 'Seguir'}
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/m/${encodeURIComponent(store.slug)}`)}
                  aria-label={`Visitar ${store.name}`}
                  className="w-9 h-9 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center text-neutral-800"
                >
                  <StoreIcon className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Store Offer Banner + También te podría gustar */}
      {relatedProducts.length > 0 && (
        <section className="space-y-6 pt-4 border-t border-neutral-100">
          {store && (
            <div
              onClick={() => navigate(`/m/${encodeURIComponent(store.slug)}`)}
              className="relative rounded-[26px] overflow-hidden p-5 sm:p-6 text-white flex items-center justify-between gap-4 cursor-pointer"
              style={{
                background: `linear-gradient(135deg, ${store.themeColor || '#1e5144'} 0%, #111827 100%)`,
              }}
            >
              <div className="space-y-1 min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-white/75">
                  {store.discountBanner || 'Oferta de tienda'}
                </p>
                <h3 className="text-xl sm:text-2xl font-extrabold truncate">{store.name}</h3>
                <p className="text-[12px] text-white/85">
                  ★ {store.rating.toFixed(1)} ({store.reviewCountLabel})
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFollowStore(store);
                }}
                className={`px-5 py-2 rounded-full text-[13px] font-bold shrink-0 transition-colors ${
                  isFollowing
                    ? 'bg-white text-neutral-950'
                    : 'bg-white/20 hover:bg-white/30 text-white backdrop-blur'
                }`}
              >
                {isFollowing ? 'Siguiendo' : 'Seguir'}
              </button>
            </div>
          )}

          <h2 className="text-[20px] font-bold tracking-tight text-neutral-950">
            También te podría gustar
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {relatedProducts.map((prod) => (
              <MarketplaceProductCard key={prod.id} product={prod} />
            ))}
          </div>
        </section>
      )}

      {/* Slide-Over Descripción Sheet */}
      <Sheet open={descSheetOpen} onOpenChange={setDescSheetOpen}>
        <SheetContent
          side="right"
          showCloseButton={false}
          className="w-full sm:max-w-[440px] bg-white text-neutral-950 p-6 overflow-y-auto"
        >
          <div className="flex items-center justify-between mb-6">
            <SheetTitle className="text-[18px] font-bold">Descripción</SheetTitle>
            <button
              type="button"
              onClick={() => setDescSheetOpen(false)}
              className="w-9 h-9 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="space-y-5">
            <div>
              <p className="text-[12px] font-semibold text-[#1e5144] mb-1">
                {product.storeName}
              </p>
              <h3 className="text-[17px] font-bold text-neutral-950">{product.name}</h3>
            </div>
            <p className="text-[14px] text-neutral-700 leading-relaxed whitespace-pre-line">
              {product.description}
            </p>
            <div className="rounded-2xl bg-[#F7F7F8] p-4 space-y-2">
              <h4 className="text-[13px] font-bold text-neutral-950">
                Detalles destacados
              </h4>
              <ul className="space-y-1.5 text-[13px] text-neutral-700 list-disc pl-4">
                <li>Producto original vendido directamente por {product.storeName}.</li>
                <li>Protección al comprador y seguimiento en tiempo real en Lidini.</li>
                <li>
                  {activeInStock
                    ? 'Disponible para despacho inmediato.'
                    : 'Temporalmente sin existencias.'}
                </li>
              </ul>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Slide-Over Políticas Sheet */}
      <Sheet
        open={policySheetMode !== null}
        onOpenChange={(open) => {
          if (!open) setPolicySheetMode(null);
        }}
      >
        <SheetContent
          side="right"
          showCloseButton={false}
          className="w-full sm:max-w-[440px] bg-white text-neutral-950 p-6 overflow-y-auto"
        >
          <div className="flex items-center justify-between mb-6">
            <SheetTitle className="text-[18px] font-bold">
              {policySheetMode === 'return'
                ? 'Política de devolución'
                : 'Política de envío'}
            </SheetTitle>
            <button
              type="button"
              onClick={() => setPolicySheetMode(null)}
              className="w-9 h-9 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="space-y-5 text-[14px] text-neutral-700 leading-relaxed">
            <div className="flex items-center gap-3 pb-3 border-b border-neutral-100">
              <div className="w-10 h-10 rounded-full overflow-hidden bg-neutral-950 text-white text-[12px] font-bold flex items-center justify-center shrink-0">
                {product.storeLogoUrl ? (
                  <MarketplaceImage src={product.storeLogoUrl} alt={product.storeName} />
                ) : (
                  product.storeName.slice(0, 2).toUpperCase()
                )}
              </div>
              <div>
                <p className="font-bold text-neutral-950">{product.storeName}</p>
                <p className="text-[12px] text-neutral-500">Tienda verificada en Lidini</p>
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="text-[14px] font-bold text-neutral-950">
                {policySheetMode === 'return'
                  ? 'Condiciones de devolución y cambio'
                  : 'Tiempos de procesamiento y entrega'}
              </h4>
              <p>
                {policySheetMode === 'return'
                  ? store?.returnPolicy ||
                    'Aceptamos devoluciones y cambios dentro de los 14 días posteriores a la entrega con el producto sin usar y en su empaque original.'
                  : store?.shippingPolicy ||
                    'Los pedidos se procesan en 24 horas hábiles y cuentan con seguimiento en tiempo real desde la sección Pedidos.'}
              </p>
              <ul className="space-y-1.5 text-[13px] text-neutral-600 list-disc pl-4 pt-1">
                {policySheetMode === 'return' ? (
                  <>
                    <li>Conserva el comprobante de pedido en tu cuenta de Lidini.</li>
                    <li>El reembolso se procesa al mismo método de pago en 3–5 días hábiles.</li>
                  </>
                ) : (
                  <>
                    <li>Recibirás notificaciones automáticas cuando el paquete esté en ruta.</li>
                    <li>Garantizamos que la entrega no acarreará cargos adicionales ocultos.</li>
                  </>
                )}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => {
                setPolicySheetMode(null);
                navigate(`/m/${encodeURIComponent(product.storeSlug)}`);
              }}
              className="w-full py-3 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[14px] font-bold transition-colors"
            >
              Visitar {product.storeName}
            </button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Full Searchable & Filterable Reviews Sheet */}
      <Sheet open={reviewsSheetOpen} onOpenChange={setReviewsSheetOpen}>
        <SheetContent
          side="right"
          showCloseButton={false}
          className="w-full sm:max-w-[460px] bg-white text-neutral-950 p-6 overflow-y-auto"
        >
          <div className="flex items-center justify-between mb-5">
            <SheetTitle className="text-[18px] font-bold">Reseñas</SheetTitle>
            <button
              type="button"
              onClick={() => setReviewsSheetOpen(false)}
              className="w-9 h-9 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-5">
            <div className="rounded-3xl bg-[#F7F7F8] p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-3xl font-extrabold text-neutral-950 tabular-nums">
                  {product.rating.toFixed(1)}
                </p>
                <div className="flex items-center gap-0.5 mt-1">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <Star key={idx} className="w-3.5 h-3.5 fill-neutral-950 text-neutral-950" />
                  ))}
                </div>
                <p className="text-[12px] text-neutral-500 mt-1">
                  {product.reviewCountLabel} calificaciones
                </p>
              </div>
              <div className="flex-1 space-y-1">
                {[5, 4, 3, 2, 1].map((stars, idx) => {
                  const pct = [82, 12, 4, 1, 1][idx];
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
                value={reviewSearch}
                onChange={(e) => setReviewSearch(e.target.value)}
                placeholder="Buscar reseñas"
                className="flex-1 bg-transparent text-[13px] text-neutral-950 outline-none"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              <button
                type="button"
                onClick={() =>
                  setReviewSort((prev) => (prev === 'helpful' ? 'recent' : 'helpful'))
                }
                className="px-3.5 py-1.5 rounded-full bg-neutral-950 text-white text-[12px] font-semibold inline-flex items-center gap-1 shrink-0"
              >
                <span>{reviewSort === 'helpful' ? 'Más útil' : 'Más recientes'}</span>
                <ChevronDown className="w-3 h-3" />
              </button>

              <button
                type="button"
                onClick={() => setReviewStarFilter(null)}
                className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold shrink-0 ${
                  reviewStarFilter === null
                    ? 'bg-[#1e5144] text-white'
                    : 'bg-neutral-100 text-neutral-800'
                }`}
              >
                Todo
              </button>
              {[5, 4, 3, 2, 1].map((s) => (
                <button
                  key={`sf-${s}`}
                  type="button"
                  onClick={() => setReviewStarFilter(reviewStarFilter === s ? null : s)}
                  className={`px-3 py-1.5 rounded-full text-[12px] font-semibold shrink-0 ${
                    reviewStarFilter === s
                      ? 'bg-[#1e5144] text-white'
                      : 'bg-neutral-100 text-neutral-800'
                  }`}
                >
                  {s} ★
                </button>
              ))}
            </div>

            <div className="space-y-3">
              {filteredModalReviews.length === 0 ? (
                <p className="text-center text-[13px] text-neutral-500 py-6">
                  No hay reseñas que coincidan con tu filtro.
                </p>
              ) : (
                filteredModalReviews.map((rev) => (
                  <div
                    key={`mrev-${rev.id}`}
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
                ))
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
};
