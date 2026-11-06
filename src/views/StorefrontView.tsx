import React, { useState, useEffect } from 'react';
import { Product, StoreSettings, OrderField } from '../types';
import { 
  IoArrowBackOutline, 
  IoSearchOutline, 
  IoEllipsisVertical, 
  IoAddOutline, 
  IoRemoveOutline, 
  IoCloseOutline, 
  IoBagHandleOutline, 
  IoLocationOutline, 
  IoTimeOutline, 
  IoPricetagOutline, 
  IoLogoWhatsapp,
  IoMoonOutline,
  IoSunnyOutline,
  IoChevronDownOutline,
  IoChevronUpOutline
} from 'react-icons/io5';

interface StorefrontViewProps {
  settings: StoreSettings;
  products: Product[];
  onBackToDashboard: () => void;
}

interface CartItem {
  id: string;
  productId: string;
  name: string;
  price: number;
  quantity: number;
  selectedVariant?: string;
  image?: string;
}

type CheckoutScreen = 'none' | 'cart' | 'checkout' | 'confirmation';

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  settings,
  products,
  onBackToDashboard,
}) => {
  // Theme & Catalog filters
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
  const [isStoreDarkMode, setIsStoreDarkMode] = useState(settings.isDarkMode || false);
  const [expandedCategories, setExpandedCategories] = useState<{ [key: string]: boolean }>({});

  // Cart & Flow
  const [cart, setCart] = useState<CartItem[]>([]);
  const [activeCheckoutScreen, setActiveCheckoutScreen] = useState<CheckoutScreen>('none');
  const [showStoreInfoModal, setShowStoreInfoModal] = useState(false);

  // Product Detail Drawer
  const [activeProductDrawer, setActiveProductDrawer] = useState<Product | null>(null);
  const [selectedVariantOption, setSelectedVariantOption] = useState<string>('');
  const [productDrawerQty, setProductDrawerQty] = useState(1);

  // Dynamic Form Data (STRICTLY keyed by field ID from settings.orderFields)
  const [formValues, setFormValues] = useState<{ [fieldId: string]: string }>({});
  const [deliveryMethod, setDeliveryMethod] = useState<'comercio' | 'domicilio'>('domicilio');
  const [selectedPayment, setSelectedPayment] = useState<string>('');
  const [formErrors, setFormErrors] = useState<{ [fieldId: string]: boolean }>({});

  // Coupon (subtle dropdown)
  const [showCouponInput, setShowCouponInput] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<any | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);

  // Order summary number
  const [confirmedOrderId, setConfirmedOrderId] = useState<string>('');

  // Primary color & formatting
  const themePrimary = settings.primaryColor || '#1e5144';

  // Only consider fields actively enabled in the Admin Panel
  const activeOrderFields = (settings.orderFields || []).filter((f) => f.isActive);

  // Active payment methods enabled in the Admin Panel
  const pm = settings.paymentMethods || {
    cash: { isActive: true },
    transfer: { isActive: true },
    yapePlin: { isActive: true },
    mercadoPago: { isActive: true },
    coordinate: { isActive: true },
  };

  const activePaymentMethods = [
    pm.mercadoPago?.isActive && { id: 'mercadopago', label: 'Link de Pago' },
    pm.cash?.isActive && { id: 'efectivo', label: 'Efectivo' },
    pm.transfer?.isActive && { id: 'transferencia', label: 'Transferencia' },
    pm.yapePlin?.isActive && { id: 'yape', label: 'Yape / Plin' },
    pm.coordinate?.isActive && { id: 'coordinar', label: 'A coordinar' },
  ].filter(Boolean) as { id: string; label: string }[];

  // Set default payment method on load if not set
  useEffect(() => {
    if (!selectedPayment && activePaymentMethods.length > 0) {
      setSelectedPayment(activePaymentMethods[0].label);
    }
  }, [activePaymentMethods, selectedPayment]);

  const formatPrice = (price: number) => {
    if (settings.hideDecimals) {
      return `S/ ${Math.round(price)}`;
    }
    return `S/ ${price.toFixed(2)}`;
  };

  // Categories
  const productCategories = Array.from(new Set(products.map((p) => p.category).filter(Boolean)));
  const allCategories = ['Todos', ...productCategories];

  // Filtered products
  const filteredProducts = products.filter((product) => {
    const matchesSearch = 
      product.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (product.description && product.description.toLowerCase().includes(searchTerm.toLowerCase())) ||
      product.category.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = selectedCategory === 'Todos' || product.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  // Toggle category in colapsada mode
  const toggleCategoryCollapse = (cat: string) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [cat]: prev[cat] === undefined ? false : !prev[cat],
    }));
  };

  // Open product drawer
  const handleOpenProductDrawer = (product: Product) => {
    setActiveProductDrawer(product);
    setProductDrawerQty(1);
    if (product.variants && product.variants.length > 0 && product.variants[0].options.length > 0) {
      setSelectedVariantOption(product.variants[0].options[0].name);
    } else {
      setSelectedVariantOption('');
    }
  };

  // Add from Drawer
  const handleConfirmAddToCart = () => {
    if (!activeProductDrawer) return;

    let extraPrice = 0;
    if (selectedVariantOption) {
      const opt = activeProductDrawer.variants?.[0]?.options.find(
        (o) => o.name === selectedVariantOption
      );
      extraPrice = opt?.price || 0;
    }

    const itemPrice = activeProductDrawer.price + extraPrice;
    const cartId = selectedVariantOption 
      ? `${activeProductDrawer.id}-${selectedVariantOption}` 
      : activeProductDrawer.id;

    const itemName = selectedVariantOption 
      ? `${activeProductDrawer.name} (${selectedVariantOption})` 
      : activeProductDrawer.name;

    setCart((prev) => {
      const existing = prev.find((i) => i.id === cartId);
      if (existing) {
        return prev.map((i) => (i.id === cartId ? { ...i, quantity: i.quantity + productDrawerQty } : i));
      }
      return [
        ...prev,
        {
          id: cartId,
          productId: activeProductDrawer.id,
          name: itemName,
          price: itemPrice,
          quantity: productDrawerQty,
          selectedVariant: selectedVariantOption,
          image: activeProductDrawer.imageUrl,
        },
      ];
    });

    setActiveProductDrawer(null);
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
        .filter(Boolean) as CartItem[]
    );
  };

  // Calculations
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  let discountAmount = 0;
  if (appliedCoupon) {
    if (appliedCoupon.type === 'percentage') {
      discountAmount = (subtotal * appliedCoupon.value) / 100;
    } else {
      discountAmount = Math.min(appliedCoupon.value, subtotal);
    }
  }

  // Delivery fee is only applied if 'Método de entrega' is an active field and customer selected domicilio
  const hasDeliveryField = activeOrderFields.some((f) => f.name.toLowerCase().includes('entrega'));
  const deliveryCost = hasDeliveryField && deliveryMethod === 'domicilio' ? (settings.deliveryCost ?? 10) : 0;
  const totalAmount = Math.max(0, subtotal - discountAmount + deliveryCost);

  // Minimum order validation
  const minRequired = (hasDeliveryField && deliveryMethod === 'domicilio')
    ? (settings.minOrder?.delivery || settings.minOrder?.general || 0)
    : (settings.minOrder?.pickup || settings.minOrder?.general || 0);

  const isMinOrderMet = subtotal >= minRequired;
  const remainingForMin = Math.max(0, minRequired - subtotal);

  // Apply Coupon
  const handleApplyCoupon = () => {
    const code = couponCode.trim().toUpperCase();
    if (!code) return;

    setCouponError(null);
    const storeCoupons = settings.coupons || [];
    const found = storeCoupons.find((c) => c.code.toUpperCase() === code && c.isActive);

    if (!found) {
      setCouponError('Cupón inválido o expirado.');
      return;
    }

    if (found.minPurchase && subtotal < found.minPurchase) {
      setCouponError(`Compra mínima requerida: ${formatPrice(found.minPurchase)}.`);
      return;
    }

    setAppliedCoupon(found);
    setCouponCode('');
  };

  // STRICT VALIDATION: Validates ONLY active fields marked as isRequired in the Admin Panel
  const handleValidateAndProceedToConfirm = () => {
    const errors: { [fieldId: string]: boolean } = {};

    activeOrderFields.forEach((field) => {
      if (!field.isRequired) return;

      const lowerName = field.name.toLowerCase();

      if (lowerName === 'forma de pago') {
        if (!selectedPayment) errors[field.id] = true;
      } else if (lowerName.includes('entrega')) {
        if (!deliveryMethod) errors[field.id] = true;
      } else if (lowerName.includes('dirección') || lowerName.includes('direccion')) {
        // Address only required if deliveryMethod is domicilio
        if (hasDeliveryField && deliveryMethod === 'comercio') {
          return;
        }
        if (!formValues[field.id]?.trim()) {
          errors[field.id] = true;
        }
      } else {
        // Any other standard or custom field configured in Admin
        if (!formValues[field.id]?.trim()) {
          errors[field.id] = true;
        }
      }
    });

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setFormErrors({});
    setActiveCheckoutScreen('confirmation');
  };

  // WhatsApp Order construction: ONLY includes fields configured and active in the Admin Panel
  const handleCompleteWhatsAppOrder = () => {
    const orderId = `LID-${Math.floor(10000 + Math.random() * 90000)}`;
    setConfirmedOrderId(orderId);

    const cleanPhone = settings.whatsappNumber.replace(/[^0-9]/g, '') || '51963793190';
    let msg = `🛍️ *PEDIDO #${orderId} - ${settings.businessName?.toUpperCase() || 'DEMON1'}*\n\n`;

    // Add ONLY active fields from Admin that were filled
    activeOrderFields.forEach((field) => {
      const lowerName = field.name.toLowerCase();

      if (lowerName === 'forma de pago') {
        msg += `💳 *Forma de pago:* ${selectedPayment}\n`;
      } else if (lowerName.includes('entrega')) {
        msg += `🚚 *Método de entrega:* ${deliveryMethod === 'domicilio' ? 'Envío a domicilio' : 'Retiro en el comercio'}\n`;
      } else if (lowerName.includes('dirección') || lowerName.includes('direccion')) {
        if (deliveryMethod === 'domicilio' && formValues[field.id]) {
          msg += `📍 *Dirección de envío:* ${formValues[field.id].trim()}\n`;
        }
      } else {
        const val = formValues[field.id];
        if (val && val.trim()) {
          msg += `📋 *${field.name}:* ${val.trim()}\n`;
        }
      }
    });

    msg += `\n📦 *PRODUCTOS:*\n`;
    cart.forEach((item) => {
      msg += `• ${item.quantity}x ${item.name} (${formatPrice(item.price * item.quantity)})\n`;
    });

    msg += `\n💵 *Subtotal:* ${formatPrice(subtotal)}\n`;
    if (appliedCoupon) {
      msg += `🎟️ *Cupón (${appliedCoupon.code}):* -${formatPrice(discountAmount)}\n`;
    }
    if (hasDeliveryField && deliveryMethod === 'domicilio' && deliveryCost > 0) {
      msg += `🛵 *Envío:* ${formatPrice(deliveryCost)}\n`;
    }
    msg += `💰 *TOTAL ESTIMADO: ${formatPrice(totalAmount)}*\n\n`;
    msg += `Por favor confirmen recepción del pedido. ¡Muchas gracias!`;

    const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`;
    window.open(whatsappUrl, '_blank');

    setCart([]);
    setActiveCheckoutScreen('none');
  };

  const businessInitials = (settings.businessName || 'demon1')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

  return (
    <div className={`min-h-screen transition-colors ${
      isStoreDarkMode ? 'bg-[#0b1120] text-slate-100' : 'bg-[#f8fafc] text-slate-900'
    } pb-28`}>
      {/* Top Bar for Admin Return & Theme Switch */}
      <aside className="bg-slate-900 text-white text-xs px-4 py-2.5 flex items-center justify-between sticky top-0 z-40 border-b border-slate-800">
        <button
          onClick={onBackToDashboard}
          className="flex items-center gap-2 font-bold hover:underline cursor-pointer text-emerald-400"
        >
          <IoArrowBackOutline className="w-4 h-4" />
          <span>Volver al Administrador</span>
        </button>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsStoreDarkMode(!isStoreDarkMode)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 cursor-pointer"
          >
            {isStoreDarkMode ? <IoSunnyOutline className="w-3.5 h-3.5 text-amber-300" /> : <IoMoonOutline className="w-3.5 h-3.5 text-slate-300" />}
            <span className="hidden sm:inline">{isStoreDarkMode ? 'Modo Claro' : 'Modo Oscuro'}</span>
          </button>
          <span className="text-[11px] text-slate-400 font-medium hidden sm:inline">
            Tienda: <strong className="text-white">{settings.businessName || 'demon1'}</strong>
          </span>
        </div>
      </aside>

      {/* Main Responsive Storefront Shell */}
      <div className={`max-w-md mx-auto min-h-screen shadow-2xl relative border-x transition-colors ${
        isStoreDarkMode ? 'bg-[#0f172a] border-slate-800' : 'bg-white border-slate-200'
      }`}>
        
        {/* Cover Header */}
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
                background: `linear-gradient(135deg, ${themePrimary} 0%, #0b1120 100%)`,
              }}
            >
              <span className="text-3xl font-black text-white/30 tracking-widest uppercase">
                {settings.businessName || 'demon1'}
              </span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/60" />

          {/* Floating Top App Bar */}
          <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-20">
            <button
              onClick={onBackToDashboard}
              title="Volver"
              className="w-10 h-10 rounded-full bg-white text-slate-800 shadow-md flex items-center justify-center shrink-0 hover:bg-slate-50 cursor-pointer"
            >
              <IoArrowBackOutline className="w-5 h-5 stroke-[2.5]" />
            </button>

            {/* Search Input */}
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

            {/* 3-dots info */}
            <button
              onClick={() => setShowStoreInfoModal(true)}
              title="Información"
              className="w-10 h-10 rounded-full bg-white text-slate-800 shadow-md flex items-center justify-center shrink-0 hover:bg-slate-50 cursor-pointer"
            >
              <IoEllipsisVertical className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Minimalist Floating Header Card */}
        <div className="-mt-8 relative z-20 px-4">
          <div className={`rounded-3xl p-4 shadow-xl border space-y-3 transition-colors ${
            isStoreDarkMode ? 'bg-[#1e293b] border-slate-700/80 text-slate-100' : 'bg-white border-slate-100 text-slate-900'
          }`}>
            
            {/* Business Status Pill */}
            <div 
              className="text-white text-xs font-bold py-1 px-3.5 rounded-full text-center shadow-xs inline-flex items-center gap-1.5"
              style={{ backgroundColor: themePrimary }}
            >
              <IoTimeOutline className="w-3.5 h-3.5" />
              <span>
                {settings.hasBusinessHours 
                  ? 'Abierto · Horario activo' 
                  : 'Abierto 24/7 · WhatsApp'}
              </span>
            </div>

            {/* Store Branding */}
            <div className="flex items-center gap-3 pt-1">
              {settings.logoUrl ? (
                <img 
                  src={settings.logoUrl} 
                  alt={settings.businessName || 'demon1'} 
                  className="w-12 h-12 rounded-2xl object-cover shadow-xs border border-slate-200 shrink-0"
                />
              ) : (
                <div 
                  className="w-12 h-12 rounded-2xl flex items-center justify-center font-black text-white text-sm shadow-xs shrink-0"
                  style={{ backgroundColor: themePrimary }}
                >
                  {businessInitials}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h1 className="text-base font-black tracking-tight truncate">
                  {settings.businessName || 'demon1'}
                </h1>
                <p className="text-xs text-slate-400 mt-0.5 truncate">
                  {settings.category || 'Tienda online'}
                </p>
              </div>
            </div>

            {settings.description && (
              <p className={`text-xs leading-relaxed ${isStoreDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                {settings.description}
              </p>
            )}

            {settings.address && (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <IoLocationOutline className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span className="truncate">{settings.address}</span>
              </div>
            )}

            {settings.highlightMessage && (
              <div className={`rounded-xl p-2.5 text-xs ${
                isStoreDarkMode ? 'bg-emerald-950/40 border border-emerald-800 text-emerald-300' : 'bg-emerald-50 border border-emerald-200 text-emerald-900'
              }`}>
                {settings.highlightMessage}
              </div>
            )}
          </div>
        </div>

        {/* Categories Bar */}
        {productCategories.length > 0 && settings.groupingMode !== 'colapsada' && (
          <div className="px-4 pt-6">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
              {allCategories.map((cat) => {
                const isSelected = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                      isSelected
                        ? 'text-white shadow-xs'
                        : isStoreDarkMode
                          ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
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

        {/* Product Catalog Display */}
        <div className="px-4 pt-6 space-y-6">
          {settings.groupingMode === 'colapsada' ? (
            /* Colapsada Mode */
            <div className="space-y-3">
              {productCategories.map((cat) => {
                const prodsInCat = products.filter((p) => p.category === cat);
                const isExpanded = expandedCategories[cat] !== false;

                return (
                  <div 
                    key={cat}
                    className={`border rounded-2xl overflow-hidden transition-all ${
                      isStoreDarkMode ? 'bg-[#1e293b]/60 border-slate-700/80' : 'bg-white border-slate-200'
                    }`}
                  >
                    <button
                      onClick={() => toggleCategoryCollapse(cat)}
                      className="w-full p-3.5 flex items-center justify-between font-bold text-xs cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: themePrimary }} />
                        <span>{cat}</span>
                        <span className="text-[10px] text-slate-400">({prodsInCat.length})</span>
                      </div>
                      {isExpanded ? <IoChevronUpOutline className="w-3.5 h-3.5 text-slate-400" /> : <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-400" />}
                    </button>

                    {isExpanded && (
                      <div className="p-3 pt-0">
                        {renderProductGrid(prodsInCat)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            /* Fluida Mode */
            renderProductGrid(filteredProducts)
          )}
        </div>

        {/* Clean Footer */}
        <div className="p-6 mt-8 border-t border-slate-200/40 text-center space-y-1 text-xs text-slate-400">
          <p className="font-bold text-slate-500">{settings.businessName || 'demon1'}</p>
          <p className="text-[10px] opacity-70">LIDINI &copy; 2026</p>
        </div>
      </div>

      {/* Floating Bottom Cart Bar */}
      {cart.length > 0 && activeCheckoutScreen === 'none' && !activeProductDrawer && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-full max-w-sm px-4 animate-fade-in">
          <button
            onClick={() => setActiveCheckoutScreen('cart')}
            className="w-full py-3.5 px-5 text-white rounded-2xl shadow-xl flex items-center justify-between font-bold text-xs transition-transform active:scale-95 cursor-pointer"
            style={{ backgroundColor: themePrimary }}
          >
            <div className="flex items-center gap-2">
              <span className="bg-white/20 text-white text-[11px] font-black w-5 h-5 rounded-full flex items-center justify-center">
                {cart.reduce((s, i) => s + i.quantity, 0)}
              </span>
              <span>Ver mi pedido</span>
            </div>
            <span className="text-sm font-black text-white">
              {formatPrice(totalAmount)}
            </span>
          </button>
        </div>
      )}

      {/* ========================================================
          1. PRODUCT DETAIL DRAWER (minimalist image_60e7c155.png)
          ======================================================== */}
      {activeProductDrawer && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center animate-fade-in">
          <div className={`w-full max-w-md max-h-[90vh] rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col justify-between transition-colors ${
            isStoreDarkMode ? 'bg-[#0f172a] text-slate-100' : 'bg-white text-slate-900'
          }`}>
            <div className="relative">
              <div className="w-full h-56 bg-slate-950 flex items-center justify-center overflow-hidden">
                {activeProductDrawer.imageUrl ? (
                  <img src={activeProductDrawer.imageUrl} alt={activeProductDrawer.name} className="w-full h-full object-cover" />
                ) : (
                  <div className="text-4xl font-black text-slate-700">
                    {activeProductDrawer.name.substring(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
              <button
                onClick={() => setActiveProductDrawer(null)}
                className="absolute top-4 left-4 w-9 h-9 rounded-full bg-white text-slate-900 shadow-md flex items-center justify-center cursor-pointer"
              >
                <IoArrowBackOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              <div>
                <h2 className="text-lg font-black tracking-tight leading-snug">
                  {activeProductDrawer.name}
                </h2>
                {activeProductDrawer.description && (
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    {activeProductDrawer.description}
                  </p>
                )}
              </div>

              {/* Variants */}
              {activeProductDrawer.variants && activeProductDrawer.variants.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-200/40">
                  <span className="text-xs font-bold text-slate-400 block">
                    {activeProductDrawer.variants[0].title || 'Seleccionar opción'}:
                  </span>
                  <div className="space-y-1.5">
                    {activeProductDrawer.variants[0].options.map((opt) => (
                      <label
                        key={opt.id}
                        className={`p-2.5 rounded-xl border flex items-center justify-between text-xs cursor-pointer transition-colors ${
                          selectedVariantOption === opt.name
                            ? 'border-emerald-600 bg-emerald-500/10 font-bold'
                            : isStoreDarkMode ? 'border-slate-800 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="drawerVariant"
                            checked={selectedVariantOption === opt.name}
                            onChange={() => setSelectedVariantOption(opt.name)}
                            className="text-emerald-600 focus:ring-emerald-600"
                          />
                          <span>{opt.name}</span>
                        </div>
                        {opt.price > 0 && (
                          <span className="text-emerald-500 font-bold">+{formatPrice(opt.price)}</span>
                        )}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Quantity */}
              <div className="flex items-center justify-between pt-2">
                <span className="text-sm font-bold">Cantidad</span>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setProductDrawerQty(Math.max(1, productDrawerQty - 1))}
                    className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold hover:bg-slate-700 cursor-pointer"
                  >
                    <IoRemoveOutline className="w-4 h-4" />
                  </button>
                  <span className="text-sm font-black w-6 text-center">{productDrawerQty}</span>
                  <button
                    onClick={() => setProductDrawerQty(productDrawerQty + 1)}
                    className="w-8 h-8 rounded-full text-white flex items-center justify-center font-bold cursor-pointer"
                    style={{ backgroundColor: themePrimary }}
                  >
                    <IoAddOutline className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200/40">
              <button
                onClick={handleConfirmAddToCart}
                className="w-full py-3.5 px-5 text-white font-bold text-xs rounded-xl shadow-lg flex items-center justify-between cursor-pointer"
                style={{ backgroundColor: themePrimary }}
              >
                <span>Agregar {productDrawerQty} item{productDrawerQty > 1 ? 's' : ''}</span>
                <span className="text-sm font-black">
                  {formatPrice((activeProductDrawer.price + (selectedVariantOption ? (activeProductDrawer.variants?.[0]?.options.find(o => o.name === selectedVariantOption)?.price || 0) : 0)) * productDrawerQty)}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          2. SCREEN: TU PEDIDO (minimalist image_f33bcac2.png)
          ======================================================== */}
      {activeCheckoutScreen === 'cart' && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end animate-fade-in">
          <div className={`w-full max-w-md h-full shadow-2xl flex flex-col justify-between p-6 transition-colors ${
            isStoreDarkMode ? 'bg-[#0f172a] text-slate-100' : 'bg-white text-slate-900'
          }`}>
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-200/40">
                <h2 className="text-xl font-bold tracking-tight">
                  Tu pedido ({cart.reduce((s, i) => s + i.quantity, 0)})
                </h2>
                <button
                  onClick={() => setActiveCheckoutScreen('none')}
                  className="text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
                >
                  <IoCloseOutline className="w-6 h-6" />
                </button>
              </div>

              {cart.length === 0 ? (
                <div className="text-center py-16 text-slate-400 text-xs">
                  Tu pedido está vacío.
                </div>
              ) : (
                <div className="divide-y divide-slate-200/40 max-h-[50vh] overflow-y-auto">
                  {cart.map((item) => (
                    <div key={item.id} className="py-4 flex items-center justify-between">
                      <div className="pr-2 flex-1">
                        <div className="text-sm font-bold leading-snug">{item.name}</div>
                        <div className="text-xs text-slate-400 font-semibold mt-1">
                          {formatPrice(item.price * item.quantity)}
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <button
                          onClick={() => updateQuantity(item.id, -1)}
                          className="w-7 h-7 rounded-full bg-slate-800 text-white flex items-center justify-center cursor-pointer hover:bg-slate-700"
                        >
                          <IoRemoveOutline className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-xs font-bold w-4 text-center">{item.quantity}</span>
                        <button
                          onClick={() => updateQuantity(item.id, 1)}
                          className="w-7 h-7 rounded-full text-white flex items-center justify-center cursor-pointer"
                          style={{ backgroundColor: themePrimary }}
                        >
                          <IoAddOutline className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Minimalist Coupon Dropdown */}
              <div className="pt-4 border-t border-slate-200/40">
                {!appliedCoupon ? (
                  <div>
                    {!showCouponInput ? (
                      <button
                        onClick={() => setShowCouponInput(true)}
                        className="text-xs font-medium text-slate-400 hover:text-slate-200 underline cursor-pointer"
                      >
                        ¿Tienes un cupón de descuento?
                      </button>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            placeholder="CÓDIGO (EJ: BIENVENIDO10)"
                            value={couponCode}
                            onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                            className={`flex-1 px-3 py-2 text-xs rounded-xl font-mono uppercase outline-none border ${
                              isStoreDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-100 border-slate-200'
                            }`}
                          />
                          <button
                            onClick={handleApplyCoupon}
                            className="px-4 py-2 bg-[#1b4d3e] text-white text-xs font-bold rounded-xl hover:bg-[#164034] cursor-pointer"
                          >
                            Aplicar
                          </button>
                        </div>
                        {couponError && <p className="text-[10px] text-rose-500 font-bold">{couponError}</p>}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-xs text-emerald-400 font-bold">
                    <span>Cupón {appliedCoupon.code} aplicado (-{formatPrice(discountAmount)})</span>
                    <button
                      onClick={() => setAppliedCoupon(null)}
                      className="text-rose-400 hover:underline cursor-pointer"
                    >
                      Quitar
                    </button>
                  </div>
                )}
              </div>

              {!isMinOrderMet && cart.length > 0 && (
                <div className="mt-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs">
                  Monto mínimo requerido: <strong>{formatPrice(minRequired)}</strong>. Te faltan {formatPrice(remainingForMin)}.
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-200/40 space-y-3">
              <div className="flex items-center justify-between text-sm font-bold">
                <span>Total estimado</span>
                <span className="text-base font-black">{formatPrice(totalAmount)}</span>
              </div>

              <button
                disabled={cart.length === 0 || !isMinOrderMet}
                onClick={() => setActiveCheckoutScreen('checkout')}
                className={`w-full py-3.5 text-white font-bold text-xs rounded-xl shadow-lg transition-transform active:scale-95 cursor-pointer ${
                  cart.length === 0 || !isMinOrderMet
                    ? 'bg-slate-600 opacity-50 cursor-not-allowed'
                    : 'bg-[#1b4d3e] hover:bg-[#164034]'
                }`}
              >
                Iniciar compra
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          3. SCREEN: COMPLETA TU PEDIDO (STRICTLY FROM ADMIN PANEL)
          ======================================================== */}
      {activeCheckoutScreen === 'checkout' && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end animate-fade-in">
          <div className={`w-full max-w-md h-full shadow-2xl flex flex-col justify-between p-6 transition-colors overflow-y-auto ${
            isStoreDarkMode ? 'bg-[#0f172a] text-slate-100' : 'bg-white text-slate-900'
          }`}>
            
            {/* Header: Back arrow & Close X */}
            <div>
              <div className="flex items-center justify-between pb-2">
                <button
                  onClick={() => setActiveCheckoutScreen('cart')}
                  className="text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
                >
                  <IoArrowBackOutline className="w-5 h-5" />
                </button>
                <button
                  onClick={() => setActiveCheckoutScreen('none')}
                  className="text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
                >
                  <IoCloseOutline className="w-6 h-6" />
                </button>
              </div>

              <h2 className="text-2xl font-black tracking-tight mb-6">
                Completa tu pedido
              </h2>

              {/* Renders ONLY fields from settings.orderFields where isActive === true */}
              <div className="space-y-6">
                {activeOrderFields.map((field) => {
                  const lowerName = field.name.toLowerCase();
                  const isError = formErrors[field.id];

                  // 1. FORMA DE PAGO: Renders strictly if active in Admin
                  if (lowerName === 'forma de pago') {
                    return (
                      <div key={field.id} className="space-y-2.5">
                        <span className="text-xs font-bold text-slate-300 block">
                          {field.name} {field.isRequired && <span className="text-emerald-500">*</span>}
                        </span>

                        <div className="space-y-2 text-xs">
                          {activePaymentMethods.map((method) => (
                            <label key={method.id} className="flex items-center gap-3 cursor-pointer py-1">
                              <input
                                type="radio"
                                name="activePaymentRadio"
                                checked={selectedPayment === method.label}
                                onChange={() => {
                                  setSelectedPayment(method.label);
                                  if (formErrors[field.id]) setFormErrors({ ...formErrors, [field.id]: false });
                                }}
                                className="w-4 h-4 accent-emerald-600 cursor-pointer"
                              />
                              <span className="font-medium">{method.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  }

                  // 2. MÉTODO DE ENTREGA: Renders strictly if active in Admin
                  if (lowerName.includes('entrega')) {
                    return (
                      <div key={field.id} className="space-y-2.5">
                        <span className="text-xs font-bold text-slate-300 flex items-center">
                          {field.name}
                          {field.isRequired && (
                            <span className="inline-flex items-center justify-center w-3.5 h-3.5 bg-emerald-600 text-white rounded text-[10px] font-bold ml-1.5">
                              *
                            </span>
                          )}
                        </span>

                        <div className="space-y-2 text-xs">
                          <label className="flex items-center gap-3 cursor-pointer py-1">
                            <input
                              type="radio"
                              name="activeDeliveryRadio"
                              checked={deliveryMethod === 'comercio'}
                              onChange={() => setDeliveryMethod('comercio')}
                              className="w-4 h-4 accent-emerald-600 cursor-pointer"
                            />
                            <span className="font-medium">Retiro en el comercio</span>
                          </label>

                          <label className="flex items-center gap-3 cursor-pointer py-1">
                            <input
                              type="radio"
                              name="activeDeliveryRadio"
                              checked={deliveryMethod === 'domicilio'}
                              onChange={() => setDeliveryMethod('domicilio')}
                              className="w-4 h-4 accent-emerald-600 cursor-pointer"
                            />
                            <span className="font-medium">
                              Envío a domicilio {settings.deliveryCost ? `(+${formatPrice(settings.deliveryCost)})` : ''}
                            </span>
                          </label>
                        </div>
                        {field.description && (
                          <p className="text-[11px] text-slate-400 mt-1">{field.description}</p>
                        )}
                      </div>
                    );
                  }

                  // 3. RADIO CUSTOM FIELDS FROM ADMIN (e.g. Vendedor con el que te contactaste)
                  if (field.type === 'radio' || (field.options && field.options.length > 0)) {
                    return (
                      <div key={field.id} className="space-y-2.5">
                        <span className="text-xs font-bold text-slate-300 flex items-center">
                          {field.name}
                          {field.isRequired && (
                            <span className="inline-flex items-center justify-center w-3.5 h-3.5 bg-emerald-600 text-white rounded text-[10px] font-bold ml-1.5">
                              *
                            </span>
                          )}
                        </span>
                        {field.description && (
                          <p className="text-[11px] text-slate-400">{field.description}</p>
                        )}
                        <div className="space-y-2 text-xs">
                          {field.options?.map((opt) => (
                            <label key={opt} className="flex items-center gap-3 cursor-pointer py-1">
                              <input
                                type="radio"
                                name={`opt_${field.id}`}
                                checked={formValues[field.id] === opt}
                                onChange={() => {
                                  setFormValues({ ...formValues, [field.id]: opt });
                                  if (formErrors[field.id]) setFormErrors({ ...formErrors, [field.id]: false });
                                }}
                                className="w-4 h-4 accent-emerald-600 cursor-pointer"
                              />
                              <span className="font-medium">{opt}</span>
                            </label>
                          ))}
                        </div>
                        {isError && (
                          <p className="text-[10px] text-rose-500 font-bold">Por favor selecciona una opción</p>
                        )}
                      </div>
                    );
                  }

                  // 4. DIRECCIÓN DE ENVÍO: Only renders if active in Admin (and only when domicilio selected)
                  if (lowerName.includes('dirección') || lowerName.includes('direccion')) {
                    if (hasDeliveryField && deliveryMethod === 'comercio') {
                      return null;
                    }

                    return (
                      <div key={field.id} className="space-y-1 animate-fade-in">
                        <label className="text-xs font-bold text-slate-300 flex items-center">
                          {field.name}
                          {field.isRequired && (
                            <span className="inline-flex items-center justify-center w-3.5 h-3.5 bg-emerald-600 text-white rounded text-[10px] font-bold ml-1.5">
                              *
                            </span>
                          )}
                        </label>
                        <input
                          type="text"
                          maxLength={70}
                          value={formValues[field.id] || ''}
                          onChange={(e) => {
                            setFormValues({ ...formValues, [field.id]: e.target.value });
                            if (formErrors[field.id]) setFormErrors({ ...formErrors, [field.id]: false });
                          }}
                          placeholder={field.description || 'Calle, número, depto o referencia'}
                          className={`w-full py-2 bg-transparent border-b outline-none text-sm transition-colors ${
                            isError
                              ? 'border-rose-500'
                              : isStoreDarkMode ? 'border-slate-700 focus:border-teal-400' : 'border-slate-300 focus:border-emerald-600'
                          }`}
                        />
                        <div className="flex justify-between items-center text-[10px] pt-1">
                          {isError ? <span className="text-rose-500 font-bold">Campo obligatorio</span> : <span />}
                          <span className="text-teal-400 font-mono">{(formValues[field.id] || '').length}/70</span>
                        </div>
                      </div>
                    );
                  }

                  // 5. ANY OTHER STANDARD OR CUSTOM ACTIVE FIELD FROM ADMIN (e.g. Nombre completo, Aclaraciones)
                  const isLongText = field.type === 'textarea' || lowerName.includes('aclaracion') || lowerName.includes('comentario');
                  const maxChars = isLongText ? 150 : 70;

                  return (
                    <div key={field.id} className="space-y-1">
                      <label className="text-xs font-bold text-slate-300 flex items-center">
                        {field.name}
                        {field.isRequired && (
                          <span className="inline-flex items-center justify-center w-3.5 h-3.5 bg-emerald-600 text-white rounded text-[10px] font-bold ml-1.5">
                            *
                          </span>
                        )}
                      </label>
                      <input
                        type="text"
                        maxLength={maxChars}
                        value={formValues[field.id] || ''}
                        onChange={(e) => {
                          setFormValues({ ...formValues, [field.id]: e.target.value });
                          if (formErrors[field.id]) setFormErrors({ ...formErrors, [field.id]: false });
                        }}
                        placeholder={field.description || ''}
                        className={`w-full py-2 bg-transparent border-b outline-none text-sm transition-colors ${
                          isError 
                            ? 'border-rose-500' 
                            : isStoreDarkMode ? 'border-slate-700 focus:border-teal-400' : 'border-slate-300 focus:border-emerald-600'
                        }`}
                      />
                      <div className="flex justify-between items-center text-[10px] pt-1">
                        {isError ? <span className="text-rose-500 font-bold">Campo obligatorio</span> : <span />}
                        <span className="text-teal-400 font-mono">{(formValues[field.id] || '').length}/{maxChars}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom Bar: Total + Realizar compra */}
            <div className="pt-6 border-t border-slate-200/40 space-y-3">
              <div className="flex items-center justify-between text-sm font-bold">
                <span>Total estimado</span>
                <span className="text-base font-black">{formatPrice(totalAmount)}</span>
              </div>

              <button
                onClick={handleValidateAndProceedToConfirm}
                className="w-full py-3.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold text-xs rounded-xl shadow-lg transition-transform active:scale-95 cursor-pointer"
              >
                Realizar compra
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          4. SCREEN: DETALLE DE TU COMPRA (CONFIRMATION)
          ======================================================== */}
      {activeCheckoutScreen === 'confirmation' && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end animate-fade-in">
          <div className={`w-full max-w-md h-full shadow-2xl flex flex-col justify-between p-6 transition-colors ${
            isStoreDarkMode ? 'bg-[#0f172a] text-slate-100' : 'bg-white text-slate-900'
          }`}>
            
            {/* Header: Back & Close */}
            <div>
              <div className="flex items-center justify-between pb-2">
                <button
                  onClick={() => setActiveCheckoutScreen('checkout')}
                  className="text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
                >
                  <IoArrowBackOutline className="w-5 h-5" />
                </button>
                <button
                  onClick={() => setActiveCheckoutScreen('none')}
                  className="text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
                >
                  <IoCloseOutline className="w-6 h-6" />
                </button>
              </div>

              <h2 className="text-2xl font-black tracking-tight mb-6">
                Detalle de tu compra
              </h2>

              {/* Estado del pago badge */}
              <div className="flex items-center justify-between py-3 border-b border-slate-200/40 text-xs">
                <span className="font-bold">Estado del pago:</span>
                <span className="px-3 py-1 rounded bg-emerald-500/20 text-emerald-400 font-bold text-[11px]">
                  Pendiente
                </span>
              </div>

              {/* Items List */}
              <div className="divide-y divide-slate-200/40 max-h-[40vh] overflow-y-auto py-2">
                {cart.map((item) => (
                  <div key={item.id} className="py-3 flex items-start justify-between text-xs">
                    <div className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded bg-slate-800 text-white font-mono font-bold flex items-center justify-center text-[10px] shrink-0 mt-0.5">
                        {item.quantity}
                      </span>
                      <div>
                        <div className="font-bold leading-snug">{item.name}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {settings.businessName || 'Tienda'}
                        </div>
                      </div>
                    </div>
                    <span className="font-bold text-slate-200">
                      {formatPrice(item.price * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>

              {/* ONLY lists fields actively enabled in Admin that contain data */}
              <div className="pt-3 border-t border-slate-200/40 text-xs space-y-1.5 text-slate-400">
                {activeOrderFields.map((field) => {
                  const lower = field.name.toLowerCase();
                  if (lower === 'forma de pago') {
                    return (
                      <div key={field.id} className="flex justify-between">
                        <span>Pago:</span>
                        <span className="text-slate-200 font-semibold">{selectedPayment}</span>
                      </div>
                    );
                  }
                  if (lower.includes('entrega')) {
                    return (
                      <div key={field.id} className="flex justify-between">
                        <span>Entrega:</span>
                        <span className="text-slate-200 font-semibold">{deliveryMethod === 'domicilio' ? 'Envío a domicilio' : 'Retiro en el comercio'}</span>
                      </div>
                    );
                  }
                  if (lower.includes('dirección') || lower.includes('direccion')) {
                    if (deliveryMethod === 'domicilio' && formValues[field.id]) {
                      return (
                        <div key={field.id} className="flex justify-between">
                          <span>Dirección:</span>
                          <span className="text-slate-200 font-semibold truncate max-w-[200px]">{formValues[field.id]}</span>
                        </div>
                      );
                    }
                    return null;
                  }
                  
                  const val = formValues[field.id];
                  if (!val || !val.trim()) return null;
                  return (
                    <div key={field.id} className="flex justify-between">
                      <span>{field.name}:</span>
                      <span className="text-slate-200 font-semibold truncate max-w-[200px]">{val}</span>
                    </div>
                  );
                })}

                {appliedCoupon && (
                  <div className="flex justify-between text-emerald-400">
                    <span>Descuento cupón:</span>
                    <span className="font-bold">-{formatPrice(discountAmount)}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Bar: Total + WhatsApp Button */}
            <div className="pt-6 border-t border-slate-200/40 space-y-3">
              <div className="flex items-center justify-between text-sm font-bold">
                <span>Total estimado</span>
                <span className="text-base font-black">{formatPrice(totalAmount)}</span>
              </div>

              <button
                onClick={handleCompleteWhatsAppOrder}
                className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-lg flex items-center justify-center gap-2 transition-transform active:scale-95 cursor-pointer"
              >
                <IoLogoWhatsapp className="w-4 h-4" />
                <span>Completar pedido en WhatsApp</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Store Info Modal (3-dots) */}
      {showStoreInfoModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className={`rounded-3xl max-w-sm w-full p-6 space-y-4 relative border shadow-2xl ${
            isStoreDarkMode ? 'bg-[#0f172a] border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <button
              onClick={() => setShowStoreInfoModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>
            <h3 className="text-base font-bold">
              Información de la tienda
            </h3>
            <div className="text-xs space-y-2 opacity-80">
              <p><strong>Comercio:</strong> {settings.businessName || 'demon1'}</p>
              <p><strong>Rubro:</strong> {settings.category || 'General'}</p>
              <p><strong>WhatsApp:</strong> {settings.whatsappNumber}</p>
              {settings.address && (
                <p><strong>Dirección:</strong> {settings.address}</p>
              )}
              {settings.highlightMessage && (
                <p><strong>Aviso:</strong> {settings.highlightMessage}</p>
              )}
              <p><strong>Monto mínimo:</strong> S/ {settings.minOrder?.general || 0}</p>
            </div>
            <button
              onClick={() => setShowStoreInfoModal(false)}
              className="w-full py-2.5 text-white font-bold text-xs rounded-xl cursor-pointer"
              style={{ backgroundColor: themePrimary }}
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );

  // Helper to render product grid based on layoutBlock setting
  function renderProductGrid(prodList: Product[]) {
    if (prodList.length === 0) {
      return (
        <div className="text-center py-12 text-slate-400 text-xs">
          No hay productos disponibles en esta categoría.
        </div>
      );
    }

    if (settings.layoutBlock === 'horizontal') {
      return (
        <div className="space-y-3">
          {prodList.map((prod) => (
            <div
              key={prod.id}
              onClick={() => handleOpenProductDrawer(prod)}
              className={`border rounded-2xl p-3 flex gap-3 shadow-2xs hover:shadow-md transition-shadow cursor-pointer relative ${
                isStoreDarkMode ? 'bg-[#1e293b]/70 border-slate-700/80' : 'bg-white border-slate-200'
              }`}
            >
              <div className={`w-20 h-20 rounded-xl flex items-center justify-center shrink-0 overflow-hidden ${
                isStoreDarkMode ? 'bg-slate-900' : 'bg-slate-100'
              }`}>
                {prod.imageUrl ? (
                  <img src={prod.imageUrl} alt={prod.name} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-xl font-black opacity-30">
                    {prod.name.substring(0, 2).toUpperCase()}
                  </span>
                )}
              </div>

              <div className="flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="text-xs font-bold leading-snug">{prod.name}</h3>
                  {prod.description && (
                    <p className="text-[11px] opacity-70 line-clamp-2 mt-0.5">
                      {prod.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2">
                  <span className="text-sm font-black text-emerald-500">
                    {formatPrice(prod.price)}
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenProductDrawer(prod);
                    }}
                    className="w-7 h-7 rounded-full text-white flex items-center justify-center cursor-pointer shadow-xs"
                    style={{ backgroundColor: themePrimary }}
                  >
                    <IoAddOutline className="w-4 h-4 stroke-[3]" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      );
    }

    // Default Vertical (2-column clean grid)
    return (
      <div className="grid grid-cols-2 gap-3">
        {prodList.map((prod) => (
          <div
            key={prod.id}
            onClick={() => handleOpenProductDrawer(prod)}
            className={`border rounded-3xl p-3 shadow-2xs hover:shadow-md transition-shadow flex flex-col justify-between cursor-pointer relative ${
              isStoreDarkMode ? 'bg-[#1e293b]/70 border-slate-700/80' : 'bg-white border-slate-200'
            }`}
          >
            {prod.badges && prod.badges.length > 0 && (
              <div className="flex flex-wrap gap-1 mb-2">
                {prod.badges.slice(0, 1).map((b) => (
                  <span
                    key={b}
                    className="bg-emerald-500/10 text-emerald-500 text-[10px] font-bold px-2 py-0.5 rounded-full"
                  >
                    {b}
                  </span>
                ))}
              </div>
            )}

            <div className={`w-full h-28 rounded-2xl flex items-center justify-center text-3xl mb-2 relative overflow-hidden ${
              isStoreDarkMode ? 'bg-slate-900' : 'bg-[#f8fafc]'
            }`}>
              {prod.imageUrl ? (
                <img src={prod.imageUrl} alt={prod.name} className="w-full h-full object-cover" />
              ) : (
                <span className="text-3xl font-black opacity-30">
                  {prod.name.substring(0, 2).toUpperCase()}
                </span>
              )}

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenProductDrawer(prod);
                }}
                className="absolute bottom-1 right-1 w-7 h-7 rounded-full text-white shadow-xs flex items-center justify-center cursor-pointer"
                style={{ backgroundColor: themePrimary }}
              >
                <IoAddOutline className="w-4 h-4 stroke-[3]" />
              </button>
            </div>

            <div className="space-y-1">
              <h3 className="text-xs font-bold line-clamp-2 leading-snug">
                {prod.name}
              </h3>

              <div className="pt-1 flex items-center justify-between">
                <span className="text-sm font-black text-emerald-500">
                  {formatPrice(prod.price)}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }
};
