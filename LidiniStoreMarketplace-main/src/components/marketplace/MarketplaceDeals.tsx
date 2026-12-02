import React, { useMemo, useRef } from 'react';
import { ArrowRight, ChevronRight, Sparkles } from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import { MARKETPLACE_IMAGES } from '../../services/marketplaceData';
import {
  MarketplaceImage,
  MarketplacePriceTileCard,
  MarketplaceProductCard,
  MarketplaceStoreStripSection,
} from './MarketplaceCards';

export const MarketplaceDeals: React.FC = () => {
  const { catalog, hiddenStoreIds, navigate } = useMarketplace();
  const giftGuideRef = useRef<HTMLDivElement>(null);

  const visibleStores = useMemo(
    () => catalog.stores.filter((s) => !hiddenStoreIds.includes(s.id)),
    [catalog.stores, hiddenStoreIds]
  );

  const visibleProducts = useMemo(
    () => catalog.products.filter((p) => !hiddenStoreIds.includes(p.storeId)),
    [catalog.products, hiddenStoreIds]
  );

  const portraitCollections = useMemo(() => {
    if (visibleProducts.length === 0 || catalog.curations.length === 0) return [];
    return catalog.curations
      .slice(0, 3)
      .map((cur) => {
        const store = cur.storeId
          ? visibleStores.find((s) => s.id === cur.storeId)
          : undefined;
        const matchingProds = visibleProducts
          .filter(
            (p) =>
              cur.productIds.includes(p.id) &&
              (!cur.storeId || p.storeId === cur.storeId)
          )
          .slice(0, 2);
        return {
          curation: cur,
          store,
          products: matchingProds,
        };
      })
      .filter((entry) => entry.products.length > 0);
  }, [catalog.curations, visibleProducts, visibleStores]);

  const giftsForHim = useMemo(() => {
    const discounted = visibleProducts.filter((p) => p.discountPercent && p.discountPercent > 0);
    const men = visibleProducts.filter(
      (p) => p.categoryId === 'fashion' || p.categoryId === 'sports' || p.categoryId === 'vehicles'
    );
    const primary = discounted.length >= 3 ? discounted : men;
    return (primary.length >= 4 ? primary : [...primary, ...visibleProducts.filter((p) => !primary.includes(p))]).slice(0, 6);
  }, [visibleProducts]);

  const pickCategoryPath = (preferredIds: string[]) => {
    const match = preferredIds.find((id) => catalog.categories.some((c) => c.id === id));
    const target = match || catalog.categories[0]?.id;
    return target ? `/categories/${encodeURIComponent(target)}` : '/categories';
  };

  const specialDetails = useMemo(() => {
    const usedIds = new Set(giftsForHim.map((p) => p.id));
    const preferred = visibleProducts.filter(
      (p) =>
        p.categoryId === 'home' ||
        p.categoryId === 'beauty' ||
        p.categoryId === 'gifts' ||
        p.categoryId === 'tech'
    );
    const distinctRest = visibleProducts.filter((p) => !usedIds.has(p.id));
    const combined = [
      ...preferred.filter((p) => !usedIds.has(p.id)),
      ...distinctRest,
      ...preferred,
      ...visibleProducts,
    ];
    const seen = new Set<string>();
    const out: typeof visibleProducts = [];
    for (const item of combined) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
      if (out.length >= 6) break;
    }
    return out;
  }, [visibleProducts, giftsForHim]);

  return (
    <div className="space-y-10">
      {/* Full-Bleed Seasonal Gift & Deals Hero */}
      <section className="relative mx-4 mt-4 md:mx-0 md:mt-0 rounded-[28px] md:rounded-none md:-ml-20 md:w-[calc(100%+5rem)] h-[360px] sm:h-[400px] overflow-hidden shadow-[0_14px_40px_rgba(0,0,0,0.09)] md:shadow-none">
        <MarketplaceImage
          src={MARKETPLACE_IMAGES.heroFestiveMarket}
          alt="Empieza a elegir regalos"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-black/15" />

        <div className="absolute inset-0 flex flex-col items-center justify-end md:justify-center pb-8 md:pb-0 px-6 text-center space-y-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-white text-[11px] font-bold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Ofertas limitadas cada semana</span>
          </span>
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white drop-shadow-md leading-tight max-w-xl text-balance">
            Empieza a elegir regalos
          </h1>
          <p className="text-[13px] sm:text-[15px] text-white/90 max-w-md font-medium">
            Encuentra ofertas festivas, ediciones limitadas y detalles perfectos de tiendas independientes.
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => giftGuideRef.current?.scrollIntoView({ behavior: 'smooth' })}
              className="px-7 py-2.5 rounded-full bg-white hover:bg-neutral-100 text-neutral-950 text-[13px] font-bold shadow-md transition-colors"
            >
              Empezar
            </button>
          </div>
        </div>
      </section>

      <div ref={giftGuideRef} className="max-w-[1380px] mx-auto px-4 md:px-6 space-y-10">
        {/* Portrait Curated Gift Collection Cards */}
        {portraitCollections.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-bold text-neutral-950">Guías de regalos y ofertas</h2>
              <button
                type="button"
                onClick={() => navigate('/categories')}
                className="text-[13px] font-semibold text-[#1e5144] hover:underline inline-flex items-center gap-1"
              >
                <span>Ver todo</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex md:grid md:grid-cols-3 gap-4 overflow-x-auto snap-x snap-mandatory no-scrollbar -mx-4 px-4 md:mx-0 md:px-0 pb-1">
              {portraitCollections.map(({ curation, store, products }) => (
                <div
                  key={`deal-cur-${curation.id}`}
                  onClick={() =>
                    navigate(
                      `/categories/${encodeURIComponent(curation.categoryId)}/curation/${encodeURIComponent(curation.id)}`
                    )
                  }
                  className="relative w-[78vw] md:w-auto shrink-0 snap-center h-[430px] rounded-[28px] overflow-hidden cursor-pointer group shadow-md flex flex-col justify-between p-5"
                >
                  <MarketplaceImage
                    src={curation.imageUrl}
                    alt={curation.title}
                    className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/25 to-black/80" />

                  {/* Top Curator Avatar + Title */}
                  <div className="relative z-10 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-full overflow-hidden bg-white border-2 border-white/80 shrink-0 shadow">
                        {store?.logoUrl ? (
                          <MarketplaceImage src={store.logoUrl} alt={store.name} />
                        ) : (
                          <div className="w-full h-full bg-[#1e5144] text-white text-[11px] font-bold flex items-center justify-center">
                            {curation.title.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                      </div>
                      <div className="text-white min-w-0">
                        <p className="text-[15px] font-bold leading-snug truncate">
                          {curation.title}
                        </p>
                        <p className="text-[11px] text-white/80 truncate">{curation.subtitle}</p>
                      </div>
                    </div>
                    <span className="px-3 py-1.5 rounded-full bg-white/20 backdrop-blur-md text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0">
                      <span>Ver todo</span>
                      <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>

                  {/* Bottom Floating Price-Tagged Product Tiles */}
                  <div
                    className={`relative z-10 grid gap-2.5 ${
                      products.length === 1 ? 'grid-cols-1 max-w-[180px]' : 'grid-cols-2'
                    }`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {products.slice(0, 2).map((prod) => (
                      <MarketplacePriceTileCard key={`dc-${curation.id}-${prod.id}`} product={prod} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Horizontal Gift Rows */}
        {giftsForHim.length > 0 && (
          <section className="space-y-3">
            <button
              type="button"
              onClick={() => navigate(pickCategoryPath(['fashion', 'vehicles', 'sports']))}
              className="inline-flex items-center gap-1 text-[18px] font-bold text-neutral-950 hover:underline"
            >
              <span>Regalos para él</span>
              <ChevronRight className="w-4 h-4" />
            </button>
            <div className="grid grid-flow-col auto-cols-[minmax(160px,1fr)] lg:auto-cols-[calc((100%-80px)/6)] gap-4 overflow-x-auto no-scrollbar pb-1">
              {giftsForHim.map((prod) => (
                <MarketplaceProductCard key={`gfh-${prod.id}`} product={prod} />
              ))}
            </div>
          </section>
        )}

        {specialDetails.length > 0 && (
          <section className="space-y-3">
            <button
              type="button"
              onClick={() => navigate(pickCategoryPath(['home', 'beauty', 'gifts']))}
              className="inline-flex items-center gap-1 text-[18px] font-bold text-neutral-950 hover:underline"
            >
              <span>Detalles especiales</span>
              <ChevronRight className="w-4 h-4" />
            </button>
            <div className="grid grid-flow-col auto-cols-[minmax(160px,1fr)] lg:auto-cols-[calc((100%-80px)/6)] gap-4 overflow-x-auto no-scrollbar pb-1">
              {specialDetails.map((prod) => (
                <MarketplaceProductCard key={`sd-${prod.id}`} product={prod} />
              ))}
            </div>
          </section>
        )}

        {/* Wide Pastel Gift-Finder Banners */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => navigate(pickCategoryPath(['beauty', 'fashion', 'home']))}
            className="rounded-[24px] p-6 text-left flex items-center justify-between gap-4 bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-100/70 border border-[#1e5144]/10 hover:shadow-md transition-shadow"
          >
            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#1e5144]">
                Envío rápido
              </p>
              <h3 className="text-[18px] font-extrabold text-neutral-950">
                Para los que siempre llegan tarde
              </h3>
              <p className="text-[13px] text-neutral-600">
                Favoritos listos para despacho inmediato en tiendas locales.
              </p>
            </div>
            <span className="w-10 h-10 rounded-full bg-white text-[#1e5144] shadow-sm flex items-center justify-center shrink-0">
              <ArrowRight className="w-4 h-4" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate(pickCategoryPath(['home', 'toys', 'gifts']))}
            className="rounded-[24px] p-6 text-left flex items-center justify-between gap-4 bg-gradient-to-r from-amber-50 via-orange-50 to-rose-50 border border-black/5 hover:shadow-md transition-shadow"
          >
            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                Selección inteligente
              </p>
              <h3 className="text-[18px] font-extrabold text-neutral-950">
                Detalles especiales bajo PEN 120
              </h3>
              <p className="text-[13px] text-neutral-600">
                Ideas listas para regalar sin salir de tu presupuesto.
              </p>
            </div>
            <span className="w-10 h-10 rounded-full bg-white text-neutral-950 shadow-sm flex items-center justify-center shrink-0">
              <ArrowRight className="w-4 h-4" />
            </span>
          </button>
        </section>

        {/* Stacked Store Deal Rows */}
        {visibleStores.length > 0 ? (
          <div className="space-y-10">
            {visibleStores.map((store) => {
              const storeProducts = visibleProducts.filter((p) => p.storeId === store.id);
              const discounted = storeProducts.filter(
                (p) => p.discountPercent && p.discountPercent > 0
              );
              const list = discounted.length > 0 ? discounted : storeProducts;

              return (
                <MarketplaceStoreStripSection
                  key={store.id}
                  store={store}
                  products={list}
                  subtitle={store.discountBanner || 'Ofertas por tiempo limitado'}
                />
              );
            })}
          </div>
        ) : (
          <div className="rounded-3xl border border-neutral-200/80 bg-neutral-50/80 py-10 px-6 text-center text-[14px] text-neutral-500">
            Aún no hay tiendas con ofertas disponibles en este momento.
          </div>
        )}
      </div>
    </div>
  );
};
