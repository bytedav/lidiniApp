import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { readAndResizeImageFile, useMarketplace } from '../../context/MarketplaceContext';
import {
  MarketplaceProductCard,
  MarketplaceStoreShowcaseCard,
} from './MarketplaceCards';

export const MarketplaceSearchView: React.FC = () => {
  const {
    route,
    catalog,
    searchQuery,
    setSearchQuery,
    executeSearch,
    hiddenStoreIds,
    visualSearchImage,
    visualSearchResult,
    isVisualSearching,
    visualSearchError,
    clearVisualSearch,
    executeVisualSearch,
  } = useMarketplace();

  const initialQ = route.query ?? searchQuery ?? '';
  const [onlyDeals, setOnlyDeals] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const term = (searchQuery || initialQ).trim().toLowerCase();

  const handleImageSelect = async (file?: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await readAndResizeImageFile(file);
      await executeVisualSearch(dataUrl, searchQuery);
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo cargar la imagen seleccionada.');
    }
  };

  const matchingProducts = useMemo(() => {
    let list = catalog.products.filter((p) => !hiddenStoreIds.includes(p.storeId));

    if (visualSearchResult) {
      const idRank = new Map<string, number>();
      visualSearchResult.matchedProductIds.forEach((id, idx) => idRank.set(id, idx));
      const keywords = visualSearchResult.keywords
        .map((k) => k.toLowerCase())
        .filter((k) => k.length > 1);

      const scored = list
        .map((p) => {
          let score = 0;
          const rankIdx = idRank.get(p.id);
          if (rankIdx !== undefined) {
            score += 100 - rankIdx * 5;
          }
          const haystack = `${p.name} ${p.storeName} ${p.categoryId} ${p.description}`.toLowerCase();
          for (const kw of keywords) {
            if (haystack.includes(kw)) score += 12;
          }
          if (term && haystack.includes(term)) {
            score += 25;
          }
          return { product: p, score };
        })
        .filter((entry) => entry.score > 0 || (keywords.length === 0 && !term));

      scored.sort((a, b) => b.score - a.score);
      list = scored.map((entry) => entry.product);
    } else if (term) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(term) ||
          p.storeName.toLowerCase().includes(term) ||
          p.description.toLowerCase().includes(term)
      );
    }

    if (onlyDeals) {
      list = list.filter((p) => typeof p.discountPercent === 'number' && p.discountPercent > 0);
    }

    return list;
  }, [catalog.products, hiddenStoreIds, term, onlyDeals, visualSearchResult]);

  const matchingStores = useMemo(() => {
    const visible = catalog.stores.filter((s) => !hiddenStoreIds.includes(s.id));
    if (visualSearchResult && matchingProducts.length > 0) {
      const storeOrder = Array.from(new Set(matchingProducts.map((p) => p.storeId)));
      return storeOrder
        .map((sid) => visible.find((s) => s.id === sid))
        .filter((s): s is NonNullable<typeof s> => Boolean(s));
    }
    if (!term) return visible.slice(0, 5);
    return visible.filter(
      (s) =>
        s.name.toLowerCase().includes(term) ||
        s.description.toLowerCase().includes(term)
    );
  }, [catalog.stores, hiddenStoreIds, term, visualSearchResult, matchingProducts]);

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-5 space-y-8">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          void handleImageSelect(file);
        }}
      />

      {/* Top Search Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (visualSearchImage) {
            void executeVisualSearch(visualSearchImage, searchQuery);
          } else {
            executeSearch(searchQuery);
          }
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const file = e.dataTransfer.files?.[0];
          if (file && file.type.startsWith('image/')) {
            void handleImageSelect(file);
          }
        }}
        className="max-w-[540px] mx-auto flex items-center gap-2.5 pl-4 pr-3 py-2.5 rounded-full bg-white shadow-[0_8px_28px_rgba(0,0,0,0.08)] border border-black/8 focus-within:border-[#1e5144]/40 focus-within:ring-2 focus-within:ring-[#1e5144]/10"
      >
        <Search className="w-4 h-4 text-neutral-400 shrink-0" />
        <input
          type="text"
          value={searchQuery || initialQ}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Buscar productos, tiendas o subir una imagen..."
          className="flex-1 bg-transparent text-[14px] text-neutral-950 outline-none"
        />
        {(searchQuery || initialQ) && (
          <button
            type="button"
            aria-label="Limpiar texto"
            onClick={() => {
              setSearchQuery('');
              if (!visualSearchImage) executeSearch('');
            }}
            className="p-1 text-neutral-400 hover:text-neutral-800"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          title="Buscar por imagen"
          aria-label="Buscar por imagen"
          onClick={() => fileInputRef.current?.click()}
          className="p-1.5 rounded-full text-neutral-500 hover:text-[#1e5144] hover:bg-emerald-50 transition-colors"
        >
          <ImageIcon className="w-4 h-4" />
        </button>
      </form>

      {/* Active Visual Search Context Banner */}
      {visualSearchImage && (
        <div className="rounded-[24px] bg-white border border-black/8 shadow-[0_8px_28px_rgba(0,0,0,0.05)] p-4 flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="relative w-20 h-20 rounded-2xl overflow-hidden bg-neutral-100 shrink-0 shadow-xs">
            <img
              src={visualSearchImage}
              alt="Imagen buscada"
              className="w-full h-full object-cover"
            />
            <button
              type="button"
              aria-label="Quitar imagen"
              onClick={() => clearVisualSearch()}
              className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-neutral-900/80 hover:bg-neutral-950 text-white flex items-center justify-center"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 min-w-0 space-y-2">
            {isVisualSearching ? (
              <div className="flex items-center gap-2.5 text-[14px] font-semibold text-neutral-900">
                <Loader2 className="w-4 h-4 text-[#1e5144] animate-spin shrink-0" />
                <span>Analizando imagen para encontrar coincidencias visuales...</span>
              </div>
            ) : visualSearchError ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[13px] text-red-700 font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{visualSearchError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void executeVisualSearch(visualSearchImage, searchQuery)}
                  className="px-3.5 py-1.5 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[12px] font-semibold inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reintentar</span>
                </button>
              </div>
            ) : visualSearchResult ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#1e5144] text-[11px] font-bold">
                    <Sparkles className="w-3 h-3" />
                    <span>Búsqueda visual</span>
                  </span>
                  <h2 className="text-[15px] font-bold text-neutral-950">
                    {visualSearchResult.detectedLabel}
                  </h2>
                </div>
                {visualSearchResult.keywords.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {visualSearchResult.keywords.slice(0, 6).map((kw) => (
                      <button
                        key={kw}
                        type="button"
                        onClick={() => executeSearch(kw)}
                        className="px-2.5 py-1 rounded-full bg-neutral-100 hover:bg-emerald-50 hover:text-[#1e5144] text-[11px] font-semibold text-neutral-700 transition-colors"
                      >
                        {kw}
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[13px] text-neutral-600">
                  Imagen lista para buscar productos similares.
                </p>
                <button
                  type="button"
                  onClick={() => void executeVisualSearch(visualSearchImage, searchQuery)}
                  className="px-4 py-1.5 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[12px] font-semibold"
                >
                  Buscar con esta imagen
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[20px] font-extrabold text-neutral-950">
          {visualSearchResult
            ? `Resultados para “${visualSearchResult.detectedLabel}”`
            : term
            ? `Resultados para “${searchQuery || initialQ}”`
            : 'Explorar resultados'}
        </h1>
        <button
          type="button"
          onClick={() => setOnlyDeals((v) => !v)}
          className={`px-4 py-2 rounded-full text-[13px] font-semibold inline-flex items-center gap-1.5 border ${
            onlyDeals
              ? 'bg-[#1e5144] text-white border-[#1e5144]'
              : 'bg-white text-neutral-800 border-neutral-200 hover:bg-neutral-50'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Solo ofertas</span>
        </button>
      </div>

      {matchingStores.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-[17px] font-bold text-neutral-950">Tiendas</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {matchingStores.slice(0, 5).map((store) => (
              <MarketplaceStoreShowcaseCard key={store.id} store={store} />
            ))}
          </div>
        </section>
      )}

      <section className="space-y-4">
        <h2 className="text-[17px] font-bold text-neutral-950">
          Productos ({matchingProducts.length})
        </h2>
        {matchingProducts.length === 0 ? (
          <div className="rounded-3xl bg-[#F7F7F8] py-14 text-center space-y-2">
            <p className="text-[16px] font-bold text-neutral-950">
              No encontramos coincidencias
            </p>
            <p className="text-[13px] text-neutral-500">
              Intenta con otra imagen o término como “labial”, “hoodie”, “cerámica” o “regalos”.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {matchingProducts.map((prod) => (
              <MarketplaceProductCard key={prod.id} product={prod} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
