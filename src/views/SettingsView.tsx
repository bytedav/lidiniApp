import React, { useState } from 'react';
import { 
  ConfiguracionSubTab, 
  StoreSettings, 
  OrderField, 
  Coupon, 
  PaymentMethodsConfig, 
  MinimumOrderConfig 
} from '../types';
import { colorPalette, initialOrderFields, initialCoupons, initialPaymentMethods, initialMinOrder } from '../mockData';
import { 
  IoCheckmarkOutline, 
  IoAddOutline, 
  IoHelpCircleOutline, 
  IoReorderTwoOutline, 
  IoChevronDownOutline, 
  IoChevronUpOutline, 
  IoCardOutline, 
  IoPhonePortraitOutline, 
  IoOpenOutline,
  IoLogoFacebook,
  IoLogoInstagram,
  IoLogoTwitter,
  IoCallOutline,
  IoLocationOutline,
  IoTimeOutline,
  IoLayersOutline,
  IoGridOutline,
  IoTrashOutline,
  IoPricetagOutline,
  IoCashOutline,
  IoQrCodeOutline,
  IoCloseOutline,
  IoSparklesOutline
} from 'react-icons/io5';

interface SettingsViewProps {
  settings: StoreSettings;
  onUpdateSettings: (newSettings: Partial<StoreSettings>) => void;
  defaultSubTab?: ConfiguracionSubTab;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  defaultSubTab = 'informacion-general',
}) => {
  const [activeSubTab, setActiveSubTab] = useState<ConfiguracionSubTab>(defaultSubTab);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Form states
  const [businessName, setBusinessName] = useState(settings.businessName);
  const [username, setUsername] = useState(settings.username);
  const [description, setDescription] = useState(settings.description);
  const [whatsappNumber, setWhatsappNumber] = useState(settings.whatsappNumber);
  const [personalPhone, setPersonalPhone] = useState(settings.personalPhone);
  const [address, setAddress] = useState(settings.address);
  const [highlightMessage, setHighlightMessage] = useState(settings.highlightMessage);
  const [category, setCategory] = useState(settings.category);
  const [keywords, setKeywords] = useState(settings.keywords);
  const [country, setCountry] = useState(settings.country);
  const [hasBusinessHours, setHasBusinessHours] = useState(settings.hasBusinessHours);
  const [facebookPage, setFacebookPage] = useState(settings.facebookPage);
  const [instagramUser, setInstagramUser] = useState(settings.instagramUser);
  const [twitterUser, setTwitterUser] = useState(settings.twitterUser);
  const [tiktokUser, setTiktokUser] = useState(settings.tiktokUser);

  // Customization
  const [selectedColor, setSelectedColor] = useState(settings.primaryColor);
  const [isDarkMode, setIsDarkMode] = useState(settings.isDarkMode);
  const [hideDecimals, setHideDecimals] = useState(settings.hideDecimals);
  const [groupingMode, setGroupingMode] = useState<'fluida' | 'colapsada'>(settings.groupingMode);
  const [layoutBlock, setLayoutBlock] = useState<'vertical' | 'horizontal'>(settings.layoutBlock);
  const [bannerUrl, setBannerUrl] = useState(settings.bannerUrl || '');
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl || '');
  const [deliveryCost, setDeliveryCost] = useState(settings.deliveryCost ?? 10);

  // Account
  const [email, setEmail] = useState(settings.email);

  // Additional fields
  const [orderFields, setOrderFields] = useState<OrderField[]>(settings.orderFields || initialOrderFields);
  const [expandedOrderFieldId, setExpandedOrderFieldId] = useState<string | null>(null);

  // Payment methods
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodsConfig>(
    settings.paymentMethods || initialPaymentMethods
  );
  const [expandedPaymentMethod, setExpandedPaymentMethod] = useState<string | null>(null);

  // Minimum order & Coupons
  const [minOrder, setMinOrder] = useState<MinimumOrderConfig>(
    settings.minOrder || initialMinOrder
  );
  const [coupons, setCoupons] = useState<Coupon[]>(
    settings.coupons || initialCoupons
  );
  const [showAddCouponModal, setShowAddCouponModal] = useState(false);
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponDesc, setNewCouponDesc] = useState('');
  const [newCouponType, setNewCouponType] = useState<'percentage' | 'fixed'>('percentage');
  const [newCouponValue, setNewCouponValue] = useState<number>(10);
  const [newCouponMin, setNewCouponMin] = useState<number>(50);

  const triggerSaveNotification = () => {
    onUpdateSettings({
      businessName,
      username,
      description,
      whatsappNumber,
      personalPhone,
      address,
      highlightMessage,
      category,
      keywords,
      country,
      hasBusinessHours,
      facebookPage,
      instagramUser,
      twitterUser,
      tiktokUser,
      primaryColor: selectedColor,
      isDarkMode,
      hideDecimals,
      groupingMode,
      layoutBlock,
      bannerUrl,
      logoUrl,
      deliveryCost: Number(deliveryCost),
      email,
      orderFields,
      paymentMethods,
      coupons,
      minOrder,
    });
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2000);
  };

  const handleAddCoupon = () => {
    if (!newCouponCode.trim()) return;
    const newCoupon: Coupon = {
      id: `c-${Date.now()}`,
      code: newCouponCode.trim().toUpperCase(),
      description: newCouponDesc.trim() || `${newCouponType === 'percentage' ? `${newCouponValue}% de descuento` : `S/ ${newCouponValue} de descuento`}`,
      type: newCouponType,
      value: Number(newCouponValue) || 0,
      minPurchase: Number(newCouponMin) || 0,
      isActive: true,
    };
    const updated = [...coupons, newCoupon];
    setCoupons(updated);
    onUpdateSettings({ coupons: updated });
    setShowAddCouponModal(false);
    setNewCouponCode('');
    setNewCouponDesc('');
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2000);
  };

  const handleDeleteCoupon = (id: string) => {
    const updated = coupons.filter((c) => c.id !== id);
    setCoupons(updated);
    onUpdateSettings({ coupons: updated });
  };

  const handleToggleCoupon = (id: string) => {
    const updated = coupons.map((c) => (c.id === id ? { ...c, isActive: !c.isActive } : c));
    setCoupons(updated);
    onUpdateSettings({ coupons: updated });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Horizontal Subtabs Scrollbar matching screenshot 20 */}
      <div className="border-b border-slate-200 overflow-x-auto no-scrollbar">
        <div className="flex space-x-6 min-w-max pb-2">
          {[
            { id: 'informacion-general', label: 'Información general' },
            { id: 'cuenta', label: 'Cuenta' },
            { id: 'personalizacion', label: 'Personalización' },
            { id: 'campos-adicionales', label: 'Campos adicionales' },
            { id: 'metodos-pago', label: 'Métodos de pago' },
            { id: 'facebook-shops', label: 'Facebook Shops' },
            { id: 'cupones', label: 'Cupones y monto mínimo por pedido' },
          ].map((tab) => {
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveSubTab(tab.id as ConfiguracionSubTab)}
                className={`text-xs font-bold transition-all relative py-2 cursor-pointer ${
                  isActive
                    ? 'text-[#164e43]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
                {isActive && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#164e43]" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Save Toast notification */}
      {savedSuccess && (
        <div className="fixed top-5 right-5 z-50 bg-[#16a34a] text-white px-4 py-2.5 rounded-lg shadow-xl text-xs font-bold flex items-center gap-2">
          <IoCheckmarkOutline className="w-4 h-4 stroke-[3]" />
          <span>Cambios guardados con éxito</span>
        </div>
      )}

      {/* ========================================================
          SUBTAB 1: INFORMACIÓN GENERAL (screenshots 20, 21, 22, 23, 24)
          ======================================================== */}
      {activeSubTab === 'informacion-general' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-slate-900">
              Información del comercio
            </h2>
            <button
              onClick={triggerSaveNotification}
              className="px-5 py-2 text-xs font-bold text-white bg-[#8ea89d] hover:bg-[#1b4d3e] rounded-md transition-colors shadow-2xs cursor-pointer"
            >
              Guardar
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Column Form */}
            <div className="lg:col-span-7 space-y-6 text-xs text-slate-800">
              <p className="text-xs text-slate-600">
                La ven tus clientes en tu sitio. Te dejamos una imagen como referencia.
              </p>

              {/* Nombre de tu negocio */}
              <div>
                <label className="block font-bold mb-1.5">
                  Nombre de tu negocio <span className="text-emerald-600 font-bold">*</span>
                </label>
                <input
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="w-full px-3 py-2.5 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white text-sm outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">Solo el nombre, sin slogan</p>
              </div>

              {/* Nombre de usuario */}
              <div>
                <label className="block font-bold mb-1.5">
                  Nombre de usuario <span className="text-emerald-600 font-bold">*</span>
                </label>
                <div className="flex rounded-md overflow-hidden bg-[#edf2f7] border border-transparent focus-within:border-slate-300 focus-within:bg-white">
                  <span className="inline-flex items-center px-3 text-xs text-slate-600 bg-slate-200/70 border-r border-slate-200 font-medium">
                    https://lidini.app/
                  </span>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-transparent outline-none"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Tu dirección será: https://lidini.app/{username || 'demon1'}
                </p>
              </div>

              {/* Descripción */}
              <div>
                <label className="block font-bold mb-1.5">Descripción</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  maxLength={256}
                  className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white text-xs outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">Máximo 256 caracteres</p>
              </div>

              {/* WhatsApp */}
              <div>
                <label className="block font-bold mb-1.5">
                  Número de WhatsApp <span className="text-emerald-600 font-bold">*</span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value)}
                    className="flex-1 px-3 py-2 bg-[#edf2f7] rounded-md text-sm outline-none"
                  />
                  <button
                    type="button"
                    className="px-4 py-2 bg-[#1b4d3e] text-white text-xs font-semibold rounded hover:bg-[#164034] transition-colors cursor-pointer"
                  >
                    Verificar
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Código país + código de area + teléfono. Ej: 573173694572
                </p>
              </div>

              {/* Telefono personal */}
              <div>
                <label className="block font-bold mb-1.5">
                  Telefono personal <span className="text-emerald-600 font-bold">*</span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={personalPhone}
                    onChange={(e) => setPersonalPhone(e.target.value)}
                    className="flex-1 px-3 py-2 bg-[#edf2f7] rounded-md text-sm outline-none"
                  />
                  <button
                    type="button"
                    className="px-4 py-2 bg-[#1b4d3e] text-white text-xs font-semibold rounded hover:bg-[#164034] transition-colors cursor-pointer"
                  >
                    Verificar
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Este telefono puede ser igual que el del comercio
                </p>
              </div>

              {/* Dirección */}
              <div>
                <label className="block font-bold mb-1.5">Dirección</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Av. Eduardo Madero 470"
                  className="w-full px-3 py-2 bg-[#edf2f7] rounded-md text-sm outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Muestra a tus clientes la ubicación (o ciudad) de tu negocio
                </p>
              </div>

              {/* Mensaje destacado */}
              <div>
                <label className="block font-bold mb-1.5">Mensaje destacado</label>
                <input
                  type="text"
                  value={highlightMessage}
                  onChange={(e) => setHighlightMessage(e.target.value)}
                  placeholder="Despachamos pedidos de lunes a viernes entre las 9 y las 18hs"
                  className="w-full px-3 py-2 bg-[#edf2f7] rounded-md text-sm outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Se mostrará debajo de la descripción
                </p>
              </div>

              {/* Section: Información adicional */}
              <div className="pt-6 border-t border-slate-200 space-y-4">
                <h3 className="text-base font-bold text-slate-900">
                  Información adicional
                </h3>
                <p className="text-xs text-slate-500">
                  No aparece en tu sitio. Esta información ayuda a que más clientes puedan encontrar tu sitio.
                </p>

                <div>
                  <label className="block font-bold mb-1.5">
                    Rubro al que perteneces <span className="text-emerald-600 font-bold">*</span>
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2.5 bg-[#edf2f7] rounded-md text-xs outline-none cursor-pointer"
                  >
                    <option value="Moda y accesorios">Moda y accesorios</option>
                    <option value="Construcción">Construcción</option>
                    <option value="Gastronomía y Bebidas">Gastronomía y Bebidas</option>
                    <option value="Tecnología">Tecnología</option>
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Selecciona el rubro más acorde a tu actividad comercial
                  </p>
                </div>

                <div>
                  <label className="block font-bold mb-1.5">Palabras claves</label>
                  <input
                    type="text"
                    value={keywords}
                    onChange={(e) => setKeywords(e.target.value)}
                    className="w-full px-3 py-2 bg-[#edf2f7] rounded-md text-xs outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Ingresa cuatro palabras que describan qué ofrece tu negocio, separadas por comas
                  </p>
                </div>

                <div>
                  <label className="block font-bold mb-1.5">
                    País <span className="text-emerald-600 font-bold">*</span>
                  </label>
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full px-3 py-2.5 bg-[#edf2f7] rounded-md text-xs outline-none cursor-pointer"
                  >
                    <option value="Perú">Perú</option>
                    <option value="Argentina">Argentina</option>
                    <option value="Colombia">Colombia</option>
                    <option value="Chile">Chile</option>
                    <option value="México">México</option>
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Configuraremos la moneda de acuerdo al país
                  </p>
                </div>
              </div>

              {/* Section: Horario de atención */}
              <div className="pt-6 border-t border-slate-200 space-y-4">
                <h3 className="text-base font-bold text-slate-900">
                  Horario de atención
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Configura los horarios en que tu tienda recibe pedidos. Puedes añadir varios rangos por día para horarios partidos.
                </p>

                <div className="flex items-center justify-between py-2">
                  <div>
                    <span className="block font-bold text-slate-800">
                      Mi tienda tiene horario de atención
                    </span>
                    <span className="block text-[11px] text-slate-500 mt-0.5">
                      Si lo desactivas, tu tienda estará disponible a toda hora. Los días que no configures quedarán abiertos las 24 horas.
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-4">
                    <input
                      type="checkbox"
                      checked={hasBusinessHours}
                      onChange={(e) => setHasBusinessHours(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
                  </label>
                </div>
              </div>

              {/* Section: Redes Sociales */}
              <div className="pt-6 border-t border-slate-200 space-y-4">
                <h3 className="text-base font-bold text-slate-900">
                  Redes Sociales
                </h3>
                <p className="text-xs text-slate-500">
                  Comparte las redes sociales de tu negocio fácilmente. Solo serán visibles los íconos de las redes que añadas.
                </p>

                {/* Facebook */}
                <div>
                  <label className="block font-bold mb-1">Página de Facebook</label>
                  <div className="flex rounded-md overflow-hidden bg-[#edf2f7]">
                    <span className="inline-flex items-center px-3 text-xs text-slate-600 bg-slate-200/70 font-medium">
                      facebook.com/
                    </span>
                    <input
                      type="text"
                      value={facebookPage}
                      onChange={(e) => setFacebookPage(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-transparent outline-none"
                    />
                  </div>
                </div>

                {/* Instagram */}
                <div>
                  <label className="block font-bold mb-1">Usuario de Instagram</label>
                  <div className="flex rounded-md overflow-hidden bg-[#edf2f7]">
                    <span className="inline-flex items-center px-3 text-xs text-slate-600 bg-slate-200/70 font-medium">
                      instagram.com/
                    </span>
                    <input
                      type="text"
                      value={instagramUser}
                      onChange={(e) => setInstagramUser(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-transparent outline-none"
                    />
                  </div>
                </div>

                {/* Twitter */}
                <div>
                  <label className="block font-bold mb-1">Usuario de Twitter</label>
                  <div className="flex rounded-md overflow-hidden bg-[#edf2f7]">
                    <span className="inline-flex items-center px-3 text-xs text-slate-600 bg-slate-200/70 font-medium">
                      twitter.com/
                    </span>
                    <input
                      type="text"
                      value={twitterUser}
                      onChange={(e) => setTwitterUser(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-transparent outline-none"
                    />
                  </div>
                </div>

                {/* TikTok */}
                <div>
                  <label className="block font-bold mb-1">Usuario de TikTok</label>
                  <div className="flex rounded-md overflow-hidden bg-[#edf2f7]">
                    <span className="inline-flex items-center px-3 text-xs text-slate-600 bg-slate-200/70 font-medium">
                      tiktok.com/
                    </span>
                    <input
                      type="text"
                      value={tiktokUser}
                      onChange={(e) => setTiktokUser(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-transparent outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Phone Mockup matching screenshot 20/23 */}
            <div className="lg:col-span-5 sticky top-24 flex justify-center">
              <div className="w-[300px] bg-white rounded-3xl shadow-xl border-4 border-slate-800 overflow-hidden text-slate-900">
                {/* Phone Notch/Header */}
                <div className="bg-slate-100 h-6 flex items-center justify-center">
                  <div className="w-16 h-3 bg-slate-300 rounded-full" />
                </div>

                {/* Mockup Storefront Header */}
                <div className="relative">
                  <div className="h-28 bg-gradient-to-r from-amber-700 to-amber-900 overflow-hidden flex items-center justify-center text-white/40 text-xs font-bold">
                    Imagen de portada
                  </div>
                  <div className="absolute -bottom-6 left-4">
                    <div className="w-14 h-14 rounded-full bg-slate-700 text-white flex items-center justify-center text-xs font-black shadow-md border-2 border-white">
                      URBN
                    </div>
                  </div>
                  {/* Social icons row */}
                  <div className="flex items-center justify-end gap-1.5 p-2 pr-4 text-slate-600">
                    <IoLogoFacebook className="w-4 h-4 text-blue-600" />
                    <IoLogoInstagram className="w-4 h-4 text-pink-600" />
                    <IoLogoTwitter className="w-4 h-4 text-sky-500" />
                    <IoCallOutline className="w-4 h-4 text-emerald-600" />
                  </div>
                </div>

                {/* Storefront Info */}
                <div className="p-4 pt-4 space-y-2">
                  <div className="font-extrabold text-sm text-slate-900">
                    {businessName || 'Nombre de tu negocio'}
                  </div>
                  <div className="text-[11px] text-slate-500 line-clamp-2">
                    {description || 'Descripción'}
                  </div>
                  <div className="flex items-center gap-1 text-[11px] text-slate-600">
                    <IoLocationOutline className="w-3 h-3 text-emerald-600" />
                    <span>{address || 'Dirección'}</span>
                  </div>

                  {/* Highlight message */}
                  <div className="bg-[#eff7f3] border border-emerald-200 text-emerald-900 text-[10px] font-semibold p-2 rounded text-center">
                    {highlightMessage || 'Mensaje destacado'}
                  </div>

                  {/* Product section tease */}
                  <div className="pt-2 border-t border-slate-100">
                    <div className="text-[11px] font-bold text-slate-800 mb-2">Destacados</div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="bg-slate-100 rounded h-16 flex items-center justify-center text-[10px] text-slate-400">
                        Producto 1
                      </div>
                      <div className="bg-slate-100 rounded h-16 flex items-center justify-center text-[10px] text-slate-400">
                        Producto 2
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          SUBTAB 2: CUENTA (screenshot 25)
          ======================================================== */}
      {activeSubTab === 'cuenta' && (
        <div className="space-y-8 max-w-xl text-xs text-slate-800">
          <div>
            <h2 className="text-xl font-bold text-slate-900 mb-4">
              Información de la cuenta
            </h2>
            <label className="block font-bold mb-1.5">
              E-mail <span className="text-emerald-600 font-bold">*</span>
            </label>
            <div className="flex gap-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="flex-1 px-3 py-2 bg-[#edf2f7] rounded-md text-sm outline-none"
              />
              <button
                type="button"
                onClick={triggerSaveNotification}
                className="px-4 py-2 bg-[#1b4d3e] text-white text-xs font-semibold rounded hover:bg-[#164034] transition-colors cursor-pointer"
              >
                Modificar
              </button>
            </div>
          </div>

          <div className="pt-6 border-t border-slate-200 space-y-3">
            <h3 className="text-base font-bold text-slate-900">
              Deshabilitar cuenta temporalmente
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Al deshabilitar tu cuenta, tu tienda NO será visible para los clientes. Sin embargo, podrás continuar accediendo al Panel Administrador y volver a habilitarla cuando desees.
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              ¿Tomarás un descanso pero no quieres que tu tienda deje de ser visible? Utiliza el “Mensaje Destacado” (disponible en Información general) para avisar a tus clientes las fechas en las que no estarás despachando pedidos.
            </p>
            <button
              type="button"
              className="px-4 py-2 bg-rose-50 text-rose-700 border border-rose-200 rounded font-semibold text-xs hover:bg-rose-100 transition-colors cursor-pointer"
            >
              Deshabilitar mi tienda
            </button>
          </div>
        </div>
      )}

      {/* ========================================================
          SUBTAB 3: PERSONALIZACIÓN (screenshots 26, 27, 28)
          ======================================================== */}
      {activeSubTab === 'personalizacion' && (
        <div className="space-y-8 max-w-2xl text-xs text-slate-800">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Diseño</h2>
              <p className="text-xs text-slate-500 mt-1">Personaliza tu cuenta Lidini</p>
            </div>
            <button
              onClick={triggerSaveNotification}
              className="px-5 py-2 text-xs font-bold text-white bg-[#8ea89d] hover:bg-[#1b4d3e] rounded-md transition-colors shadow-2xs cursor-pointer"
            >
              Guardar
            </button>
          </div>

          {/* Logo e imagen de cabecera */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="font-bold text-sm text-slate-900">Logo e imagen de cabecera</span>
              <div className="flex gap-1">
                <button className="px-3 py-1 bg-slate-100 rounded text-xs font-semibold text-slate-700">
                  Escritorio
                </button>
                <button className="px-3 py-1 bg-[#1b4d3e] text-white rounded text-xs font-semibold">
                  Movil
                </button>
              </div>
            </div>

            <div className="space-y-4 mb-8">
              <div className="relative">
                {bannerUrl ? (
                  <div className="w-full h-36 rounded-xl overflow-hidden relative border border-slate-200">
                    <img src={bannerUrl} alt="Portada" className="w-full h-full object-cover" />
                    <button
                      onClick={() => setBannerUrl('')}
                      className="absolute top-2 right-2 px-2 py-1 bg-black/60 text-white rounded text-[10px] hover:bg-black"
                    >
                      Quitar portada
                    </button>
                  </div>
                ) : (
                  <div 
                    onClick={() => setBannerUrl('https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1200&q=80')}
                    className="w-full h-36 bg-[#edf2f7] border-2 border-dashed border-slate-300 rounded-lg flex flex-col items-center justify-center text-slate-600 cursor-pointer hover:bg-slate-200 transition-colors"
                  >
                    <IoAddOutline className="w-5 h-5 mb-1 text-slate-700" />
                    <span className="text-xs font-semibold">Subir o elegir imagen de portada</span>
                    <span className="text-[10px] text-slate-500">1120 x 224 (Haz clic para cargar portada sugerida)</span>
                  </div>
                )}

                <div className="absolute -bottom-6 left-6">
                  {logoUrl ? (
                    <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-white shadow-lg relative bg-white">
                      <img src={logoUrl} alt="Logo" className="w-full h-full object-cover" />
                      <button
                        onClick={() => setLogoUrl('')}
                        className="absolute inset-0 bg-black/50 text-white text-[8px] font-bold flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity"
                      >
                        Quitar
                      </button>
                    </div>
                  ) : (
                    <div 
                      onClick={() => setLogoUrl('https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&q=80')}
                      className="w-16 h-16 rounded-full bg-white border-2 border-dashed border-slate-300 shadow-md flex flex-col items-center justify-center text-slate-600 cursor-pointer hover:bg-slate-50"
                    >
                      <IoAddOutline className="w-4 h-4 text-slate-700" />
                      <span className="text-[8px] font-bold text-center leading-tight">Subir logo</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-6">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">URL de Portada</label>
                  <input
                    type="text"
                    value={bannerUrl}
                    onChange={(e) => setBannerUrl(e.target.value)}
                    placeholder="https://ejemplo.com/portada.jpg"
                    className="w-full px-3 py-1.5 bg-[#edf2f7] rounded text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">URL del Logo</label>
                  <input
                    type="text"
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://ejemplo.com/logo.png"
                    className="w-full px-3 py-1.5 bg-[#edf2f7] rounded text-xs outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Color principal */}
          <div>
            <label className="block font-bold mb-2">
              Color principal <span className="text-emerald-600 font-bold">*</span>
            </label>
            <div className="flex items-center gap-2 flex-wrap">
              {colorPalette.map((col) => {
                const isSelected = selectedColor === col.hex;
                return (
                  <button
                    key={col.hex}
                    type="button"
                    onClick={() => setSelectedColor(col.hex)}
                    style={{ backgroundColor: col.hex }}
                    className={`w-8 h-8 rounded-lg transition-transform cursor-pointer relative flex items-center justify-center ${
                      isSelected ? 'ring-2 ring-offset-2 ring-emerald-500 scale-110 shadow-md' : 'hover:scale-105'
                    }`}
                    title={col.name}
                  >
                    {isSelected && <IoCheckmarkOutline className="w-4 h-4 text-white stroke-[3]" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Modo oscuro */}
          <div className="space-y-1">
            <span className="block font-bold">Modo oscuro</span>
            <div className="flex items-center gap-3">
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDarkMode}
                  onChange={(e) => setIsDarkMode(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
              </label>
            </div>
            <p className="text-[11px] text-slate-500">
              Tu tienda se muestra con fondo oscuro. Tus clientes pueden cambiarlo desde la tienda.
            </p>
          </div>

          {/* Ocultar decimales */}
          <div className="space-y-1">
            <span className="block font-bold">Ocultar decimales</span>
            <div className="flex items-center gap-3">
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideDecimals}
                  onChange={(e) => setHideDecimals(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
              </label>
            </div>
            <p className="text-[11px] text-slate-500">
              Tus clientes ven los precios de tu tienda sin decimales.
            </p>
          </div>

          {/* Estructura Section matching screenshot 27/28 */}
          <div className="pt-6 border-t border-slate-200 space-y-6">
            <div>
              <h3 className="text-base font-bold text-slate-900">Estructura</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Elige la mejor forma de mostrar tus productos.
              </p>
            </div>

            {/* Agrupación */}
            <div>
              <span className="block font-bold mb-3">
                Agrupación <span className="text-emerald-600 font-bold">*</span>
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Fluida */}
                <div
                  onClick={() => setGroupingMode('fluida')}
                  className={`bg-[#edf2f7] p-4 rounded-xl border-2 transition-all cursor-pointer flex flex-col items-center text-center ${
                    groupingMode === 'fluida' ? 'border-[#1b4d3e] bg-emerald-50/40' : 'border-transparent'
                  }`}
                >
                  <div className="w-full bg-slate-300 h-2.5 rounded mb-3" />
                  <div className="grid grid-cols-2 gap-2 w-full mb-4">
                    <div className="bg-slate-300 h-10 rounded" />
                    <div className="bg-slate-300 h-10 rounded" />
                  </div>
                  <span className="text-xs font-bold text-slate-800">Fluida</span>
                  <div className={`w-4 h-4 rounded-full border-2 mt-2 flex items-center justify-center ${
                    groupingMode === 'fluida' ? 'border-[#1b4d3e]' : 'border-slate-400'
                  }`}>
                    {groupingMode === 'fluida' && <div className="w-2 h-2 rounded-full bg-[#1b4d3e]" />}
                  </div>
                </div>

                {/* Colapsada */}
                <div
                  onClick={() => setGroupingMode('colapsada')}
                  className={`bg-[#edf2f7] p-4 rounded-xl border-2 transition-all cursor-pointer flex flex-col items-center text-center ${
                    groupingMode === 'colapsada' ? 'border-[#1b4d3e] bg-emerald-50/40' : 'border-transparent'
                  }`}
                >
                  <div className="space-y-1.5 w-full mb-4">
                    <div className="bg-slate-300 h-4 rounded flex items-center justify-between px-2 text-[8px] text-slate-500">
                      <span>Categoría 1</span> <span>▼</span>
                    </div>
                    <div className="bg-slate-300 h-4 rounded flex items-center justify-between px-2 text-[8px] text-slate-500">
                      <span>Categoría 2</span> <span>▼</span>
                    </div>
                    <div className="bg-slate-300 h-4 rounded flex items-center justify-between px-2 text-[8px] text-slate-500">
                      <span>Categoría 3</span> <span>▼</span>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-slate-800">Colapsada</span>
                  <div className={`w-4 h-4 rounded-full border-2 mt-2 flex items-center justify-center ${
                    groupingMode === 'colapsada' ? 'border-[#1b4d3e]' : 'border-slate-400'
                  }`}>
                    {groupingMode === 'colapsada' && <div className="w-2 h-2 rounded-full bg-[#1b4d3e]" />}
                  </div>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                La agrupación fluída muestra todas las categorías con sus productos, una debajo de otra. La colapsada sólo enseña la lista de categorías y es ideal si tienes más de 50 productos.
              </p>
            </div>

            {/* Bloque */}
            <div>
              <span className="block font-bold mb-3">
                Bloque <span className="text-emerald-600 font-bold">*</span>
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Vertical */}
                <div
                  onClick={() => setLayoutBlock('vertical')}
                  className={`bg-[#edf2f7] p-4 rounded-xl border-2 transition-all cursor-pointer flex flex-col items-center text-center ${
                    layoutBlock === 'vertical' ? 'border-[#1b4d3e] bg-emerald-50/40' : 'border-transparent'
                  }`}
                >
                  <div className="grid grid-cols-3 gap-1.5 w-full mb-4">
                    <div className="bg-slate-300 h-12 rounded" />
                    <div className="bg-slate-300 h-12 rounded" />
                    <div className="bg-slate-300 h-12 rounded" />
                  </div>
                  <span className="text-xs font-bold text-slate-800">Vertical</span>
                  <div className={`w-4 h-4 rounded-full border-2 mt-2 flex items-center justify-center ${
                    layoutBlock === 'vertical' ? 'border-[#1b4d3e]' : 'border-slate-400'
                  }`}>
                    {layoutBlock === 'vertical' && <div className="w-2 h-2 rounded-full bg-[#1b4d3e]" />}
                  </div>
                </div>

                {/* Horizontal */}
                <div
                  onClick={() => setLayoutBlock('horizontal')}
                  className={`bg-[#edf2f7] p-4 rounded-xl border-2 transition-all cursor-pointer flex flex-col items-center text-center ${
                    layoutBlock === 'horizontal' ? 'border-[#1b4d3e] bg-emerald-50/40' : 'border-transparent'
                  }`}
                >
                  <div className="space-y-1.5 w-full mb-4">
                    <div className="bg-slate-300 h-6 rounded" />
                    <div className="bg-slate-300 h-6 rounded" />
                  </div>
                  <span className="text-xs font-bold text-slate-800">Horizontal</span>
                  <div className={`w-4 h-4 rounded-full border-2 mt-2 flex items-center justify-center ${
                    layoutBlock === 'horizontal' ? 'border-[#1b4d3e]' : 'border-slate-400'
                  }`}>
                    {layoutBlock === 'horizontal' && <div className="w-2 h-2 rounded-full bg-[#1b4d3e]" />}
                  </div>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                El diseño vertical está pensado para rubros donde la imagen es central; el horizontal para rubros con muchos productos o donde la descripción es importante.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          SUBTAB 4: CAMPOS ADICIONALES (screenshots 29, 30)
          ======================================================== */}
      {activeSubTab === 'campos-adicionales' && (
        <div className="space-y-6 max-w-2xl text-xs text-slate-800">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Campos adicionales</h2>
              <p className="text-xs text-slate-500 mt-1">
                Configura los campos que tus clientes completarán en la tienda. Tu panel es la fuente de verdad.
              </p>
            </div>
            <button
              onClick={triggerSaveNotification}
              className="px-5 py-2 text-xs font-bold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded-md transition-colors shadow-2xs cursor-pointer"
            >
              Guardar cambios
            </button>
          </div>

          <div className="space-y-3">
            {orderFields.map((field, idx) => {
              const isExpanded = expandedOrderFieldId === field.id;
              const isProtected = field.name === 'Forma de pago';

              return (
                <div
                  key={field.id}
                  className="bg-[#edf2f7] rounded-xl p-3.5 border border-slate-200/70 transition-all hover:border-slate-300"
                >
                  <div className="flex items-center justify-between">
                    <div 
                      onClick={() => setExpandedOrderFieldId(isExpanded ? null : field.id)}
                      className="flex items-center gap-3 cursor-pointer flex-1"
                    >
                      <IoReorderTwoOutline className="w-4 h-4 text-slate-400 cursor-grab shrink-0" />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">{field.name}</span>
                          {field.isRequired && (
                            <span className="text-[10px] px-1.5 py-0.2 bg-emerald-100 text-emerald-800 rounded font-semibold">
                              Obligatorio
                            </span>
                          )}
                          {!field.isActive && (
                            <span className="text-[10px] px-1.5 py-0.2 bg-slate-200 text-slate-600 rounded font-semibold">
                              Inactivo
                            </span>
                          )}
                        </div>
                        {field.description && (
                          <p className="text-[11px] text-slate-500 mt-0.5">{field.description}</p>
                        )}
                        {field.options && field.options.length > 0 && (
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            Opciones: {field.options.join(', ')}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 ml-4">
                      {!isProtected && (
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={field.isActive}
                            onChange={(e) => {
                              const updated = [...orderFields];
                              updated[idx].isActive = e.target.checked;
                              setOrderFields(updated);
                            }}
                            className="rounded text-[#1b4d3e] focus:ring-[#1b4d3e]"
                          />
                          <span className="text-[11px] text-slate-600 font-medium">Activar</span>
                        </label>
                      )}

                      {!isProtected && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-slate-600">Requerido</span>
                          <label className="relative inline-flex items-center cursor-pointer">
                            <input
                              type="checkbox"
                              checked={field.isRequired}
                              onChange={(e) => {
                                const updated = [...orderFields];
                                updated[idx].isRequired = e.target.checked;
                                setOrderFields(updated);
                              }}
                              className="sr-only peer"
                            />
                            <div className="w-7 h-4 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
                          </label>
                        </div>
                      )}

                      <button
                        onClick={() => setExpandedOrderFieldId(isExpanded ? null : field.id)}
                        className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                        title={isExpanded ? 'Contraer' : 'Editar campo'}
                      >
                        <IoChevronDownOutline className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                      </button>
                    </div>
                  </div>

                  {/* Expandable Field Editor */}
                  {isExpanded && (
                    <div className="mt-3.5 pt-3.5 border-t border-slate-300/60 space-y-3 animate-fade-in text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Nombre del campo</label>
                          <input
                            type="text"
                            value={field.name}
                            onChange={(e) => {
                              const updated = [...orderFields];
                              updated[idx].name = e.target.value;
                              setOrderFields(updated);
                            }}
                            className="w-full px-3 py-1.5 bg-white rounded border border-slate-300 text-xs outline-none"
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Tipo de campo</label>
                          <select
                            value={field.type || (field.options && field.options.length > 0 ? 'radio' : 'text')}
                            onChange={(e) => {
                              const updated = [...orderFields];
                              updated[idx].type = e.target.value as any;
                              setOrderFields(updated);
                            }}
                            className="w-full px-3 py-1.5 bg-white rounded border border-slate-300 text-xs outline-none cursor-pointer"
                          >
                            <option value="text">Texto corto (una línea)</option>
                            <option value="textarea">Texto largo (aclaraciones)</option>
                            <option value="radio">Opciones a seleccionar (radio)</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Descripción / Subtítulo</label>
                        <input
                          type="text"
                          value={field.description || ''}
                          onChange={(e) => {
                            const updated = [...orderFields];
                            updated[idx].description = e.target.value;
                            setOrderFields(updated);
                          }}
                          placeholder="Ej: 1ra opción para punto de encuentro"
                          className="w-full px-3 py-1.5 bg-white rounded border border-slate-300 text-xs outline-none"
                        />
                      </div>

                      {(field.type === 'radio' || (field.options && field.options.length > 0)) && (
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">
                            Opciones (separadas por comas)
                          </label>
                          <input
                            type="text"
                            value={(field.options || []).join(', ')}
                            onChange={(e) => {
                              const opts = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
                              const updated = [...orderFields];
                              updated[idx].options = opts;
                              setOrderFields(updated);
                            }}
                            placeholder="Ej: Nahuel, Romina, Jorge"
                            className="w-full px-3 py-1.5 bg-white rounded border border-slate-300 text-xs outline-none"
                          />
                          <p className="text-[10px] text-slate-500 mt-1">
                            Estas opciones se mostrarán como botones de selección rápida en el checkout.
                          </p>
                        </div>
                      )}

                      {!isProtected && !['Nombre completo', 'Método de entrega'].includes(field.name) && (
                        <div className="pt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setOrderFields(orderFields.filter((f) => f.id !== field.id));
                            }}
                            className="text-rose-600 hover:text-rose-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <IoTrashOutline className="w-3.5 h-3.5" />
                            <span>Eliminar este campo</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => {
                const newId = `f-${Date.now()}`;
                setOrderFields([
                  ...orderFields,
                  {
                    id: newId,
                    name: 'Campo personalizado',
                    isActive: true,
                    isRequired: false,
                    type: 'text',
                  },
                ]);
                setExpandedOrderFieldId(newId);
              }}
              className="w-full py-3 border-2 border-dashed border-[#1b4d3e] text-[#1b4d3e] font-bold rounded-xl hover:bg-emerald-50 transition-colors flex items-center justify-center gap-2 cursor-pointer mt-4"
            >
              <IoAddOutline className="w-4 h-4" />
              <span>Agregar campo nuevo</span>
            </button>
          </div>
        </div>
      )}

      {/* ========================================================
          SUBTAB 5: MÉTODOS DE PAGO (screenshots 31, 32)
          ======================================================== */}
      {activeSubTab === 'metodos-pago' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start text-xs text-slate-800">
          <div className="lg:col-span-8 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Medios de Pago Habilitados</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Configura las opciones que tus clientes podrán seleccionar al realizar un pedido en tu tienda.
                </p>
              </div>
              <button
                onClick={triggerSaveNotification}
                className="px-5 py-2 text-xs font-bold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded-md transition-colors shadow-2xs cursor-pointer"
              >
                Guardar cambios
              </button>
            </div>

            {/* Mercado Pago Card */}
            <div className="border border-emerald-300 rounded-xl p-5 bg-white space-y-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="font-extrabold text-sm text-slate-900 flex items-center gap-1.5">
                    <IoCardOutline className="w-4 h-4 text-sky-600" />
                    Mercado Pago
                  </span>
                  <label className="flex items-center gap-1.5 cursor-pointer ml-3">
                    <input
                      type="checkbox"
                      checked={paymentMethods.mercadoPago.isActive}
                      onChange={(e) =>
                        setPaymentMethods({
                          ...paymentMethods,
                          mercadoPago: { ...paymentMethods.mercadoPago, isActive: e.target.checked },
                        })
                      }
                      className="rounded text-[#1b4d3e] focus:ring-[#1b4d3e]"
                    />
                    <span className="text-xs font-bold text-emerald-800">Activo en la tienda</span>
                  </label>
                </div>
                <button 
                  onClick={() => setExpandedPaymentMethod(expandedPaymentMethod === 'mp' ? null : 'mp')}
                  className="text-xs text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                >
                  {expandedPaymentMethod === 'mp' ? 'Ocultar' : 'Configurar'}
                </button>
              </div>

              <p className="text-xs text-slate-600">
                Acepta tarjetas de crédito, débito y dinero en cuenta Mercado Pago.
              </p>

              {expandedPaymentMethod === 'mp' && (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block font-bold mb-1">Public Key</label>
                    <input
                      type="text"
                      value={paymentMethods.mercadoPago.publicKey}
                      onChange={(e) =>
                        setPaymentMethods({
                          ...paymentMethods,
                          mercadoPago: { ...paymentMethods.mercadoPago, publicKey: e.target.value },
                        })
                      }
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded-md text-xs font-mono outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Access Token</label>
                    <input
                      type="text"
                      value={paymentMethods.mercadoPago.accessToken}
                      onChange={(e) =>
                        setPaymentMethods({
                          ...paymentMethods,
                          mercadoPago: { ...paymentMethods.mercadoPago, accessToken: e.target.value },
                        })
                      }
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded-md text-xs font-mono outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Efectivo */}
            <div className="border border-emerald-300 rounded-xl p-5 bg-white space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <IoCashOutline className="w-4 h-4 text-emerald-600" />
                    Efectivo
                  </span>
                  <label className="flex items-center gap-2 mt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={paymentMethods.cash.isActive}
                      onChange={(e) =>
                        setPaymentMethods({
                          ...paymentMethods,
                          cash: { ...paymentMethods.cash, isActive: e.target.checked },
                        })
                      }
                      className="rounded text-[#1b4d3e] focus:ring-[#1b4d3e]"
                    />
                    <span className="text-xs text-slate-700">Activar pago en efectivo</span>
                  </label>
                </div>
                <button
                  onClick={() => setExpandedPaymentMethod(expandedPaymentMethod === 'cash' ? null : 'cash')}
                  className="text-xs text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                >
                  {expandedPaymentMethod === 'cash' ? 'Ocultar' : 'Instrucciones'}
                </button>
              </div>

              {expandedPaymentMethod === 'cash' && (
                <div className="pt-2 border-t border-slate-100">
                  <label className="block font-bold mb-1">Instrucciones para el cliente</label>
                  <input
                    type="text"
                    value={paymentMethods.cash.instructions}
                    onChange={(e) =>
                      setPaymentMethods({
                        ...paymentMethods,
                        cash: { ...paymentMethods.cash, instructions: e.target.value },
                      })
                    }
                    placeholder="Ej: Pago contra entrega. Llevar cambio."
                    className="w-full px-3 py-2 bg-[#edf2f7] rounded text-xs outline-none"
                  />
                </div>
              )}
            </div>

            {/* Transferencia Bancaria */}
            <div className="border border-emerald-300 rounded-xl p-5 bg-white space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <IoCardOutline className="w-4 h-4 text-blue-600" />
                    Transferencia Bancaria
                  </span>
                  <label className="flex items-center gap-2 mt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={paymentMethods.transfer.isActive}
                      onChange={(e) =>
                        setPaymentMethods({
                          ...paymentMethods,
                          transfer: { ...paymentMethods.transfer, isActive: e.target.checked },
                        })
                      }
                      className="rounded text-[#1b4d3e] focus:ring-[#1b4d3e]"
                    />
                    <span className="text-xs text-slate-700">Activar transferencia bancaria</span>
                  </label>
                </div>
                <button
                  onClick={() => setExpandedPaymentMethod(expandedPaymentMethod === 'transfer' ? null : 'transfer')}
                  className="text-xs text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                >
                  {expandedPaymentMethod === 'transfer' ? 'Ocultar datos' : 'Ver / Editar datos bancarios'}
                </button>
              </div>

              {expandedPaymentMethod === 'transfer' && (
                <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold mb-1">Banco</label>
                    <input
                      type="text"
                      value={paymentMethods.transfer.bankName}
                      onChange={(e) =>
                        setPaymentMethods({
                          ...paymentMethods,
                          transfer: { ...paymentMethods.transfer, bankName: e.target.value },
                        })
                      }
                      placeholder="Ej: BCP / BBVA"
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded text-xs outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Titular de la cuenta</label>
                    <input
                      type="text"
                      value={paymentMethods.transfer.accountHolder}
                      onChange={(e) =>
                        setPaymentMethods({
                          ...paymentMethods,
                          transfer: { ...paymentMethods.transfer, accountHolder: e.target.value },
                        })
                      }
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded text-xs outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Número de cuenta</label>
                    <input
                      type="text"
                      value={paymentMethods.transfer.accountNumber}
                      onChange={(e) =>
                        setPaymentMethods({
                          ...paymentMethods,
                          transfer: { ...paymentMethods.transfer, accountNumber: e.target.value },
                        })
                      }
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded text-xs font-mono outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">CCI / CBU / Alias</label>
                    <input
                      type="text"
                      value={paymentMethods.transfer.cciOrAlias}
                      onChange={(e) =>
                        setPaymentMethods({
                          ...paymentMethods,
                          transfer: { ...paymentMethods.transfer, cciOrAlias: e.target.value },
                        })
                      }
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded text-xs font-mono outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Yape / Plin */}
            <div className="border border-emerald-300 rounded-xl p-5 bg-white space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <IoQrCodeOutline className="w-4 h-4 text-purple-600" />
                    Billetera Digital (Yape / Plin)
                  </span>
                  <label className="flex items-center gap-2 mt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={paymentMethods.yapePlin.isActive}
                      onChange={(e) =>
                        setPaymentMethods({
                          ...paymentMethods,
                          yapePlin: { ...paymentMethods.yapePlin, isActive: e.target.checked },
                        })
                      }
                      className="rounded text-[#1b4d3e] focus:ring-[#1b4d3e]"
                    />
                    <span className="text-xs text-slate-700">Activar Yape / Plin</span>
                  </label>
                </div>
                <button
                  onClick={() => setExpandedPaymentMethod(expandedPaymentMethod === 'yape' ? null : 'yape')}
                  className="text-xs text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                >
                  {expandedPaymentMethod === 'yape' ? 'Ocultar' : 'Configurar número'}
                </button>
              </div>

              {expandedPaymentMethod === 'yape' && (
                <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold mb-1">Teléfono Yape/Plin</label>
                    <input
                      type="text"
                      value={paymentMethods.yapePlin.phone}
                      onChange={(e) =>
                        setPaymentMethods({
                          ...paymentMethods,
                          yapePlin: { ...paymentMethods.yapePlin, phone: e.target.value },
                        })
                      }
                      placeholder="+51 999 999 999"
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded text-xs outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Nombre del titular</label>
                    <input
                      type="text"
                      value={paymentMethods.yapePlin.holderName}
                      onChange={(e) =>
                        setPaymentMethods({
                          ...paymentMethods,
                          yapePlin: { ...paymentMethods.yapePlin, holderName: e.target.value },
                        })
                      }
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded text-xs outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* A coordinar */}
            <div className="border border-emerald-300 rounded-xl p-5 bg-white flex items-center justify-between">
              <div>
                <span className="font-bold text-sm text-slate-900 block">A coordinar por WhatsApp</span>
                <label className="flex items-center gap-2 mt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={paymentMethods.coordinate.isActive}
                    onChange={(e) =>
                      setPaymentMethods({
                        ...paymentMethods,
                        coordinate: { ...paymentMethods.coordinate, isActive: e.target.checked },
                      })
                    }
                    className="rounded text-[#1b4d3e] focus:ring-[#1b4d3e]"
                  />
                  <span className="text-xs text-slate-700">Permitir coordinar el pago directamente por WhatsApp</span>
                </label>
              </div>
            </div>
          </div>

          {/* Right Column Summary */}
          <div className="lg:col-span-4 bg-emerald-50/50 border border-emerald-200 rounded-xl p-5 space-y-3">
            <h3 className="font-bold text-slate-900 text-sm">Resumen de Métodos</h3>
            <p className="text-xs text-slate-600">
              Estos son los métodos que tu cliente verá disponibles al finalizar su compra en el carrito de tu tienda:
            </p>
            <ul className="space-y-2 pt-2 text-xs">
              <li className="flex items-center justify-between">
                <span>Mercado Pago:</span>
                <span className={`font-bold ${paymentMethods.mercadoPago.isActive ? 'text-emerald-700' : 'text-slate-400'}`}>
                  {paymentMethods.mercadoPago.isActive ? 'Activo ✓' : 'Inactivo'}
                </span>
              </li>
              <li className="flex items-center justify-between">
                <span>Efectivo:</span>
                <span className={`font-bold ${paymentMethods.cash.isActive ? 'text-emerald-700' : 'text-slate-400'}`}>
                  {paymentMethods.cash.isActive ? 'Activo ✓' : 'Inactivo'}
                </span>
              </li>
              <li className="flex items-center justify-between">
                <span>Transferencia:</span>
                <span className={`font-bold ${paymentMethods.transfer.isActive ? 'text-emerald-700' : 'text-slate-400'}`}>
                  {paymentMethods.transfer.isActive ? 'Activo ✓' : 'Inactivo'}
                </span>
              </li>
              <li className="flex items-center justify-between">
                <span>Yape / Plin:</span>
                <span className={`font-bold ${paymentMethods.yapePlin.isActive ? 'text-emerald-700' : 'text-slate-400'}`}>
                  {paymentMethods.yapePlin.isActive ? 'Activo ✓' : 'Inactivo'}
                </span>
              </li>
              <li className="flex items-center justify-between">
                <span>A coordinar:</span>
                <span className={`font-bold ${paymentMethods.coordinate.isActive ? 'text-emerald-700' : 'text-slate-400'}`}>
                  {paymentMethods.coordinate.isActive ? 'Activo ✓' : 'Inactivo'}
                </span>
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* ========================================================
          SUBTAB 6 & 7: CUPONES Y MONTO MÍNIMO (screenshot 33)
          ======================================================== */}
      {(activeSubTab === 'facebook-shops' || activeSubTab === 'cupones') && (
        <div className="space-y-8 text-xs text-slate-800">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Cupones y Monto Mínimo por Pedido</h2>
              <p className="text-xs text-slate-500 mt-1">
                Fomenta ventas con promociones y asegura un ticket promedio para tu comercio.
              </p>
            </div>
            <button
              onClick={triggerSaveNotification}
              className="px-5 py-2 text-xs font-bold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded-md transition-colors shadow-2xs cursor-pointer"
            >
              Guardar configuración
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Monto mínimo de pedido */}
            <div className="lg:col-span-5 border border-emerald-200/80 rounded-xl p-5 bg-white space-y-4 shadow-2xs">
              <h3 className="text-base font-bold text-slate-900">
                Monto mínimo de pedido
              </h3>
              <p className="text-xs text-slate-500">
                Establece el monto que los clientes deben alcanzar en el carrito para poder enviar su pedido por WhatsApp.
              </p>

              <div>
                <label className="block font-bold mb-1">Monto mínimo general (S/)</label>
                <input
                  type="number"
                  value={minOrder.general}
                  onChange={(e) => setMinOrder({ ...minOrder, general: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 bg-white rounded border border-slate-300 text-sm font-bold outline-none"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-3">
                <span className="block font-bold">Monto mínimo por método de entrega (S/)</span>

                <div>
                  <label className="block font-medium mb-1">Retiro en tienda</label>
                  <input
                    type="number"
                    value={minOrder.pickup}
                    onChange={(e) => setMinOrder({ ...minOrder, pickup: Number(e.target.value) || 0 })}
                    placeholder="0"
                    className="w-full px-3 py-2 bg-white rounded border border-slate-300 text-xs outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium mb-1">Envío a domicilio</label>
                  <input
                    type="number"
                    value={minOrder.delivery}
                    onChange={(e) => setMinOrder({ ...minOrder, delivery: Number(e.target.value) || 0 })}
                    placeholder="0"
                    className="w-full px-3 py-2 bg-white rounded border border-slate-300 text-xs outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium mb-1">Costo de envío a domicilio estándar (S/)</label>
                  <input
                    type="number"
                    value={deliveryCost}
                    onChange={(e) => setDeliveryCost(Number(e.target.value) || 0)}
                    placeholder="10"
                    className="w-full px-3 py-2 bg-white rounded border border-slate-300 text-xs outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Cupones de descuento */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                    <IoPricetagOutline className="w-4 h-4 text-emerald-700" />
                    Cupones de Descuento
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Los cupones se aplican directamente en la pantalla de carrito del cliente.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddCouponModal(true)}
                  className="px-4 py-2 bg-[#1b4d3e] text-white font-bold rounded-lg text-xs hover:bg-[#164034] transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <IoAddOutline className="w-4 h-4" />
                  <span>Crear cupón</span>
                </button>
              </div>

              {coupons.length === 0 ? (
                <div className="border border-dashed border-emerald-300 rounded-xl p-8 bg-white text-center space-y-3">
                  <IoPricetagOutline className="w-8 h-8 text-emerald-400 mx-auto" />
                  <p className="text-xs text-slate-600 font-medium">
                    No tienes cupones creados aún.
                  </p>
                  <button
                    onClick={() => setShowAddCouponModal(true)}
                    className="px-4 py-2 text-xs font-bold text-[#1b4d3e] border border-[#1b4d3e] rounded-lg hover:bg-emerald-50"
                  >
                    Crear mi primer cupón
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {coupons.map((coupon) => (
                    <div
                      key={coupon.id}
                      className={`p-4 rounded-xl border transition-all bg-white flex items-center justify-between shadow-2xs ${
                        coupon.isActive ? 'border-emerald-300' : 'border-slate-200 opacity-60'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black text-xs px-2.5 py-0.5 rounded bg-emerald-100 text-emerald-900 tracking-wider">
                            {coupon.code}
                          </span>
                          <span className="text-xs font-bold text-slate-900">
                            {coupon.type === 'percentage' ? `${coupon.value}% OFF` : `S/ ${coupon.value} OFF`}
                          </span>
                          {coupon.minPurchase ? (
                            <span className="text-[10px] text-slate-500">
                              (Mín. S/ {coupon.minPurchase})
                            </span>
                          ) : null}
                        </div>
                        {coupon.description && (
                          <p className="text-[11px] text-slate-500">{coupon.description}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => handleToggleCoupon(coupon.id)}
                          className={`text-xs px-2.5 py-1 rounded-full font-bold cursor-pointer ${
                            coupon.isActive 
                              ? 'bg-emerald-100 text-emerald-800' 
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {coupon.isActive ? 'Activo' : 'Pausado'}
                        </button>
                        <button
                          onClick={() => handleDeleteCoupon(coupon.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer transition-colors"
                          title="Eliminar cupón"
                        >
                          <IoTrashOutline className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Modal Agregar Cupón */}
          {showAddCouponModal && (
            <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
              <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <IoPricetagOutline className="w-4 h-4 text-emerald-700" />
                    Nuevo Cupón de Descuento
                  </h3>
                  <button
                    onClick={() => setShowAddCouponModal(false)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <IoCloseOutline className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block font-bold mb-1">Código del cupón (sin espacios)</label>
                    <input
                      type="text"
                      value={newCouponCode}
                      onChange={(e) => setNewCouponCode(e.target.value.toUpperCase())}
                      placeholder="EJ: VERANO20, PROMO10"
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded font-mono font-bold text-sm outline-none uppercase"
                    />
                  </div>

                  <div>
                    <label className="block font-bold mb-1">Descripción</label>
                    <input
                      type="text"
                      value={newCouponDesc}
                      onChange={(e) => setNewCouponDesc(e.target.value)}
                      placeholder="Descuento especial de inauguración"
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded text-xs outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold mb-1">Tipo de descuento</label>
                      <select
                        value={newCouponType}
                        onChange={(e) => setNewCouponType(e.target.value as 'percentage' | 'fixed')}
                        className="w-full px-3 py-2 bg-[#edf2f7] rounded text-xs outline-none cursor-pointer"
                      >
                        <option value="percentage">Porcentaje (%)</option>
                        <option value="fixed">Monto Fijo (S/)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold mb-1">
                        Valor {newCouponType === 'percentage' ? '(%)' : '(S/)'}
                      </label>
                      <input
                        type="number"
                        value={newCouponValue}
                        onChange={(e) => setNewCouponValue(Number(e.target.value))}
                        className="w-full px-3 py-2 bg-[#edf2f7] rounded text-xs font-bold outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold mb-1">Monto mínimo de compra para aplicar (S/)</label>
                    <input
                      type="number"
                      value={newCouponMin}
                      onChange={(e) => setNewCouponMin(Number(e.target.value))}
                      placeholder="0 para cualquier monto"
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded text-xs outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddCouponModal(false)}
                    className="flex-1 py-2.5 border border-slate-300 text-slate-700 font-bold rounded-lg text-xs hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleAddCoupon}
                    disabled={!newCouponCode.trim()}
                    className="flex-1 py-2.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-lg text-xs transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Guardar Cupón
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
