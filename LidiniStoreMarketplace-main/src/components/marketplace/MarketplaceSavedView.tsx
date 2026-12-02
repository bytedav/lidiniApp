import React, { useMemo, useState } from 'react';
import { Globe, Heart, Lock, Plus, Trash2, X } from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import type { MarketplaceProduct, UserCollection } from '../../types/marketplace';
import { MarketplaceImage, MarketplaceProductCard } from './MarketplaceCards';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';

export const MarketplaceSavedView: React.FC = () => {
  const {
    catalog,
    navigate,
    savedProductIds,
    collections,
    openCreateCollectionModal,
    toggleProductInCollection,
    deleteCollection,
  } = useMarketplace();

  const [selectedCollection, setSelectedCollection] = useState<UserCollection | null>(
    null
  );

  const productsById = useMemo(() => {
    const map = new Map<string, MarketplaceProduct>();
    for (const p of catalog.products) {
      map.set(p.id, p);
    }
    return map;
  }, [catalog.products]);

  const savedProducts = useMemo(
    () =>
      savedProductIds
        .map((id) => productsById.get(id))
        .filter((p): p is MarketplaceProduct => Boolean(p)),
    [savedProductIds, productsById]
  );

  const activeCollection = useMemo(
    () =>
      selectedCollection
        ? collections.find((c) => c.id === selectedCollection.id) || null
        : null,
    [collections, selectedCollection]
  );

  const activeCollectionProducts = useMemo(
    () =>
      (activeCollection?.productIds || [])
        .map((id) => productsById.get(id))
        .filter((p): p is MarketplaceProduct => Boolean(p)),
    [activeCollection, productsById]
  );

  return (
    <div className="max-w-[1220px] mx-auto px-4 sm:px-6 pt-6 space-y-10">
      {/* Centered Header + Create Collection Trigger */}
      <div className="relative flex items-center justify-center min-h-[44px]">
        <h1 className="text-[20px] font-extrabold text-neutral-950">Guardados</h1>
        <button
          type="button"
          onClick={() => openCreateCollectionModal(null)}
          aria-label="Crear colección"
          className="absolute right-0 w-10 h-10 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center text-neutral-900 transition-colors"
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>

      {/* Colecciones Section */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[18px] font-bold text-neutral-950">Colecciones</h2>
          <button
            type="button"
            onClick={() => openCreateCollectionModal(null)}
            className="text-[13px] font-semibold text-[#1e5144] hover:underline"
          >
            + Nueva colección
          </button>
        </div>

        {collections.length === 0 ? (
          <div className="rounded-3xl bg-[#F7F7F8] p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <p className="text-[14px] font-bold text-neutral-950">
                Organiza tus ideas y regalos en colecciones
              </p>
              <p className="text-[13px] text-neutral-500">
                Crea listas privadas o compartibles para tus próximas compras.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openCreateCollectionModal(null)}
              className="px-5 py-2.5 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[13px] font-bold shrink-0"
            >
              Crear colección
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {collections.map((col) => {
              const firstProd = col.productIds
                .map((id) => productsById.get(id))
                .find(Boolean);
              return (
                <div
                  key={col.id}
                  onClick={() => setSelectedCollection(col)}
                  className="group cursor-pointer rounded-[24px] bg-[#F3F4F6] hover:bg-[#EAECEF] transition-colors p-4 h-48 flex flex-col justify-between relative overflow-hidden"
                >
                  <div className="flex-1 flex items-center justify-center pt-1">
                    <div className="w-24 h-24 rounded-2xl overflow-hidden bg-white shadow-md -rotate-3 group-hover:rotate-0 transition-transform duration-300">
                      {firstProd ? (
                        <MarketplaceImage src={firstProd.images[0]} alt={col.name} />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-emerald-50 text-[#1e5144]">
                          <Heart className="w-7 h-7 fill-[#1e5144]" />
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2">
                    <span className="flex items-center gap-1.5 text-[14px] font-bold text-neutral-950 truncate">
                      <span className="truncate">{col.name}</span>
                      {col.isPrivate ? (
                        <Lock className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                      ) : (
                        <Globe className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                      )}
                    </span>
                    <span className="text-[11px] font-semibold text-neutral-500 tabular-nums shrink-0">
                      {col.productIds.length}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Guardados Products Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[18px] font-bold text-neutral-950">
            Artículos guardados ({savedProducts.length})
          </h2>
        </div>

        {savedProducts.length === 0 ? (
          <div className="rounded-[28px] bg-[#F7F7F8] py-16 px-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-white shadow-xs mx-auto flex items-center justify-center text-[#1e5144]">
              <Heart className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-[17px] font-bold text-neutral-950">
                Aún no tienes artículos guardados
              </h3>
              <p className="text-[13px] text-neutral-500 max-w-sm mx-auto">
                Toca el corazón en cualquier producto del Marketplace para guardarlo aquí y seguir sus ofertas.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/marketplace')}
              className="px-6 py-3 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[14px] font-bold"
            >
              Descubrir productos
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {savedProducts.map((prod) => (
              <MarketplaceProductCard key={prod.id} product={prod} />
            ))}
          </div>
        )}
      </section>

      {/* Collection Detail Sheet */}
      <Sheet
        open={Boolean(activeCollection)}
        onOpenChange={(open) => {
          if (!open) setSelectedCollection(null);
        }}
      >
        <SheetContent
          side="right"
          showCloseButton={false}
          className="w-full sm:max-w-[460px] bg-white text-neutral-950 p-6 overflow-y-auto"
        >
          {activeCollection && (
            <>
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2 min-w-0">
                  <SheetTitle className="text-[18px] font-bold truncate">
                    {activeCollection.name}
                  </SheetTitle>
                  {activeCollection.isPrivate ? (
                    <Lock className="w-4 h-4 text-neutral-400 shrink-0" />
                  ) : (
                    <Globe className="w-4 h-4 text-neutral-400 shrink-0" />
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Eliminar colección"
                    onClick={() => {
                      deleteCollection(activeCollection.id);
                      setSelectedCollection(null);
                    }}
                    className="w-9 h-9 rounded-full bg-red-50 hover:bg-red-100 text-[#DC2626] flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedCollection(null)}
                    className="w-9 h-9 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {activeCollectionProducts.length === 0 ? (
                <p className="text-[14px] text-neutral-500 py-8 text-center">
                  Esta colección está vacía.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-4">
                  {activeCollectionProducts.map((prod) => (
                    <div key={prod.id} className="space-y-1.5">
                      <MarketplaceProductCard product={prod} compact />
                      <button
                        type="button"
                        onClick={() =>
                          toggleProductInCollection(activeCollection.id, prod.id)
                        }
                        className="text-[11px] font-semibold text-neutral-500 hover:text-[#DC2626]"
                      >
                        Quitar de la colección
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
};
