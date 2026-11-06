import React, { useState } from 'react';
import { Product, StoreSettings } from '../types';
import { 
  ShoppingBag, 
  Search, 
  MapPin, 
  Facebook, 
  Instagram, 
  Twitter, 
  Phone, 
  ArrowLeft, 
  Plus, 
  Minus, 
  Check, 
  X,
  ExternalLink
} from 'lucide-react';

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
  const [cart, setCart] = useState<{ product: Product; quantity: number }[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);

  const categories = ['Todos', ...Array.from(new Set(products.map((p) => p.category)))];

  const filteredProducts = products.filter((prod) => {
    const matchesCat = selectedCategory === 'Todos' || prod.category === selectedCategory;
    const matchesSearch = prod.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (prod.description && prod.description.toLowerCase().includes(searchTerm.toLowerCase()));
    return matchesCat && matchesSearch;
  });

  const addToCart = (product: Product) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    setIsCartOpen(true);
  };

  const updateQuantity = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id === productId) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as { product: Product; quantity: number }[]
    );
  };

  const totalAmount = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

  const handleCheckoutWhatsApp = () => {
    if (cart.length === 0) return;
    const cleanPhone = settings.whatsappNumber.replace(/[^0-9]/g, '');
    let message = `¡Hola *${settings.businessName}*! Quisiera realizar el siguiente pedido:\n\n`;
    cart.forEach((item) => {
      message += `• ${item.quantity}x ${item.product.name} - S/ ${(item.product.price * item.quantity).toFixed(2)}\n`;
    });
    message += `\n*Total: S/ ${totalAmount.toFixed(2)}*\n\n¿Tienen disponibilidad? ¡Muchas gracias!`;
    const whatsappUrl = `https://wa.me/${cleanPhone || '51963793190'}?text=${encodeURIComponent(message)}`;
    window.open(whatsappUrl, '_blank');
  };

  return (
    <div className={`min-h-screen ${settings.isDarkMode ? 'bg-slate-900 text-white' : 'bg-slate-50 text-slate-900'} pb-24`}>
      {/* Top Banner to return to dashboard */}
      <div className="bg-[#1b4d3e] text-white text-xs px-4 py-2 flex items-center justify-between sticky top-0 z-30 shadow-xs">
        <button
          onClick={onBackToDashboard}
          className="flex items-center gap-1.5 font-bold hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver al Administrador</span>
        </button>
        <span className="text-[11px] text-emerald-200">
          Vista previa de tu tienda pública
        </span>
      </div>

      {/* Store Header Cover */}
      <div className="relative">
        <div 
          className="h-44 sm:h-56 w-full bg-gradient-to-r from-emerald-800 to-teal-900 flex items-center justify-center text-white/50 text-sm font-bold"
          style={settings.bannerUrl ? { backgroundImage: `url(${settings.bannerUrl})`, backgroundSize: 'cover' } : {}}
        >
          {!settings.bannerUrl && (
            <div className="text-center">
              <span className="text-2xl font-black text-white/80 tracking-wider">LIDINI STORE</span>
            </div>
          )}
        </div>

        {/* Floating circular logo */}
        <div className="max-w-4xl mx-auto px-4 sm:px-6 relative">
          <div className="absolute -top-12 left-6">
            <div 
              className="w-24 h-24 rounded-full bg-white shadow-xl border-4 border-white flex items-center justify-center font-black text-xl text-emerald-800"
              style={{ backgroundColor: settings.primaryColor || '#1b4d3e', color: '#ffffff' }}
            >
              {(settings.businessName || 'LD').substring(0, 2).toUpperCase()}
            </div>
          </div>
        </div>
      </div>

      {/* Store Info Container */}
      <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-16 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">
              {settings.businessName || 'demon1'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 max-w-lg">
              {settings.description || 'Armá tu tienda y recibí los pedidos via WhatsApp'}
            </p>
            {settings.address && (
              <div className="flex items-center gap-1 text-xs text-slate-600 mt-2">
                <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                <span>{settings.address}</span>
              </div>
            )}
          </div>

          {/* Social Icons */}
          <div className="flex items-center gap-2 text-slate-600">
            {settings.facebookPage && (
              <a
                href={`https://facebook.com/${settings.facebookPage}`}
                target="_blank"
                rel="noreferrer"
                className="w-8 h-8 rounded-full bg-white shadow-2xs border border-slate-200 flex items-center justify-center hover:text-blue-600 transition-colors"
              >
                <Facebook className="w-4 h-4" />
              </a>
            )}
            {settings.instagramUser && (
              <a
                href={`https://instagram.com/${settings.instagramUser}`}
                target="_blank"
                rel="noreferrer"
                className="w-8 h-8 rounded-full bg-white shadow-2xs border border-slate-200 flex items-center justify-center hover:text-pink-600 transition-colors"
              >
                <Instagram className="w-4 h-4" />
              </a>
            )}
            {settings.twitterUser && (
              <a
                href={`https://twitter.com/${settings.twitterUser}`}
                target="_blank"
                rel="noreferrer"
                className="w-8 h-8 rounded-full bg-white shadow-2xs border border-slate-200 flex items-center justify-center hover:text-sky-500 transition-colors"
              >
                <Twitter className="w-4 h-4" />
              </a>
            )}
            <a
              href={`https://wa.me/${settings.whatsappNumber.replace(/[^0-9]/g, '')}`}
              target="_blank"
              rel="noreferrer"
              className="w-8 h-8 rounded-full bg-white shadow-2xs border border-slate-200 flex items-center justify-center text-emerald-600 hover:text-emerald-700 transition-colors"
            >
              <Phone className="w-4 h-4" />
            </a>
          </div>
        </div>

        {/* Highlight message */}
        {settings.highlightMessage && (
          <div className="bg-[#eff7f3] border border-emerald-200 text-[#1b4d3e] p-3 rounded-lg text-xs font-semibold text-center shadow-2xs">
            {settings.highlightMessage}
          </div>
        )}

        {/* Search & Categories Bar */}
        <div className="pt-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-t border-slate-200">
          {/* Categories */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-[#1b4d3e] text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Search bar */}
          <div className="flex items-center bg-white border border-slate-300 rounded-lg px-3 py-1.5 shadow-2xs sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 mr-2" />
            <input
              type="text"
              placeholder="Buscar productos..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="text-xs bg-transparent text-slate-800 outline-none w-full"
            />
          </div>
        </div>

        {/* Products Grid */}
        <div className="pt-4">
          {filteredProducts.length === 0 ? (
            <div className="text-center py-12 text-slate-500 text-xs">
              No se encontraron productos en esta categoría.
            </div>
          ) : (
            <div className={
              settings.layoutBlock === 'horizontal'
                ? 'space-y-3'
                : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4'
            }>
              {filteredProducts.map((prod) => (
                <div
                  key={prod.id}
                  className={`bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs hover:shadow-md transition-shadow flex ${
                    settings.layoutBlock === 'horizontal'
                      ? 'flex-row items-center p-3 gap-4'
                      : 'flex-col'
                  }`}
                >
                  <div className={`bg-slate-100 flex items-center justify-center shrink-0 text-slate-400 font-bold ${
                    settings.layoutBlock === 'horizontal' ? 'w-20 h-20 rounded-lg' : 'w-full h-36'
                  }`}>
                    <ShoppingBag className="w-8 h-8 text-slate-300" />
                  </div>

                  <div className="p-3 flex-1 flex flex-col justify-between">
                    <div>
                      {prod.badges.length > 0 && (
                        <div className="flex gap-1 mb-1">
                          {prod.badges.map((b) => (
                            <span key={b} className="text-[10px] font-bold text-emerald-800">
                              {b}
                            </span>
                          ))}
                        </div>
                      )}
                      <h3 className="font-bold text-xs text-slate-900 leading-snug">
                        {prod.name}
                      </h3>
                      {prod.description && (
                        <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                          {prod.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-3 mt-2 border-t border-slate-100">
                      <span className="font-extrabold text-xs text-slate-900">
                        S/ {settings.hideDecimals ? Math.round(prod.price) : prod.price.toFixed(2)}
                      </span>
                      <button
                        onClick={() => addToCart(prod)}
                        className="px-2.5 py-1 bg-[#1b4d3e] hover:bg-[#164034] text-white text-xs font-bold rounded flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Pedir</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Floating Cart Button */}
      {cart.length > 0 && (
        <div className="fixed bottom-6 right-6 z-40">
          <button
            onClick={() => setIsCartOpen(true)}
            className="flex items-center gap-3 px-5 py-3.5 bg-[#1b4d3e] text-white rounded-full shadow-2xl hover:bg-[#164034] transition-transform hover:scale-105 cursor-pointer font-bold text-xs"
          >
            <div className="relative">
              <ShoppingBag className="w-5 h-5" />
              <span className="absolute -top-2 -right-2 bg-emerald-400 text-slate-900 text-[10px] font-black w-4 h-4 rounded-full flex items-center justify-center">
                {cart.reduce((s, i) => s + i.quantity, 0)}
              </span>
            </div>
            <span>Ver pedido</span>
            <span className="border-l border-white/20 pl-2">
              S/ {totalAmount.toFixed(2)}
            </span>
          </button>
        </div>
      )}

      {/* Cart Drawer */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col justify-between p-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-[#1b4d3e]" />
                  <span>Tu Pedido</span>
                </h3>
                <button
                  onClick={() => setIsCartOpen(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {cart.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  Tu carrito está vacío.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto pr-1">
                  {cart.map((item) => (
                    <div key={item.product.id} className="py-3 flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-slate-900">{item.product.name}</div>
                        <div className="text-[11px] text-slate-500">
                          S/ {item.product.price.toFixed(2)} c/u
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="flex items-center border border-slate-200 rounded">
                          <button
                            onClick={() => updateQuantity(item.product.id, -1)}
                            className="p-1 text-slate-600 hover:bg-slate-100"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="px-2 text-xs font-bold text-slate-800">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => updateQuantity(item.product.id, 1)}
                            className="p-1 text-slate-600 hover:bg-slate-100"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <span className="text-xs font-bold text-slate-900 w-16 text-right">
                          S/ {(item.product.price * item.quantity).toFixed(2)}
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
                  <span>S/ {totalAmount.toFixed(2)}</span>
                </div>

                <button
                  onClick={handleCheckoutWhatsApp}
                  className="w-full py-3 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold text-xs rounded-lg shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>💬 Enviar pedido por WhatsApp</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
