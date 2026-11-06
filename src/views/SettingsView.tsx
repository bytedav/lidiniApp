import React, { useState } from 'react';
import { 
  ConfiguracionSubTab, 
  StoreSettings, 
  OrderField, 
  Coupon, 
  PaymentMethodsConfig, 
  MinimumOrderConfig,
  PaymentAdjustmentOption,
  PaymentAdjustmentUnit 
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

interface PaymentOptionDropdownProps {
  value: PaymentAdjustmentOption;
  onChange: (val: PaymentAdjustmentOption) => void;
}

const PaymentOptionDropdown: React.FC<PaymentOptionDropdownProps> = ({ value, onChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const options: PaymentAdjustmentOption[] = ['Ninguna opción', 'Descuento', 'Recargo'];

  return (
    <div className="relative w-48 text-left" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full bg-white px-3 py-1.5 rounded text-xs flex items-center justify-between transition-all cursor-pointer ${
          isOpen
            ? 'border-2 border-blue-500 ring-1 ring-blue-300'
            : 'border border-slate-300 hover:border-slate-400'
        }`}
      >
        <span className="text-slate-900 font-normal">{value}</span>
        <IoChevronDownOutline className={`w-3.5 h-3.5 text-slate-700 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-1 w-full bg-white border border-slate-200 rounded shadow-lg py-1 z-30 animate-fade-in">
          {options.map((opt) => {
            const isSelected = value === opt;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => {
                  onChange(opt);
                  setIsOpen(false);
                }}
                className={`w-full text-left px-3 py-2 text-xs transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#1877f2] text-white font-medium'
                    : 'text-slate-800 hover:bg-slate-100'
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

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
  const [customizationTab, setCustomizationTab] = useState<'escritorio' | 'movil'>('escritorio');
  const [selectedColor, setSelectedColor] = useState(settings.primaryColor);
  const [isDarkMode, setIsDarkMode] = useState(settings.isDarkMode);
  const [hideDecimals, setHideDecimals] = useState(settings.hideDecimals);
  const [groupingMode, setGroupingMode] = useState<'fluida' | 'colapsada'>(settings.groupingMode);
  const [layoutBlock, setLayoutBlock] = useState<'vertical' | 'horizontal'>(settings.layoutBlock);
  const [bannerUrl, setBannerUrl] = useState(settings.bannerUrl || '');
  const [mobileBannerUrl, setMobileBannerUrl] = useState(settings.mobileBannerUrl || '');
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl || '');
  const [deliveryCost, setDeliveryCost] = useState(settings.deliveryCost ?? 10);

  // Account & Email Modal
  const [email, setEmail] = useState(settings.email);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [emailChangeNew, setEmailChangeNew] = useState(settings.email);
  const [emailChangePassword, setEmailChangePassword] = useState('');

  // Facebook Shops
  const [facebookPixelId, setFacebookPixelId] = useState(settings.facebookPixelId || '');
  const [facebookCatalogActive, setFacebookCatalogActive] = useState(settings.facebookCatalogActive ?? true);

  // Additional fields & New Field Modal
  const [orderFields, setOrderFields] = useState<OrderField[]>(settings.orderFields || initialOrderFields);
  const [expandedOrderFieldId, setExpandedOrderFieldId] = useState<string | null>(null);
  const [showNewFieldModal, setShowNewFieldModal] = useState(false);
  const [newFieldName, setNewFieldName] = useState('');
  const [newFieldFormat, setNewFieldFormat] = useState<'text' | 'textarea' | 'radio' | 'note'>('text');
  const [newFieldRequired, setNewFieldRequired] = useState(false);
  const [newFieldOptions, setNewFieldOptions] = useState<string[]>(['Opción 1', 'Opción 2']);

  // Payment methods matching screenshots 1 to 5
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodsConfig>(
    settings.paymentMethods || initialPaymentMethods
  );
  const [cashActive, setCashActive] = useState<boolean>(
    settings.paymentMethods?.cash?.isActive ?? true
  );
  const [transferActive, setTransferActive] = useState<boolean>(
    settings.paymentMethods?.transfer?.isActive ?? true
  );
  const [coordinateActive, setCoordinateActive] = useState<boolean>(
    settings.paymentMethods?.coordinate?.isActive ?? true
  );

  const [mpPublicKey, setMpPublicKey] = useState(
    settings.paymentMethods?.mercadoPago?.publicKey || ''
  );
  const [mpAccessToken, setMpAccessToken] = useState(
    settings.paymentMethods?.mercadoPago?.accessToken || ''
  );
  const [isEditingMp, setIsEditingMp] = useState(false);

  const [cashOption, setCashOption] = useState<PaymentAdjustmentOption>(
    settings.paymentMethods?.cash?.fieldConfig?.option || 'Descuento'
  );
  const [cashUnit, setCashUnit] = useState<PaymentAdjustmentUnit>(
    settings.paymentMethods?.cash?.fieldConfig?.unit || '$'
  );
  const [cashAmount, setCashAmount] = useState(
    settings.paymentMethods?.cash?.fieldConfig?.amount || ''
  );
  const [cashNote, setCashNote] = useState(
    settings.paymentMethods?.cash?.fieldConfig?.clientNote || ''
  );

  const [transferOption, setTransferOption] = useState<PaymentAdjustmentOption>(
    settings.paymentMethods?.transfer?.fieldConfig?.option || 'Ninguna opción'
  );
  const [transferUnit, setTransferUnit] = useState<PaymentAdjustmentUnit>(
    settings.paymentMethods?.transfer?.fieldConfig?.unit || '$'
  );
  const [transferAmount, setTransferAmount] = useState(
    settings.paymentMethods?.transfer?.fieldConfig?.amount || ''
  );
  const [transferNote, setTransferNote] = useState(
    settings.paymentMethods?.transfer?.fieldConfig?.clientNote || ''
  );

  const [coordinateOption, setCoordinateOption] = useState<PaymentAdjustmentOption>(
    settings.paymentMethods?.coordinate?.fieldConfig?.option || 'Ninguna opción'
  );
  const [coordinateUnit, setCoordinateUnit] = useState<PaymentAdjustmentUnit>(
    settings.paymentMethods?.coordinate?.fieldConfig?.unit || '$'
  );
  const [coordinateAmount, setCoordinateAmount] = useState(
    settings.paymentMethods?.coordinate?.fieldConfig?.amount || ''
  );
  const [coordinateNote, setCoordinateNote] = useState(
    settings.paymentMethods?.coordinate?.fieldConfig?.clientNote || ''
  );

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
    const updatedPaymentMethods: PaymentMethodsConfig = {
      ...paymentMethods,
      mercadoPago: {
        ...paymentMethods.mercadoPago,
        publicKey: mpPublicKey,
        accessToken: mpAccessToken,
      },
      cash: {
        ...paymentMethods.cash,
        isActive: cashActive,
        fieldConfig: {
          option: cashOption,
          unit: cashUnit,
          amount: cashAmount,
          clientNote: cashNote,
        },
      },
      transfer: {
        ...paymentMethods.transfer,
        isActive: transferActive,
        fieldConfig: {
          option: transferOption,
          unit: transferUnit,
          amount: transferAmount,
          clientNote: transferNote,
        },
      },
      coordinate: {
        ...paymentMethods.coordinate,
        isActive: coordinateActive,
        fieldConfig: {
          option: coordinateOption,
          unit: coordinateUnit,
          amount: coordinateAmount,
          clientNote: coordinateNote,
        },
      },
    };
    setPaymentMethods(updatedPaymentMethods);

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
      mobileBannerUrl,
      logoUrl,
      deliveryCost: Number(deliveryCost),
      email,
      facebookPixelId,
      facebookCatalogActive,
      orderFields,
      paymentMethods: updatedPaymentMethods,
      coupons,
      minOrder,
    });
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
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
      {/* Horizontal Subtabs Scrollbar matching image 1 */}
      <div className="space-y-1">
        <div className="overflow-x-auto no-scrollbar">
          <div className="flex space-x-6 min-w-max pb-1">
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

        {/* Scrollbar track matching image 1 */}
        <div className="flex items-center gap-1.5 w-full text-slate-400 py-0.5 select-none">
          <span className="text-[10px] leading-none text-slate-500">◀</span>
          <div className="flex-1 h-1 bg-slate-200 rounded-full relative overflow-hidden">
            <div className="absolute left-[38%] w-1/4 h-full bg-slate-400 rounded-full" />
          </div>
          <span className="text-[10px] leading-none text-slate-500">▶</span>
        </div>
      </div>

      {/* Save Toast notification matching image 5 */}
      {savedSuccess && (
        <div className="fixed top-5 right-5 z-50 bg-[#10b981] text-white px-4 py-3 rounded-md shadow-2xl text-xs font-medium flex items-center gap-3 animate-fade-in border border-emerald-400/40">
          <div className="w-5 h-5 rounded-full border-2 border-white flex items-center justify-center shrink-0">
            <IoCheckmarkOutline className="w-3.5 h-3.5 stroke-[3]" />
          </div>
          <div>
            <div className="font-bold text-xs leading-tight">Cambios guardados con éxito</div>
            <div className="text-[11px] text-emerald-100 mt-0.5">Hola {email || 'asoranaperu@gmail.com'}</div>
          </div>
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
                readOnly
                className="flex-1 px-3 py-2 bg-[#edf2f7] rounded-md text-sm outline-none text-slate-700"
              />
              <button
                type="button"
                onClick={() => {
                  setEmailChangeNew(email);
                  setEmailChangePassword('');
                  setShowEmailModal(true);
                }}
                className="px-4 py-2 bg-[#1b4d3e] text-white text-xs font-semibold rounded hover:bg-[#164034] transition-colors cursor-pointer"
              >
                Modificar
              </button>
            </div>
          </div>

          {/* Modal Cambiar E-mail */}
          {showEmailModal && (
            <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
              <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 relative space-y-4 animate-scale-in text-xs">
                <button
                  onClick={() => setShowEmailModal(false)}
                  className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer p-1"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>

                <h3 className="text-base font-bold text-slate-900">
                  Cambiar e-mail
                </h3>
                <p className="text-slate-600 leading-relaxed">
                  Ingresá tu nuevo correo electrónico y tu contraseña actual para confirmar el cambio de tu cuenta.
                </p>

                <div className="space-y-3 pt-1">
                  <div>
                    <label className="block font-bold text-slate-800 mb-1">
                      Nuevo e-mail <span className="text-emerald-600 font-bold">*</span>
                    </label>
                    <input
                      type="email"
                      value={emailChangeNew}
                      onChange={(e) => setEmailChangeNew(e.target.value)}
                      placeholder="nuevo-email@ejemplo.com"
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded-lg text-xs outline-none border border-transparent focus:border-slate-300 focus:bg-white text-slate-900"
                      required
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-800 mb-1">
                      Contraseña actual <span className="text-emerald-600 font-bold">*</span>
                    </label>
                    <input
                      type="password"
                      value={emailChangePassword}
                      onChange={(e) => setEmailChangePassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded-lg text-xs outline-none border border-transparent focus:border-slate-300 focus:bg-white text-slate-900"
                      required
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowEmailModal(false)}
                    className="px-4 py-2 border border-slate-300 text-slate-700 font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!emailChangeNew.trim() || !emailChangePassword.trim()) {
                        alert('Por favor completa todos los campos requeridos.');
                        return;
                      }
                      setEmail(emailChangeNew.trim());
                      onUpdateSettings({ email: emailChangeNew.trim() });
                      setShowEmailModal(false);
                      setSavedSuccess(true);
                      setTimeout(() => setSavedSuccess(false), 2000);
                    }}
                    className="px-5 py-2 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-lg cursor-pointer"
                  >
                    Confirmar cambio
                  </button>
                </div>
              </div>
            </div>
          )}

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
                  onClick={() => setCustomizationTab('escritorio')}
                  className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer transition-colors ${
                    customizationTab === 'escritorio' ? 'bg-[#1b4d3e] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Escritorio
                </button>
                <button
                  type="button"
                  onClick={() => setCustomizationTab('movil')}
                  className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer transition-colors ${
                    customizationTab === 'movil' ? 'bg-[#1b4d3e] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Movil
                </button>
              </div>
            </div>

            <div className="space-y-4 mb-8">
              <div className="relative">
                {customizationTab === 'escritorio' ? (
                  bannerUrl ? (
                    <div className="w-full h-36 rounded-xl overflow-hidden relative border border-slate-200">
                      <img src={bannerUrl} alt="Portada Escritorio" className="w-full h-full object-cover" />
                      <button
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
                      <span className="text-[10px] text-slate-500">1120 x 224</span>
                    </div>
                  )
                ) : (
                  mobileBannerUrl ? (
                    <div className="w-full h-44 rounded-xl overflow-hidden relative border border-slate-200">
                      <img src={mobileBannerUrl} alt="Portada Móvil" className="w-full h-full object-cover" />
                      <button
                        onClick={() => setMobileBannerUrl('')}
                        className="absolute top-2 right-2 px-2 py-1 bg-black/60 text-white rounded text-[10px] hover:bg-black cursor-pointer"
                      >
                        Quitar portada móvil
                      </button>
                    </div>
                  ) : (
                    <div 
                      onClick={() => setMobileBannerUrl('https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=800&q=80')}
                      className="w-full h-44 bg-[#edf2f7] border-2 border-dashed border-slate-300 rounded-lg flex flex-col items-center justify-center text-slate-600 cursor-pointer hover:bg-slate-200 transition-colors"
                    >
                      <IoAddOutline className="w-5 h-5 mb-1 text-slate-700" />
                      <span className="text-xs font-semibold">Subir imagen móvil</span>
                      <span className="text-[10px] text-slate-500">600 x 300</span>
                    </div>
                  )
                )}

                <div className="absolute -bottom-6 left-6">
                  {logoUrl ? (
                    <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-white shadow-lg relative bg-white">
                      <img src={logoUrl} alt="Logo" className="w-full h-full object-cover" />
                      <button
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
                  className="bg-white rounded-xl p-4 border border-slate-200/80 shadow-2xs space-y-3 transition-all hover:border-slate-300"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-start gap-3 flex-1">
                      <IoReorderTwoOutline className="w-4 h-4 text-slate-400 cursor-grab shrink-0 mt-1" />
                      <div className="space-y-1 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900">{field.name}</span>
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
                          <p className="text-xs text-slate-500 leading-relaxed">{field.description}</p>
                        )}

                        {/* Client note section matching screenshot 8 */}
                        {field.clientNote !== undefined ? (
                          <div className="flex items-center gap-2 pt-1 animate-fade-in">
                            <div className="flex-1 flex items-center bg-[#edf2f7] rounded-lg px-3 py-1.5 border border-slate-200">
                              <input
                                type="text"
                                value={field.clientNote}
                                maxLength={35}
                                onChange={(e) => {
                                  const updated = [...orderFields];
                                  updated[idx].clientNote = e.target.value;
                                  setOrderFields(updated);
                                }}
                                placeholder="Escribe una nota para el cliente..."
                                className="bg-transparent text-xs text-slate-800 outline-none flex-1"
                              />
                              <span className="text-[10px] text-slate-400 font-mono ml-2 shrink-0">
                                {(field.clientNote || '').length}/35
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const updated = [...orderFields];
                                delete updated[idx].clientNote;
                                setOrderFields(updated);
                              }}
                              className="text-slate-400 hover:text-red-500 p-1 cursor-pointer"
                              title="Quitar nota al cliente"
                            >
                              <IoCloseOutline className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              const updated = [...orderFields];
                              updated[idx].clientNote = '';
                              setOrderFields(updated);
                            }}
                            className="text-xs font-bold text-emerald-800 hover:underline cursor-pointer flex items-center gap-1 pt-1"
                          >
                            <span className="font-bold text-sm">+</span>
                            <span>Agregar nota al cliente</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExpandedOrderFieldId(isExpanded ? null : field.id)}
                      className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer ml-3"
                      title={isExpanded ? 'Contraer' : 'Editar configuración'}
                    >
                      <IoChevronDownOutline className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                    </button>
                  </div>

                  {/* Bottom row: Activar checkbox & Obligatorio toggle matching screenshot 8 */}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <label className="flex items-center gap-2 cursor-pointer">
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
                      <span className="text-xs font-semibold text-slate-700">Activar</span>
                    </label>

                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-700">Obligatorio</span>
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
                        <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
                      </label>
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
          SUBTAB 5: MÉTODOS DE PAGO (screenshots 1 - 5)
          ======================================================== */}
      {activeSubTab === 'metodos-pago' && (
        <div className="space-y-6 animate-fade-in">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start text-xs text-slate-800">
            
            {/* Left Column: Medios de Pago */}
            <div className="lg:col-span-6 space-y-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Medios de Pago</h2>
                <p className="text-sm text-slate-600 mt-1">Configura las formas de pago habilitadas en tu tienda.</p>
              </div>

              {/* Card 1: Mercado Pago */}
              <div className="border border-emerald-300 rounded-lg p-5 bg-white space-y-4 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-base text-slate-900">Mercado Pago</span>
                    <button 
                      type="button" 
                      title="Información sobre comisiones de Mercado Pago" 
                      className="text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <IoHelpCircleOutline className="w-4 h-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsEditingMp(!isEditingMp)}
                    className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer font-medium"
                  >
                    Editar
                  </button>
                </div>

                <p className="text-xs text-slate-700 font-medium">
                  Asocia Mercado Pago a tu cuenta y recibe pagos mediante:
                </p>

                {/* Badges */}
                <div className="flex flex-wrap gap-2 pt-0.5">
                  <div className="flex items-center gap-1.5 px-2.5 py-1 bg-[#edf2f7] rounded text-[11px] text-slate-700 font-medium">
                    <IoCardOutline className="w-3.5 h-3.5 text-slate-700" />
                    <span>Tarjetas de Crédito / Débito</span>
                  </div>
                  <div className="flex items-center gap-1.5 px-2.5 py-1 bg-[#edf2f7] rounded text-[11px] text-slate-700 font-medium">
                    <IoPhonePortraitOutline className="w-3.5 h-3.5 text-slate-700" />
                    <span>Dinero en cuenta</span>
                  </div>
                </div>

                {/* Green note matching image 1 */}
                <p className="text-[11px] text-[#10b981] font-semibold leading-relaxed pt-1">
                  La comisión final a pagar es la establecida por el plazo de acreditación elegido en Mercado Pago. Pency NO aplica comisiones adicionales.
                </p>

                {/* Public Key */}
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Public Key</label>
                  <input
                    type="text"
                    value={mpPublicKey}
                    onChange={(e) => setMpPublicKey(e.target.value)}
                    placeholder="APP_USR-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md text-xs placeholder:text-slate-400 font-mono outline-none focus:border-emerald-600 text-slate-800"
                  />
                </div>

                {/* Access Token */}
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Access Token</label>
                  <input
                    type="text"
                    value={mpAccessToken}
                    onChange={(e) => setMpAccessToken(e.target.value)}
                    placeholder="APP_USR-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md text-xs placeholder:text-slate-400 font-mono outline-none focus:border-emerald-600 text-slate-800"
                  />
                </div>

                {/* Button: Guardar Credenciales */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={triggerSaveNotification}
                    className="px-4 py-2 bg-[#8ea89d] hover:bg-[#1b4d3e] text-white text-xs font-bold rounded-md transition-colors cursor-pointer shadow-2xs"
                  >
                    Guardar Credenciales
                  </button>
                </div>
              </div>

              {/* Card 2: Efectivo */}
              <div className="border border-emerald-300 rounded-lg p-4 bg-white shadow-2xs">
                <h3 className="font-bold text-sm text-slate-900 mb-2">Efectivo</h3>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={cashActive}
                    onChange={(e) => setCashActive(e.target.checked)}
                    className="w-4 h-4 rounded text-[#1b4d3e] focus:ring-[#1b4d3e] cursor-pointer"
                  />
                  <span className="text-xs font-medium text-slate-800">Activar</span>
                </label>
              </div>

              {/* Card 3: Transferencia */}
              <div className="border border-emerald-300 rounded-lg p-4 bg-white shadow-2xs">
                <h3 className="font-bold text-sm text-slate-900 mb-2">Transferencia</h3>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={transferActive}
                    onChange={(e) => setTransferActive(e.target.checked)}
                    className="w-4 h-4 rounded text-[#1b4d3e] focus:ring-[#1b4d3e] cursor-pointer"
                  />
                  <span className="text-xs font-medium text-slate-800">Activar</span>
                </label>
              </div>

              {/* Card 4: A coordinar */}
              <div className="border border-emerald-300 rounded-lg p-4 bg-white shadow-2xs">
                <h3 className="font-bold text-sm text-slate-900 mb-2">A coordinar</h3>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={coordinateActive}
                    onChange={(e) => setCoordinateActive(e.target.checked)}
                    className="w-4 h-4 rounded text-[#1b4d3e] focus:ring-[#1b4d3e] cursor-pointer"
                  />
                  <span className="text-xs font-medium text-slate-800">Activar</span>
                </label>
              </div>

            </div>

            {/* Right Column: Configuración de campo */}
            <div className="lg:col-span-6 space-y-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Configuración de campo</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Edita los recargos o descuentos de los distintos medios de pago disponibles.
                </p>
              </div>

              {/* Card Right matching image 1, 2, 3, 4, 5 */}
              <div className="border border-emerald-300 rounded-lg bg-white overflow-hidden flex shadow-2xs">
                {/* Left drag handle column with 3 vertical dots */}
                <div className="w-8 border-r border-slate-100 flex flex-col items-center justify-center py-6 text-slate-400 shrink-0">
                  <div className="flex flex-col gap-1 cursor-grab" title="Arrastrar para ordenar">
                    <span className="w-1 h-1 rounded-full bg-slate-400" />
                    <span className="w-1 h-1 rounded-full bg-slate-400" />
                    <span className="w-1 h-1 rounded-full bg-slate-400" />
                  </div>
                </div>

                {/* Content */}
                <div className="flex-1 p-5 space-y-5">
                  <h3 className="font-bold text-base text-slate-900">Medios de Pago</h3>

                  {/* Section 1: Efectivo */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-slate-800 font-normal">Efectivo</span>
                      <PaymentOptionDropdown
                        value={cashOption}
                        onChange={(opt) => setCashOption(opt)}
                      />
                    </div>

                    {cashOption !== 'Ninguna opción' && (
                      <>
                        <div className="flex items-center bg-[#edf2f7] rounded overflow-hidden">
                          <input
                            type="text"
                            value={cashAmount}
                            onChange={(e) => setCashAmount(e.target.value)}
                            placeholder={cashOption === 'Descuento' ? '$ de recargo' : '$ de recargo'}
                            className="flex-1 px-3 py-2 text-xs bg-transparent text-slate-800 outline-none placeholder:text-slate-500 font-normal"
                          />
                          <div className="flex items-stretch border-l border-slate-200">
                            <button
                              type="button"
                              onClick={() => setCashUnit('$')}
                              className={`px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                                cashUnit === '$'
                                  ? 'bg-[#1b4d3e] text-white'
                                  : 'bg-[#edf2f7] text-slate-700 hover:bg-slate-200'
                              }`}
                            >
                              $
                            </button>
                            <button
                              type="button"
                              onClick={() => setCashUnit('%')}
                              className={`px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                                cashUnit === '%'
                                  ? 'bg-[#1b4d3e] text-white'
                                  : 'bg-[#edf2f7] text-slate-700 hover:bg-slate-200'
                              }`}
                            >
                              %
                            </button>
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-500">
                          {cashOption === 'Descuento'
                            ? 'Se descontará del total a pagar y se notificará al cliente'
                            : 'Se sumará al total a pagar y se notificará al cliente'}
                        </p>
                      </>
                    )}

                    {/* Nota al cliente */}
                    <div className="flex items-center bg-[#edf2f7] rounded px-3 py-2">
                      <input
                        type="text"
                        maxLength={35}
                        value={cashNote}
                        onChange={(e) => setCashNote(e.target.value)}
                        placeholder="Nota al cliente"
                        className="flex-1 bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-500 font-normal"
                      />
                      <span className="text-[11px] text-slate-400 font-mono ml-2">
                        {cashNote.length}/35
                      </span>
                    </div>
                  </div>

                  <div className="border-t border-slate-100" />

                  {/* Section 2: Transferencia */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-slate-800 font-normal">Transferencia</span>
                      <PaymentOptionDropdown
                        value={transferOption}
                        onChange={(opt) => setTransferOption(opt)}
                      />
                    </div>

                    {transferOption !== 'Ninguna opción' && (
                      <>
                        <div className="flex items-center bg-[#edf2f7] rounded overflow-hidden">
                          <input
                            type="text"
                            value={transferAmount}
                            onChange={(e) => setTransferAmount(e.target.value)}
                            placeholder={transferOption === 'Descuento' ? '$ de recargo' : '$ de recargo'}
                            className="flex-1 px-3 py-2 text-xs bg-transparent text-slate-800 outline-none placeholder:text-slate-500 font-normal"
                          />
                          <div className="flex items-stretch border-l border-slate-200">
                            <button
                              type="button"
                              onClick={() => setTransferUnit('$')}
                              className={`px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                                transferUnit === '$'
                                  ? 'bg-[#1b4d3e] text-white'
                                  : 'bg-[#edf2f7] text-slate-700 hover:bg-slate-200'
                              }`}
                            >
                              $
                            </button>
                            <button
                              type="button"
                              onClick={() => setTransferUnit('%')}
                              className={`px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                                transferUnit === '%'
                                  ? 'bg-[#1b4d3e] text-white'
                                  : 'bg-[#edf2f7] text-slate-700 hover:bg-slate-200'
                              }`}
                            >
                              %
                            </button>
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-500">
                          {transferOption === 'Descuento'
                            ? 'Se descontará del total a pagar y se notificará al cliente'
                            : 'Se sumará al total a pagar y se notificará al cliente'}
                        </p>
                      </>
                    )}

                    {/* Nota al cliente */}
                    <div className="flex items-center bg-[#edf2f7] rounded px-3 py-2">
                      <input
                        type="text"
                        maxLength={35}
                        value={transferNote}
                        onChange={(e) => setTransferNote(e.target.value)}
                        placeholder="Nota al cliente"
                        className="flex-1 bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-500 font-normal"
                      />
                      <span className="text-[11px] text-slate-400 font-mono ml-2">
                        {transferNote.length}/35
                      </span>
                    </div>
                  </div>

                  <div className="border-t border-slate-100" />

                  {/* Section 3: A coordinar */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-slate-800 font-normal">A coordinar</span>
                      <PaymentOptionDropdown
                        value={coordinateOption}
                        onChange={(opt) => setCoordinateOption(opt)}
                      />
                    </div>

                    {coordinateOption !== 'Ninguna opción' && (
                      <>
                        <div className="flex items-center bg-[#edf2f7] rounded overflow-hidden">
                          <input
                            type="text"
                            value={coordinateAmount}
                            onChange={(e) => setCoordinateAmount(e.target.value)}
                            placeholder={coordinateOption === 'Descuento' ? '$ de recargo' : '$ de recargo'}
                            className="flex-1 px-3 py-2 text-xs bg-transparent text-slate-800 outline-none placeholder:text-slate-500 font-normal"
                          />
                          <div className="flex items-stretch border-l border-slate-200">
                            <button
                              type="button"
                              onClick={() => setCoordinateUnit('$')}
                              className={`px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                                coordinateUnit === '$'
                                  ? 'bg-[#1b4d3e] text-white'
                                  : 'bg-[#edf2f7] text-slate-700 hover:bg-slate-200'
                              }`}
                            >
                              $
                            </button>
                            <button
                              type="button"
                              onClick={() => setCoordinateUnit('%')}
                              className={`px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                                coordinateUnit === '%'
                                  ? 'bg-[#1b4d3e] text-white'
                                  : 'bg-[#edf2f7] text-slate-700 hover:bg-slate-200'
                              }`}
                            >
                              %
                            </button>
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-500">
                          {coordinateOption === 'Descuento'
                            ? 'Se descontará del total a pagar y se notificará al cliente'
                            : 'Se sumará al total a pagar y se notificará al cliente'}
                        </p>
                      </>
                    )}

                    {/* Nota al cliente */}
                    <div className="flex items-center bg-[#edf2f7] rounded px-3 py-2">
                      <input
                        type="text"
                        maxLength={35}
                        value={coordinateNote}
                        onChange={(e) => setCoordinateNote(e.target.value)}
                        placeholder="Nota al cliente"
                        className="flex-1 bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-500 font-normal"
                      />
                      <span className="text-[11px] text-slate-400 font-mono ml-2">
                        {coordinateNote.length}/35
                      </span>
                    </div>
                  </div>

                </div>
              </div>

              {/* Bottom Save button matching image 5 */}
              <div className="flex justify-end pt-3">
                <button
                  type="button"
                  onClick={triggerSaveNotification}
                  className="px-6 py-2.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold text-sm rounded-md shadow-xs transition-colors cursor-pointer"
                >
                  Guardar cambios
                </button>
              </div>

            </div>

          </div>
        </div>
      )}

      {/* ========================================================
          SUBTAB: FACEBOOK SHOPS & INSTAGRAM SHOPPING
          ======================================================== */}
      {activeSubTab === 'facebook-shops' && (
        <div className="space-y-6 max-w-3xl text-xs text-slate-800 animate-fade-in">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Facebook Shops & Instagram Shopping</h2>
              <p className="text-xs text-slate-500 mt-1">
                Sincroniza tus productos con el catálogo de Meta para etiquetarlos en publicaciones, reels e historias.
              </p>
            </div>
            <button
              onClick={triggerSaveNotification}
              className="px-5 py-2 text-xs font-bold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded-md transition-colors shadow-2xs cursor-pointer"
            >
              Guardar cambios
            </button>
          </div>

          {/* Feed XML Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-base">
                  f
                </div>
                <div>
                  <h4 className="font-bold text-sm text-slate-900">Catálogo de productos XML / CSV</h4>
                  <p className="text-[11px] text-slate-500">Feed automático para Meta Commerce Manager</p>
                </div>
              </div>
              <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full">
                Sincronización activa
              </span>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-slate-800 block">URL de tu feed de productos XML</label>
              <div className="flex rounded-lg overflow-hidden border border-slate-300 bg-[#edf2f7]">
                <input
                  type="text"
                  readOnly
                  value={`https://catalog.lidini.app/feeds/${username || 'demon1'}/facebook-catalog.xml`}
                  className="flex-1 px-3 py-2 text-xs bg-transparent text-slate-700 font-mono outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(`https://catalog.lidini.app/feeds/${username || 'demon1'}/facebook-catalog.xml`);
                    alert('¡URL del feed de catálogo copiado al portapapeles!');
                  }}
                  className="bg-[#1b4d3e] hover:bg-[#164034] text-white px-4 py-2 font-bold text-xs cursor-pointer transition-colors"
                >
                  Copiar enlace
                </button>
              </div>
              <p className="text-[10px] text-slate-400">
                Copia y pega este enlace en la sección "Data Feed" de Meta Commerce Manager con frecuencia de actualización periódica.
              </p>
            </div>

            <div className="bg-[#f0fdf4] border border-emerald-200 rounded-xl p-4 text-[11px] text-emerald-950 space-y-2">
              <span className="font-bold block text-emerald-900">Pasos para conectar en Meta Commerce Manager:</span>
              <ol className="list-decimal list-inside space-y-1 text-slate-700 leading-relaxed">
                <li>Ingresa a tu cuenta de <strong>Meta Business Suite</strong> y abre <strong>Commerce Manager</strong>.</li>
                <li>Selecciona tu catálogo de productos y ve a <strong>Orígenes de datos de catálogo</strong>.</li>
                <li>Selecciona la opción <strong>Data feed (Lista de datos)</strong> y haz clic en <strong>Subida programada</strong>.</li>
                <li>Pega la URL de tu feed y selecciona una frecuencia de actualización (recomendado: <em>Diaria</em> o <em>Cada hora</em>).</li>
                <li>Guarda y tus productos estarán disponibles para etiquetar en Instagram Shopping y Facebook Shops.</li>
              </ol>
            </div>
          </div>

          {/* Meta Pixel Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold text-base">
                🎯
              </div>
              <div>
                <h4 className="font-bold text-sm text-slate-900">Píxel de Meta / Facebook</h4>
                <p className="text-[11px] text-slate-500">Mide visitas, carritos abandonados y compras para crear anuncios</p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-slate-800 block">
                ID del Píxel de Meta
              </label>
              <input
                type="text"
                value={facebookPixelId}
                onChange={(e) => setFacebookPixelId(e.target.value)}
                placeholder="Ej: 894561234901234"
                className="w-full px-3 py-2 bg-[#edf2f7] rounded-lg text-xs font-mono outline-none border border-transparent focus:border-slate-300 focus:bg-white text-slate-800"
              />
              <p className="text-[10px] text-slate-400">
                Puedes obtener tu Pixel ID en el Administrador de Eventos de Meta. Todos los eventos de catálogo se trackearán automáticamente.
              </p>
            </div>

            <button
              type="button"
              onClick={triggerSaveNotification}
              className="px-5 py-2 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-lg cursor-pointer"
            >
              Guardar configuración de Facebook
            </button>
          </div>
        </div>
      )}

      {/* ========================================================
          SUBTAB 6: CUPONES Y MONTO MÍNIMO (screenshot 33)
          ======================================================== */}
      {activeSubTab === 'cupones' && (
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
