import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  LayoutGrid,
  Plus,
  Search,
  Sparkles,
  Star,
} from 'lucide-react';
import { toast } from 'sonner';
import { readAndResizeImageFile, useMarketplace } from '../../context/MarketplaceContext';
import { formatMarketplaceMoney } from '../../services/marketplaceData';
import {
  MarketplaceImage,
  MarketplacePriceTileCard,
  MarketplaceProductCard,
  MarketplaceStoreShowcaseCard,
  MarketplaceStoreStripSection,
} from './MarketplaceCards';
import { LidiniMarketplaceEmblem } from './MarketplaceShell';

export const MarketplaceHome: React.FC = () => {
  const {
    catalog,
    isLoadingCatalog,
    navigate,
    hiddenStoreIds,
    cartItems,
    recentlyViewedIds,
    searchQuery,
    openMobileSearch,
    setVisualSearchImage,
  } = useMarketplace();

  const [heroIndex, setHeroIndex] = useState(0);
  const [mobilePlusMenuOpen, setMobilePlusMenuOpen] = useState(false);
  const [showAllMobileCats, setShowAllMobileCats] = useState(false);
  const mobileHomeMenuRef = useRef<HTMLDivElement>(null);
  const mobileHomeGalleryRef = useRef<HTMLInputElement>(null);
  const mobileHomeCameraRef = useRef<HTMLInputElement>(null);

  const handleMobileHomeImage = async (file?: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await readAndResizeImageFile(file);
      setVisualSearchImage(dataUrl);
      setMobilePlusMenuOpen(false);
      openMobileSearch('default');
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo cargar la imagen seleccionada.');
    }
  };

  useEffect(() => {
    const handleOut = (e: MouseEvent) => {
      if (mobileHomeMenuRef.current && !mobileHomeMenuRef.current.contains(e.target as Node)) {
        setMobilePlusMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOut);
    return () => document.removeEventListener('mousedown', handleOut);
  }, []);

  useEffect(() => {
    if (catalog.heroSlides.length <= 1) return;
    const timer = window.setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % catalog.heroSlides.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [catalog.heroSlides.length]);

  const visibleStores = useMemo(
    () => catalog.stores.filter((s) => !hiddenStoreIds.includes(s.id)),
    [catalog.stores, hiddenStoreIds]
  );

  const visibleProducts = useMemo(
    () => catalog.products.filter((p) => !hiddenStoreIds.includes(p.storeId)),
    [catalog.products, hiddenStoreIds]
  );

  const bestsellers = useMemo(
    () => visibleProducts.filter((p) => p.isBestseller).slice(0, 6),
    [visibleProducts]
  );

  const topRated = useMemo(() => {
    const usedIds = new Set(bestsellers.slice(0, 3).map((p) => p.id));
    const distinct = visibleProducts.filter((p) => p.isTopRated && !usedIds.has(p.id));
    const merged = [...distinct, ...visibleProducts.filter((p) => usedIds.has(p.id))];
    return merged.slice(0, 6);
  }, [visibleProducts, bestsellers]);

  const activeSlide = catalog.heroSlides[heroIndex % Math.max(1, catalog.heroSlides.length)];

  const spotlightProducts = useMemo(() => {
    if (!activeSlide?.spotlightProductIds) return [];
    return activeSlide.spotlightProductIds
      .map((id) => visibleProducts.find((p) => p.id === id))
      .filter(Boolean);
  }, [activeSlide, visibleProducts]);

  const highlightCategories = useMemo(() => {
    const populated = catalog.categories.filter((cat) =>
      cat.id === 'holiday-deals'
        ? visibleProducts.some((p) => p.discountPercent && p.discountPercent > 0)
        : visibleProducts.some((p) => p.categoryId === cat.id)
    );
    return (populated.length > 0 ? populated : catalog.categories).slice(0, 8);
  }, [catalog.categories, visibleProducts]);

  const dynamicBentoCategories = useMemo(() => {
    return catalog.categories
      .filter((c) => c.id !== 'holiday-deals' && c.subcategories.length > 0)
      .slice(0, 4);
  }, [catalog.categories]);

  const continueCartGroup = useMemo(() => {
    if (cartItems.length === 0) return null;
    const first = cartItems[0];
    const items = cartItems.filter((it) => it.storeSlug === first.storeSlug);
    const store = catalog.stores.find((s) => s.slug === first.storeSlug);
    const subtotal = items.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
    const totalCount = items.reduce((s, it) => s + it.quantity, 0);
    return {
      storeSlug: first.storeSlug,
      storeName: first.storeName,
      storeLogo: store?.logoUrl,
      subtotal,
      currencyCode: first.currencyCode,
      currencySymbol: first.currencySymbol,
      totalCount,
      coverImage: items[0]?.imageUrl,
    };
  }, [cartItems, catalog.stores]);

  const continueMiniProducts = useMemo(() => {
    const recents = recentlyViewedIds
      .map((id) => visibleProducts.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    if (recents.length >= 3) return recents.slice(0, 6);
    const merged = [...recents];
    for (const p of visibleProducts) {
      if (!merged.some((m) => m.id === p.id)) merged.push(p);
      if (merged.length >= 6) break;
    }
    return merged;
  }, [recentlyViewedIds, visibleProducts]);

  return (
    <div className="max-w-[1380px] mx-auto px-4 md:px-6 pt-4 md:pt-5 space-y-8 md:space-y-10">
      {/* Mobile Top Brand Wordmark & Search Trigger Bar */}
      <div className="md:hidden space-y-3.5">
        <div className="text-center pt-1">
          <span className="text-[26px] font-black tracking-tight text-[#1e5144] leading-none">
            lidini
          </span>
        </div>

        <input
          ref={mobileHomeCameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void handleMobileHomeImage(file);
          }}
        />
        <input
          ref={mobileHomeGalleryRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void handleMobileHomeImage(file);
          }}
        />

        <div ref={mobileHomeMenuRef} className="relative">
          <div className="flex items-center gap-2.5 pl-4 pr-2 py-2 rounded-full bg-white shadow-[0_6px_26px_rgba(0,0,0,0.08)] border border-black/8">
            <button
              type="button"
              onClick={() => openMobileSearch('default')}
              className="flex items-center gap-2.5 flex-1 text-left py-1"
            >
              <Search className="w-4 h-4 text-neutral-500 shrink-0" />
              <span className="text-[14px] text-neutral-500 truncate">
                {searchQuery || '¿Qué quieres comprar hoy?'}
              </span>
            </button>
            <button
              type="button"
              aria-label="Opciones de búsqueda visual"
              onClick={() => setMobilePlusMenuOpen((v) => !v)}
              className="w-8 h-8 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center text-neutral-800 shrink-0"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {mobilePlusMenuOpen && (
            <div className="absolute right-0 top-full mt-2 z-30 w-48 rounded-2xl bg-white shadow-[0_14px_40px_rgba(0,0,0,0.16)] border border-black/5 p-1.5 space-y-0.5">
              <button
                type="button"
                onClick={() => mobileHomeGalleryRef.current?.click()}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-neutral-900 hover:bg-neutral-100 text-left"
              >
                <ImageIcon className="w-4 h-4 text-[#1e5144]" />
                <span>Subir imagen</span>
              </button>
              <button
                type="button"
                onClick={() => mobileHomeCameraRef.current?.click()}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-neutral-900 hover:bg-neutral-100 text-left"
              >
                <Camera className="w-4 h-4 text-[#1e5144]" />
                <span>Tomar foto</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Horizontal Category Icon Strip */}
      {catalog.categories.length > 0 && (
        <div className="flex items-center justify-center">
          <div className="flex items-center gap-4 md:gap-6 overflow-x-auto no-scrollbar py-1 px-2 max-w-full">
            {catalog.categories.slice(0, 12).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => navigate(`/categories/${encodeURIComponent(cat.id)}`)}
              className="flex items-center gap-2 shrink-0 group py-1"
            >
              <div className="w-8 h-8 rounded-full overflow-hidden bg-neutral-100 border border-black/5 shrink-0">
                <MarketplaceImage src={cat.iconImage} alt={cat.name} />
              </div>
              <span
                className={`text-[13px] font-semibold whitespace-nowrap group-hover:underline ${
                  cat.isRedLabel ? 'text-[#B91C1C]' : 'text-neutral-900'
                }`}
              >
                {cat.name}
              </span>
            </button>
          ))}

          <button
            type="button"
            title="Todas las categorías"
            aria-label="Todas las categorías"
            onClick={() => navigate('/categories')}
            className="w-8 h-8 rounded-lg bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center text-neutral-600 shrink-0 transition-colors"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
        </div>
      </div>
      )}

      {/* Mobile Peeking Hero Carousel */}
      {catalog.heroSlides.length > 0 && (
        <section className="md:hidden -mx-4 px-4 flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-1">
          {catalog.heroSlides.map((slide) => {
            const slideProds = (slide.spotlightProductIds || [])
              .map((id) => visibleProducts.find((p) => p.id === id))
              .filter(Boolean);
            return (
              <div
                key={`mob-${slide.id}`}
                onClick={() => navigate(slide.targetPath)}
                className="relative w-[82vw] shrink-0 snap-center min-h-[390px] rounded-[28px] overflow-hidden shadow-[0_14px_34px_rgba(0,0,0,0.08)] cursor-pointer flex flex-col"
              >
                <MarketplaceImage
                  src={slide.backgroundImage}
                  alt={slide.title}
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/20" />

                <div className="relative z-10 flex-1 p-5 flex flex-col justify-between gap-4">
                  {slide.storeName ? (
                    <div className="text-white">
                      <p className="text-[13px] font-bold">{slide.storeName}</p>
                      <p className="text-[11px] text-white/90 inline-flex items-center gap-1 tabular-nums">
                        <span>{slide.storeRating?.toFixed(1)}</span>
                        <Star className="w-3 h-3 fill-white text-white" />
                        <span>({slide.storeReviewsLabel})</span>
                      </p>
                    </div>
                  ) : (
                    <div />
                  )}

                  <div className="space-y-3">
                    {slide.variant === 'brand_grid' && slideProds.length > 0 && (
                      <div className="grid grid-cols-2 gap-2 max-w-[164px]">
                        {slideProds.slice(0, 2).map(
                          (sp) =>
                            sp && (
                              <div
                                key={sp.id}
                                className="aspect-square rounded-xl overflow-hidden bg-white p-0.5 shadow"
                              >
                                <MarketplaceImage
                                  src={sp.images[0]}
                                  alt={sp.name}
                                  className="w-full h-full object-cover rounded-lg"
                                />
                              </div>
                            )
                        )}
                      </div>
                    )}
                    <div>
                      <h2 className="text-2xl font-extrabold tracking-tight text-white leading-tight line-clamp-2">
                        {slide.title}
                      </h2>
                      {slide.subtitle && (
                        <p className="text-[13px] text-white/90 font-medium mt-1 line-clamp-2">
                          {slide.subtitle}
                        </p>
                      )}
                    </div>
                    <span className="inline-flex items-center px-5 py-2 rounded-full bg-white text-neutral-950 text-[13px] font-bold shadow-sm">
                      {slide.ctaLabel}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Desktop Hero Carousel Banner */}
      {activeSlide && (
        <section className="hidden md:block group relative w-full min-h-[410px] lg:min-h-[430px] rounded-[28px] overflow-hidden shadow-[0_14px_40px_rgba(0,0,0,0.08)]">
          <MarketplaceImage
            src={activeSlide.backgroundImage}
            alt={activeSlide.title}
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-black/20" />

          {catalog.heroSlides.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Anterior"
                onClick={() =>
                  setHeroIndex((prev) => (prev - 1 + catalog.heroSlides.length) % catalog.heroSlides.length)
                }
                className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/85 hover:bg-white text-neutral-900 items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-md"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Siguiente"
                onClick={() => setHeroIndex((prev) => (prev + 1) % catalog.heroSlides.length)}
                className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/85 hover:bg-white text-neutral-900 items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-md"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}

          {activeSlide.variant === 'brand_grid' ? (
            <div className="relative z-10 min-h-[410px] lg:min-h-[430px] p-6 sm:p-8 lg:px-10 flex flex-col justify-between gap-5">
              <div className="flex items-start justify-between gap-4">
                <div className="text-white">
                  <p className="text-[13px] font-bold drop-shadow-sm">{activeSlide.storeName}</p>
                  <p className="text-[12px] font-semibold text-white/90 inline-flex items-center gap-1 tabular-nums">
                    <span>{activeSlide.storeRating?.toFixed(1)}</span>
                    <Star className="w-3 h-3 fill-white text-white" />
                    <span>({activeSlide.storeReviewsLabel})</span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-end">
                <div className="md:col-span-6 space-y-4">
                  <div>
                    <h1 className="text-4xl lg:text-5xl font-extrabold tracking-tight text-white leading-[1.06] line-clamp-2 drop-shadow-sm">
                      {activeSlide.title}
                    </h1>
                    {activeSlide.subtitle && (
                      <p className="text-[15px] sm:text-lg font-medium text-white/95 mt-2 line-clamp-2 max-w-lg">
                        {activeSlide.subtitle}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-4 pt-1">
                    <button
                      type="button"
                      onClick={() => navigate(activeSlide.targetPath)}
                      className="px-6 py-2.5 rounded-full bg-white text-neutral-950 hover:bg-neutral-100 text-[13px] font-bold shadow-md transition-colors"
                    >
                      {activeSlide.ctaLabel}
                    </button>
                    <div className="flex items-center gap-1.5">
                      {catalog.heroSlides.map((s, idx) => (
                        <button
                          key={s.id}
                          type="button"
                          aria-label={`Slide ${idx + 1}`}
                          onClick={() => setHeroIndex(idx)}
                          className={`h-1.5 rounded-full transition-all ${
                            idx === heroIndex ? 'w-5 bg-white' : 'w-1.5 bg-white/55'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right 2x2 Product Grid */}
                <div className="hidden md:grid md:col-span-6 grid-cols-2 gap-2.5 w-full max-w-[300px] lg:max-w-[324px] ml-auto">
                  {spotlightProducts.slice(0, 4).map(
                    (prod) =>
                      prod && (
                        <button
                          key={prod.id}
                          type="button"
                          onClick={() => navigate(`/products/${encodeURIComponent(prod.id)}`)}
                          className="relative aspect-square rounded-2xl overflow-hidden bg-white shadow-md group/tile"
                        >
                          <MarketplaceImage
                            src={prod.images[0]}
                            alt={prod.name}
                            className="w-full h-full object-cover group-hover/tile:scale-105 transition-transform duration-300"
                          />
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-neutral-900/75 backdrop-blur-sm text-[11px] font-bold text-white tabular-nums">
                            {formatMarketplaceMoney(
                              prod.price,
                              prod.currencyCode,
                              prod.currencySymbol
                            )}
                          </span>
                        </button>
                      )
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="relative z-10 min-h-[410px] lg:min-h-[430px] p-6 sm:p-10 flex flex-col justify-end">
              <div className="max-w-2xl space-y-2.5">
                <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.08] text-balance">
                  {activeSlide.title}
                </h1>
                {activeSlide.subtitle && (
                  <p className="text-[14px] sm:text-[15px] text-white/90 font-medium">
                    {activeSlide.subtitle}
                  </p>
                )}
                <div className="pt-2 flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => navigate(activeSlide.targetPath)}
                    className={`px-6 py-2.5 rounded-full text-[13px] font-bold text-white transition-all ${
                      activeSlide.variant === 'promo'
                        ? 'bg-[#1e5144] hover:bg-[#163f35] shadow-[0_6px_20px_rgba(30,81,68,0.45)]'
                        : 'bg-white/25 hover:bg-white/35 backdrop-blur-md'
                    }`}
                  >
                    {activeSlide.ctaLabel}
                  </button>
                  <div className="flex items-center gap-1.5">
                    {catalog.heroSlides.map((s, idx) => (
                      <button
                        key={s.id}
                        type="button"
                        aria-label={`Slide ${idx + 1}`}
                        onClick={() => setHeroIndex(idx)}
                        className={`h-1.5 rounded-full transition-all ${
                          idx === heroIndex ? 'w-5 bg-white' : 'w-1.5 bg-white/55'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Mobile "Continuar" Cart Checkout Card + Price Mini Cards */}
      {continueCartGroup && (
        <section className="md:hidden space-y-3">
          <h2 className="text-[18px] font-bold text-neutral-950">Continuar</h2>
          <div className="flex gap-3 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
            <div className="w-[74vw] max-w-[300px] shrink-0 rounded-[26px] border border-black/6 bg-white p-4 shadow-[0_6px_24px_rgba(0,0,0,0.05)] flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full overflow-hidden bg-neutral-950 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                    {continueCartGroup.storeLogo ? (
                      <MarketplaceImage
                        src={continueCartGroup.storeLogo}
                        alt={continueCartGroup.storeName}
                      />
                    ) : (
                      continueCartGroup.storeName.slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold text-neutral-950 truncate">
                      {continueCartGroup.storeName}
                    </p>
                    <p className="text-[12px] text-neutral-500 tabular-nums">
                      Subtotal:{' '}
                      {formatMarketplaceMoney(
                        continueCartGroup.subtotal,
                        continueCartGroup.currencyCode,
                        continueCartGroup.currencySymbol
                      )}
                    </p>
                  </div>
                </div>
                <div className="relative w-12 h-12 rounded-xl overflow-visible bg-neutral-100 shrink-0">
                  <div className="w-full h-full rounded-xl overflow-hidden">
                    <MarketplaceImage
                      src={continueCartGroup.coverImage}
                      alt={continueCartGroup.storeName}
                    />
                  </div>
                  <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-[20px] px-1 rounded-full bg-[#1e5144] text-white text-[10px] font-bold flex items-center justify-center border-2 border-white">
                    {continueCartGroup.totalCount}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => navigate('/cart')}
                className="w-full py-2.5 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[13px] font-bold transition-colors"
              >
                Continuar con el pago
              </button>
            </div>

            {continueMiniProducts.map((mp) => (
              <div key={`cont-${mp.id}`} className="w-[38vw] max-w-[156px] shrink-0">
                <MarketplacePriceTileCard product={mp} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Dual Card Row: Bestsellers & Mejor calificados */}
      {(isLoadingCatalog || bestsellers.length > 0 || topRated.length > 0) && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {(isLoadingCatalog || bestsellers.length > 0) && (
            <div className="rounded-[26px] bg-white border border-black/6 shadow-[0_4px_24px_rgba(0,0,0,0.04)] p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-[18px] font-bold text-neutral-950">Bestsellers</h2>
                <button
                  type="button"
                  onClick={() => navigate('/categories')}
                  aria-label="Ver bestsellers"
                  className="w-8 h-8 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-700"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                {isLoadingCatalog
                  ? [0, 1, 2].map((i) => (
                      <div key={i} className="aspect-square rounded-2xl bg-neutral-100 animate-pulse" />
                    ))
                  : bestsellers.slice(0, 3).map((prod) => (
                      <MarketplaceProductCard key={prod.id} product={prod} compact />
                    ))}
              </div>
            </div>
          )}

          {(isLoadingCatalog || topRated.length > 0) && (
            <div className="rounded-[26px] bg-white border border-black/6 shadow-[0_4px_24px_rgba(0,0,0,0.04)] p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-[18px] font-bold text-neutral-950">Mejor calificados</h2>
                <button
                  type="button"
                  onClick={() => navigate('/categories')}
                  aria-label="Ver mejor calificados"
                  className="w-8 h-8 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-700"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                {isLoadingCatalog
                  ? [0, 1, 2].map((i) => (
                      <div key={i} className="aspect-square rounded-2xl bg-neutral-100 animate-pulse" />
                    ))
                  : topRated.slice(0, 3).map((prod) => (
                      <MarketplaceProductCard key={prod.id} product={prod} compact />
                    ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Mobile Categorías 2-Col Colorful Cards + "Más" Toggle */}
      <section className="md:hidden space-y-3">
        <button
          type="button"
          onClick={() => navigate('/categories')}
          className="inline-flex items-center gap-1 text-[18px] font-bold text-neutral-950"
        >
          <span>Categorías</span>
          <ChevronRight className="w-4 h-4" />
        </button>
        <div className="grid grid-cols-2 gap-3">
          {(showAllMobileCats ? catalog.categories : catalog.categories.slice(0, 4)).map((cat) => (
            <button
              key={`mcat-${cat.id}`}
              type="button"
              onClick={() => navigate(`/categories/${encodeURIComponent(cat.id)}`)}
              className="relative h-32 rounded-2xl overflow-hidden text-left p-3.5 flex flex-col justify-between shadow-sm"
              style={{
                background: `linear-gradient(135deg, ${cat.gradientFrom} 0%, ${cat.gradientTo} 100%)`,
              }}
            >
              <span className="relative z-10 text-[14px] font-bold text-white leading-tight drop-shadow-sm">
                {cat.name}
              </span>
              {cat.tileImage && (
                <div className="self-end w-16 h-16 rounded-xl overflow-hidden shadow">
                  <MarketplaceImage src={cat.tileImage} alt={cat.name} />
                </div>
              )}
            </button>
          ))}
        </div>
        {catalog.categories.length > 4 && (
          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={() => setShowAllMobileCats((v) => !v)}
              className="px-6 py-2 rounded-full bg-neutral-100 hover:bg-neutral-200 text-[13px] font-bold text-neutral-900 transition-colors"
            >
              {showAllMobileCats ? 'Menos' : 'Más'}
            </button>
          </div>
        )}
      </section>

      {/* Smart Populated Categories Banner Strip */}
      {highlightCategories.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-bold text-neutral-950">Categorías destacadas</h2>
            <button
              type="button"
              onClick={() => navigate('/categories')}
              className="text-[13px] font-semibold text-[#1e5144] hover:underline inline-flex items-center gap-1"
            >
              <span>Ver todas</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div
            className={`grid grid-cols-2 gap-3.5 ${
              highlightCategories.length <= 2
                ? 'md:grid-cols-2'
                : highlightCategories.length === 3 || highlightCategories.length === 5 || highlightCategories.length === 6
                ? 'md:grid-cols-3'
                : 'md:grid-cols-4'
            }`}
          >
            {highlightCategories.map((cat) => (
              <button
                key={`hl-cat-${cat.id}`}
                type="button"
                onClick={() => navigate(`/categories/${encodeURIComponent(cat.id)}`)}
                className="relative min-h-[116px] rounded-2xl overflow-hidden text-left p-4 flex items-center justify-between gap-3 group shadow-sm"
                style={{
                  background: `linear-gradient(135deg, ${cat.gradientFrom} 0%, ${cat.gradientTo} 100%)`,
                }}
              >
                <div className="relative z-10 min-w-0 space-y-1">
                  <span className="block text-[15px] font-bold text-white drop-shadow-sm leading-snug line-clamp-2">
                    {cat.name}
                  </span>
                  {cat.subcategories.length > 0 && (
                    <span className="block text-[11px] font-medium text-white/80 truncate">
                      {cat.subcategories.length}{' '}
                      {cat.subcategories.length === 1 ? 'subcategoría' : 'subcategorías'}
                    </span>
                  )}
                </div>
                {cat.tileImage && (
                  <div className="w-[72px] h-[72px] rounded-xl overflow-hidden bg-white/15 shrink-0 shadow group-hover:scale-105 transition-transform">
                    <MarketplaceImage src={cat.tileImage} alt={cat.name} />
                  </div>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Dynamic Category + Subcategory Bento Showcase */}
      {dynamicBentoCategories.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[18px] font-bold text-neutral-950">Explora por categoría</h2>
            <button
              type="button"
              onClick={() => navigate('/categories')}
              className="text-[13px] font-semibold text-[#1e5144] hover:underline inline-flex items-center gap-1"
            >
              <span>Explorar todo</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${
              dynamicBentoCategories.length <= 2
                ? 'lg:grid-cols-2'
                : dynamicBentoCategories.length === 3
                ? 'lg:grid-cols-3'
                : 'lg:grid-cols-4'
            }`}
          >
            {dynamicBentoCategories.map((cat) => {
              const catProds = visibleProducts
                .filter((p) => p.categoryId === cat.id)
                .slice(0, 2);
              return (
                <div
                  key={`bento-home-${cat.id}`}
                  className="rounded-3xl p-5 text-white flex flex-col justify-between gap-4 shadow-sm"
                  style={{
                    background: `linear-gradient(145deg, ${cat.gradientFrom} 0%, ${cat.gradientTo} 100%)`,
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-white/75">
                        Categoría
                      </p>
                      <h3 className="text-xl font-extrabold leading-tight line-clamp-2">
                        {cat.name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      aria-label={`Explorar ${cat.name}`}
                      onClick={() => navigate(`/categories/${encodeURIComponent(cat.id)}`)}
                      className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white shrink-0 transition-colors"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {cat.subcategories.slice(0, 3).map((sub) => (
                      <button
                        key={`hb-${cat.id}-${sub.id}`}
                        type="button"
                        onClick={() =>
                          navigate(
                            `/categories/${encodeURIComponent(cat.id)}?sub=${encodeURIComponent(sub.id)}`
                          )
                        }
                        className="w-full px-3.5 py-2 rounded-full bg-white/18 hover:bg-white/28 backdrop-blur-sm text-left text-[12px] font-semibold text-white flex items-center justify-between transition-colors"
                      >
                        <span className="truncate">{sub.name}</span>
                        <ChevronRight className="w-3.5 h-3.5 opacity-80 shrink-0" />
                      </button>
                    ))}
                  </div>

                  {catProds.length > 0 && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {catProds.map((bp) => (
                        <button
                          key={`hb-prod-${bp.id}`}
                          type="button"
                          onClick={() => navigate(`/products/${encodeURIComponent(bp.id)}`)}
                          className="aspect-square rounded-xl overflow-hidden bg-white p-1 text-left"
                        >
                          <MarketplaceImage
                            src={bp.images[0]}
                            alt={bp.name}
                            className="w-full h-full object-cover rounded-lg"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Lo más destacado — Asymmetric Editorial Bento & Price Tiles */}
      {(visibleStores.length > 0 || visibleProducts.length > 0) && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[18px] font-bold text-neutral-950">Lo más destacado</h2>
            <button
              type="button"
              onClick={() => navigate('/categories')}
              className="text-[13px] font-semibold text-[#1e5144] hover:underline inline-flex items-center gap-1"
            >
              <span>Ver todo</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {visibleStores.slice(0, 1).map((featuredStore) => {
              const featuredProds = visibleProducts
                .filter((p) => p.storeId === featuredStore.id)
                .slice(0, 3);
              return (
                <div
                  key={`feat-${featuredStore.id}`}
                  onClick={() => navigate(`/m/${encodeURIComponent(featuredStore.slug)}`)}
                  className="lg:col-span-5 relative min-h-[360px] lg:h-[410px] rounded-3xl overflow-hidden cursor-pointer group p-5 flex flex-col justify-between"
                  style={{ backgroundColor: featuredStore.themeColor || '#1e5144' }}
                >
                  {featuredStore.showcaseImages[0] && (
                    <img
                      src={featuredStore.showcaseImages[0]}
                      alt={featuredStore.name}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover opacity-60 group-hover:scale-105 transition-transform duration-500"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/20 to-black/75" />

                  <div className="relative z-10 flex items-start justify-between text-white">
                    <div>
                      <p className="text-[14px] font-bold">{featuredStore.name}</p>
                      <p className="text-[12px] text-white/90 tabular-nums">
                        ★ {featuredStore.rating.toFixed(1)} ({featuredStore.reviewCountLabel})
                      </p>
                    </div>
                    <span className="w-9 h-9 rounded-full bg-white/25 backdrop-blur-md text-white flex items-center justify-center">
                      <ArrowRight className="w-4 h-4" />
                    </span>
                  </div>

                  <div className="relative z-10 my-auto py-4">
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-white/80">
                      Selección destacada
                    </p>
                    <h3 className="text-2xl sm:text-3xl font-extrabold text-white mt-1 leading-tight">
                      {featuredStore.name}
                    </h3>
                  </div>

                  <div className="relative z-10 grid grid-cols-3 gap-2">
                    {featuredProds.map((sp) => (
                      <div
                        key={sp.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/products/${encodeURIComponent(sp.id)}`);
                        }}
                        className="aspect-square rounded-xl overflow-hidden bg-white p-1 shadow-md"
                      >
                        <MarketplaceImage
                          src={sp.images[0]}
                          alt={sp.name}
                          className="w-full h-full object-cover rounded-lg"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              {visibleProducts.slice(0, 6).map((prod) => (
                <MarketplacePriceTileCard key={`hype-${prod.id}`} product={prod} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Editorial Centered Discovery Prompt */}
      <section className="rounded-[28px] bg-gradient-to-br from-emerald-50/80 via-white to-neutral-50 border border-black/5 py-10 px-6 text-center space-y-4">
        <div className="inline-flex items-center justify-center flex-wrap gap-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-neutral-950">
          <span>Descubre</span>
          <span className="w-9 h-9 rounded-full bg-white shadow-sm border border-black/5 inline-flex items-center justify-center">
            <LidiniMarketplaceEmblem className="w-6 h-6" />
          </span>
          <span>algo que te encante</span>
        </div>
        <p className="text-[14px] text-neutral-500 max-w-md mx-auto">
          Explora marcas independientes curadas para ti con envíos seguros y seguimiento en tiempo real.
        </p>
        <div className="flex items-center justify-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => navigate('/categories')}
            className="px-6 py-2.5 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[13px] font-bold shadow-sm transition-colors inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-4 h-4" />
            <span>Explorar categorías</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/deals')}
            className="px-6 py-2.5 rounded-full bg-white hover:bg-neutral-100 border border-neutral-200 text-neutral-900 text-[13px] font-bold transition-colors"
          >
            Ver ofertas
          </button>
        </div>
      </section>

      {/* Stores Showcase Grid */}
      <section className="space-y-4">
        <button
          type="button"
          onClick={() => navigate('/categories')}
          className="inline-flex items-center gap-1 text-[18px] font-bold text-neutral-950 hover:underline"
        >
          <span>Tiendas destacadas</span>
          <ChevronRight className="w-5 h-5" />
        </button>

        {isLoadingCatalog ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-56 rounded-3xl bg-neutral-100 animate-pulse" />
            ))}
          </div>
        ) : visibleStores.length === 0 ? (
          <div className="rounded-3xl border border-neutral-200/80 bg-neutral-50/80 py-10 px-6 text-center text-[14px] text-neutral-500">
            Aún no hay tiendas activas publicadas en el Marketplace.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
            {visibleStores.map((store) => (
              <MarketplaceStoreShowcaseCard key={store.id} store={store} />
            ))}
          </div>
        )}
      </section>

      {/* Just dropped */}
      {visibleProducts.length > 0 && (
        <section className="space-y-4">
          <button
            type="button"
            onClick={() => navigate('/categories')}
            className="inline-flex items-center gap-1 text-[18px] font-bold text-neutral-950 hover:underline"
          >
            <span>Recién llegados</span>
            <ChevronRight className="w-5 h-5" />
          </button>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {visibleProducts.slice(0, 6).map((prod) => (
              <MarketplaceProductCard key={`jd-${prod.id}`} product={prod} />
            ))}
          </div>
        </section>
      )}

      {/* Store Product Strips */}
      <div className="space-y-10">
        {visibleStores.map((store) => {
          const storeProds = visibleProducts.filter((p) => p.storeId === store.id);
          return (
            <MarketplaceStoreStripSection
              key={store.id}
              store={store}
              products={storeProds}
            />
          );
        })}
      </div>
    </div>
  );
};
