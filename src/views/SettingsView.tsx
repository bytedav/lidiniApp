import React, { useState } from 'react';
import { 
  ConfiguracionSubTab, 
  StoreSettings, 
  OrderField, 
  Coupon, 
  PaymentMethodsConfig, 
  MinimumOrderConfig,
  BusinessDaySchedule 
} from '../types';
import { colorPalette, initialOrderFields, initialCoupons, initialPaymentMethods, initialMinOrder, initialBusinessHours } from '../mockData';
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
  IoSparklesOutline,
  IoCopyOutline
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
  const [businessHours, setBusinessHours] = useState<BusinessDaySchedule[]>(
    settings.businessHours || initialBusinessHours
  );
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
  const [mobileBannerUrl, setMobileBannerUrl] = useState(settings.mobileBannerUrl || '');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl || '');
  const [deliveryCost, setDeliveryCost] = useState(settings.deliveryCost ?? 8.9);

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
  const [expandedCouponId, setExpandedCouponId] = useState<string | null>(
    settings.coupons && settings.coupons.length > 0 ? settings.coupons[0].id : null
  );
  const [facebookShops, setFacebookShops] = useState(
    settings.facebookShops || {
      pixelId: '1849203948123',
      catalogUrl: `https://pency.app/api/catalog/${settings.username}.xml`,
      isSyncEnabled: true,
    }
  );
  const [copiedCatalogUrl, setCopiedCatalogUrl] = useState(false);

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
      businessHours,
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
      mobileBannerUrl,
      logoUrl,
      deliveryCost: Number(deliveryCost),
      email,
      orderFields,
      paymentMethods,
      coupons,
      minOrder,
      facebookShops,
    });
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
            { id: 'cupones', label: 'Cupones y monto mínimo' },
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

                {hasBusinessHours && (
                  <div className="mt-4 p-4 bg-white rounded-xl border border-slate-200 space-y-4">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                      <span className="font-bold text-xs text-slate-800">Días y rangos horarios</span>
                      <button
                        type="button"
                        onClick={() => {
                          const firstDaySlots = businessHours[0]?.slots || [{ open: '09:00', close: '21:00' }];
                          setBusinessHours(businessHours.map(d => ({ ...d, slots: [...firstDaySlots] })));
                        }}
                        className="text-[11px] font-bold text-[#1b4d3e] hover:underline cursor-pointer"
                      >
                        Copiar horario de Lunes a todos los días
                      </button>
                    </div>

                    <div className="space-y-3">
                      {businessHours.map((bh, dayIdx) => (
                        <div key={bh.day} className="p-3 bg-slate-50/70 rounded-lg border border-slate-200/60 space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <label className="relative inline-flex items-center cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={bh.isOpen}
                                  onChange={(e) => {
                                    const updated = [...businessHours];
                                    updated[dayIdx].isOpen = e.target.checked;
                                    setBusinessHours(updated);
                                  }}
                                  className="sr-only peer"
                                />
                                <div className="w-8 h-4 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
                              </label>
                              <span className={`font-bold text-xs ${bh.isOpen ? 'text-slate-900' : 'text-slate-400'}`}>
                                {bh.day}
                              </span>
                            </div>
                            <span className={`text-[11px] font-medium ${bh.isOpen ? 'text-emerald-700 font-bold' : 'text-slate-400'}`}>
                              {bh.isOpen ? 'Abierto' : 'Cerrado'}
                            </span>
                          </div>

                          {bh.isOpen && (
                            <div className="pl-11 space-y-2 pt-1">
                              {bh.slots.map((slot, sIdx) => (
                                <div key={sIdx} className="flex items-center gap-2">
                                  <input
                                    type="time"
                                    value={slot.open}
                                    onChange={(e) => {
                                      const updated = [...businessHours];
                                      updated[dayIdx].slots[sIdx].open = e.target.value;
                                      setBusinessHours(updated);
                                    }}
                                    className="px-2 py-1 bg-white border border-slate-300 rounded text-xs outline-none"
                                  />
                                  <span className="text-slate-400 text-xs font-bold">a</span>
                                  <input
                                    type="time"
                                    value={slot.close}
                                    onChange={(e) => {
                                      const updated = [...businessHours];
                                      updated[dayIdx].slots[sIdx].close = e.target.value;
                                      setBusinessHours(updated);
                                    }}
                                    className="px-2 py-1 bg-white border border-slate-300 rounded text-xs outline-none"
                                  />
                                  {bh.slots.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const updated = [...businessHours];
                                        updated[dayIdx].slots.splice(sIdx, 1);
                                        setBusinessHours(updated);
                                      }}
                                      className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                                      title="Eliminar rango"
                                    >
                                      <IoTrashOutline className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              ))}
                              <button
                                type="button"
                                onClick={() => {
                                  const updated = [...businessHours];
                                  updated[dayIdx].slots.push({ open: '15:00', close: '20:00' });
                                  setBusinessHours(updated);
                                }}
                                className="text-[11px] font-semibold text-[#1b4d3e] hover:underline flex items-center gap-1 cursor-pointer pt-1"
                              >
                                <IoAddOutline className="w-3.5 h-3.5" />
                                <span>Agregar rango horario (turno partido)</span>
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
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
                <button
                  type="button"
                  onClick={() => setPreviewDevice('desktop')}
                  className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer transition-colors ${
                    previewDevice === 'desktop' ? 'bg-[#1b4d3e] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Escritorio
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDevice('mobile')}
                  className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer transition-colors ${
                    previewDevice === 'mobile' ? 'bg-[#1b4d3e] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Movil
                </button>
              </div>
            </div>

            <div className="space-y-4 mb-8">
              <div className="relative">
                {previewDevice === 'desktop' ? (
                  bannerUrl ? (
                    <div className="w-full h-36 rounded-xl overflow-hidden relative border border-slate-200">
                      <img src={bannerUrl} alt="Portada Escritorio" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setBannerUrl('')}
                        className="absolute top-2 right-2 px-2 py-1 bg-black/60 text-white rounded text-[10px] hover:bg-black cursor-pointer"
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
                      <span className="text-xs font-semibold">Subir imagen</span>
                      <span className="text-[10px] text-slate-500">1120 x 224 (Haz clic para cargar portada sugerida)</span>
                    </div>
                  )
                ) : (
                  mobileBannerUrl ? (
                    <div className="w-full h-40 max-w-sm mx-auto rounded-xl overflow-hidden relative border border-slate-200">
                      <img src={mobileBannerUrl} alt="Portada Móvil" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setMobileBannerUrl('')}
                        className="absolute top-2 right-2 px-2 py-1 bg-black/60 text-white rounded text-[10px] hover:bg-black cursor-pointer"
                      >
                        Quitar portada móvil
                      </button>
                    </div>
                  ) : (
                    <div 
                      onClick={() => setMobileBannerUrl('https://images.unsplash.com/photo-1511556532299-8f662fc26c06?w=800&q=80')}
                      className="w-full h-40 max-w-sm mx-auto bg-[#edf2f7] border-2 border-dashed border-slate-300 rounded-lg flex flex-col items-center justify-center text-slate-600 cursor-pointer hover:bg-slate-200 transition-colors text-center p-3"
                    >
                      <IoAddOutline className="w-5 h-5 mb-1 text-slate-700" />
                      <span className="text-xs font-semibold">Subir imagen móvil</span>
                      <span className="text-[10px] text-slate-500">600 x 400 (Haz clic para cargar portada sugerida)</span>
                    </div>
                  )
                )}

                <div className="absolute -bottom-6 left-6">
                  {logoUrl ? (
                    <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-white shadow-lg relative bg-white">
                      <img src={logoUrl} alt="Logo" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setLogoUrl('')}
                        className="absolute inset-0 bg-black/50 text-white text-[8px] font-bold flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity cursor-pointer"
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
                      <span className="text-[8px] font-bold text-center leading-tight">Subir logo<br/>600 x 600</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-6">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">URL Portada Escritorio</label>
                  <input
                    type="text"
                    value={bannerUrl}
                    onChange={(e) => setBannerUrl(e.target.value)}
                    placeholder="https://ejemplo.com/portada.jpg"
                    className="w-full px-3 py-1.5 bg-[#edf2f7] rounded text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">URL Portada Móvil</label>
                  <input
                    type="text"
                    value={mobileBannerUrl}
                    onChange={(e) => setMobileBannerUrl(e.target.value)}
                    placeholder="https://ejemplo.com/portada-movil.jpg"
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
          SUBTAB 5: MÉTODOS DE PAGO (screenshots 31, 32, image_5f77a2a5)
          ======================================================== */}
      {activeSubTab === 'metodos-pago' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start text-xs text-slate-800">
          <div className="lg:col-span-8 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Medios de Pago</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Configura las formas de pago habilitadas en tu tienda.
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
                  {expandedPaymentMethod === 'mp' ? 'Ocultar' : 'Editar'}
                </button>
              </div>

              <div className="text-xs text-slate-600 space-y-1">
                <p>Asocia Mercado Pago a tu cuenta y recibe pagos mediante:</p>
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <span className="bg-slate-100 px-2 py-0.5 rounded">💳 Tarjetas de Crédito / Débito</span>
                  <span className="bg-slate-100 px-2 py-0.5 rounded">📲 Dinero en cuenta</span>
                </div>
                <p className="text-[11px] text-emerald-700 font-medium pt-1">
                  La comisión final a pagar es la establecida por el plazo de acreditación elegido en Mercado Pago. Lidini NO aplica comisiones adicionales.
                </p>
              </div>

              {expandedPaymentMethod === 'mp' && (
                <div className="space-y-3 pt-3 border-t border-slate-100">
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
                      placeholder="APP_USR-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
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
                      placeholder="APP_USR-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded-md text-xs font-mono outline-none"
                    />
                  </div>

                  {/* Price Adjustment */}
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <label className="block font-bold text-slate-800">Ajuste de precio (Recargo o Descuento)</label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <span className="text-[11px] text-slate-500 mb-1 block">Tipo de ajuste</span>
                        <select
                          value={paymentMethods.mercadoPago.adjustment?.type || 'none'}
                          onChange={(e) =>
                            setPaymentMethods({
                              ...paymentMethods,
                              mercadoPago: {
                                ...paymentMethods.mercadoPago,
                                adjustment: {
                                  type: e.target.value as any,
                                  value: paymentMethods.mercadoPago.adjustment?.value || 0,
                                  clientNote: paymentMethods.mercadoPago.adjustment?.clientNote || '',
                                },
                              },
                            })
                          }
                          className="w-full px-3 py-1.5 bg-[#edf2f7] rounded text-xs outline-none cursor-pointer"
                        >
                          <option value="none">Sin ajuste</option>
                          <option value="surcharge_pct">Recargo porcentual (%)</option>
                          <option value="surcharge_fixed">Recargo fijo (S/)</option>
                          <option value="discount_pct">Descuento porcentual (%)</option>
                          <option value="discount_fixed">Descuento fijo (S/)</option>
                        </select>
                      </div>
                      {paymentMethods.mercadoPago.adjustment?.type && paymentMethods.mercadoPago.adjustment?.type !== 'none' && (
                        <div>
                          <span className="text-[11px] text-slate-500 mb-1 block">Valor</span>
                          <input
                            type="number"
                            value={paymentMethods.mercadoPago.adjustment?.value || 0}
                            onChange={(e) =>
                              setPaymentMethods({
                                ...paymentMethods,
                                mercadoPago: {
                                  ...paymentMethods.mercadoPago,
                                  adjustment: {
                                    ...paymentMethods.mercadoPago.adjustment,
                                    type: paymentMethods.mercadoPago.adjustment?.type || 'none',
                                    value: Number(e.target.value) || 0,
                                  },
                                },
                              })
                            }
                            className="w-full px-3 py-1.5 bg-[#edf2f7] rounded text-xs outline-none"
                          />
                        </div>
                      )}
                    </div>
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
                  {expandedPaymentMethod === 'cash' ? 'Ocultar' : 'Configurar'}
                </button>
              </div>

              {expandedPaymentMethod === 'cash' && (
                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <div>
                    <label className="block font-bold mb-1">Instrucciones para el cliente</label>
                    <input
                      type="text"
                      value={paymentMethods.cash.instructions || ''}
                      onChange={(e) =>
                        setPaymentMethods({
                          ...paymentMethods,
                          cash: { ...paymentMethods.cash, instructions: e.target.value },
                        })
                      }
                      placeholder="Ej: Pago contra entrega. Por favor indicar con cuánto abona para cambio."
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded text-xs outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <span className="text-[11px] text-slate-500 mb-1 block">Ajuste de precio</span>
                      <select
                        value={paymentMethods.cash.adjustment?.type || 'none'}
                        onChange={(e) =>
                          setPaymentMethods({
                            ...paymentMethods,
                            cash: {
                              ...paymentMethods.cash,
                              adjustment: {
                                type: e.target.value as any,
                                value: paymentMethods.cash.adjustment?.value || 0,
                                clientNote: paymentMethods.cash.adjustment?.clientNote || '',
                              },
                            },
                          })
                        }
                        className="w-full px-3 py-1.5 bg-[#edf2f7] rounded text-xs outline-none cursor-pointer"
                      >
                        <option value="none">Sin ajuste</option>
                        <option value="discount_pct">Descuento porcentual (%)</option>
                        <option value="discount_fixed">Descuento fijo (S/)</option>
                        <option value="surcharge_pct">Recargo porcentual (%)</option>
                      </select>
                    </div>
                    {paymentMethods.cash.adjustment?.type && paymentMethods.cash.adjustment?.type !== 'none' && (
                      <div>
                        <span className="text-[11px] text-slate-500 mb-1 block">Valor de descuento / recargo</span>
                        <input
                          type="number"
                          value={paymentMethods.cash.adjustment?.value || 0}
                          onChange={(e) =>
                            setPaymentMethods({
                              ...paymentMethods,
                              cash: {
                                ...paymentMethods.cash,
                                adjustment: {
                                  ...paymentMethods.cash.adjustment,
                                  type: paymentMethods.cash.adjustment?.type || 'none',
                                  value: Number(e.target.value) || 0,
                                },
                              },
                            })
                          }
                          className="w-full px-3 py-1.5 bg-[#edf2f7] rounded text-xs outline-none"
                        />
                      </div>
                    )}
                  </div>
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
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold mb-1">Banco</label>
                      <input
                        type="text"
                        value={paymentMethods.transfer.bankName || ''}
                        onChange={(e) =>
                          setPaymentMethods({
                            ...paymentMethods,
                            transfer: { ...paymentMethods.transfer, bankName: e.target.value },
                          })
                        }
                        placeholder="Ej: BCP / Interbank / BBVA"
                        className="w-full px-3 py-2 bg-[#edf2f7] rounded text-xs outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Titular de la cuenta</label>
                      <input
                        type="text"
                        value={paymentMethods.transfer.accountHolder || ''}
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
                        value={paymentMethods.transfer.accountNumber || ''}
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
                        value={paymentMethods.transfer.cciOrAlias || ''}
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

                  {/* Price Adjustment */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <span className="text-[11px] text-slate-500 mb-1 block">Ajuste de precio</span>
                      <select
                        value={paymentMethods.transfer.adjustment?.type || 'discount_pct'}
                        onChange={(e) =>
                          setPaymentMethods({
                            ...paymentMethods,
                            transfer: {
                              ...paymentMethods.transfer,
                              adjustment: {
                                type: e.target.value as any,
                                value: paymentMethods.transfer.adjustment?.value ?? 5,
                                clientNote: paymentMethods.transfer.adjustment?.clientNote || '5% de descuento por transferencia',
                              },
                            },
                          })
                        }
                        className="w-full px-3 py-1.5 bg-[#edf2f7] rounded text-xs outline-none cursor-pointer"
                      >
                        <option value="none">Sin ajuste</option>
                        <option value="discount_pct">Descuento porcentual (%)</option>
                        <option value="discount_fixed">Descuento fijo (S/)</option>
                        <option value="surcharge_pct">Recargo porcentual (%)</option>
                      </select>
                    </div>
                    {paymentMethods.transfer.adjustment?.type && paymentMethods.transfer.adjustment?.type !== 'none' && (
                      <div>
                        <span className="text-[11px] text-slate-500 mb-1 block">Valor</span>
                        <input
                          type="number"
                          value={paymentMethods.transfer.adjustment?.value ?? 5}
                          onChange={(e) =>
                            setPaymentMethods({
                              ...paymentMethods,
                              transfer: {
                                ...paymentMethods.transfer,
                                adjustment: {
                                  ...paymentMethods.transfer.adjustment,
                                  type: paymentMethods.transfer.adjustment?.type || 'discount_pct',
                                  value: Number(e.target.value) || 0,
                                },
                              },
                            })
                          }
                          className="w-full px-3 py-1.5 bg-[#edf2f7] rounded text-xs outline-none"
                        />
                      </div>
                    )}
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
                      checked={Boolean(paymentMethods.yapePlin?.isActive)}
                      onChange={(e) =>
                        setPaymentMethods({
                          ...paymentMethods,
                          yapePlin: {
                            ...paymentMethods.yapePlin,
                            isActive: e.target.checked,
                            phone: paymentMethods.yapePlin?.phone || '',
                            holderName: paymentMethods.yapePlin?.holderName || '',
                          },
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
                  {expandedPaymentMethod === 'yape' ? 'Ocultar' : 'Configurar'}
                </button>
              </div>

              {expandedPaymentMethod === 'yape' && (
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold mb-1">Teléfono Yape/Plin</label>
                      <input
                        type="text"
                        value={paymentMethods.yapePlin?.phone || ''}
                        onChange={(e) =>
                          setPaymentMethods({
                            ...paymentMethods,
                            yapePlin: {
                              ...paymentMethods.yapePlin,
                              isActive: paymentMethods.yapePlin?.isActive ?? false,
                              phone: e.target.value,
                            },
                          })
                        }
                        placeholder="+51 963 793 190"
                        className="w-full px-3 py-2 bg-[#edf2f7] rounded text-xs outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Nombre del titular</label>
                      <input
                        type="text"
                        value={paymentMethods.yapePlin?.holderName || ''}
                        onChange={(e) =>
                          setPaymentMethods({
                            ...paymentMethods,
                            yapePlin: {
                              ...paymentMethods.yapePlin,
                              isActive: paymentMethods.yapePlin?.isActive ?? false,
                              holderName: e.target.value,
                            },
                          })
                        }
                        placeholder="Vintragos Licorería S.A.C."
                        className="w-full px-3 py-2 bg-[#edf2f7] rounded text-xs outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <span className="text-[11px] text-slate-500 mb-1 block">Ajuste de precio</span>
                      <select
                        value={paymentMethods.yapePlin?.adjustment?.type || 'discount_pct'}
                        onChange={(e) =>
                          setPaymentMethods({
                            ...paymentMethods,
                            yapePlin: {
                              ...paymentMethods.yapePlin,
                              isActive: paymentMethods.yapePlin?.isActive ?? false,
                              adjustment: {
                                type: e.target.value as any,
                                value: paymentMethods.yapePlin?.adjustment?.value ?? 5,
                                clientNote: paymentMethods.yapePlin?.adjustment?.clientNote || '5% de descuento pagando por Yape',
                              },
                            },
                          })
                        }
                        className="w-full px-3 py-1.5 bg-[#edf2f7] rounded text-xs outline-none cursor-pointer"
                      >
                        <option value="none">Sin ajuste</option>
                        <option value="discount_pct">Descuento porcentual (%)</option>
                        <option value="discount_fixed">Descuento fijo (S/)</option>
                        <option value="surcharge_pct">Recargo porcentual (%)</option>
                      </select>
                    </div>
                    {paymentMethods.yapePlin?.adjustment?.type && paymentMethods.yapePlin?.adjustment?.type !== 'none' && (
                      <div>
                        <span className="text-[11px] text-slate-500 mb-1 block">Valor</span>
                        <input
                          type="number"
                          value={paymentMethods.yapePlin?.adjustment?.value ?? 5}
                          onChange={(e) =>
                            setPaymentMethods({
                              ...paymentMethods,
                              yapePlin: {
                                ...paymentMethods.yapePlin,
                                isActive: paymentMethods.yapePlin?.isActive ?? false,
                                adjustment: {
                                  ...paymentMethods.yapePlin?.adjustment,
                                  type: paymentMethods.yapePlin?.adjustment?.type || 'discount_pct',
                                  value: Number(e.target.value) || 0,
                                },
                              },
                            })
                          }
                          className="w-full px-3 py-1.5 bg-[#edf2f7] rounded text-xs outline-none"
                        />
                      </div>
                    )}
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

          {/* Right Column: Configuración de campo matching image_5f77a2a5 */}
          <div className="lg:col-span-4 space-y-4">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Configuración de campo</h3>
              <p className="text-xs text-slate-500 mt-1">
                Edita los recargos o descuentos de los distintos medios de pago disponibles.
              </p>
            </div>

            <div className="border border-emerald-500 rounded-xl p-4 bg-white shadow-2xs flex items-center justify-between">
              <div className="flex items-center gap-3">
                <IoReorderTwoOutline className="w-5 h-5 text-slate-400" />
                <span className="font-bold text-sm text-slate-900">Medios de Pago</span>
              </div>
              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                Activo
              </span>
            </div>

            <button
              onClick={triggerSaveNotification}
              className="w-full py-2.5 text-xs font-bold text-white bg-[#8ea89d] hover:bg-[#1b4d3e] rounded-md transition-colors shadow-2xs cursor-pointer"
            >
              Guardar cambios
            </button>

            {/* Quick summary of active discounts */}
            <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-xl p-4 text-xs space-y-2">
              <span className="font-bold text-slate-800 block">Resumen en Checkout</span>
              <p className="text-slate-600 text-[11px]">
                Los descuentos y recargos configurados se calcularán y mostrarán automáticamente en el resumen de pedido del cliente.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          SUBTAB: FACEBOOK SHOPS & INSTAGRAM SHOPPING (image_02aae42c)
          ======================================================== */}
      {activeSubTab === 'facebook-shops' && (
        <div className="max-w-3xl space-y-6 text-xs text-slate-800">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Facebook Shops & Instagram Shopping</h2>
              <p className="text-xs text-slate-500 mt-1">
                Sincroniza tus productos con el catálogo de Meta Commerce Manager para etiquetar en publicaciones e historias.
              </p>
            </div>
            <button
              onClick={triggerSaveNotification}
              className="px-5 py-2 text-xs font-bold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded-md transition-colors shadow-2xs cursor-pointer"
            >
              Guardar
            </button>
          </div>

          {/* Catalog URL Box */}
          <div className="bg-white border border-emerald-300 rounded-xl p-5 space-y-3 shadow-2xs">
            <span className="font-bold text-sm text-slate-900 block">URL del Feed XML de tu Catálogo</span>
            <p className="text-xs text-slate-600">
              Copia esta URL y agrégala en Meta Commerce Manager como origen de datos de actualización programada (actualización diaria).
            </p>
            <div className="flex items-center gap-2 bg-[#edf2f7] p-2 rounded-lg border border-slate-200">
              <input
                type="text"
                readOnly
                value={facebookShops.catalogUrl || `https://pency.app/api/catalog/${username || 'demon1'}.xml`}
                className="w-full bg-transparent font-mono text-xs text-slate-800 outline-none select-all"
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(facebookShops.catalogUrl || `https://pency.app/api/catalog/${username || 'demon1'}.xml`);
                  setCopiedCatalogUrl(true);
                  setTimeout(() => setCopiedCatalogUrl(false), 2000);
                }}
                className="px-3 py-1.5 bg-[#1b4d3e] text-white rounded text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer hover:bg-[#164034]"
              >
                {copiedCatalogUrl ? <IoCheckmarkOutline className="w-4 h-4" /> : <IoCopyOutline className="w-4 h-4" />}
                <span>{copiedCatalogUrl ? 'Copiado' : 'Copiar'}</span>
              </button>
            </div>
          </div>

          {/* Meta Pixel ID */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <span className="font-bold text-sm text-slate-900 block">Meta Pixel ID (Facebook & Instagram)</span>
            <p className="text-xs text-slate-600">
              Rastrea visitas y carritos agregados para crear campañas de retargeting en Meta Ads.
            </p>
            <input
              type="text"
              value={facebookShops.pixelId || ''}
              onChange={(e) => setFacebookShops({ ...facebookShops, pixelId: e.target.value })}
              placeholder="Ej: 1849203948123"
              className="w-full px-3 py-2 bg-[#edf2f7] rounded-md text-xs font-mono outline-none"
            />
          </div>

          {/* Sync switch */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between">
            <div>
              <span className="font-bold text-sm text-slate-900 block">Sincronización automática de inventario</span>
              <p className="text-xs text-slate-500 mt-0.5">
                Mantiene tus precios y disponibilidad actualizados automáticamente en Meta.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={facebookShops.isSyncEnabled}
                onChange={(e) => setFacebookShops({ ...facebookShops, isSyncEnabled: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
            </label>
          </div>
        </div>
      )}

      {/* ========================================================
          SUBTAB 6: CUPONES Y MONTO MÍNIMO (image_06518e55 & reference)
          ======================================================== */}
      {activeSubTab === 'cupones' && (
        <div className="space-y-8 text-xs text-slate-800">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Cupones y monto mínimo por pedido</h2>
              <p className="text-xs text-slate-500 mt-1">
                Fomenta ventas con promociones y asegura un ticket promedio para tu comercio.
              </p>
            </div>
            <button
              onClick={triggerSaveNotification}
              className="px-5 py-2 text-xs font-bold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded-md transition-colors shadow-2xs cursor-pointer"
            >
              Guardar cambios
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
                    placeholder="8.9"
                    className="w-full px-3 py-2 bg-white rounded border border-slate-300 text-xs outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Cupones de descuento matching image_06518e55 */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xl font-bold text-slate-900">
                    Cupones de descuento
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Crea y gestiona cupones de descuento para tus clientes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const newId = `c-${Date.now()}`;
                    const newC: Coupon = {
                      id: newId,
                      code: `PROMO${Math.floor(10 + Math.random() * 90)}`,
                      title: 'Descuento especial',
                      description: 'Descuento especial para clientes',
                      type: 'percentage',
                      value: 10,
                      minPurchase: 0,
                      isActive: true,
                    };
                    const updated = [newC, ...coupons];
                    setCoupons(updated);
                    setExpandedCouponId(newId);
                    onUpdateSettings({ coupons: updated });
                  }}
                  className="px-4 py-2 bg-[#1b4d3e] text-white font-bold rounded-md text-xs hover:bg-[#164034] transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <span>Agregar cupón</span>
                </button>
              </div>

              {coupons.length === 0 ? (
                <div className="border border-dashed border-emerald-300 rounded-xl p-8 bg-white text-center space-y-3">
                  <IoPricetagOutline className="w-8 h-8 text-emerald-400 mx-auto" />
                  <p className="text-xs text-slate-600 font-medium">
                    No tienes cupones creados aún.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {coupons.map((coupon, idx) => {
                    const isExpanded = expandedCouponId === coupon.id;
                    return (
                      <div
                        key={coupon.id}
                        className="border border-[#16a34a] rounded-lg bg-white overflow-hidden shadow-2xs transition-all"
                      >
                        {/* Accordion header with Coupon Code matching image_06518e55 */}
                        <div
                          onClick={() => setExpandedCouponId(isExpanded ? null : coupon.id)}
                          className="p-4 flex items-center justify-between cursor-pointer hover:bg-slate-50/50"
                        >
                          <span className="font-bold text-sm text-slate-900 tracking-wider">
                            {coupon.code || 'NUEVO CUPÓN'}
                          </span>
                          <button
                            type="button"
                            className="text-slate-600 p-1"
                          >
                            <IoChevronDownOutline
                              className={`w-4 h-4 transition-transform duration-200 ${
                                isExpanded ? 'rotate-180' : ''
                              }`}
                            />
                          </button>
                        </div>

                        {/* Accordion Expanded Content */}
                        {isExpanded && (
                          <div className="p-4 pt-0 border-t border-slate-100 space-y-4 animate-fade-in text-xs">
                            {/* Row: Activo toggle + Red Trash can */}
                            <div className="flex items-center justify-between pt-3">
                              <div className="flex items-center gap-3">
                                <span className="font-bold text-slate-800">Activo</span>
                                <label className="relative inline-flex items-center cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={coupon.isActive}
                                    onChange={(e) => {
                                      const updated = [...coupons];
                                      updated[idx].isActive = e.target.checked;
                                      setCoupons(updated);
                                      onUpdateSettings({ coupons: updated });
                                    }}
                                    className="sr-only peer"
                                  />
                                  <div className="w-10 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#2563eb]"></div>
                                </label>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleDeleteCoupon(coupon.id)}
                                className="w-8 h-8 rounded-md bg-[#dc2626] text-white flex items-center justify-center hover:bg-rose-700 transition-colors cursor-pointer shadow-2xs"
                                title="Eliminar cupón"
                              >
                                <IoTrashOutline className="w-4 h-4" />
                              </button>
                            </div>

                            {/* Título del cupón */}
                            <div>
                              <label className="block font-bold text-slate-800 mb-1">
                                Título del cupón <span className="text-rose-500">*</span>
                              </label>
                              <input
                                type="text"
                                value={coupon.title || ''}
                                onChange={(e) => {
                                  const updated = [...coupons];
                                  updated[idx].title = e.target.value;
                                  setCoupons(updated);
                                }}
                                placeholder="Descuento de bienvenida"
                                className="w-full px-3 py-2 bg-white rounded-md border border-slate-300 text-xs outline-none focus:border-emerald-600"
                              />
                            </div>

                            {/* Código */}
                            <div>
                              <label className="block font-bold text-slate-800 mb-1">
                                Código <span className="text-rose-500">*</span>
                              </label>
                              <input
                                type="text"
                                value={coupon.code}
                                onChange={(e) => {
                                  const updated = [...coupons];
                                  updated[idx].code = e.target.value.toUpperCase();
                                  setCoupons(updated);
                                }}
                                placeholder="BIENVENIDA10"
                                className="w-full px-3 py-2 bg-white rounded-md border border-slate-300 font-mono font-bold text-xs uppercase outline-none focus:border-emerald-600"
                              />
                            </div>

                            {/* Descripción */}
                            <div>
                              <label className="block font-bold text-slate-800 mb-1">Descripción</label>
                              <textarea
                                value={coupon.description || ''}
                                onChange={(e) => {
                                  const updated = [...coupons];
                                  updated[idx].description = e.target.value;
                                  setCoupons(updated);
                                }}
                                rows={2}
                                placeholder="Descuento especial para nuevos clientes"
                                className="w-full px-3 py-2 bg-white rounded-md border border-slate-300 text-xs outline-none focus:border-emerald-600 resize-y"
                              />
                            </div>

                            {/* Tipo de descuento & Valor */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <div>
                                <label className="block font-bold text-slate-800 mb-1">
                                  Tipo de descuento <span className="text-rose-500">*</span>
                                </label>
                                <select
                                  value={coupon.type}
                                  onChange={(e) => {
                                    const updated = [...coupons];
                                    updated[idx].type = e.target.value as 'percentage' | 'fixed';
                                    setCoupons(updated);
                                  }}
                                  className="w-full px-3 py-2 bg-white rounded-md border border-slate-300 text-xs outline-none cursor-pointer focus:border-emerald-600"
                                >
                                  <option value="percentage">Porcentaje (%)</option>
                                  <option value="fixed">Monto fijo (S/)</option>
                                </select>
                              </div>

                              <div>
                                <label className="block font-bold text-slate-800 mb-1">
                                  Valor <span className="text-rose-500">*</span>
                                </label>
                                <input
                                  type="number"
                                  value={coupon.value}
                                  onChange={(e) => {
                                    const updated = [...coupons];
                                    updated[idx].value = Number(e.target.value) || 0;
                                    setCoupons(updated);
                                  }}
                                  placeholder="0"
                                  className="w-full px-3 py-2 bg-white rounded-md border border-slate-300 text-xs outline-none focus:border-emerald-600"
                                />
                              </div>
                            </div>

                            {/* Fecha de vencimiento & Monto mínimo */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <div>
                                <label className="block font-bold text-slate-800 mb-1">
                                  Fecha de vencimiento
                                </label>
                                <input
                                  type="date"
                                  value={coupon.expirationDate || ''}
                                  onChange={(e) => {
                                    const updated = [...coupons];
                                    updated[idx].expirationDate = e.target.value;
                                    setCoupons(updated);
                                  }}
                                  className="w-full px-3 py-2 bg-white rounded-md border border-slate-300 text-xs outline-none focus:border-emerald-600"
                                />
                              </div>

                              <div>
                                <label className="block font-bold text-slate-800 mb-1">
                                  Monto mínimo de compra
                                </label>
                                <input
                                  type="number"
                                  value={coupon.minPurchase || 0}
                                  onChange={(e) => {
                                    const updated = [...coupons];
                                    updated[idx].minPurchase = Number(e.target.value) || 0;
                                    setCoupons(updated);
                                  }}
                                  placeholder="0"
                                  className="w-full px-3 py-2 bg-white rounded-md border border-slate-300 text-xs outline-none focus:border-emerald-600"
                                />
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
