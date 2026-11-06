import React, { useState } from 'react';
import { Product } from '../types';
import { AddProductDrawer } from './AddProductDrawer';
import { 
  IoAddOutline, 
  IoSearchOutline, 
  IoPencilOutline, 
  IoCloudUploadOutline, 
  IoDocumentTextOutline, 
  IoSwapVerticalOutline, 
  IoReorderTwoOutline, 
  IoChevronDownOutline, 
  IoChevronUpOutline, 
  IoLinkOutline, 
  IoCopyOutline, 
  IoTrashOutline, 
  IoCubeOutline, 
  IoCheckmarkOutline 
} from 'react-icons/io5';

interface ProductsViewProps {
  products: Product[];
  onAddProduct: (product: Product) => void;
  onDeleteProduct: (id: string) => void;
}

export const ProductsView: React.FC<ProductsViewProps> = ({
  products,
  onAddProduct,
  onDeleteProduct,
}) => {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('Categorías');
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({
    denu: true,
  });
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Group products by category
  const categories = Array.from(new Set(products.map((p) => p.category || 'General')));

  const toggleCategory = (cat: string) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [cat]: !prev[cat],
    }));
  };

  const handleCopyLink = (prodId: string) => {
    setCopiedId(prodId);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      {/* Action Toolbar matching screenshot 13/14 */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        {/* Left filters */}
        <div className="flex items-center gap-3">
          <select
            value={selectedCategoryFilter}
            onChange={(e) => setSelectedCategoryFilter(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-semibold text-slate-800 outline-none cursor-pointer"
          >
            <option value="Categorías">Categorías</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <div className="flex items-center bg-white border border-slate-300 rounded-md px-3 py-1.5 focus-within:border-slate-500">
            <IoSearchOutline className="w-3.5 h-3.5 text-slate-400 mr-2" />
            <input
              type="text"
              placeholder="Buscar..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="text-xs bg-transparent text-slate-800 outline-none w-32 sm:w-48"
            />
          </div>
        </div>

        {/* Right utility buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-semibold rounded-md transition-colors cursor-pointer"
          >
            <IoPencilOutline className="w-3.5 h-3.5" />
            <span>Carga de dimensiones</span>
          </button>

          <button
            type="button"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-semibold rounded-md transition-colors cursor-pointer"
          >
            <IoCloudUploadOutline className="w-3.5 h-3.5" />
            <span>Carga inicial</span>
          </button>

          <button
            type="button"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-md transition-colors cursor-pointer"
          >
            <IoPencilOutline className="w-3.5 h-3.5 text-emerald-700" />
            <span>Editar</span>
          </button>

          <button
            type="button"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-md transition-colors cursor-pointer"
          >
            <IoDocumentTextOutline className="w-3.5 h-3.5 text-emerald-700" />
            <span>Editar por planilla</span>
          </button>

          <button
            type="button"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-md transition-colors cursor-pointer"
          >
            <IoSwapVerticalOutline className="w-3.5 h-3.5 text-emerald-700" />
            <span>Ordenar alfabéticamente</span>
          </button>

          <button
            type="button"
            onClick={() => setIsDrawerOpen(true)}
            className="flex items-center gap-1.5 px-4 py-1.5 bg-[#1b4d3e] hover:bg-[#164034] text-white text-xs font-bold rounded-md transition-colors shadow-xs cursor-pointer"
          >
            <IoAddOutline className="w-4 h-4" />
            <span>Agregar</span>
          </button>
        </div>
      </div>

      {/* Main product list or Empty State */}
      {products.length === 0 ? (
        /* Empty state matching screenshot 10 */
        <div className="max-w-xl mx-auto my-16 bg-[#eff7f3] border border-[#d6ebe0] rounded-xl p-8 flex items-center justify-center gap-6 text-center sm:text-left">
          <div className="w-20 h-20 bg-white border border-slate-300 rounded-md flex items-center justify-center shrink-0 shadow-xs">
            <IoCubeOutline className="w-10 h-10 text-slate-500" />
          </div>
          <div className="space-y-3">
            <h3 className="text-base font-bold text-slate-900">
              Publica tu primer producto
            </h3>
            <p className="text-xs text-slate-600">
              para comenzar a recibir pedidos.
            </p>
            <button
              onClick={() => setIsDrawerOpen(true)}
              className="flex items-center gap-1.5 px-4 py-2 bg-[#1b4d3e] text-white text-xs font-bold rounded-md hover:bg-[#164034] transition-colors cursor-pointer"
            >
              <IoAddOutline className="w-3.5 h-3.5" />
              <span>Agregar producto</span>
            </button>
          </div>
        </div>
      ) : (
        /* Category accordion and product row matching screenshot 13/14 */
        <div className="space-y-4">
          {categories.map((cat) => {
            const catProducts = products.filter((p) => p.category === cat);
            const isExpanded = expandedCategories[cat] !== false;

            return (
              <div key={cat} className="space-y-2">
                {/* Category Header Row */}
                <div className="flex items-center justify-between py-2 px-1 text-sm font-bold text-slate-800">
                  <div className="flex items-center gap-2">
                    <IoReorderTwoOutline className="w-4 h-4 text-slate-400 cursor-grab" />
                    <button
                      onClick={() => toggleCategory(cat)}
                      className="flex items-center gap-1.5 hover:text-slate-900 cursor-pointer"
                    >
                      <span>{cat}</span>
                      <span className="text-xs text-slate-500 font-semibold">({catProducts.length})</span>
                      {isExpanded ? (
                        <IoChevronUpOutline className="w-4 h-4 text-slate-500 ml-1" />
                      ) : (
                        <IoChevronDownOutline className="w-4 h-4 text-slate-500 ml-1" />
                      )}
                    </button>
                    <button className="text-slate-400 hover:text-slate-700 ml-1 cursor-pointer">
                      <IoPencilOutline className="w-3.5 h-3.5" />
                    </button>
                    <button className="text-slate-400 hover:text-slate-700 cursor-pointer">
                      <IoLinkOutline className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Product Children */}
                {isExpanded && (
                  <div className="space-y-1.5 pl-6">
                    {catProducts.map((prod) => (
                      <div
                        key={prod.id}
                        className="bg-white border border-slate-200/80 rounded-lg p-3 flex items-center justify-between hover:border-slate-300 transition-colors shadow-2xs"
                      >
                        <div className="flex items-center gap-3">
                          <IoReorderTwoOutline className="w-3.5 h-3.5 text-slate-300 cursor-grab" />
                          <div className="w-10 h-10 rounded bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                            <IoCubeOutline className="w-5 h-5 text-slate-400" />
                          </div>
                          <div>
                            <div className="text-xs font-bold text-slate-900">{prod.name}</div>
                            {prod.badges.length > 0 && (
                              <div className="flex gap-1 mt-0.5">
                                {prod.badges.map((b) => (
                                  <span key={b} className="text-[10px] text-emerald-800 font-medium">
                                    {b}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-6">
                          <span className="text-xs font-bold text-slate-800">
                            S/ {prod.price.toFixed(2)}
                          </span>

                          <div className="flex items-center gap-2 text-slate-400">
                            <button 
                              onClick={() => handleCopyLink(prod.id)}
                              className="hover:text-slate-700 p-1 cursor-pointer"
                              title="Copiar link del producto"
                            >
                              {copiedId === prod.id ? (
                                <IoCheckmarkOutline className="w-4 h-4 text-emerald-600" />
                              ) : (
                                <IoLinkOutline className="w-4 h-4" />
                              )}
                            </button>
                            <button 
                              onClick={() => {
                                onAddProduct({
                                  ...prod,
                                  id: `prod-${Date.now()}`,
                                  name: `${prod.name} (copia)`,
                                });
                              }}
                              className="hover:text-slate-700 p-1 cursor-pointer"
                              title="Duplicar producto"
                            >
                              <IoCopyOutline className="w-4 h-4" />
                            </button>
                            <button 
                              onClick={() => onDeleteProduct(prod.id)}
                              className="hover:text-red-600 p-1 cursor-pointer"
                              title="Eliminar producto"
                            >
                              <IoTrashOutline className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Slide-over Drawer for adding product */}
      <AddProductDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        onAddProduct={onAddProduct}
      />
    </div>
  );
};
