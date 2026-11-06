import React, { useState } from 'react';
import { ConfiguracionSubTab, StoreSettings, OrderField } from '../types';
import { colorPalette, initialOrderFields } from '../mockData';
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
  IoGridOutline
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

  // Account
  const [email, setEmail] = useState(settings.email);

  // Additional fields
  const [orderFields, setOrderFields] = useState<OrderField[]>(initialOrderFields);

  // Payment methods
  const [mpPublicKey, setMpPublicKey] = useState('APP_USR-xxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx');
  const [mpAccessToken, setMpAccessToken] = useState('APP_USR-xxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx');
  const [cashActive, setCashActive] = useState(false);
  const [transferActive, setTransferActive] = useState(false);
  const [coordinateActive, setCoordinateActive] = useState(false);

  // Minimum order
  const [minOrderGeneral, setMinOrderGeneral] = useState('0');
  const [minOrderPickup, setMinOrderPickup] = useState('');
  const [minOrderDelivery, setMinOrderDelivery] = useState('');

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
      email,
    });
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2000);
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

            <div className="relative mb-12">
              <div className="w-full h-36 bg-[#edf2f7] border-2 border-dashed border-slate-300 rounded-lg flex flex-col items-center justify-center text-slate-600 cursor-pointer hover:bg-slate-200 transition-colors">
                <IoAddOutline className="w-5 h-5 mb-1 text-slate-700" />
                <span className="text-xs font-semibold">Subir imagen</span>
                <span className="text-[10px] text-slate-500">1120 x 224</span>
              </div>
              <div className="absolute -bottom-8 left-6">
                <div className="w-20 h-20 rounded-full bg-white border-2 border-dashed border-slate-300 shadow flex flex-col items-center justify-center text-slate-600 cursor-pointer hover:bg-slate-50">
                  <IoAddOutline className="w-4 h-4 text-slate-700" />
                  <span className="text-[10px] font-semibold text-center leading-tight">Subir logo</span>
                  <span className="text-[8px] text-slate-400">600 x 600</span>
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
                Solicitá a tus clientes más información al momento de realizar el pedido. Por ejemplo: Forma de pago.
              </p>
            </div>
            <button
              onClick={triggerSaveNotification}
              className="px-5 py-2 text-xs font-bold text-white bg-[#8ea89d] hover:bg-[#1b4d3e] rounded-md transition-colors shadow-2xs cursor-pointer"
            >
              Guardar
            </button>
          </div>

          <div className="space-y-2.5">
            {orderFields.map((field, idx) => (
              <div
                key={field.id}
                className="bg-[#edf2f7] rounded-lg p-3 border border-slate-200/60 flex items-center justify-between hover:border-slate-300 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <IoReorderTwoOutline className="w-4 h-4 text-slate-400 cursor-grab" />
                  <div>
                    <span className="font-bold text-slate-900">{field.name}</span>
                    {field.description && (
                      <p className="text-[11px] text-slate-500 mt-0.5">{field.description}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  {field.name !== 'Forma de pago' && (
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
                      <span className="text-[11px] text-slate-600">Activar</span>
                    </label>
                  )}

                  {field.name !== 'Forma de pago' && (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-600">Obligatorio</span>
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

                  <IoChevronDownOutline className="w-4 h-4 text-slate-400" />
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={() => {
                setOrderFields([
                  ...orderFields,
                  {
                    id: `f-${Date.now()}`,
                    name: 'Nuevo campo',
                    isActive: true,
                    isRequired: false,
                  },
                ]);
              }}
              className="w-full py-3 border-2 border-dashed border-[#1b4d3e] text-[#1b4d3e] font-bold rounded-lg hover:bg-emerald-50 transition-colors flex items-center justify-center gap-2 cursor-pointer mt-4"
            >
              <IoAddOutline className="w-4 h-4" />
              <span>Agregar campo</span>
            </button>
          </div>
        </div>
      )}

      {/* ========================================================
          SUBTAB 5: MÉTODOS DE PAGO (screenshots 31, 32)
          ======================================================== */}
      {activeSubTab === 'metodos-pago' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start text-xs text-slate-800">
          <div className="lg:col-span-7 space-y-6">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Medios de Pago</h2>
              <p className="text-xs text-slate-500 mt-1">
                Configura las formas de pago habilitadas en tu tienda.
              </p>
            </div>

            {/* Mercado Pago Card */}
            <div className="border border-emerald-300 rounded-xl p-5 bg-white space-y-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-sm text-slate-900 flex items-center gap-1.5">
                  Mercado Pago <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
                </span>
                <button className="text-xs text-slate-500 hover:text-slate-800 font-semibold cursor-pointer">
                  Editar
                </button>
              </div>

              <div className="text-xs text-slate-600 space-y-2">
                <p>Asocia Mercado Pago a tu cuenta y recibe pagos mediante:</p>
                <div className="flex flex-wrap gap-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 rounded text-[11px] font-semibold text-slate-700">
                    <IoCardOutline className="w-3.5 h-3.5 text-blue-600" />
                    Tarjetas de Crédito / Débito
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 rounded text-[11px] font-semibold text-slate-700">
                    <IoPhonePortraitOutline className="w-3.5 h-3.5 text-emerald-600" />
                    Dinero en cuenta
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-emerald-700 leading-relaxed font-medium">
                La comisión final a pagar es la establecida por el plazo de acreditación elegido en Mercado Pago. Lidini NO aplica comisiones adicionales.
              </p>

              <div>
                <label className="block font-bold mb-1">Public Key</label>
                <input
                  type="text"
                  value={mpPublicKey}
                  onChange={(e) => setMpPublicKey(e.target.value)}
                  className="w-full px-3 py-2 bg-[#edf2f7] rounded-md text-xs font-mono outline-none"
                />
              </div>

              <div>
                <label className="block font-bold mb-1">Access Token</label>
                <input
                  type="text"
                  value={mpAccessToken}
                  onChange={(e) => setMpAccessToken(e.target.value)}
                  className="w-full px-3 py-2 bg-[#edf2f7] rounded-md text-xs font-mono outline-none"
                />
              </div>

              <button
                type="button"
                onClick={triggerSaveNotification}
                className="px-4 py-2 bg-[#8ea89d] hover:bg-[#1b4d3e] text-white font-bold rounded transition-colors cursor-pointer"
              >
                Guardar Credenciales
              </button>
            </div>

            {/* Efectivo */}
            <div className="border border-emerald-300 rounded-xl p-4 bg-white flex items-center justify-between">
              <div>
                <span className="font-bold text-sm text-slate-900 block">Efectivo</span>
                <label className="flex items-center gap-2 mt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cashActive}
                    onChange={(e) => setCashActive(e.target.checked)}
                    className="rounded text-[#1b4d3e] focus:ring-[#1b4d3e]"
                  />
                  <span className="text-xs text-slate-700">Activar</span>
                </label>
              </div>
            </div>

            {/* Transferencia */}
            <div className="border border-emerald-300 rounded-xl p-4 bg-white flex items-center justify-between">
              <div>
                <span className="font-bold text-sm text-slate-900 block">Transferencia</span>
                <label className="flex items-center gap-2 mt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={transferActive}
                    onChange={(e) => setTransferActive(e.target.checked)}
                    className="rounded text-[#1b4d3e] focus:ring-[#1b4d3e]"
                  />
                  <span className="text-xs text-slate-700">Activar</span>
                </label>
              </div>
            </div>

            {/* A coordinar */}
            <div className="border border-emerald-300 rounded-xl p-4 bg-white flex items-center justify-between">
              <div>
                <span className="font-bold text-sm text-slate-900 block">A coordinar</span>
                <label className="flex items-center gap-2 mt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={coordinateActive}
                    onChange={(e) => setCoordinateActive(e.target.checked)}
                    className="rounded text-[#1b4d3e] focus:ring-[#1b4d3e]"
                  />
                  <span className="text-xs text-slate-700">Activar</span>
                </label>
              </div>
            </div>
          </div>

          {/* Right Column: Configuración de campo */}
          <div className="lg:col-span-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Configuración de campo
            </h3>
            <p className="text-xs text-slate-500">
              Edita los recargos o descuentos de los distintos medios de pago disponibles.
            </p>

            <div className="bg-white border border-emerald-300 rounded-xl p-4 flex items-center gap-3">
              <IoReorderTwoOutline className="w-4 h-4 text-slate-400" />
              <span className="font-bold text-slate-800 text-xs">Medios de Pago</span>
            </div>

            <button
              type="button"
              onClick={triggerSaveNotification}
              className="w-full py-2.5 bg-[#8ea89d] hover:bg-[#1b4d3e] text-white font-bold rounded-md transition-colors cursor-pointer"
            >
              Guardar cambios
            </button>
          </div>
        </div>
      )}

      {/* ========================================================
          SUBTAB 6 & 7: CUPONES Y MONTO MÍNIMO (screenshot 33)
          ======================================================== */}
      {(activeSubTab === 'facebook-shops' || activeSubTab === 'cupones') && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 text-xs text-slate-800">
          {/* Monto mínimo de pedido */}
          <div className="border border-emerald-200/80 rounded-xl p-5 bg-white space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Monto mínimo de pedido
            </h3>
            <p className="text-xs text-slate-500">
              Establece un monto mínimo que los clientes deben alcanzar para realizar un pedido.
            </p>

            <div>
              <label className="block font-bold mb-1">Monto mínimo general</label>
              <input
                type="number"
                value={minOrderGeneral}
                onChange={(e) => setMinOrderGeneral(e.target.value)}
                className="w-full px-3 py-2 bg-white rounded border border-slate-300 text-sm outline-none"
              />
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-3">
              <span className="block font-bold">Monto mínimo por método de entrega</span>
              <p className="text-[11px] text-slate-500">
                Deja un campo vacío para usar el monto mínimo general.
              </p>

              <div>
                <label className="block font-medium mb-1">Retiro en tienda</label>
                <input
                  type="text"
                  value={minOrderPickup}
                  onChange={(e) => setMinOrderPickup(e.target.value)}
                  placeholder="Usa el general"
                  className="w-full px-3 py-2 bg-white rounded border border-slate-300 text-xs outline-none"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Envío a domicilio</label>
                <input
                  type="text"
                  value={minOrderDelivery}
                  onChange={(e) => setMinOrderDelivery(e.target.value)}
                  placeholder="Usa el general"
                  className="w-full px-3 py-2 bg-white rounded border border-slate-300 text-xs outline-none"
                />
              </div>
            </div>
          </div>

          {/* Cupones de descuento */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Cupones de descuento</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Crea y gestiona cupones de descuento para tus clientes.
                </p>
              </div>
              <button className="px-3.5 py-1.5 bg-[#1b4d3e] text-white font-bold rounded text-xs hover:bg-[#164034] transition-colors cursor-pointer">
                Agregar cupón
              </button>
            </div>

            <div className="border border-emerald-200/80 rounded-xl p-8 bg-white text-center">
              <p className="text-xs text-slate-500">
                No hay cupones creados. Haz clic en 'Agregar cupón' para crear uno.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
