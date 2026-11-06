import React, { useState } from 'react';
import { Product, StoreSettings } from '../types';
import { 
  IoArrowBackOutline, 
  IoSearchOutline, 
  IoEllipsisVertical, 
  IoBicycleOutline, 
  IoAddOutline, 
  IoRemoveOutline, 
  IoCloseOutline, 
  IoCheckmarkOutline, 
  IoBagHandleOutline, 
  IoCallOutline, 
  IoLocationOutline, 
  IoTimeOutline, 
  IoPricetagOutline, 
  IoAlertCircleOutline,
  IoLogoWhatsapp
} from 'react-icons/io5';

interface StorefrontViewProps {
  settings: StoreSettings;
  products: Product[];
  onBackToDashboard: () => void;
}

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  settings,
  products,
  onBackToDashboard,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
  const [cart, setCart] = useState<{ 
    id: string; 
    name: string; 
    price: number; 
    quantity: number; 
    selectedVariant?: string;
    image?: string;
  }[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [showStoreInfoModal, setShowStoreInfoModal] = useState(false);
  const [selectedProductForVariant, setSelectedProductForVariant] = useState<Product | null>(null);
  const [selectedVariantOption, setSelectedVariantOption] = useState<string>('');

  // Extract unique categories dynamically from real products
  const productCategories = Array.from(new Set(products.map((p) => p.category).filter(Boolean)));
  const allCategories = ['Todos', ...productCategories];

  // Filter products based on search term and selected category
  const filteredProducts = products.filter((product) => {
    const matchesSearch = 
      product.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (product.description && product.description.toLowerCase().includes(searchTerm.toLowerCase())) ||
      product.category.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = selectedCategory === 'Todos' || product.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const formatPrice = (price: number) => {
    if (settings.hideDecimals) {
      return `S/ ${Math.round(price)}`;
    }
    return `S/ ${price.toFixed(2)}`;
  };

  const handleProductAddClick = (product: Product) => {
    // If product has variants, open variant selection dialog
    if (product.variants && product.variants.length > 0 && product.variants[0].options.length > 0) {
      setSelectedProductForVariant(product);
      setSelectedVariantOption(product.variants[0].options[0].name);
      return;
    }

    // Direct add
    addToCart({
      id: product.id,
      name: product.name,
      price: product.price,
      image: product.imageUrl,
    });
  };

  const handleConfirmVariantAdd = () => {
    if (!selectedProductForVariant) return;
    const variantObj = selectedProductForVariant.variants?.[0]?.options.find(
      (opt) => opt.name === selectedVariantOption
    );
    const extraPrice = variantObj?.price || 0;
    const finalPrice = selectedProductForVariant.price + extraPrice;
    const cartItemId = `${selectedProductForVariant.id}-${selectedVariantOption}`;

    addToCart({
      id: cartItemId,
      name: `${selectedProductForVariant.name} (${selectedVariantOption})`,
      price: finalPrice,
      selectedVariant: selectedVariantOption,
      image: selectedProductForVariant.imageUrl,
    });

    setSelectedProductForVariant(null);
    setSelectedVariantOption('');
  };

  const addToCart = (item: { 
    id: string; 
    name: string; 
    price: number; 
    selectedVariant?: string;
    image?: string;
  }) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.id === item.id);
      if (existing) {
        return prev.map((i) => (i.id === item.id ? { ...i, quantity: i.quantity + 1 } : i));
      }
      return [...prev, { ...item, quantity: 1 }];
    });
  };

  const updateQuantity = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id === id) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as { id: string; name: string; price: number; quantity: number }[]
    );
  };

  const totalAmount = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const handleCheckoutWhatsApp = () => {
    if (cart.length === 0) return;
    const cleanPhone = settings.whatsappNumber.replace(/[^0-9]/g, '') || '51963793190';
    let message = `¡Hola *${settings.businessName || 'demon1'}*! Quisiera realizar el siguiente pedido desde LIDINI:\n\n`;
    cart.forEach((item) => {
      message += `• ${item.quantity}x ${item.name} - ${formatPrice(item.price * item.quantity)}\n`;
    });
    message += `\n*Total a pagar: ${formatPrice(totalAmount)}*\n\n`;
    if (settings.address) {
      message += `📍 Tienda: ${settings.address}\n`;
    }
    message += `¿Me confirman disponibilidad y forma de entrega? ¡Gracias!`;
    const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
    window.open(whatsappUrl, '_blank');
  };

  const businessInitials = (settings.businessName || 'demon1')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

  const themePrimary = settings.primaryColor || '#1e5144';

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 pb-28">
      {/* Top Banner to return to Admin */}
      <aside 
        aria-label="Barra de navegación a panel de control" 
        className="bg-slate-900 text-white text-xs px-4 py-2.5 flex items-center justify-between sticky top-0 z-40 border-b border-slate-800"
      >
        <button
          onClick={onBackToDashboard}
          className="flex items-center gap-2 font-bold hover:underline cursor-pointer text-emerald-400"
        >
          <IoArrowBackOutline className="w-4 h-4" />
          <span>Volver al Administrador</span>
        </button>

        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-[11px] text-slate-300 font-medium">
            Tienda activa: <strong className="text-white">{settings.businessName || 'demon1'}</strong>
          </span>
        </div>
      </aside>

      {/* Main Container - centered mobile/responsive view matching delivery app screenshots */}
      <div className="max-w-md mx-auto bg-white min-h-screen shadow-2xl relative border-x border-slate-200">
        
        {/* Cover Banner Header */}
        <div className="relative h-44 overflow-hidden bg-slate-900">
          {settings.bannerUrl ? (
            <img 
              src={settings.bannerUrl} 
              alt={settings.businessName || 'demon1'}
              className="w-full h-full object-cover filter brightness-90"
            />
          ) : (
            <div 
              className="w-full h-full flex flex-col items-center justify-center p-6 text-center"
              style={{
                background: `linear-gradient(135deg, ${themePrimary} 0%, #0f172a 100%)`,
              }}
            >
              <span className="text-3xl font-black text-white/30 tracking-widest uppercase">
                {settings.businessName || 'demon1'}
              </span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/40" />

          {/* Floating Top App Bar */}
          <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-20">
            {/* Back button */}
            <button
              onClick={onBackToDashboard}
              title="Volver"
              className="w-10 h-10 rounded-full bg-white text-slate-800 shadow-md flex items-center justify-center shrink-0 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <IoArrowBackOutline className="w-5 h-5 stroke-[2.5]" />
            </button>

            {/* Rounded Search Bar */}
            <div className="flex-1 bg-white rounded-full px-4 py-2 flex items-center justify-between shadow-md">
              <input
                type="text"
                placeholder={`Buscar en ${settings.businessName || 'demon1'}`}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full text-xs font-semibold text-slate-800 outline-none bg-transparent placeholder:text-slate-500"
              />
              <IoSearchOutline className="w-4 h-4 text-slate-700 shrink-0 ml-2" />
            </div>

            {/* 3-dots Menu button */}
            <button
              onClick={() => setShowStoreInfoModal(true)}
              title="Información del comercio"
              className="w-10 h-10 rounded-full bg-white text-slate-800 shadow-md flex items-center justify-center shrink-0 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <IoEllipsisVertical className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Floating Store Card Overlapping Cover Header */}
        <div className="-mt-8 relative z-20 px-4">
          <div className="bg-white rounded-3xl p-4 shadow-xl border border-slate-100 space-y-3">
            
            {/* Business Status Pill */}
            <div 
              className="text-white text-xs font-bold py-1.5 px-4 rounded-full text-center shadow-xs flex items-center justify-center gap-1.5"
              style={{ backgroundColor: themePrimary }}
            >
              <IoTimeOutline className="w-3.5 h-3.5" />
              <span>
                {settings.hasBusinessHours 
                  ? 'Horario comercial activo' 
                  : 'Abierto · Recibiendo pedidos por WhatsApp'}
              </span>
            </div>

            {/* Store Logo & Details */}
            <div className="flex items-center gap-3 pt-1">
              {settings.logoUrl ? (
                <img 
                  src={settings.logoUrl} 
                  alt={settings.businessName || 'demon1'} 
                  className="w-12 h-12 rounded-2xl object-cover shadow-xs border border-slate-100"
                />
              ) : (
                <div 
                  className="w-12 h-12 rounded-2xl flex items-center justify-center font-black text-white text-base shadow-xs shrink-0"
                  style={{ backgroundColor: themePrimary }}
                >
                  {businessInitials}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h1 className="text-lg font-black text-slate-900 tracking-tight leading-tight truncate">
                  {settings.businessName || 'demon1'}
                </h1>
                <p className="text-xs font-medium text-slate-500 mt-0.5 truncate">
                  {settings.category || 'Comercio en línea'}
                </p>
              </div>
            </div>

            {/* Description if present in admin panel */}
            {settings.description && (
              <p className="text-xs text-slate-600 font-normal leading-relaxed pt-1">
                {settings.description}
              </p>
            )}

            {/* Address if present in admin panel */}
            {settings.address && (
              <div className="flex items-center gap-2 text-xs font-medium text-slate-600 pt-1">
                <IoLocationOutline className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="truncate">{settings.address}</span>
              </div>
            )}

            {/* Highlight announcement message if present in admin panel */}
            {settings.highlightMessage && (
              <div className="bg-emerald-50/80 border border-emerald-200/80 rounded-2xl p-3 flex items-start gap-2.5 pt-2">
                <IoAlertCircleOutline className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <p className="text-xs text-emerald-900 font-medium leading-snug">
                  {settings.highlightMessage}
                </p>
              </div>
            )}

            {/* WhatsApp direct delivery row */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs font-bold text-slate-800">
              <div className="flex items-center gap-2">
                <IoBicycleOutline className="w-4 h-4 text-slate-700" />
                <span>Envíos coordinados vía WhatsApp</span>
              </div>
              <span className="text-[11px] text-slate-500 font-normal">
                {settings.whatsappNumber}
              </span>
            </div>
          </div>
        </div>

        {/* Section: Categorías (derived 100% from products in admin panel) */}
        {productCategories.length > 0 && (
          <div className="px-4 pt-6 space-y-3">
            <h2 className="text-base font-black text-slate-900 tracking-tight">
              Categorías
            </h2>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
              {allCategories.map((cat) => {
                const isSelected = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-4 py-2 rounded-2xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                      isSelected
                        ? 'text-white shadow-sm'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                    style={isSelected ? { backgroundColor: themePrimary } : {}}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Section: Catálogo de Productos (derived 100% from products in admin panel) */}
        <div className="px-4 pt-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-black text-slate-900 tracking-tight">
              {selectedCategory === 'Todos' ? 'Productos disponibles' : selectedCategory}
            </h2>
            <span className="text-xs font-semibold text-slate-500">
              {filteredProducts.length} {filteredProducts.length === 1 ? 'producto' : 'productos'}
            </span>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="bg-slate-50 border border-dashed border-slate-200 rounded-3xl p-8 text-center space-y-2">
              <IoPricetagOutline className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-xs font-bold text-slate-700">
                No se encontraron productos
              </p>
              <p className="text-[11px] text-slate-500">
                {searchTerm 
                  ? `No hay coincidencias para "${searchTerm}".`
                  : 'Agrega productos desde la sección Productos en el Administrador.'}
              </p>
            </div>
          ) : settings.layoutBlock === 'horizontal' ? (
            /* Horizontal Layout Block */
            <div className="space-y-3">
              {filteredProducts.map((prod) => (
                <div
                  key={prod.id}
                  className="bg-white border border-slate-200 rounded-2xl p-3.5 flex gap-3 shadow-2xs hover:shadow-md transition-shadow relative"
                >
                  {/* Image or styled icon */}
                  <div className="w-20 h-20 bg-slate-100 rounded-xl flex items-center justify-center shrink-0 overflow-hidden relative">
                    {prod.imageUrl ? (
                      <img src={prod.imageUrl} alt={prod.name} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-2xl font-black text-slate-400">
                        {prod.name.substring(0, 2).toUpperCase()}
                      </span>
                    )}
                  </div>

                  {/* Info */}
                  <div className="flex-1 flex flex-col justify-between">
                    <div>
                      {prod.badges && prod.badges.length > 0 && (
                        <div className="flex flex-wrap gap-1 mb-1">
                          {prod.badges.map((b) => (
                            <span 
                              key={b} 
                              className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900"
                            >
                              {b}
                            </span>
                          ))}
                        </div>
                      )}
                      <h3 className="text-xs font-bold text-slate-900 leading-snug">
                        {prod.name}
                      </h3>
                      {prod.description && (
                        <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">
                          {prod.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <div className="text-sm font-black text-slate-900">
                        {formatPrice(prod.price)}
                      </div>

                      <button
                        onClick={() => handleProductAddClick(prod)}
                        className="w-8 h-8 rounded-full text-white flex items-center justify-center shadow-md transition-transform active:scale-95 cursor-pointer"
                        style={{ backgroundColor: themePrimary }}
                        title="Agregar al pedido"
                      >
                        <IoAddOutline className="w-4 h-4 stroke-[3]" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* Vertical / Grid Layout Block matching screenshot style */
            <div className="grid grid-cols-2 gap-3">
              {filteredProducts.map((prod) => (
                <div
                  key={prod.id}
                  className="bg-white border border-slate-200 rounded-3xl p-3 shadow-2xs hover:shadow-md transition-shadow flex flex-col justify-between relative"
                >
                  {/* Badges */}
                  {prod.badges && prod.badges.length > 0 && (
                    <div className="flex flex-wrap gap-1 mb-2">
                      {prod.badges.map((b) => (
                        <span
                          key={b}
                          className="bg-emerald-50 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-full border border-emerald-200"
                        >
                          {b}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Product visual box with '+' add button */}
                  <div className="w-full h-28 bg-[#f8fafc] rounded-2xl flex items-center justify-center text-3xl mb-2 relative overflow-hidden">
                    {prod.imageUrl ? (
                      <img src={prod.imageUrl} alt={prod.name} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-3xl font-black text-slate-300">
                        {prod.name.substring(0, 2).toUpperCase()}
                      </span>
                    )}

                    {/* Quick Add Button */}
                    <button
                      onClick={() => handleProductAddClick(prod)}
                      className="absolute bottom-1 right-1 w-8 h-8 rounded-full text-white shadow-md flex items-center justify-center transition-transform active:scale-90 cursor-pointer"
                      style={{ backgroundColor: themePrimary }}
                      title="Agregar"
                    >
                      <IoAddOutline className="w-4 h-4 stroke-[3]" />
                    </button>
                  </div>

                  {/* Product Details */}
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                      {prod.category}
                    </span>
                    <h3 className="text-xs font-bold text-slate-900 line-clamp-2 leading-snug">
                      {prod.name}
                    </h3>

                    {prod.description && (
                      <p className="text-[10px] text-slate-500 line-clamp-2 leading-tight">
                        {prod.description}
                      </p>
                    )}

                    {/* Price */}
                    <div className="pt-1.5 flex items-center justify-between">
                      <div className="text-sm font-black text-slate-900">
                        {formatPrice(prod.price)}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer with real store branding */}
        <div className="p-6 mt-8 border-t border-slate-200 text-center space-y-2 text-xs text-slate-500">
          <p className="font-bold text-slate-800 text-sm">
            {settings.businessName || 'demon1'}
          </p>
          <p className="text-[11px] text-slate-500">
            {settings.username ? `https://lidini.app/${settings.username}` : 'Tienda en línea'}
          </p>
          <p className="text-[10px] text-slate-400 pt-2">
            Plataforma SaaS powered by LIDINI &copy; 2026
          </p>
        </div>
      </div>

      {/* Floating Bottom Cart Bar */}
      {cart.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-full max-w-sm px-4">
          <button
            onClick={() => setIsCartOpen(true)}
            className="w-full py-3.5 px-5 text-white rounded-2xl shadow-2xl flex items-center justify-between font-bold text-xs transition-transform hover:scale-[1.02] cursor-pointer"
            style={{ backgroundColor: themePrimary }}
          >
            <div className="flex items-center gap-2">
              <div className="relative">
                <IoBagHandleOutline className="w-5 h-5" />
                <span className="absolute -top-1.5 -right-2 bg-amber-400 text-slate-900 text-[10px] font-black w-4 h-4 rounded-full flex items-center justify-center">
                  {cart.reduce((s, i) => s + i.quantity, 0)}
                </span>
              </div>
              <span>Ver mi pedido</span>
            </div>
            <span className="text-sm font-extrabold text-white">
              {formatPrice(totalAmount)}
            </span>
          </button>
        </div>
      )}

      {/* Variant Selection Modal */}
      {selectedProductForVariant && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {selectedProductForVariant.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {formatPrice(selectedProductForVariant.price)}
                </p>
              </div>
              <button
                onClick={() => setSelectedProductForVariant(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer p-1"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="text-xs font-bold text-slate-800">
                {selectedProductForVariant.variants?.[0]?.title || 'Selecciona una opción:'}
              </label>
              <div className="space-y-2">
                {selectedProductForVariant.variants?.[0]?.options.map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex items-center justify-between p-3 rounded-2xl border cursor-pointer transition-colors ${
                      selectedVariantOption === opt.name
                        ? 'border-emerald-600 bg-emerald-50/50'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="variantOption"
                        checked={selectedVariantOption === opt.name}
                        onChange={() => setSelectedVariantOption(opt.name)}
                        className="text-emerald-700 focus:ring-emerald-600"
                      />
                      <span className="text-xs font-medium text-slate-800">{opt.name}</span>
                    </div>
                    {opt.price > 0 && (
                      <span className="text-xs font-bold text-slate-900">
                        +{formatPrice(opt.price)}
                      </span>
                    )}
                  </label>
                ))}
              </div>
            </div>

            <button
              onClick={handleConfirmVariantAdd}
              className="w-full py-3 text-white font-bold text-xs rounded-xl shadow-md transition-colors cursor-pointer"
              style={{ backgroundColor: themePrimary }}
            >
              Confirmar y Agregar
            </button>
          </div>
        </div>
      )}

      {/* Cart Drawer Modal */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end animate-fade-in">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col justify-between p-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <IoBagHandleOutline className="w-5 h-5" style={{ color: themePrimary }} />
                  <h3 className="text-base font-bold text-slate-900">
                    Tu Pedido en {settings.businessName || 'demon1'}
                  </h3>
                </div>
                <button
                  onClick={() => setIsCartOpen(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer p-1"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

              {cart.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-xs">
                  Tu pedido está vacío.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto pr-1">
                  {cart.map((item) => (
                    <div key={item.id} className="py-3 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-600">
                          📦
                        </div>
                        <div>
                          <div className="text-xs font-bold text-slate-900">{item.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {formatPrice(item.price)} c/u
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="flex items-center border border-slate-200 rounded-lg">
                          <button
                            onClick={() => updateQuantity(item.id, -1)}
                            className="p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <IoRemoveOutline className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2 text-xs font-bold text-slate-800">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => updateQuantity(item.id, 1)}
                            className="p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <IoAddOutline className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <span className="text-xs font-extrabold text-slate-900 w-16 text-right">
                          {formatPrice(item.price * item.quantity)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {cart.length > 0 && (
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex items-center justify-between text-sm font-bold text-slate-900">
                  <span>Total estimado:</span>
                  <span className="text-base font-black text-emerald-800">
                    {formatPrice(totalAmount)}
                  </span>
                </div>

                <button
                  onClick={handleCheckoutWhatsApp}
                  className="w-full py-3.5 text-white font-bold text-xs rounded-xl shadow-md transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  style={{ backgroundColor: themePrimary }}
                >
                  <IoLogoWhatsapp className="w-4 h-4 text-emerald-300" />
                  <span>Enviar pedido por WhatsApp</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Store Info Modal (when clicking 3-dots) */}
      {showStoreInfoModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 relative border border-slate-200 shadow-2xl">
            <button
              onClick={() => setShowStoreInfoModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>
            <h3 className="text-base font-bold text-slate-900">
              Información de la tienda
            </h3>
            <div className="text-xs text-slate-600 space-y-2.5">
              <p><strong>Comercio:</strong> {settings.businessName || 'demon1'}</p>
              <p><strong>Rubro:</strong> {settings.category || 'General'}</p>
              <p><strong>WhatsApp:</strong> {settings.whatsappNumber}</p>
              {settings.address && (
                <p><strong>Dirección:</strong> {settings.address}</p>
              )}
              {settings.highlightMessage && (
                <p><strong>Aviso:</strong> {settings.highlightMessage}</p>
              )}
              <p><strong>Enlace público:</strong> https://lidini.app/{settings.username || 'demon1'}</p>
              <p><strong>Plataforma:</strong> LIDINI</p>
            </div>
            <button
              onClick={() => setShowStoreInfoModal(false)}
              className="w-full py-2.5 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer"
              style={{ backgroundColor: themePrimary }}
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
