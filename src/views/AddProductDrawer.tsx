import React, { useState } from 'react';
import { Product, ProductVariant } from '../types';
import { availableBadges } from '../mockData';
import { 
  IoCloseOutline, 
  IoAddOutline, 
  IoHelpCircleOutline, 
  IoEyeOutline, 
  IoEyeOffOutline, 
  IoChevronDownOutline, 
  IoChevronUpOutline, 
  IoTrashOutline 
} from 'react-icons/io5';

interface AddProductDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onAddProduct: (product: Product) => void;
}

export const AddProductDrawer: React.FC<AddProductDrawerProps> = ({
  isOpen,
  onClose,
  onAddProduct,
}) => {
  const [name, setName] = useState('Chaqueta de cuero vegetal');
  const [description, setDescription] = useState('Chaqueta de cuero vegetal con apliques');
  const [price, setPrice] = useState('5000');
  const [category, setCategory] = useState('01. Nombre de la categoría');
  const [isAvailable, setIsAvailable] = useState('Disponible:');
  const [hasStock, setHasStock] = useState(false);
  const [isFeatured, setIsFeatured] = useState(false);
  const [selectedBadges, setSelectedBadges] = useState<string[]>(['Nuevo']);
  const [showDimensions, setShowDimensions] = useState(false);
  
  // Variants state
  const [variants, setVariants] = useState<ProductVariant[]>([
    {
      id: 'v-1',
      title: 'Adicionales',
      isRequired: false,
      selectionType: 'una',
      options: [
        { id: 'opt-1', name: 'Queso cheddar', price: 0, hasStock: false, visible: true },
        { id: 'opt-2', name: 'Bacon crujiente', price: 5, hasStock: false, visible: true },
      ],
    },
  ]);

  if (!isOpen) return null;

  const handleToggleBadge = (badgeLabel: string) => {
    if (selectedBadges.includes(badgeLabel)) {
      setSelectedBadges(selectedBadges.filter((b) => b !== badgeLabel));
    } else {
      if (selectedBadges.length < 3) {
        setSelectedBadges([...selectedBadges, badgeLabel]);
      }
    }
  };

  const handleAddOption = (variantIndex: number) => {
    const updated = [...variants];
    updated[variantIndex].options.push({
      id: `opt-${Date.now()}`,
      name: 'Nueva opción',
      price: 0,
      hasStock: false,
      visible: true,
    });
    setVariants(updated);
  };

  const handleRemoveOption = (variantIndex: number, optionIndex: number) => {
    const updated = [...variants];
    updated[variantIndex].options.splice(optionIndex, 1);
    setVariants(updated);
  };

  const handleAddVariant = () => {
    setVariants([
      ...variants,
      {
        id: `v-${Date.now()}`,
        title: 'Talle',
        isRequired: true,
        selectionType: 'una',
        options: [
          { id: `opt-${Date.now()}-1`, name: 'M', price: 0, hasStock: false, visible: true },
          { id: `opt-${Date.now()}-2`, name: 'L', price: 0, hasStock: false, visible: true },
        ],
      },
    ]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const newProduct: Product = {
      id: `prod-${Date.now()}`,
      name: name || 'Nuevo Producto',
      price: parseFloat(price) || 0,
      category: category.replace(/^\d+\.\s*/, '') || 'General',
      description,
      isAvailable: true,
      hasStock,
      isFeatured,
      badges: selectedBadges,
      variants,
    };
    onAddProduct(newProduct);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end animate-fade-in">
      <div className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col justify-between overflow-y-auto">
        {/* Header */}
        <div className="p-6 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-20">
          <h2 className="text-xl font-bold text-slate-900">
            Agregar producto
          </h2>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 cursor-pointer p-1"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-6 flex-1 text-xs">
          {/* Image */}
          <div>
            <label className="block font-bold text-slate-800 mb-1.5">Imagen</label>
            <div className="w-20 h-20 bg-[#edf2f7] border border-dashed border-slate-300 rounded-lg flex flex-col items-center justify-center text-slate-500 hover:bg-slate-200 cursor-pointer transition-colors">
              <IoAddOutline className="w-5 h-5 text-slate-400" />
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Tamaño recomendado 600x600
            </p>
          </div>

          {/* Nombre */}
          <div>
            <label className="block font-bold text-slate-800 mb-1.5">
              Nombre <span className="text-emerald-600 font-bold">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Chaqueta de cuero vegetal"
              className="w-full px-3 py-2 bg-white rounded-md border border-emerald-600/70 focus:border-emerald-600 text-sm text-slate-900 outline-none"
              required
            />
          </div>

          {/* Descripción */}
          <div>
            <label className="block font-bold text-slate-800 mb-1.5">Descripción</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Chaqueta de cuero vegetal con apliques"
              rows={3}
              maxLength={1400}
              className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white text-xs text-slate-900 outline-none"
            />
            <p className="mt-1 text-[11px] text-slate-500">Máximo 1400 caracteres</p>
          </div>

          {/* Tipo & Stock */}
          <div className="space-y-3">
            <div>
              <label className="flex items-center gap-1 font-bold text-slate-800 mb-1.5">
                Tipo <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" /> <span className="text-emerald-600 font-bold">*</span>
              </label>
              <select
                value={isAvailable}
                onChange={(e) => setIsAvailable(e.target.value)}
                className="w-full px-3 py-2 bg-[#edf2f7] rounded-md text-xs text-slate-800 border border-transparent focus:border-slate-300 outline-none cursor-pointer"
              >
                <option value="Disponible:">Disponible:</option>
                <option value="A pedido">A pedido</option>
                <option value="Consultar">Consultar</option>
              </select>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasStock}
                  onChange={(e) => setHasStock(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
              </label>
              <span className="text-xs text-slate-700 font-medium">Incluir stock disponible</span>
            </div>
          </div>

          {/* Precio */}
          <div>
            <label className="block font-bold text-slate-800 mb-1.5">
              Precio <span className="text-emerald-600 font-bold">*</span>
            </label>
            <div className="flex items-center bg-[#edf2f7] rounded-md px-3 py-2 border border-transparent focus-within:border-slate-300 focus-within:bg-white">
              <span className="text-xs text-slate-500 mr-2">$</span>
              <input
                type="number"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full bg-transparent text-sm text-slate-900 outline-none"
                placeholder="5000"
                required
              />
            </div>
            <p className="mt-1 text-[11px] text-slate-500">Precio base</p>
          </div>

          {/* Accordion: Peso y dimensiones */}
          <div className="border-t border-b border-slate-200 py-3">
            <button
              type="button"
              onClick={() => setShowDimensions(!showDimensions)}
              className="w-full flex items-center justify-between font-bold text-slate-800 hover:text-slate-900 cursor-pointer"
            >
              <span className="flex items-center gap-1">
                Peso y dimensiones <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
              </span>
              {showDimensions ? <IoChevronUpOutline className="w-4 h-4" /> : <IoChevronDownOutline className="w-4 h-4" />}
            </button>
            {showDimensions && (
              <div className="grid grid-cols-2 gap-3 mt-3 pt-2">
                <div>
                  <span className="block text-[11px] text-slate-500 mb-1">Peso (kg)</span>
                  <input type="text" placeholder="0.5" className="w-full px-2 py-1.5 bg-[#edf2f7] rounded text-xs" />
                </div>
                <div>
                  <span className="block text-[11px] text-slate-500 mb-1">Dimensiones (cm)</span>
                  <input type="text" placeholder="20 x 15 x 5" className="w-full px-2 py-1.5 bg-[#edf2f7] rounded text-xs" />
                </div>
              </div>
            )}
          </div>

          {/* Categoría */}
          <div>
            <label className="block font-bold text-slate-800 mb-1.5">
              Categoría <span className="text-emerald-600 font-bold">*</span>
            </label>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="01. Nombre de la categoría"
              className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white text-xs text-slate-900 outline-none"
              required
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Numera tus categorías para ordenarlas como quieras
            </p>

            <div className="flex items-center gap-3 mt-3">
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={isFeatured}
                  onChange={(e) => setIsFeatured(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
              </label>
              <span className="text-xs text-slate-700 font-medium">Destacar</span>
            </div>
          </div>

          {/* Insignias */}
          <div>
            <label className="block font-bold text-slate-800 mb-1.5">Insignias</label>
            <div className="flex flex-wrap gap-1.5">
              {availableBadges.map((badge) => {
                const isSelected = selectedBadges.includes(badge.label);
                return (
                  <button
                    key={badge.id}
                    type="button"
                    onClick={() => handleToggleBadge(badge.label)}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span>{badge.emoji}</span>
                    <span>{badge.label}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-slate-500">
              Se muestran sobre el nombre del producto en tu tienda. Puedes elegir hasta 3.
            </p>
          </div>

          {/* Variantes */}
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 font-bold text-slate-800">
                Variantes <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
              </span>
            </div>

            {variants.map((v, vIdx) => (
              <div key={v.id} className="border border-slate-200 rounded-lg p-4 bg-[#f8fafc] space-y-3">
                <div className="flex items-center justify-between">
                  <input
                    type="text"
                    value={v.title}
                    onChange={(e) => {
                      const updated = [...variants];
                      updated[vIdx].title = e.target.value;
                      setVariants(updated);
                    }}
                    className="font-bold text-xs bg-white px-2 py-1 rounded border border-slate-300 text-slate-800"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const updated = variants.filter((_, idx) => idx !== vIdx);
                        setVariants(updated);
                      }}
                      className="text-slate-400 hover:text-red-500 cursor-pointer"
                    >
                      <IoCloseOutline className="w-4 h-4" />
                    </button>
                    <IoChevronUpOutline className="w-4 h-4 text-slate-400" />
                  </div>
                </div>

                <p className="text-[11px] text-slate-500">
                  Recomendamos utilizar solo 1 palabra. Ej.: Elegir color
                </p>

                {/* Obligatorio toggle */}
                <div className="flex items-center gap-3">
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={v.isRequired}
                      onChange={(e) => {
                        const updated = [...variants];
                        updated[vIdx].isRequired = e.target.checked;
                        setVariants(updated);
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
                  </label>
                  <span className="text-xs text-slate-700 font-semibold">Obligatorio</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Al activarlo, el usuario deberá indicar su elección para continuar.
                </p>

                {/* Cuantas opciones */}
                <div className="pt-2">
                  <span className="block font-bold text-slate-800 mb-2">
                    ¿Cuántas opciones podrá elegir? <span className="text-emerald-600 font-bold">*</span>
                  </span>
                  <div className="flex gap-2">
                    {(['una', 'ilimitadas', 'definir'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => {
                          const updated = [...variants];
                          updated[vIdx].selectionType = opt;
                          setVariants(updated);
                        }}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize transition-colors cursor-pointer border ${
                          v.selectionType === opt
                            ? 'bg-white border-[#1b4d3e] text-[#1b4d3e] shadow-xs'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Opciones list */}
                <div className="space-y-2 pt-2">
                  <span className="block font-bold text-slate-800">Opciones</span>
                  {v.options.map((opt, oIdx) => (
                    <div key={opt.id} className="bg-white p-2.5 rounded border border-slate-200 space-y-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={opt.name}
                          onChange={(e) => {
                            const updated = [...variants];
                            updated[vIdx].options[oIdx].name = e.target.value;
                            setVariants(updated);
                          }}
                          className="flex-1 px-2 py-1 text-xs bg-[#edf2f7] rounded border border-transparent focus:bg-white focus:border-slate-300 outline-none"
                        />
                        <div className="flex items-center bg-[#edf2f7] rounded px-2 py-1">
                          <span className="text-slate-400 mr-1">$</span>
                          <input
                            type="number"
                            value={opt.price}
                            onChange={(e) => {
                              const updated = [...variants];
                              updated[vIdx].options[oIdx].price = parseFloat(e.target.value) || 0;
                              setVariants(updated);
                            }}
                            className="w-12 bg-transparent text-xs text-slate-800 outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const updated = [...variants];
                            updated[vIdx].options[oIdx].visible = !opt.visible;
                            setVariants(updated);
                          }}
                          className="text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {opt.visible ? <IoEyeOutline className="w-4 h-4" /> : <IoEyeOffOutline className="w-4 h-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveOption(vIdx, oIdx)}
                          className="text-slate-400 hover:text-red-500 cursor-pointer"
                        >
                          <IoCloseOutline className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="relative inline-flex items-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={opt.hasStock}
                            onChange={(e) => {
                              const updated = [...variants];
                              updated[vIdx].options[oIdx].hasStock = e.target.checked;
                              setVariants(updated);
                            }}
                            className="sr-only peer"
                          />
                          <div className="w-7 h-4 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
                        </label>
                        <span className="text-[11px] text-slate-500">Incluir stock disponible</span>
                      </div>
                    </div>
                  ))}

                  <p className="text-[11px] text-slate-500">
                    El precio que ingreses se sumará al valor base del producto.
                  </p>

                  <button
                    type="button"
                    onClick={() => handleAddOption(vIdx)}
                    className="flex items-center gap-1 text-xs font-bold text-[#1b4d3e] hover:underline cursor-pointer pt-1"
                  >
                    <IoAddOutline className="w-3.5 h-3.5" />
                    <span>Agregar opción</span>
                  </button>
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={handleAddVariant}
              className="w-full py-2.5 border-2 border-[#1b4d3e] text-[#1b4d3e] font-bold rounded-lg hover:bg-emerald-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <IoAddOutline className="w-4 h-4" />
              <span>Agregar variante</span>
            </button>
          </div>

          {/* Submit button inside drawer */}
          <div className="pt-4 sticky bottom-0 bg-white pb-2">
            <button
              type="submit"
              className="w-full py-3 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold text-sm rounded-md transition-colors shadow-sm cursor-pointer"
            >
              Agregar producto
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
