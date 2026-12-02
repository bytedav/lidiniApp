import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronRight, Star } from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import { LEGACY_CATEGORY_ALIASES } from '../../services/marketplaceData';
import {
  MarketplaceImage,
  MarketplaceProductCard,
  MarketplaceStoreShowcaseCard,
} from './MarketplaceCards';
import type { MarketplaceProduct } from '../../types/marketplace';

const CarouselRowWithEdgeNav: React.FC<{
  title: string;
  products: MarketplaceProduct[];
  onTitleClick: () => void;
}> = ({ title, products, onTitleClick }) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  return (
    <section className="space-y-3 relative group">
      <button
        type="button"
        onClick={onTitleClick}
        className="inline-flex items-center gap-1 text-[17px] font-bold text-neutral-950 hover:underline"
      >
        <span>{title}</span>
        <ChevronRight className="w-4 h-4" />
      </button>

      <div className="relative">
        <div
          ref={scrollRef}
          className="grid grid-flow-col auto-cols-[minmax(160px,1fr)] lg:auto-cols-[calc((100%-80px)/6)] gap-4 overflow-x-auto no-scrollbar scroll-smooth pb-1"
        >
          {products.slice(0, 8).map((p) => (
            <MarketplaceProductCard key={p.id} product={p} />
          ))}
        </div>

        {products.length > 4 && (
          <button
            type="button"
            aria-label={`Ver más en ${title}`}
            onClick={() => {
              if (scrollRef.current) {
                scrollRef.current.scrollBy({ left: 420, behavior: 'smooth' });
              } else {
                onTitleClick();
              }
            }}
            className="hidden md:flex absolute -right-3 top-[38%] -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-white shadow-[0_4px_16px_rgba(0,0,0,0.14)] border border-black/5 items-center justify-center text-neutral-900 hover:scale-105 transition-transform"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </section>
  );
};

export const MarketplaceExplore: React.FC = () => {
  const { catalog, route, navigate, hiddenStoreIds } = useMarketplace();
  const [activeSubId, setActiveSubId] = useState<string | null>(
    route.section === 'category' ? route.curationId || null : null
  );
  const chipStripRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActiveSubId(route.section === 'category' ? route.curationId || null : null);
  }, [route.section, route.categoryId, route.curationId]);

  const visibleProducts = useMemo(
    () => catalog.products.filter((p) => !hiddenStoreIds.includes(p.storeId)),
    [catalog.products, hiddenStoreIds]
  );

  const visibleStores = useMemo(
    () => catalog.stores.filter((s) => !hiddenStoreIds.includes(s.id)),
    [catalog.stores, hiddenStoreIds]
  );

  // Determine whether we are on /categories, /categories/:id, or /categories/:id/curation/:curationId
  const activeCategory = useMemo(() => {
    if (!route.categoryId) return null;
    const normalizedId = LEGACY_CATEGORY_ALIASES[route.categoryId] || route.categoryId;
    return (
      catalog.categories.find(
        (c) => c.id === normalizedId || c.slug === normalizedId || c.id === route.categoryId || c.slug === route.categoryId
      ) || catalog.categories[0] || null
    );
  }, [catalog.categories, route.categoryId]);

  const activeCuration = useMemo(() => {
    if (route.section !== 'curation' || !route.curationId) return null;
    return (
      catalog.curations.find((cu) => cu.id === route.curationId) || null
    );
  }, [catalog.curations, route.section, route.curationId]);

  // View 1: Main /categories ("Explorar")
  if (route.section === 'explore' || !activeCategory) {
    const populatedCategoryRows = catalog.categories
      .filter((c) => c.id !== 'holiday-deals')
      .map((cat) => ({
        category: cat,
        products: visibleProducts.filter((p) => p.categoryId === cat.id),
      }))
      .filter((row) => row.products.length > 0)
      .slice(0, 10);

    const catGridCols =
      catalog.categories.length <= 3
        ? 'lg:grid-cols-3'
        : catalog.categories.length === 4 || catalog.categories.length === 7 || catalog.categories.length === 8
        ? 'lg:grid-cols-4'
        : catalog.categories.length === 5 || catalog.categories.length === 9 || catalog.categories.length === 10
        ? 'lg:grid-cols-5'
        : 'lg:grid-cols-6';

    return (
      <div className="max-w-[1380px] mx-auto px-4 md:px-6 pt-8 space-y-10">
        <h1 className="text-center text-3xl sm:text-4xl font-extrabold tracking-tight text-neutral-950">
          Explorar
        </h1>

        {/* 3-Card Editorial Curation Strip (Mobile peeking carousel, Desktop 3-col grid) */}
        {catalog.curations.length > 0 && (
          <section className="flex md:grid md:grid-cols-3 gap-3.5 md:gap-4 overflow-x-auto snap-x snap-mandatory no-scrollbar -mx-4 px-4 md:mx-0 md:px-0 pb-1">
            {catalog.curations.slice(0, 3).map((cur) => (
              <div
                key={cur.id}
                onClick={() =>
                  navigate(
                    `/categories/${encodeURIComponent(cur.categoryId)}/curation/${encodeURIComponent(cur.id)}`
                  )
                }
                className="relative w-[78vw] md:w-auto shrink-0 snap-center h-52 sm:h-56 rounded-3xl overflow-hidden cursor-pointer group"
              >
                <MarketplaceImage
                  src={cur.imageUrl}
                  alt={cur.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-5 flex items-end justify-between gap-3">
                  <div className="text-white">
                    <h2 className="text-[16px] font-bold leading-snug">{cur.title}</h2>
                    <p className="text-[12px] text-white/85 line-clamp-1 mt-0.5">
                      {cur.subtitle}
                    </p>
                  </div>
                  <span className="w-8 h-8 rounded-full bg-white/25 backdrop-blur-md text-white flex items-center justify-center shrink-0">
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Browse Categories Colorful Grid */}
        {catalog.categories.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-[18px] font-bold text-neutral-950">Explorar categorías</h2>
            <div className={`grid grid-cols-2 sm:grid-cols-3 gap-3.5 ${catGridCols}`}>
              {catalog.categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => navigate(`/categories/${encodeURIComponent(cat.id)}`)}
                className="relative h-40 rounded-2xl overflow-hidden text-left p-4 flex flex-col justify-between gap-2 group shadow-sm"
                style={{
                  background: `linear-gradient(135deg, ${cat.gradientFrom} 0%, ${cat.gradientTo} 100%)`,
                }}
              >
                <span className="relative z-10 text-[15px] font-bold text-white leading-tight drop-shadow-sm line-clamp-2">
                  {cat.name}
                </span>
                {cat.tileImage && (
                  <div className="self-end w-[72px] h-[72px] rounded-xl overflow-hidden shadow-md shrink-0 group-hover:scale-105 transition-transform bg-white/10">
                    <MarketplaceImage src={cat.tileImage} alt={cat.name} />
                  </div>
                )}
              </button>
            ))}
            </div>
          </section>
        )}

        {/* Smart Dynamic Category Product Rows */}
        {populatedCategoryRows.map(({ category, products }) => (
          <CarouselRowWithEdgeNav
            key={`exp-cat-${category.id}`}
            title={`Mejor calificados en ${category.name.toLowerCase()}`}
            products={products}
            onTitleClick={() => navigate(`/categories/${encodeURIComponent(category.id)}`)}
          />
        ))}

        {/* Live Stores Grid */}
        {visibleStores.length > 0 && (
          <section className="space-y-3">
            <button
              type="button"
              onClick={() => navigate('/marketplace')}
              className="inline-flex items-center gap-1 text-[17px] font-bold text-neutral-950 hover:underline"
            >
              <span>Tiendas destacadas</span>
              <ChevronRight className="w-4 h-4" />
            </button>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
              {visibleStores.map((s) => (
                <MarketplaceStoreShowcaseCard key={s.id} store={s} />
              ))}
            </div>
          </section>
        )}

        {/* Mixed Multi-Store Featured Row */}
        {visibleProducts.length > 0 && (
          <CarouselRowWithEdgeNav
            title="Tendencias de la semana"
            products={visibleProducts}
            onTitleClick={() => navigate('/marketplace')}
          />
        )}
      </div>
    );
  }

  // View 2: Category or Curation Detail View
  const filteredProducts = visibleProducts.filter((p) => {
    if (activeCuration) {
      return (
        activeCuration.productIds.includes(p.id) &&
        (!activeCuration.storeId || p.storeId === activeCuration.storeId)
      );
    }
    if (activeCategory.id === 'holiday-deals') {
      const isDeal =
        Boolean(p.discountPercent && p.discountPercent > 0) || p.categoryId === 'holiday-deals';
      if (!isDeal) return false;
      if (activeSubId) {
        return p.categoryId === activeSubId || p.subcategoryId === activeSubId;
      }
      return true;
    }
    if (p.categoryId !== activeCategory.id) return false;
    if (activeSubId) {
      return p.subcategoryId === activeSubId;
    }
    return true;
  });

  const displayProducts = filteredProducts;
  const shownCurations = catalog.curations.filter((c) => {
    if (activeCategory.id === 'holiday-deals') {
      return visibleProducts.some(
        (p) =>
          c.productIds.includes(p.id) &&
          (!c.storeId || p.storeId === c.storeId) &&
          Boolean(p.discountPercent && p.discountPercent > 0)
      );
    }
    if (c.categoryId === activeCategory.id) return true;
    return visibleProducts.some(
      (p) =>
        c.productIds.includes(p.id) &&
        (!c.storeId || p.storeId === c.storeId) &&
        p.categoryId === activeCategory.id
    );
  });
  const categoryStores = visibleStores.filter((s) =>
    s.categoryIds.includes(activeCategory.id)
  );
  const catBestsellers = displayProducts.filter((p) => p.isBestseller).slice(0, 3);
  const catTopRated = displayProducts.filter((p) => p.isTopRated).slice(0, 3);
  const bentoProducts = displayProducts.slice(0, 4);

  return (
    <div className="max-w-[1380px] mx-auto px-4 md:px-6 pt-8 space-y-8">
      {/* Mobile Horizontal Faded-Edge Category Wheel Switcher */}
      <div className="md:hidden space-y-2">
        <div className="flex justify-center">
          <div className="w-11 h-11 rounded-full overflow-hidden bg-neutral-100 border border-black/8 shadow-xs">
            <MarketplaceImage src={activeCategory.iconImage} alt={activeCategory.name} />
          </div>
        </div>
        <div className="relative -mx-4">
          <div className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-white to-transparent z-10" />
          <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white to-transparent z-10" />
          <div className="flex items-center gap-6 overflow-x-auto no-scrollbar px-12 py-1 snap-x">
            {catalog.categories.map((cat) => {
              const isCurrent = cat.id === activeCategory.id;
              return (
                <button
                  key={`wheel-${cat.id}`}
                  type="button"
                  onClick={() => {
                    setActiveSubId(null);
                    navigate(`/categories/${encodeURIComponent(cat.id)}`);
                  }}
                  className={`shrink-0 snap-center whitespace-nowrap transition-all ${
                    isCurrent
                      ? 'text-[26px] font-extrabold tracking-tight text-neutral-950'
                      : 'text-[20px] font-bold text-neutral-300 hover:text-neutral-500'
                  }`}
                >
                  {cat.name}
                </button>
              );
            })}
          </div>
        </div>
        {(activeCuration?.subtitle || activeCategory.subtitle) && (
          <p className="text-center text-[13px] text-neutral-500 px-4">
            {activeCuration ? activeCuration.subtitle : activeCategory.subtitle}
          </p>
        )}
      </div>

      {/* Desktop Header + Breadcrumb */}
      <div className="hidden md:block text-center space-y-2">
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-neutral-950">
          {activeCuration ? activeCuration.title : activeCategory.name}
        </h1>
        {(activeCuration?.subtitle || activeCategory.subtitle) && (
          <p className="text-[14px] text-neutral-500">
            {activeCuration ? activeCuration.subtitle : activeCategory.subtitle}
          </p>
        )}
        <div className="flex items-center justify-center gap-1.5 text-[13px] pt-1">
          <button
            type="button"
            onClick={() => navigate('/categories')}
            className="text-neutral-500 hover:text-neutral-900"
          >
            Todas las categorías
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
          <button
            type="button"
            onClick={() => {
              setActiveSubId(null);
              navigate(`/categories/${encodeURIComponent(activeCategory.id)}`);
            }}
            className={`${
              activeCuration ? 'text-neutral-500 hover:text-neutral-900' : 'text-neutral-950 font-semibold'
            }`}
          >
            {activeCategory.name}
          </button>
          {activeCuration && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
              <span className="text-neutral-950 font-semibold">{activeCuration.title}</span>
            </>
          )}
        </div>
      </div>

      {/* Horizontal Pill Filter Chips with Scroll Arrow */}
      {activeCategory.subcategories.length > 0 && !activeCuration && (
        <div className="relative flex items-center justify-center max-w-5xl mx-auto">
          <div
            ref={chipStripRef}
            className="flex items-center gap-2.5 overflow-x-auto no-scrollbar py-1 px-2"
          >
            <button
              type="button"
              onClick={() => setActiveSubId(null)}
              className={`px-4 py-2 rounded-full text-[13px] font-semibold border transition-colors shrink-0 ${
                !activeSubId
                  ? 'bg-[#1e5144] text-white border-[#1e5144]'
                  : 'bg-white text-neutral-800 border-neutral-200 hover:bg-neutral-100'
              }`}
            >
              Todo
            </button>
            {activeCategory.subcategories.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setActiveSubId(sub.id === activeSubId ? null : sub.id)}
                className={`inline-flex items-center gap-2 pr-4 pl-1.5 py-1.5 rounded-full text-[13px] font-semibold border transition-colors shrink-0 shadow-xs ${
                  activeSubId === sub.id
                    ? 'bg-[#1e5144] text-white border-[#1e5144]'
                    : 'bg-white text-neutral-800 border-neutral-200 hover:bg-neutral-50'
                }`}
              >
                <span className="w-6 h-6 rounded-full overflow-hidden bg-neutral-100 shrink-0">
                  <MarketplaceImage src={sub.imageUrl} alt={sub.name} />
                </span>
                <span>{sub.name}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label="Desplazar subcategorías"
            onClick={() => chipStripRef.current?.scrollBy({ left: 220, behavior: 'smooth' })}
            className="hidden sm:flex ml-2 w-8 h-8 rounded-full bg-white shadow-sm border border-neutral-200 items-center justify-center text-neutral-700 hover:bg-neutral-50 shrink-0"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Editorial Curations Row (when in category view) */}
      {!activeCuration && shownCurations.length > 0 && (
        <div
          className={`grid grid-cols-1 gap-4 ${
            shownCurations.length === 1
              ? 'md:grid-cols-1 max-w-2xl mx-auto'
              : shownCurations.length === 2
              ? 'md:grid-cols-2'
              : 'md:grid-cols-3'
          }`}
        >
          {shownCurations.slice(0, 3).map((cur) => (
            <div
              key={cur.id}
              onClick={() =>
                navigate(
                  `/categories/${encodeURIComponent(activeCategory.id)}/curation/${encodeURIComponent(cur.id)}`
                )
              }
              className="relative h-52 rounded-3xl overflow-hidden cursor-pointer group"
            >
              <MarketplaceImage
                src={cur.imageUrl}
                alt={cur.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-5 flex items-end justify-between gap-3">
                <div className="text-white">
                  <h2 className="text-[15px] font-bold">{cur.title}</h2>
                  <p className="text-[12px] text-white/85 line-clamp-1">{cur.subtitle}</p>
                </div>
                <span className="w-8 h-8 rounded-full bg-white/25 backdrop-blur-md text-white flex items-center justify-center shrink-0">
                  <ArrowRight className="w-4 h-4" />
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Dual Bestsellers & Top rated Cards inside Category View */}
      {!activeCuration && (catBestsellers.length > 0 || catTopRated.length > 0) && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-[26px] bg-white border border-black/6 shadow-[0_4px_24px_rgba(0,0,0,0.04)] p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[18px] font-bold text-neutral-950">Bestsellers</h2>
              <span className="text-[12px] font-semibold text-[#1e5144]">
                {activeCategory.name}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              {(catBestsellers.length > 0 ? catBestsellers : displayProducts.slice(0, 3)).map((prod) => (
                <MarketplaceProductCard key={`bs-${prod.id}`} product={prod} compact />
              ))}
            </div>
          </div>

          <div className="rounded-[26px] bg-white border border-black/6 shadow-[0_4px_24px_rgba(0,0,0,0.04)] p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[18px] font-bold text-neutral-950">Mejor calificados</h2>
              <span className="text-[12px] font-semibold text-[#1e5144]">
                Top 5★
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              {(catTopRated.length > 0 ? catTopRated : displayProducts.slice(0, 3)).map((prod) => (
                <MarketplaceProductCard key={`tr-${prod.id}`} product={prod} compact />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Main Category Product Grid */}
      {displayProducts.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {displayProducts.map((p) => (
            <MarketplaceProductCard key={p.id} product={p} />
          ))}
        </div>
      ) : (
        <div className="rounded-3xl border border-neutral-200/80 bg-neutral-50/80 py-12 px-6 text-center space-y-3">
          <p className="text-[15px] font-semibold text-neutral-800">
            Aún no hay productos disponibles en esta categoría.
          </p>
          <button
            type="button"
            onClick={() => navigate('/marketplace')}
            className="px-5 py-2 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[13px] font-bold transition-colors"
          >
            Ver todas las tiendas
          </button>
        </div>
      )}

      {/* Discovery Bento Showcase Row */}
      <section className="space-y-4 pt-4">
        <h2 className="text-[18px] font-bold text-neutral-950">Descubre más</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* "Descubre <Categoría>" bento card with 4 pill strips */}
          <div
            className="rounded-3xl p-5 text-white flex flex-col justify-between gap-4"
            style={{
              background: `linear-gradient(145deg, ${activeCategory.gradientFrom || '#1e5144'} 0%, ${activeCategory.gradientTo || '#13382f'} 100%)`,
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-white/75">
                  Descubre
                </p>
                <h3 className="text-xl font-extrabold leading-tight">{activeCategory.name}</h3>
              </div>
              <button
                type="button"
                aria-label={`Explorar ${activeCategory.name}`}
                onClick={() => navigate(`/categories/${encodeURIComponent(activeCategory.id)}`)}
                className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white shrink-0 transition-colors"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              {(activeCategory.subcategories.length > 0
                ? activeCategory.subcategories
                : catalog.categories.slice(0, 4).map((c) => ({ id: c.id, name: c.name }))
              )
                .slice(0, 4)
                .map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setActiveSubId(sub.id)}
                    className="w-full px-3.5 py-2 rounded-full bg-white/18 hover:bg-white/28 backdrop-blur-sm text-left text-[12px] font-semibold text-white flex items-center justify-between transition-colors"
                  >
                    <span className="truncate">{sub.name}</span>
                    <ChevronRight className="w-3.5 h-3.5 opacity-80 shrink-0" />
                  </button>
                ))}
            </div>

            {bentoProducts.length > 0 && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                {bentoProducts.slice(0, 2).map((bp) => (
                  <div
                    key={`bento-${bp.id}`}
                    onClick={() => navigate(`/products/${encodeURIComponent(bp.id)}`)}
                    className="aspect-square rounded-xl overflow-hidden bg-white p-1 cursor-pointer"
                  >
                    <MarketplaceImage
                      src={bp.images[0]}
                      alt={bp.name}
                      className="w-full h-full object-cover rounded-lg"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {(categoryStores.length > 0 ? categoryStores : visibleStores).slice(0, 1).map((store) => {
            const sp = displayProducts.filter((p) => p.storeId === store.id).slice(0, 4);
            const fallbackSp = sp.length > 0 ? sp : visibleProducts.filter((p) => p.storeId === store.id).slice(0, 4);
            return (
              <div
                key={store.id}
                onClick={() => navigate(`/m/${encodeURIComponent(store.slug)}`)}
                className="rounded-3xl bg-neutral-950 text-white p-5 flex flex-col justify-between gap-4 cursor-pointer hover:opacity-95 transition-opacity"
              >
                <div className="text-center space-y-1">
                  <p className="text-[16px] font-bold">{store.name}</p>
                  <p className="text-[12px] text-white/75 inline-flex items-center gap-1 tabular-nums">
                    <span>{store.rating.toFixed(1)}</span>
                    <Star className="w-3 h-3 fill-white text-white" />
                    <span>({store.reviewCountLabel})</span>
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {fallbackSp.map((item) => (
                    <div
                      key={item.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/products/${encodeURIComponent(item.id)}`);
                      }}
                      className="aspect-square rounded-xl overflow-hidden bg-white p-1"
                    >
                      <MarketplaceImage
                        src={item.images[0]}
                        alt={item.name}
                        className="w-full h-full object-cover rounded-lg"
                      />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {shownCurations.slice(0, 2).map((cur) => (
            <div
              key={cur.id}
              onClick={() =>
                navigate(
                  `/categories/${encodeURIComponent(activeCategory.id)}/curation/${encodeURIComponent(cur.id)}`
                )
              }
              className="relative min-h-[280px] rounded-3xl overflow-hidden cursor-pointer group"
            >
              <MarketplaceImage
                src={cur.imageUrl}
                alt={cur.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-5 text-white">
                <p className="text-[15px] font-bold">{cur.title}</p>
                <p className="text-[12px] text-white/85 mt-0.5">{cur.subtitle}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Continue Browsing Colorful Tiles */}
      <section className="space-y-4 pt-2">
        <h2 className="text-[18px] font-bold text-neutral-950">Seguir explorando</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {catalog.categories
            .filter((c) => c.id !== activeCategory.id)
            .slice(0, 6)
            .map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => navigate(`/categories/${encodeURIComponent(cat.id)}`)}
                className="relative h-36 rounded-2xl overflow-hidden text-left p-4 flex flex-col justify-between gap-2 group"
                style={{
                  background: `linear-gradient(135deg, ${cat.gradientFrom} 0%, ${cat.gradientTo} 100%)`,
                }}
              >
                <span className="relative z-10 text-[14px] font-bold text-white leading-tight line-clamp-2">
                  {cat.name}
                </span>
                {cat.tileImage && (
                  <div className="self-end w-14 h-14 rounded-xl overflow-hidden shadow shrink-0 bg-white/10">
                    <MarketplaceImage src={cat.tileImage} alt={cat.name} />
                  </div>
                )}
              </button>
            ))}
        </div>
      </section>
    </div>
  );
};
