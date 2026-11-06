import React, { useState } from 'react';
import { Product, StoreSettings } from '../types';
import { 
  ArrowLeft, 
  Search, 
  MoreVertical, 
  Bike, 
  Plus, 
  Minus, 
  X, 
  Check, 
  ChevronDown, 
  ChevronUp, 
  ShoppingBag, 
  Flame, 
  Percent, 
  Sparkles, 
  Clock, 
  Tag, 
  Share2, 
  Info,
  Phone
} from 'lucide-react';

interface StorefrontViewProps {
  settings: StoreSettings;
  products: Product[];
  onBackToDashboard: () => void;
}

interface StorefrontPreset {
  id: string;
  name: string;
  subtitle: string;
  minPurchase: string;
  deliveryText: string;
  scheduleText: string;
  themeColor: string;
  promoBgColor: string;
  coverImage: string;
  logoSvg: React.ReactNode;
  categories: {
    id: string;
    label: string;
    iconSvg: React.ReactNode;
  }[];
  moreCategories: {
    id: string;
    label: string;
    iconSvg: React.ReactNode;
  }[];
  promotions: {
    id: string;
    name: string;
    price: number;
    originalPrice: number;
    discount: string;
    unitPrice: string;
    image: string;
    category: string;
  }[];
  bestSellers: {
    id: string;
    name: string;
    price: number;
    originalPrice?: number;
    discount?: string;
    unitPrice: string;
    image: string;
    category: string;
  }[];
}

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  settings,
  products,
  onBackToDashboard,
}) => {
  // Preset selector so user can view exactly Boticas Perú, Coolbox, Vintragos, or Custom Store!
  const [activeStoreId, setActiveStoreId] = useState<'boticas' | 'coolbox' | 'vintragos' | 'custom'>('boticas');
  const [searchTerm, setSearchTerm] = useState('');
  const [showMoreCategories, setShowMoreCategories] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
  const [cart, setCart] = useState<{ id: string; name: string; price: number; quantity: number; image?: string }[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [showStoreInfoModal, setShowStoreInfoModal] = useState(false);

  // Store 1: Boticas Perú Trujillo (Screenshot 1 & 3)
  const boticasPreset: StorefrontPreset = {
    id: 'boticas',
    name: 'Boticas Perú Trujillo',
    subtitle: 'Mínimo de compra S/ 10',
    minPurchase: 'S/ 10',
    deliveryText: 'Envío Gratis primer pedido',
    scheduleText: 'Abre mañana a las 8 am',
    themeColor: '#0f172a',
    promoBgColor: 'from-[#0b132b] via-[#1c2541] to-[#0f172a]',
    coverImage: 'https://images.unsplash.com/photo-1586015555751-63bb77f4322a?q=80&w=1000&auto=format&fit=crop',
    logoSvg: (
      <div className="w-12 h-12 bg-blue-600 rounded-xl flex items-center justify-center p-1.5 shadow-xs">
        <div className="relative w-8 h-8 flex items-center justify-center">
          <div className="absolute w-7 h-2.5 bg-red-500 rounded-xs" />
          <div className="absolute w-2.5 h-7 bg-red-500 rounded-xs" />
          <div className="absolute w-2 h-2 rounded-full bg-white z-10" />
        </div>
      </div>
    ),
    categories: [
      {
        id: 'promo',
        label: 'Promociones',
        iconSvg: (
          <div className="w-12 h-12 bg-amber-300 rounded-xl flex items-center justify-center relative shadow-xs">
            <div className="bg-black text-white text-[10px] font-black px-1.5 py-0.5 rounded -rotate-6">
              2x1 %
            </div>
          </div>
        ),
      },
      {
        id: 'meds',
        label: 'Medicamentos',
        iconSvg: (
          <div className="w-12 h-12 bg-slate-100 rounded-xl flex items-center justify-center text-2xl shadow-xs">
            💊
          </div>
        ),
      },
      {
        id: 'bebes',
        label: 'Bebés',
        iconSvg: (
          <div className="w-12 h-12 bg-amber-50 rounded-xl flex items-center justify-center text-2xl shadow-xs">
            👶
          </div>
        ),
      },
      {
        id: 'sexual',
        label: 'Salud sexual',
        iconSvg: (
          <div className="w-12 h-12 bg-rose-50 rounded-xl flex items-center justify-center text-2xl shadow-xs">
            ❤️
          </div>
        ),
      },
      {
        id: 'personal',
        label: 'Cuidado personal',
        iconSvg: (
          <div className="w-12 h-12 bg-teal-50 rounded-xl flex items-center justify-center text-2xl shadow-xs">
            🧴
          </div>
        ),
      },
      {
        id: 'piel',
        label: 'Cuidado de la piel',
        iconSvg: (
          <div className="w-12 h-12 bg-blue-50 rounded-xl flex items-center justify-center text-2xl shadow-xs">
            ✨
          </div>
        ),
      },
    ],
    moreCategories: [
      { id: 'dermocosm', label: 'Dermocosmética', iconSvg: <span className="text-xl">💄</span> },
      { id: 'vitaminas', label: 'Vitaminas y Suplementos', iconSvg: <span className="text-xl">🥗</span> },
      { id: 'botiquin', label: 'Primeros Auxilios', iconSvg: <span className="text-xl">🩹</span> },
      { id: 'alimentos', label: 'Snacks y Bebidas', iconSvg: <span className="text-xl">🥤</span> },
    ],
    promotions: [
      {
        id: 'savital-1',
        name: 'Acondicionador Savital Con Com...',
        price: 14.50,
        originalPrice: 19.90,
        discount: '27% OFF',
        unitPrice: '490ml · S/ 29.59/L',
        image: '🧴',
        category: 'Cuidado personal',
      },
      {
        id: 'dove-1',
        name: 'Jabón En Barra Dove Antibacteri...',
        price: 13.09,
        originalPrice: 16.50,
        discount: '20% OFF',
        unitPrice: '90g · S/ 145.44/kg',
        image: '🧼',
        category: 'Cuidado personal',
      },
      {
        id: 'rexona-1',
        name: 'Desodorante Aerosol Rexona Men',
        price: 15.90,
        originalPrice: 18.90,
        discount: '15% OFF',
        unitPrice: '150ml · S/ 106.00/L',
        image: '🚿',
        category: 'Cuidado personal',
      },
      {
        id: 'panal-1',
        name: 'Pañales Babysec Super Premium G',
        price: 49.90,
        originalPrice: 62.00,
        discount: '20% OFF',
        unitPrice: '40un · S/ 1.25/un',
        image: '👶',
        category: 'Bebés',
      },
    ],
    bestSellers: [
      {
        id: 'panadol-1',
        name: 'Panadol Antigripal NF 120 Tab',
        price: 24.50,
        unitPrice: '120un · S/ 0.20/un',
        image: '💊',
        category: 'Medicamentos',
      },
      {
        id: 'alcohol-1',
        name: 'Alcohol Etílico 70° Puro 1 Litro',
        price: 9.90,
        unitPrice: '1L · S/ 9.90/L',
        image: '💧',
        category: 'Medicamentos',
      },
    ],
  };

  // Store 2: Coolbox Open Plaza Trujillo (Screenshot 2)
  const coolboxPreset: StorefrontPreset = {
    id: 'coolbox',
    name: 'Coolbox Open Plaza Trujillo',
    subtitle: 'Mínimo de compra S/ 10',
    minPurchase: 'S/ 10',
    deliveryText: 'Envío Gratis primer pedido',
    scheduleText: 'Abre mañana a las 9 am',
    themeColor: '#e11d48',
    promoBgColor: 'bg-[#e11d48]',
    coverImage: 'https://images.unsplash.com/photo-1550009158-9ebf69173e03?q=80&w=1000&auto=format&fit=crop',
    logoSvg: (
      <div className="w-12 h-12 bg-white rounded-xl border border-slate-200 flex flex-col items-center justify-center p-1 shadow-xs">
        <div className="w-4 h-4 border-2 border-red-500 rounded-sm mb-0.5" />
        <span className="text-[9px] font-black tracking-tighter text-slate-900 leading-none">coolbox</span>
      </div>
    ),
    categories: [
      {
        id: 'promos',
        label: 'Promociones',
        iconSvg: (
          <div className="w-12 h-12 bg-rose-100 rounded-xl flex items-center justify-center text-xl shadow-xs">
            🏷️
          </div>
        ),
      },
      {
        id: 'audio',
        label: 'Audio y Audífonos',
        iconSvg: (
          <div className="w-12 h-12 bg-slate-100 rounded-xl flex items-center justify-center text-2xl shadow-xs">
            🎧
          </div>
        ),
      },
      {
        id: 'cables',
        label: 'Cables y Adaptadores',
        iconSvg: (
          <div className="w-12 h-12 bg-slate-100 rounded-xl flex items-center justify-center text-2xl shadow-xs">
            🔌
          </div>
        ),
      },
      {
        id: 'gaming',
        label: 'Gaming',
        iconSvg: (
          <div className="w-12 h-12 bg-purple-100 rounded-xl flex items-center justify-center text-2xl shadow-xs">
            🎮
          </div>
        ),
      },
      {
        id: 'smartwatch',
        label: 'Relojes y Wearables',
        iconSvg: (
          <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center text-2xl shadow-xs">
            ⌚
          </div>
        ),
      },
      {
        id: 'pilas',
        label: 'Baterías y Energía',
        iconSvg: (
          <div className="w-12 h-12 bg-amber-100 rounded-xl flex items-center justify-center text-2xl shadow-xs">
            🔋
          </div>
        ),
      },
    ],
    moreCategories: [
      { id: 'computo', label: 'Cómputo y Laptops', iconSvg: <span className="text-xl">💻</span> },
      { id: 'smarthome', label: 'Smart Home y Luces', iconSvg: <span className="text-xl">💡</span> },
      { id: 'soportes', label: 'Soportes de Celular', iconSvg: <span className="text-xl">📱</span> },
    ],
    promotions: [
      {
        id: 'baseus-1',
        name: 'Cable Baseus Lightning A Usb, ...',
        price: 19.89,
        originalPrice: 29.90,
        discount: '33% OFF',
        unitPrice: '1un · S/ 19.89/un',
        image: '🔌',
        category: 'Cables y Adaptadores',
      },
      {
        id: 'lentes-1',
        name: 'Lentes De Sol Bluetooth Con P...',
        price: 59.90,
        originalPrice: 99.90,
        discount: '40% OFF',
        unitPrice: '1un · S/ 59.90/un',
        image: '🕶️',
        category: 'Audio y Audífonos',
      },
      {
        id: 'audifonos-1',
        name: 'Audífonos Inalámbricos TWS T12',
        price: 49.90,
        originalPrice: 79.90,
        discount: '38% OFF',
        unitPrice: '1un · S/ 49.90/un',
        image: '🎧',
        category: 'Audio y Audífonos',
      },
      {
        id: 'powerbank-1',
        name: 'Power Bank 10000mAh Carga Rápida',
        price: 39.90,
        originalPrice: 59.90,
        discount: '33% OFF',
        unitPrice: '1un · S/ 39.90/un',
        image: '🔋',
        category: 'Baterías y Energía',
      },
    ],
    bestSellers: [
      {
        id: 'mouse-1',
        name: 'Mouse Inalámbrico Gamer RGB Pro',
        price: 34.90,
        unitPrice: '1un · S/ 34.90/un',
        image: '🖱️',
        category: 'Gaming',
      },
      {
        id: 'soporte-1',
        name: 'Soporte Magnético Para Auto 360',
        price: 18.00,
        unitPrice: '1un · S/ 18.00/un',
        image: '🧲',
        category: 'Cables y Adaptadores',
      },
    ],
  };

  // Store 3: Vintragos Licorería - Upao (Screenshot 4)
  const vintragosPreset: StorefrontPreset = {
    id: 'vintragos',
    name: 'Vintragos Licorería - Upao',
    subtitle: 'Mínimo de compra S/ 15.9',
    minPurchase: 'S/ 15.9',
    deliveryText: 'Envío S/ 8.9',
    scheduleText: 'Abre mañana a las 12 am',
    themeColor: '#7c2d12',
    promoBgColor: 'bg-[#7c2d12]',
    coverImage: 'https://images.unsplash.com/photo-1510812431401-41d2bd2722f3?q=80&w=1000&auto=format&fit=crop',
    logoSvg: (
      <div className="w-12 h-12 bg-white rounded-xl border border-slate-200 flex flex-col items-center justify-center p-1 shadow-xs">
        <span className="text-xl">🎅</span>
        <span className="text-[8px] font-black tracking-tighter text-red-600 leading-none">Vintragos</span>
      </div>
    ),
    categories: [
      {
        id: 'sinalcohol',
        label: 'Bebidas sin alcohol',
        iconSvg: (
          <div className="w-12 h-12 bg-amber-50 rounded-xl flex items-center justify-center text-2xl shadow-xs">
            🥤
          </div>
        ),
      },
      {
        id: 'destiladas',
        label: 'Bebidas destiladas',
        iconSvg: (
          <div className="w-12 h-12 bg-orange-50 rounded-xl flex items-center justify-center text-2xl shadow-xs">
            🍾
          </div>
        ),
      },
      {
        id: 'cervezas',
        label: 'Cervezas',
        iconSvg: (
          <div className="w-12 h-12 bg-yellow-50 rounded-xl flex items-center justify-center text-2xl shadow-xs">
            🍺
          </div>
        ),
      },
      {
        id: 'cigarros',
        label: 'Cigarrillos y Vapes',
        iconSvg: (
          <div className="w-12 h-12 bg-slate-100 rounded-xl flex items-center justify-center text-2xl shadow-xs">
            🚬
          </div>
        ),
      },
      {
        id: 'hielos',
        label: 'Complementos y Hielos',
        iconSvg: (
          <div className="w-12 h-12 bg-blue-50 rounded-xl flex items-center justify-center text-2xl shadow-xs">
            🧊
          </div>
        ),
      },
      {
        id: 'snacks',
        label: 'Snacks y Comidas',
        iconSvg: (
          <div className="w-12 h-12 bg-red-50 rounded-xl flex items-center justify-center text-2xl shadow-xs">
            🍿
          </div>
        ),
      },
    ],
    moreCategories: [
      { id: 'vinos', label: 'Vinos y Espumantes', iconSvg: <span className="text-xl">🍷</span> },
      { id: 'energizantes', label: 'Energizantes', iconSvg: <span className="text-xl">⚡</span> },
      { id: 'vasos', label: 'Vasos y Descartables', iconSvg: <span className="text-xl">🥤</span> },
    ],
    promotions: [
      {
        id: 'jw-black-1',
        name: 'Whisky Johnnie Walker Black 750ml',
        price: 99.90,
        originalPrice: 125.00,
        discount: '20% OFF',
        unitPrice: '750ml · S/ 133.20/L',
        image: '🥃',
        category: 'Bebidas destiladas',
      },
      {
        id: 'corona-pack',
        name: 'Pack 6 Cervezas Corona Extra 355ml',
        price: 29.90,
        originalPrice: 38.00,
        discount: '21% OFF',
        unitPrice: '6un · S/ 4.98/un',
        image: '🍺',
        category: 'Cervezas',
      },
      {
        id: 'gin-tanq',
        name: 'Gin Tanqueray London Dry 750ml',
        price: 74.90,
        originalPrice: 89.00,
        discount: '15% OFF',
        unitPrice: '750ml · S/ 99.86/L',
        image: '🍸',
        category: 'Bebidas destiladas',
      },
      {
        id: 'pisco-4g',
        name: 'Pisco Cuatro Gallos Quebranta 700ml',
        price: 36.90,
        originalPrice: 45.00,
        discount: '18% OFF',
        unitPrice: '700ml · S/ 52.71/L',
        image: '🍾',
        category: 'Bebidas destiladas',
      },
    ],
    bestSellers: [
      {
        id: 'coca-cola-3l',
        name: 'Gaseosa Coca Cola Sin Azúcar 3L',
        price: 12.50,
        unitPrice: '3L · S/ 4.16/L',
        image: '🥤',
        category: 'Bebidas sin alcohol',
      },
      {
        id: 'hielo-5kg',
        name: 'Bolsa De Hielo Purificado 5 Kg',
        price: 9.00,
        unitPrice: '5kg · S/ 1.80/kg',
        image: '🧊',
        category: 'Complementos y Hielos',
      },
    ],
  };

  // Custom User Store
  const customPreset: StorefrontPreset = {
    id: 'custom',
    name: settings.businessName || 'demon1',
    subtitle: 'Mínimo de compra S/ 10',
    minPurchase: 'S/ 10',
    deliveryText: 'Envío Gratis primer pedido',
    scheduleText: 'Abierto hoy de 9 am a 8 pm',
    themeColor: settings.primaryColor || '#1b4d3e',
    promoBgColor: 'bg-[#1b4d3e]',
    coverImage: settings.bannerUrl || 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?q=80&w=1000&auto=format&fit=crop',
    logoSvg: (
      <div 
        className="w-12 h-12 rounded-xl flex items-center justify-center font-black text-white text-base shadow-xs"
        style={{ backgroundColor: settings.primaryColor || '#1b4d3e' }}
      >
        {(settings.businessName || 'LD').substring(0, 2).toUpperCase()}
      </div>
    ),
    categories: [
      { id: 'cat-all', label: 'Promociones', iconSvg: <div className="w-12 h-12 bg-amber-200 rounded-xl flex items-center justify-center font-bold text-slate-800 text-xs shadow-xs">% 2x1</div> },
      { id: 'cat-1', label: settings.category || 'Colección', iconSvg: <div className="w-12 h-12 bg-emerald-100 rounded-xl flex items-center justify-center text-xl shadow-xs">🛍️</div> },
      { id: 'cat-2', label: 'Nuevos Ingresos', iconSvg: <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center text-xl shadow-xs">✨</div> },
    ],
    moreCategories: [],
    promotions: products.map((p) => ({
      id: p.id,
      name: p.name,
      price: p.price,
      originalPrice: p.price * 1.25,
      discount: '20% OFF',
      unitPrice: `1un · S/ ${p.price.toFixed(2)}`,
      image: '📦',
      category: p.category,
    })),
    bestSellers: products.map((p) => ({
      id: `${p.id}-bs`,
      name: p.name,
      price: p.price,
      unitPrice: `1un · S/ ${p.price.toFixed(2)}`,
      image: '📦',
      category: p.category,
    })),
  };

  const currentStore: StorefrontPreset = 
    activeStoreId === 'boticas' ? boticasPreset :
    activeStoreId === 'coolbox' ? coolboxPreset :
    activeStoreId === 'vintragos' ? vintragosPreset :
    customPreset;

  const addToCart = (item: { id: string; name: string; price: number; image?: string }) => {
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
    let message = `¡Hola *${currentStore.name}*! Quisiera realizar el siguiente pedido desde Lidini:\n\n`;
    cart.forEach((item) => {
      message += `• ${item.quantity}x ${item.name} - S/ ${(item.price * item.quantity).toFixed(2)}\n`;
    });
    message += `\n*Total: S/ ${totalAmount.toFixed(2)}*\n`;
    message += `Entrega: ${currentStore.deliveryText}\n\n¿Tienen disponibilidad? ¡Muchas gracias!`;
    const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
    window.open(whatsappUrl, '_blank');
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 pb-28">
      {/* Top Banner to switch stores or return to Admin */}
      <aside aria-label="Selector de tiendas de referencia" className="bg-slate-900 text-white text-xs px-4 py-2 flex flex-wrap items-center justify-between gap-2 sticky top-0 z-40 border-b border-slate-800">
        <button
          onClick={onBackToDashboard}
          className="flex items-center gap-1.5 font-bold hover:underline cursor-pointer text-emerald-400"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver al Administrador</span>
        </button>

        {/* Store Preset Selector */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          <span className="text-[11px] text-slate-400 mr-1 hidden sm:inline">Tiendas de referencia:</span>
          <button
            onClick={() => setActiveStoreId('boticas')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
              activeStoreId === 'boticas' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            Boticas Perú
          </button>
          <button
            onClick={() => setActiveStoreId('coolbox')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
              activeStoreId === 'coolbox' ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            Coolbox
          </button>
          <button
            onClick={() => setActiveStoreId('vintragos')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
              activeStoreId === 'vintragos' ? 'bg-amber-700 text-white' : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            Vintragos
          </button>
          <button
            onClick={() => setActiveStoreId('custom')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
              activeStoreId === 'custom' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            Mi Tienda ({settings.businessName || 'demon1'})
          </button>
        </div>
      </aside>

      {/* Main Container - centered mobile/responsive view matching the exact screenshots */}
      <div className="max-w-md mx-auto bg-white min-h-screen shadow-2xl relative border-x border-slate-200">
        {/* Cover Background Image */}
        <div className="relative h-44 overflow-hidden">
          <img 
            src={currentStore.coverImage} 
            alt={currentStore.name}
            className="w-full h-full object-cover filter brightness-75 scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/30" />

          {/* Floating Top App Bar matching screenshots 1, 2, 4 */}
          <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-20">
            {/* Circular Back button */}
            <button
              onClick={onBackToDashboard}
              className="w-10 h-10 rounded-full bg-white text-slate-800 shadow-md flex items-center justify-center shrink-0 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5 stroke-[2.5]" />
            </button>

            {/* Rounded Pill Search Bar */}
            <div className="flex-1 bg-white rounded-full px-4 py-2 flex items-center justify-between shadow-md">
              <input
                type="text"
                placeholder={`Buscar en ${currentStore.name.split(' ')[0]}`}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full text-xs font-semibold text-slate-800 outline-none bg-transparent placeholder:text-slate-500"
              />
              <Search className="w-4 h-4 text-slate-700 shrink-0 ml-2" />
            </div>

            {/* Circular 3-dots Menu button */}
            <button
              onClick={() => setShowStoreInfoModal(true)}
              className="w-10 h-10 rounded-full bg-white text-slate-800 shadow-md flex items-center justify-center shrink-0 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <MoreVertical className="w-5 h-5 stroke-[2.5]" />
            </button>
          </div>
        </div>

        {/* Floating Store Card Overlapping Cover Header matching screenshot 1 */}
        <div className="-mt-8 relative z-20 px-4">
          <div className="bg-white rounded-3xl p-4 shadow-xl border border-slate-100 space-y-3">
            {/* Blue Schedule Banner Pill */}
            <div className="bg-[#2563eb] text-white text-xs font-bold py-1.5 px-4 rounded-full text-center shadow-xs">
              {currentStore.scheduleText}
            </div>

            {/* Store Logo & Details */}
            <div className="flex items-center gap-3 pt-1">
              {currentStore.logoSvg}
              <div>
                <h1 className="text-lg font-black text-slate-900 tracking-tight leading-tight">
                  {currentStore.name}
                </h1>
                <p className="text-xs font-medium text-slate-500 mt-0.5">
                  {currentStore.subtitle}
                </p>
              </div>
            </div>

            {/* Delivery Info */}
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 pt-1">
              <Bike className="w-4 h-4 text-slate-800" />
              <span>{currentStore.deliveryText}</span>
            </div>

            {/* Side-by-side Action Banners matching screenshot 1, 2, 4 */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {/* Left banner: Envío gratis */}
              <div className="bg-[#f8f9fa] border border-slate-200/80 rounded-2xl p-2.5 flex items-center gap-2">
                <div className="w-7 h-7 flex items-center justify-center text-lg shrink-0">
                  🛵
                </div>
                <div>
                  <div className="text-xs font-black text-rose-600 leading-tight">Envío gratis</div>
                  <div className="text-[10px] text-slate-500 font-medium">Primer pedido</div>
                </div>
              </div>

              {/* Right banner: Ahorra con Plus */}
              <div className="bg-[#3b0764] text-white rounded-2xl p-2.5 flex items-center gap-2 shadow-xs">
                <span className="px-1.5 py-0.5 bg-white text-purple-950 text-[9px] font-black rounded-sm tracking-tight shrink-0">
                  plus
                </span>
                <div className="overflow-hidden">
                  <div className="text-xs font-bold text-white leading-tight truncate">Ahorra con Pl...</div>
                  <div className="text-[10px] text-purple-200 font-medium truncate">Suscríbete ahora</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Section: Categorías destacadas matching screenshot 1 & 4 */}
        <div className="px-4 pt-6 space-y-3">
          <h2 className="text-lg font-black text-slate-900 tracking-tight">
            Categorías destacadas
          </h2>

          <div className="grid grid-cols-3 gap-2.5">
            {currentStore.categories.map((cat) => (
              <div
                key={cat.id}
                onClick={() => setSelectedCategory(cat.label === 'Promociones' ? 'Todos' : cat.label)}
                className={`bg-[#f4f5f7] hover:bg-[#e9ecef] rounded-2xl p-3 flex flex-col items-center justify-center text-center cursor-pointer transition-all shadow-2xs ${
                  selectedCategory === cat.label ? 'ring-2 ring-emerald-600 bg-emerald-50/50' : ''
                }`}
              >
                <div className="mb-2">
                  {cat.iconSvg}
                </div>
                <span className="text-xs font-bold text-slate-900 leading-tight">
                  {cat.label}
                </span>
              </div>
            ))}
          </div>

          {/* Más categorías Accordion */}
          {currentStore.moreCategories.length > 0 && (
            <div className="pt-1">
              <button
                onClick={() => setShowMoreCategories(!showMoreCategories)}
                className="w-full py-2 text-xs font-bold text-slate-800 flex items-center justify-center gap-1 hover:text-slate-900 cursor-pointer"
              >
                <span>Más categorías</span>
                {showMoreCategories ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {showMoreCategories && (
                <div className="grid grid-cols-2 gap-2 pt-2 animate-fade-in">
                  {currentStore.moreCategories.map((cat) => (
                    <div
                      key={cat.id}
                      onClick={() => setSelectedCategory(cat.label)}
                      className="bg-[#f4f5f7] rounded-xl p-2.5 flex items-center gap-2 cursor-pointer hover:bg-slate-200 text-xs font-bold text-slate-800"
                    >
                      {cat.iconSvg}
                      <span>{cat.label}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Highlight Banner matching screenshot 1 (Unilever / Special Promo Stage) */}
        <div className="px-4 pt-4">
          <div className="rounded-2xl overflow-hidden shadow-md bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 p-4 text-white relative">
            <div className="inline-block bg-amber-400 text-slate-900 text-[10px] font-black px-2 py-0.5 rounded-full -rotate-2 shadow-xs mb-2">
              ¡Pique aquí! &gt;
            </div>
            <div className="font-black text-sm tracking-tight text-white">
              Marcas destacadas y ofertas de la semana
            </div>
            <p className="text-[11px] text-blue-200 mt-0.5">
              Hasta 40% de descuento en artículos seleccionados.
            </p>
            <div className="flex items-center gap-2 pt-3 text-xs text-white/80 font-bold overflow-x-auto no-scrollbar">
              <span className="px-2 py-0.5 bg-white/10 rounded">Dove</span>
              <span className="px-2 py-0.5 bg-white/10 rounded">Savital</span>
              <span className="px-2 py-0.5 bg-white/10 rounded">Rexona</span>
              <span className="px-2 py-0.5 bg-white/10 rounded">Skip</span>
              <span className="px-2 py-0.5 bg-white/10 rounded">Sedal</span>
            </div>
          </div>
        </div>

        {/* Vibrant Promotional Showcase Container matching screenshot 2 (Coolbox/Boticas pink/blue container) */}
        <div className="px-4 pt-6">
          <div className={`rounded-3xl p-4 text-white shadow-lg ${
            activeStoreId === 'coolbox'
              ? 'bg-[#e11d48]'
              : activeStoreId === 'vintragos'
              ? 'bg-[#7c2d12]'
              : 'bg-gradient-to-br from-[#0f172a] via-[#1e293b] to-[#0f172a]'
          }`}>
            {/* Header Row */}
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-black tracking-tight text-amber-300">
                Promociones
              </h3>
              <button 
                onClick={() => setSelectedCategory('Todos')}
                className="text-xs font-bold text-white hover:underline cursor-pointer"
              >
                Mostrar todos
              </button>
            </div>

            {/* 2-Column Product Cards Grid matching screenshot 2 */}
            <div className="grid grid-cols-2 gap-3">
              {currentStore.promotions.map((prod) => (
                <div
                  key={prod.id}
                  className="bg-white rounded-3xl p-3 shadow-md text-slate-900 flex flex-col justify-between relative"
                >
                  {/* Top discount tag */}
                  <div className="flex items-center justify-between mb-2">
                    <span className="bg-amber-100 text-amber-900 text-[10px] font-black px-2 py-0.5 rounded-full">
                      {prod.discount}
                    </span>
                  </div>

                  {/* Product visual preview */}
                  <div className="w-full h-28 bg-[#f8fafc] rounded-2xl flex items-center justify-center text-4xl mb-2 relative">
                    <span>{prod.image}</span>

                    {/* Floating circular '+' add button */}
                    <button
                      onClick={() => addToCart(prod)}
                      className="absolute bottom-1 right-1 w-8 h-8 rounded-full bg-slate-100 hover:bg-[#1b4d3e] hover:text-white text-slate-600 flex items-center justify-center shadow-md transition-all cursor-pointer"
                    >
                      <Plus className="w-4 h-4 stroke-[3]" />
                    </button>
                  </div>

                  {/* Product Details */}
                  <div className="space-y-1">
                    <h4 className="text-xs font-medium text-slate-600 line-clamp-2 leading-snug">
                      {prod.name}
                    </h4>

                    {/* Price row */}
                    <div className="pt-1">
                      <div className="text-sm font-black text-slate-900">
                        S/ {prod.price.toFixed(2)}
                      </div>
                      {prod.originalPrice && (
                        <div className="text-[11px] text-slate-400 line-through">
                          S/ {prod.originalPrice.toFixed(2)}
                        </div>
                      )}
                    </div>

                    <div className="text-[10px] text-slate-400 font-medium">
                      {prod.unitPrice}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Coolbox bottom promo strip if active */}
            {activeStoreId === 'coolbox' && (
              <div className="mt-4 pt-3 border-t border-white/20 flex items-center justify-between text-xs font-bold">
                <span>Hasta 60% OFF + Envío Gratis</span>
                <span className="underline">Ver más &gt;</span>
              </div>
            )}
          </div>
        </div>

        {/* Secondary Category Pills Row matching screenshot 3 */}
        <div className="px-4 pt-6">
          <div className="grid grid-cols-4 gap-2">
            <div className="bg-[#f4f5f7] rounded-2xl p-2.5 flex flex-col items-center justify-center text-center shadow-2xs cursor-pointer">
              <span className="text-xl mb-1">🎁</span>
              <span className="text-[10px] font-bold text-slate-800 leading-tight">Productos nuevos</span>
            </div>
            <div className="bg-[#f4f5f7] rounded-2xl p-2.5 flex flex-col items-center justify-center text-center shadow-2xs cursor-pointer">
              <span className="text-xl mb-1">🔥</span>
              <span className="text-[10px] font-bold text-slate-800 leading-tight">Tendencias</span>
            </div>
            <div className="bg-[#f4f5f7] rounded-2xl p-2.5 flex flex-col items-center justify-center text-center shadow-2xs cursor-pointer">
              <span className="text-xl mb-1">⭐</span>
              <span className="text-[10px] font-bold text-slate-800 leading-tight">Beneficios Plus</span>
            </div>
            <div className="bg-[#f4f5f7] rounded-2xl p-2.5 flex flex-col items-center justify-center text-center shadow-2xs cursor-pointer">
              <span className="text-xl mb-1">🏷️</span>
              <span className="text-[10px] font-bold text-slate-800 leading-tight">Promociones</span>
            </div>
          </div>
        </div>

        {/* Section: Los más vendidos matching screenshot 4 */}
        <div className="px-4 pt-6 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-black text-slate-900 tracking-tight">
              Los más vendidos
            </h3>
            <button className="text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer">
              Mostrar todos
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {currentStore.bestSellers.map((item) => (
              <div
                key={item.id}
                className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-col justify-between shadow-2xs hover:shadow-md transition-shadow relative"
              >
                <div className="w-full h-24 bg-slate-50 rounded-xl flex items-center justify-center text-3xl mb-2 relative">
                  <span>{item.image}</span>
                  <button
                    onClick={() => addToCart(item)}
                    className="absolute bottom-1 right-1 w-7 h-7 rounded-full bg-white text-slate-700 shadow-md flex items-center justify-center hover:bg-[#1b4d3e] hover:text-white transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4 stroke-[3]" />
                  </button>
                </div>

                <div className="space-y-1">
                  <h4 className="text-xs font-medium text-slate-700 line-clamp-2 leading-snug">
                    {item.name}
                  </h4>
                  <div className="text-sm font-black text-slate-900">
                    S/ {item.price.toFixed(2)}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {item.unitPrice}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Store Info Footer */}
        <div className="p-6 mt-8 border-t border-slate-200 text-center space-y-2 text-xs text-slate-500">
          <p className="font-bold text-slate-700">
            Powered by LIDINI &copy; 2026
          </p>
          <p className="text-[11px]">
            Tu tienda online conectada a pedidos por WhatsApp.
          </p>
        </div>
      </div>

      {/* Floating Bottom Cart Bar */}
      {cart.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-full max-w-sm px-4">
          <button
            onClick={() => setIsCartOpen(true)}
            className="w-full py-3.5 px-5 bg-[#1b4d3e] hover:bg-[#164034] text-white rounded-2xl shadow-2xl flex items-center justify-between font-bold text-xs transition-transform hover:scale-[1.02] cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <div className="relative">
                <ShoppingBag className="w-5 h-5" />
                <span className="absolute -top-1.5 -right-2 bg-amber-400 text-slate-900 text-[10px] font-black w-4 h-4 rounded-full flex items-center justify-center">
                  {cart.reduce((s, i) => s + i.quantity, 0)}
                </span>
              </div>
              <span>Ver mi pedido</span>
            </div>
            <span className="text-sm font-extrabold text-emerald-200">
              S/ {totalAmount.toFixed(2)}
            </span>
          </button>
        </div>
      )}

      {/* Cart Drawer Modal */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end animate-fade-in">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col justify-between p-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-[#1b4d3e]" />
                  <h3 className="text-base font-bold text-slate-900">
                    Tu Pedido en {currentStore.name}
                  </h3>
                </div>
                <button
                  onClick={() => setIsCartOpen(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer p-1"
                >
                  <X className="w-5 h-5" />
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
                        <span className="text-2xl">{item.image || '📦'}</span>
                        <div>
                          <div className="text-xs font-bold text-slate-900">{item.name}</div>
                          <div className="text-[11px] text-slate-500">
                            S/ {item.price.toFixed(2)} c/u
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="flex items-center border border-slate-200 rounded-lg">
                          <button
                            onClick={() => updateQuantity(item.id, -1)}
                            className="p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2 text-xs font-bold text-slate-800">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => updateQuantity(item.id, 1)}
                            className="p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <span className="text-xs font-extrabold text-slate-900 w-16 text-right">
                          S/ {(item.price * item.quantity).toFixed(2)}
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
                    S/ {totalAmount.toFixed(2)}
                  </span>
                </div>

                <button
                  onClick={handleCheckoutWhatsApp}
                  className="w-full py-3.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold text-xs rounded-xl shadow-md transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Phone className="w-4 h-4" />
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
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 relative border border-slate-200">
            <button
              onClick={() => setShowStoreInfoModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-base font-bold text-slate-900">
              Información de la tienda
            </h3>
            <div className="text-xs text-slate-600 space-y-2">
              <p><strong>Comercio:</strong> {currentStore.name}</p>
              <p><strong>Horario:</strong> {currentStore.scheduleText}</p>
              <p><strong>Compra mínima:</strong> {currentStore.minPurchase}</p>
              <p><strong>Entrega:</strong> {currentStore.deliveryText}</p>
              <p><strong>Plataforma:</strong> LIDINI</p>
            </div>
            <button
              onClick={() => setShowStoreInfoModal(false)}
              className="w-full py-2 bg-[#1b4d3e] text-white font-bold text-xs rounded-lg"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
