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
  IoTrashOutline,
  IoImageOutline
} from 'react-icons/io5';

interface AddProductDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onAddProduct: (product: Product) => void;
  existingCategories?: string[];
}

export const AddProductDrawer: React.FC<AddProductDrawerProps> = ({
  isOpen,
  onClose,
  onAddProduct,
  existingCategories = ['denu', 'Chaquetas', 'Accesorios'],
}) => {
  const [name, setName] = useState('Chaqueta de cuero vegetal');
  const [description, setDescription] = useState('Chaqueta de cuero vegetal con apliques');
  const [price, setPrice] = useState('5000');
  const [category, setCategory] = useState('denu');
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const [isAvailable, setIsAvailable] = useState('Disponible:');
  const [hasStock, setHasStock] = useState(false);
  const [stockQuantity, setStockQuantity] = useState<number>(10);
  const [outOfStockAction, setOutOfStockAction] = useState<'pause' | 'continue'>('pause');
  const [previousPrice, setPreviousPrice] = useState('');
  const [unit, setUnit] = useState('');
  const [isFeatured, setIsFeatured] = useState(false);
  const [selectedBadges, setSelectedBadges] = useState<string[]>(['Nuevo']);
  const [showDimensions, setShowDimensions] = useState(true);

  // Dimensions state
  const [weight, setWeight] = useState('');
  const [depth, setDepth] = useState('');
  const [height, setHeight] = useState('');
  const [width, setWidth] = useState('');

  // Multi-image state matching image_8034fe05.png
  const [images, setImages] = useState<string[]>([
    'https://images.unsplash.com/photo-1551028719-00167b16eac5?w=500&auto=format&fit=crop&q=80',
  ]);
  
  // Variants state matching image_daa77b6b.png & image_5e95a60b.png
  const [variants, setVariants] = useState<ProductVariant[]>([
    {
      id: 'v-1',
      title: 'Adicionales',
      isRequired: false,
      selectionType: 'una',
      options: [
        { 
          id: 'opt-1', 
          name: 'Queso cheddar', 
          price: 0, 
          hasStock: true, 
          stockQuantity: 0, 
          visible: true 
        },
        { 
          id: 'opt-2', 
          name: 'Bacon crujiente', 
          price: 5, 
          hasStock: false, 
          stockQuantity: 0, 
          visible: true 
        },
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

  const handleAddImage = () => {
    const defaultPlaceholder = 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=500&auto=format&fit=crop&q=80';
    setImages([...images, defaultPlaceholder]);
  };

  const handleRemoveImage = (index: number) => {
    setImages(images.filter((_, i) => i !== index));
  };

  const handleAddOption = (variantIndex: number) => {
    const updated = [...variants];
    updated[variantIndex].options.push({
      id: `opt-${Date.now()}`,
      name: 'Nueva opción',
      price: 0,
      hasStock: false,
      stockQuantity: 0,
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
          { id: `opt-${Date.now()}-1`, name: 'M', price: 0, hasStock: false, stockQuantity: 0, visible: true },
          { id: `opt-${Date.now()}-2`, name: 'L', price: 0, hasStock: false, stockQuantity: 0, visible: true },
        ],
      },
    ]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = parseFloat(price) || 0;
    const parsedPrev = parseFloat(previousPrice) || undefined;
    
    let badges = [...selectedBadges];
    if (parsedPrev && parsedPrev > parsedPrice) {
      const discountPct = Math.round(((parsedPrev - parsedPrice) / parsedPrev) * 100);
      badges = [`${discountPct}% OFF`, ...badges.filter((b) => !b.includes('% OFF'))];
    }

    const newProduct: Product = {
      id: `prod-${Date.now()}`,
      name: name || 'Nuevo Producto',
      price: parsedPrice,
      previousPrice: parsedPrev,
      unit: unit.trim() || undefined,
      category: category.trim() || 'General',
      description,
      imageUrl: images[0] || '',
      images,
      isAvailable: isAvailable === 'Disponible:',
      hasStock,
      stockQuantity: hasStock ? Number(stockQuantity) : undefined,
      outOfStockAction: hasStock ? outOfStockAction : undefined,
      isFeatured,
      badges,
      variants,
      weight,
      depth,
      height,
      width,
    };
    onAddProduct(newProduct);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end animate-fade-in">
      <div className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col justify-between overflow-y-auto">
        {/* Header */}
        <div className="p-5 sm:p-6 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-20">
          <h2 className="text-xl font-bold text-slate-900">
            Agregar producto
          </h2>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 cursor-pointer p-1"
          >
            <IoCloseOutline className="w-6 h-6" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-6 flex-1 text-xs">
          
          {/* 1. Imagenes con soporte multi-imagen matching image_8034fe05.png */}
          <div>
            <label className="block font-bold text-slate-800 mb-2">Imagen</label>
            <div className="flex items-center gap-3 flex-wrap">
              {images.map((imgUrl, idx) => (
                <div key={idx} className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border border-slate-200 group bg-slate-100">
                  <img src={imgUrl} alt={`Product ${idx + 1}`} className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => handleRemoveImage(idx)}
                    className="absolute inset-0 bg-black/50 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    title="Eliminar imagen"
                  >
                    <IoTrashOutline className="w-4 h-4" />
                  </button>
                </div>
              ))}

              {/* Botón '+' para agregar más imágenes */}
              <button
                type="button"
                onClick={handleAddImage}
                className="w-16 h-16 sm:w-20 sm:h-20 bg-[#edf2f7] border-2 border-dashed border-slate-300 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-200 hover:border-slate-400 cursor-pointer transition-colors"
                title="Subir otra imagen"
              >
                <IoAddOutline className="w-6 h-6 text-slate-400" />
              </button>
            </div>
            <p className="mt-2 text-[11px] text-slate-500">
              Tamaño recomendado 600x600
            </p>
          </div>

          {/* 2. Nombre */}
          <div>
            <label className="block font-bold text-slate-800 mb-1.5">
              Nombre <span className="text-emerald-600 font-bold">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Chaqueta de cuero vegetal"
              className="w-full px-3 py-2 bg-white rounded-md border border-emerald-600/70 focus:border-emerald-600 text-sm text-slate-900 outline-none shadow-2xs"
              required
            />
          </div>

          {/* 3. Descripción */}
          <div>
            <label className="block font-bold text-slate-800 mb-1.5">Descripción</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Chaqueta de cuero vegetal con apliques"
              rows={3}
              maxLength={1400}
              className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white text-xs text-slate-900 outline-none resize-y"
            />
            <p className="mt-1 text-[11px] text-slate-500">Máximo 1400 caracteres</p>
          </div>

          {/* 4. Tipo & Stock */}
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

            {/* When hasStock is activated */}
            {hasStock && (
              <div className="p-3.5 bg-emerald-50/50 border border-emerald-200/80 rounded-xl space-y-3 animate-fade-in text-xs">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    Cantidad de stock disponible <span className="text-emerald-600 font-bold">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={stockQuantity}
                    onChange={(e) => setStockQuantity(parseInt(e.target.value) || 0)}
                    placeholder="10"
                    className="w-32 px-3 py-1.5 bg-white rounded border border-slate-300 text-xs font-bold text-slate-900 outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Se descontará automáticamente con cada pedido recibido.
                  </p>
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    Al agotarse el stock
                  </label>
                  <select
                    value={outOfStockAction}
                    onChange={(e) => setOutOfStockAction(e.target.value as 'pause' | 'continue')}
                    className="w-full px-3 py-1.5 bg-white rounded border border-slate-300 text-xs text-slate-800 outline-none cursor-pointer"
                  >
                    <option value="pause">Pausar producto (mostrar como 'No disponible')</option>
                    <option value="continue">Continuar vendiendo (permitir pedidos sin stock)</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* 5. Precios & Ofertas */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-800 mb-1.5">
                  Precio actual <span className="text-emerald-600 font-bold">*</span>
                </label>
                <div className="flex items-center bg-[#edf2f7] rounded-md px-3 py-2 border border-transparent focus-within:border-slate-300 focus-within:bg-white">
                  <span className="text-xs font-bold text-slate-500 mr-1.5">S/</span>
                  <input
                    type="number"
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none"
                    placeholder="19.89"
                    required
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">Precio final de venta</p>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1.5">
                  Precio anterior (oferta)
                </label>
                <div className="flex items-center bg-[#edf2f7] rounded-md px-3 py-2 border border-transparent focus-within:border-slate-300 focus-within:bg-white">
                  <span className="text-xs font-bold text-slate-500 mr-1.5">S/</span>
                  <input
                    type="number"
                    step="0.01"
                    value={previousPrice}
                    onChange={(e) => setPreviousPrice(e.target.value)}
                    className="w-full bg-transparent text-sm text-slate-900 outline-none"
                    placeholder="29.90"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  {parseFloat(previousPrice) > parseFloat(price) ? (
                    <span className="text-emerald-700 font-bold">
                      Descuento del {Math.round(((parseFloat(previousPrice) - parseFloat(price)) / parseFloat(previousPrice)) * 100)}% OFF
                    </span>
                  ) : (
                    'Opcional para mostrar precio tachado'
                  )}
                </p>
              </div>
            </div>

            {/* Unidad / Detalle de contenido (ej: 1un, 490ml, 90g) matching WhatsApp reference */}
            <div>
              <label className="block font-bold text-slate-800 mb-1.5">
                Unidad o detalle de presentación
              </label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="Ej: 1un · S/ 19.89/un, 490ml · S/ 29.59/L, 90g"
                className="w-full px-3 py-2 bg-[#edf2f7] rounded-md text-xs text-slate-900 outline-none border border-transparent focus:border-slate-300 focus:bg-white"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Se muestra debajo del precio en la vista móvil de tu tienda (ej. 1un, 750ml, Pack x6)
              </p>
            </div>
          </div>

          {/* 6. Peso y dimensiones matching image_f3a427ea.png */}
          <div className="border border-slate-200 rounded-xl p-4 bg-[#fbfdfc] space-y-3.5">
            <button
              type="button"
              onClick={() => setShowDimensions(!showDimensions)}
              className="w-full flex items-center justify-between font-bold text-slate-800 hover:text-slate-900 cursor-pointer"
            >
              <span className="flex items-center gap-1.5 text-sm">
                Peso y dimensiones <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
              </span>
              <span className="p-1 rounded-md border border-slate-200 bg-white">
                {showDimensions ? <IoChevronUpOutline className="w-3.5 h-3.5 text-slate-600" /> : <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-600" />}
              </span>
            </button>

            {showDimensions && (
              <div className="space-y-4 pt-1 animate-fade-in">
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Las dimensiones y el peso son campos obligatorios para activar la opción de envío a través de terceros. Permiten calcular el costo y la disponibilidad de las empresas para hacer el envío. Asegúrate de brindar la información correcta.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                  {/* Left: Peso */}
                  <div className="md:col-span-7 space-y-1">
                    <label className="block font-bold text-slate-700">Peso</label>
                    <div className="flex rounded-lg overflow-hidden border border-slate-200 bg-[#edf2f7]">
                      <input
                        type="text"
                        value={weight}
                        onChange={(e) => setWeight(e.target.value)}
                        placeholder="0,500"
                        className="flex-1 px-3 py-2 bg-transparent text-xs text-slate-900 outline-none"
                      />
                      <span className="bg-[#1e5144] text-white px-3 py-2 font-bold text-xs flex items-center justify-center shrink-0">
                        Kg.
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400 block pt-0.5">Ej: 0,500 Kg</span>
                  </div>

                  {/* Right: 3D Box Cube Diagram */}
                  <div className="md:col-span-5 flex justify-center py-1">
                    <svg className="w-28 h-20 text-[#1e5144]" viewBox="0 0 120 90" fill="none" stroke="currentColor">
                      {/* Isometric Cube */}
                      <path d="M60 10 L100 30 L60 50 L20 30 Z" strokeWidth="2" fill="rgba(30, 81, 68, 0.05)" />
                      <path d="M20 30 L60 50 L60 85 L20 65 Z" strokeWidth="2" fill="rgba(30, 81, 68, 0.1)" />
                      <path d="M100 30 L60 50 L60 85 L100 65 Z" strokeWidth="2" fill="rgba(30, 81, 68, 0.15)" />
                      {/* Guides & Labels */}
                      <line x1="12" y1="35" x2="12" y2="60" stroke="#64748b" strokeDasharray="2 2" strokeWidth="1" />
                      <text x="5" y="48" fontSize="8" fill="#64748b" fontFamily="sans-serif">Alto</text>
                      <line x1="22" y1="72" x2="52" y2="88" stroke="#64748b" strokeDasharray="2 2" strokeWidth="1" />
                      <text x="18" y="86" fontSize="8" fill="#64748b" fontFamily="sans-serif">Ancho</text>
                      <line x1="68" y1="88" x2="98" y2="72" stroke="#64748b" strokeDasharray="2 2" strokeWidth="1" />
                      <text x="75" y="86" fontSize="8" fill="#64748b" fontFamily="sans-serif">Profundidad</text>
                    </svg>
                  </div>
                </div>

                {/* Profundidad, Altura, Ancho */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="space-y-1">
                    <label className="block font-bold text-slate-700">Profundidad</label>
                    <div className="flex rounded-lg overflow-hidden border border-slate-200 bg-[#edf2f7]">
                      <input
                        type="text"
                        value={depth}
                        onChange={(e) => setDepth(e.target.value)}
                        placeholder="10"
                        className="w-full px-2 py-2 bg-transparent text-xs text-slate-900 outline-none"
                      />
                      <span className="bg-[#1e5144] text-white px-2 py-2 font-bold text-[11px] flex items-center justify-center shrink-0">
                        Cm.
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400 block pt-0.5">Ej: 10 cm</span>
                  </div>

                  <div className="space-y-1">
                    <label className="block font-bold text-slate-700">Altura</label>
                    <div className="flex rounded-lg overflow-hidden border border-slate-200 bg-[#edf2f7]">
                      <input
                        type="text"
                        value={height}
                        onChange={(e) => setHeight(e.target.value)}
                        placeholder="30"
                        className="w-full px-2 py-2 bg-transparent text-xs text-slate-900 outline-none"
                      />
                      <span className="bg-[#1e5144] text-white px-2 py-2 font-bold text-[11px] flex items-center justify-center shrink-0">
                        Cm.
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400 block pt-0.5">Ej: 30 cm</span>
                  </div>

                  <div className="space-y-1">
                    <label className="block font-bold text-slate-700">Ancho</label>
                    <div className="flex rounded-lg overflow-hidden border border-slate-200 bg-[#edf2f7]">
                      <input
                        type="text"
                        value={width}
                        onChange={(e) => setWidth(e.target.value)}
                        placeholder="20"
                        className="w-full px-2 py-2 bg-transparent text-xs text-slate-900 outline-none"
                      />
                      <span className="bg-[#1e5144] text-white px-2 py-2 font-bold text-[11px] flex items-center justify-center shrink-0">
                        Cm.
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400 block pt-0.5">Ej: 20 cm</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 7. Categoría con Input + 'Elegir' Dropdown matching image_8d307bde.png */}
          <div className="relative">
            <label className="block font-bold text-slate-800 mb-1.5">
              Categoría <span className="text-emerald-600 font-bold">*</span>
            </label>
            <div className="flex rounded-lg border border-emerald-600/70 overflow-hidden bg-white shadow-2xs">
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="01. Nombre de la categoría"
                className="flex-1 px-3 py-2 text-xs text-slate-900 outline-none bg-transparent"
                required
              />
              <button
                type="button"
                onClick={() => setIsCategoryDropdownOpen(!isCategoryDropdownOpen)}
                className="bg-[#edf2f7] hover:bg-slate-200 text-slate-700 px-3 py-2 font-semibold text-xs border-l border-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                <span>Elegir</span>
                <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-500" />
              </button>
            </div>

            {/* Dropdown list of existing categories */}
            {isCategoryDropdownOpen && (
              <div className="absolute top-full mt-1 right-0 w-48 bg-white border border-slate-200 rounded-lg shadow-xl z-30 py-1 max-h-48 overflow-y-auto animate-scale-in">
                <div className="px-3 py-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100">
                  Categorías existentes
                </div>
                {existingCategories.map((catItem) => (
                  <button
                    key={catItem}
                    type="button"
                    onClick={() => {
                      setCategory(catItem);
                      setIsCategoryDropdownOpen(false);
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 font-medium cursor-pointer"
                  >
                    {catItem}
                  </button>
                ))}
              </div>
            )}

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

          {/* 8. Insignias */}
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

          {/* 9. Variantes con Stock disponible matching image_daa77b6b.png & image_5e95a60b.png */}
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 font-bold text-slate-800 text-sm">
                Variantes <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
              </span>
            </div>

            {variants.map((v, vIdx) => (
              <div key={v.id} className="border border-slate-200 rounded-xl p-4 bg-[#f8fafc] space-y-3">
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

                {/* Cuántas opciones podrá elegir */}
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

                  {v.selectionType === 'definir' && (
                    <div className="grid grid-cols-2 gap-3 mt-3 p-3 bg-white border border-slate-200 rounded-lg animate-fade-in text-xs">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Mínimo requerido</label>
                        <input
                          type="number"
                          min="0"
                          value={v.minSelections ?? 1}
                          onChange={(e) => {
                            const updated = [...variants];
                            updated[vIdx].minSelections = parseInt(e.target.value) || 0;
                            setVariants(updated);
                          }}
                          className="w-full px-2.5 py-1.5 bg-[#edf2f7] rounded border border-slate-300 text-xs font-semibold outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Máximo permitido</label>
                        <input
                          type="number"
                          min="1"
                          value={v.maxSelections ?? v.options.length}
                          onChange={(e) => {
                            const updated = [...variants];
                            updated[vIdx].maxSelections = parseInt(e.target.value) || 1;
                            setVariants(updated);
                          }}
                          className="w-full px-2.5 py-1.5 bg-[#edf2f7] rounded border border-slate-300 text-xs font-semibold outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Opciones list con 'Incluir stock disponible' matching image_daa77b6b.png */}
                <div className="space-y-3 pt-2">
                  <span className="block font-bold text-slate-800">Opciones</span>
                  {v.options.map((opt, oIdx) => (
                    <div key={opt.id} className="bg-white p-3 rounded-lg border border-slate-200 space-y-2.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={opt.name}
                          placeholder="Nombre de la opción"
                          onChange={(e) => {
                            const updated = [...variants];
                            updated[vIdx].options[oIdx].name = e.target.value;
                            setVariants(updated);
                          }}
                          className="flex-1 px-2.5 py-1.5 text-xs bg-[#edf2f7] rounded border border-transparent focus:bg-white focus:border-slate-300 outline-none"
                        />
                        <div className="flex items-center bg-[#edf2f7] rounded px-2.5 py-1.5">
                          <span className="text-slate-400 mr-1">$</span>
                          <input
                            type="number"
                            value={opt.price}
                            onChange={(e) => {
                              const updated = [...variants];
                              updated[vIdx].options[oIdx].price = parseFloat(e.target.value) || 0;
                              setVariants(updated);
                            }}
                            className="w-14 bg-transparent text-xs text-slate-800 outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const updated = [...variants];
                            updated[vIdx].options[oIdx].visible = !opt.visible;
                            setVariants(updated);
                          }}
                          className="text-slate-400 hover:text-slate-700 cursor-pointer p-1"
                          title="Visibilidad"
                        >
                          {opt.visible ? <IoEyeOutline className="w-4 h-4 text-emerald-700" /> : <IoEyeOffOutline className="w-4 h-4 text-slate-400" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveOption(vIdx, oIdx)}
                          className="text-slate-400 hover:text-red-500 cursor-pointer p-1"
                          title="Eliminar opción"
                        >
                          <IoCloseOutline className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Stock disponible Toggle + Input matching image_daa77b6b.png */}
                      <div className="space-y-1.5 pt-1 border-t border-slate-100">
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
                            <div className="w-8 h-4 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
                          </label>
                          <span className="text-[11px] text-slate-700 font-medium">Incluir stock disponible</span>
                        </div>

                        {opt.hasStock && (
                          <div className="space-y-1 animate-fade-in pl-1">
                            <input
                              type="number"
                              value={opt.stockQuantity ?? 0}
                              onChange={(e) => {
                                const updated = [...variants];
                                updated[vIdx].options[oIdx].stockQuantity = parseInt(e.target.value) || 0;
                                setVariants(updated);
                              }}
                              className="w-24 px-2.5 py-1 bg-[#edf2f7] rounded border border-slate-200 text-xs font-semibold text-slate-800 outline-none"
                              min="0"
                            />
                            <p className="text-[10px] text-slate-500 leading-tight">
                              Se descontará luego de cada pedido. Si no lo completás vamos a considerar que el stock es ilimitado.
                            </p>
                          </div>
                        )}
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
                    <IoAddOutline className="w-4 h-4 stroke-[3]" />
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
              <IoAddOutline className="w-4 h-4 stroke-[3]" />
              <span>Agregar variante</span>
            </button>
          </div>

          {/* Submit button inside drawer */}
          <div className="pt-4 sticky bottom-0 bg-white pb-2 border-t border-slate-100">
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
