import React, { useState, useEffect, useRef } from 'react';
import { 
  ConfiguracionSubTab, 
  StoreSettings, 
  OrderField, 
  Coupon, 
  PaymentMethodsConfig, 
  MinimumOrderConfig,
  PaymentAdjustmentOption,
  PaymentAdjustmentUnit,
  DaySchedule,
  DayScheduleMode,
  TimeRange
} from '../types';
import { SubTabsNav } from '../components/SubTabsNav';
import { colorPalette, initialOrderFields, initialCoupons, initialPaymentMethods, initialMinOrder, initialSchedule } from '../mockData';
import { 
  deleteCouponFromSupabase, 
  deleteOrderFieldFromSupabase, 
  toggleStoreDisabledStatus, 
  updateStorePaymentMethodInSupabase,
  translateAuthError
} from '../services/storeService';
import { uploadImageToR2, deleteImageFromR2 } from '../services/r2Service';
import { supabase } from '../utils/supabase';
import { authRedirectUrl } from '../services/authRedirect';
import { 
  IoCheckmarkOutline, 
  IoAddOutline, 
  IoHelpCircleOutline, 
  IoReorderTwoOutline, 
  IoChevronDownOutline, 
  IoChevronUpOutline, 
  IoCardOutline, 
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
  const [openUpward, setOpenUpward] = useState(false);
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

  React.useEffect(() => {
    if (isOpen && dropdownRef.current) {
      const rect = dropdownRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      // Si hay menos de 150px de espacio inferior, desplegar hacia arriba para no cortarse
      if (spaceBelow < 150) {
        setOpenUpward(true);
      } else {
        setOpenUpward(false);
      }
    }
  }, [isOpen]);

  const options: PaymentAdjustmentOption[] = ['Ninguna opción', 'Descuento', 'Recargo'];

  return (
    <div className={`relative w-48 text-left ${isOpen ? 'z-50' : 'z-10'}`} ref={dropdownRef}>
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
        <div 
          className={`absolute right-0 w-full bg-white border border-slate-200 rounded-md shadow-2xl py-1 z-50 animate-fade-in ${
            openUpward ? 'bottom-full mb-1' : 'top-full mt-1'
          }`}
        >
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
  onUpdateSettings: (newSettings: Partial<StoreSettings>) => Promise<{ success: boolean; error?: string; newUsername?: string }> | void;
  defaultSubTab?: ConfiguracionSubTab;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  defaultSubTab = 'informacion-general',
}) => {
  const [activeSubTab, setActiveSubTab] = useState<ConfiguracionSubTab>(defaultSubTab);

  const handleSubTabChange = (tab: ConfiguracionSubTab) => {
    if (hasUnsavedFieldChanges && tab !== activeSubTab) {
      setPendingSubTabChange(tab);
      setShowUnsavedModal(true);
      return;
    }
    setActiveSubTab(tab);
  };

  const [savedSuccess, setSavedSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Form states
  const [businessName, setBusinessName] = useState(settings.businessName);
  const [username, setUsername] = useState(settings.username);
  const [description, setDescription] = useState(settings.description);
  const [whatsappNumber, setWhatsappNumber] = useState(settings.whatsappNumber);
  const [isWhatsappVerified, setIsWhatsappVerified] = useState(settings.isWhatsappVerified ?? false);
  const [personalPhone, setPersonalPhone] = useState(settings.personalPhone);
  const [isPersonalPhoneVerified, setIsPersonalPhoneVerified] = useState(settings.isPersonalPhoneVerified ?? false);
  const [address, setAddress] = useState(settings.address);
  const [highlightMessage, setHighlightMessage] = useState(settings.highlightMessage);
  const [category, setCategory] = useState(settings.category);
  const [keywords, setKeywords] = useState(settings.keywords);
  const [country, setCountry] = useState(settings.country);
  const [hasBusinessHours, setHasBusinessHours] = useState(settings.hasBusinessHours ?? false);
  const [businessHoursTimezone, setBusinessHoursTimezone] = useState(
    settings.businessHoursTimezone || 'America/Lima'
  );
  const [businessHoursSchedule, setBusinessHoursSchedule] = useState<DaySchedule[]>(
    settings.businessHoursSchedule || initialSchedule
  );

  // Sincronizar estados locales cuando settings se cargan desde Supabase/BD
  useEffect(() => {
    setBusinessName(settings.businessName || '');
    setUsername(settings.username || '');
    setDescription(settings.description || '');
    setWhatsappNumber(settings.whatsappNumber || '');
    setIsWhatsappVerified(settings.isWhatsappVerified ?? false);
    setPersonalPhone(settings.personalPhone || '');
    setIsPersonalPhoneVerified(settings.isPersonalPhoneVerified ?? false);
    setAddress(settings.address || '');
    setHighlightMessage(settings.highlightMessage || '');
    setCategory(settings.category || 'Moda y accesorios');
    setKeywords(settings.keywords || '');
    setCountry(settings.country || 'Perú');
    setHasBusinessHours(settings.hasBusinessHours ?? false);
    setBusinessHoursTimezone(settings.businessHoursTimezone || 'America/Lima');
    if (settings.businessHoursSchedule && settings.businessHoursSchedule.length > 0) {
      setBusinessHoursSchedule(settings.businessHoursSchedule);
    }
    setFacebookPage(settings.facebookPage || '');
    setInstagramUser(settings.instagramUser || '');
    setTwitterUser(settings.twitterUser || '');
    setTiktokUser(settings.tiktokUser || '');
    setSelectedColor(settings.primaryColor || '#1e5144');
    setIsDarkMode(settings.isDarkMode ?? false);
    setHideDecimals(settings.hideDecimals ?? false);
    setGroupingMode(settings.groupingMode || 'colapsada');
    setLayoutBlock(settings.layoutBlock || 'horizontal');
    setBannerUrl(settings.bannerUrl || '');
    setMobileBannerUrl(settings.mobileBannerUrl || '');
    setLogoUrl(settings.logoUrl || '');
    setDeliveryCost(settings.deliveryCost ?? 10);
    setEmail(settings.email || 'asoranaperu@gmail.com');
    setIsAccountDisabled(settings.isDisabled ?? false);
    if (settings.orderFields && settings.orderFields.length > 0) {
      setOrderFields(JSON.parse(JSON.stringify(settings.orderFields)));
    }
    if (settings.coupons && settings.coupons.length > 0) {
      setCoupons(settings.coupons);
    }
    if (settings.paymentMethods) {
      setPaymentMethods(settings.paymentMethods);
      setCashActive(settings.paymentMethods.cash?.isActive ?? true);
      setTransferActive(settings.paymentMethods.transfer?.isActive ?? true);
      setCoordinateActive(settings.paymentMethods.coordinate?.isActive ?? true);
      setYapePlinActive(settings.paymentMethods.yapePlin?.isActive ?? true);
      setYapePlinPhone(settings.paymentMethods.yapePlin?.phone || settings.whatsappNumber || '');
      setYapePlinHolder(settings.paymentMethods.yapePlin?.holderName || settings.businessName || '');
      setYapePlinOption(settings.paymentMethods.yapePlin?.fieldConfig?.option || 'Ninguna opción');
      setYapePlinUnit(settings.paymentMethods.yapePlin?.fieldConfig?.unit === '%' ? '%' : 'S/');
      setYapePlinAmount(settings.paymentMethods.yapePlin?.fieldConfig?.amount || '');
      setYapePlinNote(settings.paymentMethods.yapePlin?.fieldConfig?.clientNote || '');
      setTransferBankName(settings.paymentMethods.transfer?.bankName || 'BCP');
      setTransferAccountHolder(settings.paymentMethods.transfer?.accountHolder || '');
      setTransferAccountNumber(settings.paymentMethods.transfer?.accountNumber || '');
      setTransferCciOrAlias(settings.paymentMethods.transfer?.cciOrAlias || '');

      setCashOption(settings.paymentMethods.cash?.fieldConfig?.option || 'Descuento');
      setCashUnit(settings.paymentMethods.cash?.fieldConfig?.unit === '%' ? '%' : 'S/');
      setCashAmount(settings.paymentMethods.cash?.fieldConfig?.amount || '');
      setCashNote(settings.paymentMethods.cash?.fieldConfig?.clientNote || '');

      setTransferOption(settings.paymentMethods.transfer?.fieldConfig?.option || 'Ninguna opción');
      setTransferUnit(settings.paymentMethods.transfer?.fieldConfig?.unit === '%' ? '%' : 'S/');
      setTransferAmount(settings.paymentMethods.transfer?.fieldConfig?.amount || '');
      setTransferNote(settings.paymentMethods.transfer?.fieldConfig?.clientNote || '');

      setCoordinateOption(settings.paymentMethods.coordinate?.fieldConfig?.option || 'Ninguna opción');
      setCoordinateUnit(settings.paymentMethods.coordinate?.fieldConfig?.unit === '%' ? '%' : 'S/');
      setCoordinateAmount(settings.paymentMethods.coordinate?.fieldConfig?.amount || '');
      setCoordinateNote(settings.paymentMethods.coordinate?.fieldConfig?.clientNote || '');
    }
    if (settings.minOrder) {
      setMinOrder(settings.minOrder);
    }
  }, [settings]);

  const handleDayModeChange = (dayName: string, mode: DayScheduleMode) => {
    setBusinessHoursSchedule((prev) =>
      prev.map((d) => (d.day === dayName ? { ...d, mode } : d))
    );
  };

  const handleRangeChange = (
    dayName: string,
    rangeId: string,
    field: 'open' | 'close',
    value: string
  ) => {
    setBusinessHoursSchedule((prev) =>
      prev.map((d) => {
        if (d.day !== dayName) return d;
        return {
          ...d,
          ranges: d.ranges.map((r) =>
            r.id === rangeId ? { ...r, [field]: value } : r
          ),
        };
      })
    );
  };

  const handleAddRange = (dayName: string) => {
    setBusinessHoursSchedule((prev) =>
      prev.map((d) => {
        if (d.day !== dayName) return d;
        const newRange: TimeRange = {
          id: `r-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          open: '09:00',
          close: '18:00',
        };
        return {
          ...d,
          ranges: [...d.ranges, newRange],
        };
      })
    );
  };

  const handleRemoveRange = (dayName: string, rangeId: string) => {
    setBusinessHoursSchedule((prev) =>
      prev.map((d) => {
        if (d.day !== dayName) return d;
        if (d.ranges.length <= 1) {
          return {
            ...d,
            ranges: [{ id: `r-${Date.now()}`, open: '09:00', close: '18:00' }],
          };
        }
        return {
          ...d,
          ranges: d.ranges.filter((r) => r.id !== rangeId),
        };
      })
    );
  };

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
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl || '');
  const [deliveryCost, setDeliveryCost] = useState(settings.deliveryCost ?? 10);

  const bannerFileRef = useRef<HTMLInputElement>(null);
  const logoFileRef = useRef<HTMLInputElement>(null);

  const handleBannerFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 25 * 1024 * 1024) {
        alert('La imagen no debe superar los 25MB.');
        e.target.value = '';
        return;
      }
      try {
        const res = await uploadImageToR2(file, 'design', bannerUrl);
        if (res && res.success && res.url && !res.url.startsWith('blob:') && !res.url.startsWith('data:')) {
          setBannerUrl(res.url);
        } else {
          alert('Error al subir imagen de portada a R2: ' + (res?.error || 'No se pudo subir el archivo.'));
        }
      } catch (err: any) {
        console.error('Error al subir banner:', err);
        alert('Error al subir portada a R2: ' + (err?.message || 'Error de red'));
      }
    }
    e.target.value = '';
  };

  const handleRemoveBanner = () => {
    if (bannerUrl) {
      deleteImageFromR2(bannerUrl);
    }
    setBannerUrl('');
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 25 * 1024 * 1024) {
        alert('La imagen no debe superar los 25MB.');
        e.target.value = '';
        return;
      }
      try {
        const res = await uploadImageToR2(file, 'design', logoUrl);
        if (res && res.success && res.url && !res.url.startsWith('blob:') && !res.url.startsWith('data:')) {
          setLogoUrl(res.url);
        } else {
          alert('Error al subir logo a R2: ' + (res?.error || 'No se pudo subir el archivo.'));
        }
      } catch (err: any) {
        console.error('Error al subir logo:', err);
        alert('Error al subir logo a R2: ' + (err?.message || 'Error de red'));
      }
    }
    e.target.value = '';
  };

  const handleRemoveLogo = () => {
    if (logoUrl) {
      deleteImageFromR2(logoUrl);
    }
    setLogoUrl('');
  };

  // Account & Email Modal
  const [email, setEmail] = useState(settings.email || 'asoranaperu@gmail.com');
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [showEnableAccountModal, setShowEnableAccountModal] = useState(false);
  const [showDisableAccountModal, setShowDisableAccountModal] = useState(false);
  const [isAccountDisabled, setIsAccountDisabled] = useState(settings.isDisabled ?? false);
  const [emailChangeNew, setEmailChangeNew] = useState(settings.email || 'asoranaperu@gmail.com');
  const [emailChangePassword, setEmailChangePassword] = useState('');
  const [emailChangeError, setEmailChangeError] = useState<string | null>(null);
  const [emailChangeLoading, setEmailChangeLoading] = useState(false);
  const [emailChangeSentTo, setEmailChangeSentTo] = useState<string | null>(null);

  // Cambio de correo de la CUENTA (Supabase Auth). Orden: validar -> verificar contraseña actual ->
  // pedir el cambio -> esperar confirmación por correo. El correo solo cambia (en auth.users,
  // public.users y stores) cuando el usuario confirma el enlace: lo sincroniza un trigger en la BD.
  const handleChangeAccountEmail = async () => {
    setEmailChangeError(null);
    const newEmail = emailChangeNew.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      setEmailChangeError('Ingresa un correo electrónico válido.');
      return;
    }
    if (!emailChangePassword) {
      setEmailChangeError('Ingresa tu contraseña actual para confirmar el cambio.');
      return;
    }

    setEmailChangeLoading(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const accountEmail = (userData?.user?.email || '').toLowerCase();
      if (!accountEmail) {
        setEmailChangeError('Tu sesión expiró. Vuelve a iniciar sesión.');
        return;
      }
      if (newEmail === accountEmail) {
        setEmailChangeError('El nuevo correo es igual al actual.');
        return;
      }

      // 1. Verificar la contraseña actual (reautenticación)
      const { error: pwError } = await supabase.auth.signInWithPassword({
        email: accountEmail,
        password: emailChangePassword,
      });
      if (pwError) {
        setEmailChangeError('La contraseña actual no es correcta.');
        return;
      }

      // 2. Pedir el cambio de correo (Supabase envía el enlace de confirmación)
      const { error: updError } = await supabase.auth.updateUser(
        { email: newEmail },
        { emailRedirectTo: authRedirectUrl('email_change') }
      );
      if (updError) {
        const m = (updError.message || '').toLowerCase();
        setEmailChangeError(
          m.includes('already') || m.includes('registered') || m.includes('exists')
            ? 'Ese correo ya está en uso por otra cuenta.'
            : translateAuthError(updError.message)
        );
        return;
      }

      setEmailChangePassword('');
      setEmailChangeSentTo(newEmail);
    } catch (err: any) {
      setEmailChangeError(translateAuthError(err?.message || ''));
    } finally {
      setEmailChangeLoading(false);
    }
  };

  const [orderFields, setOrderFields] = useState<OrderField[]>(() => {
    return settings.orderFields && settings.orderFields.length > 0
      ? JSON.parse(JSON.stringify(settings.orderFields))
      : JSON.parse(JSON.stringify(initialOrderFields));
  });
  const [expandedOrderFieldId, setExpandedOrderFieldId] = useState<string | null>(null);
  const [showUnsavedModal, setShowUnsavedModal] = useState(false);
  const [pendingSubTabChange, setPendingSubTabChange] = useState<ConfiguracionSubTab | null>(null);
  const [hasUnsavedFieldChanges, setHasUnsavedFieldChanges] = useState(false);
  const [addingNewField, setAddingNewField] = useState(false);
  const [newFieldFormatChoice, setNewFieldFormatChoice] = useState<'Respuesta corta' | 'Respuesta larga' | 'Selección única' | 'Nota al cliente' | null>(null);
  const [newFieldCustomName, setNewFieldCustomName] = useState('Nuevo Campo');
  const [newFieldEditingName, setNewFieldEditingName] = useState(false);
  const [newFieldIsActive, setNewFieldIsActive] = useState(false);
  const [newFieldIsRequired, setNewFieldIsRequired] = useState(false);
  const [newFieldNoteText, setNewFieldNoteText] = useState('');
  const [showFormatDropdown, setShowFormatDropdown] = useState(false);
  const [openCouponId, setOpenCouponId] = useState<string | null>('c1');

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

  const [cashOption, setCashOption] = useState<PaymentAdjustmentOption>(
    settings.paymentMethods?.cash?.fieldConfig?.option || 'Descuento'
  );
  const [cashUnit, setCashUnit] = useState<PaymentAdjustmentUnit>(
    settings.paymentMethods?.cash?.fieldConfig?.unit === '%' ? '%' : 'S/'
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
    settings.paymentMethods?.transfer?.fieldConfig?.unit === '%' ? '%' : 'S/'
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
    settings.paymentMethods?.coordinate?.fieldConfig?.unit === '%' ? '%' : 'S/'
  );
  const [coordinateAmount, setCoordinateAmount] = useState(
    settings.paymentMethods?.coordinate?.fieldConfig?.amount || ''
  );
  const [coordinateNote, setCoordinateNote] = useState(
    settings.paymentMethods?.coordinate?.fieldConfig?.clientNote || ''
  );

  const [yapePlinActive, setYapePlinActive] = useState<boolean>(
    settings.paymentMethods?.yapePlin?.isActive ?? true
  );
  const [yapePlinPhone, setYapePlinPhone] = useState<string>(
    settings.paymentMethods?.yapePlin?.phone || settings.whatsappNumber || ''
  );
  const [yapePlinHolder, setYapePlinHolder] = useState<string>(
    settings.paymentMethods?.yapePlin?.holderName || settings.businessName || ''
  );
  const [yapePlinOption, setYapePlinOption] = useState<PaymentAdjustmentOption>(
    settings.paymentMethods?.yapePlin?.fieldConfig?.option || 'Ninguna opción'
  );
  const [yapePlinUnit, setYapePlinUnit] = useState<'S/' | '%'>(
    settings.paymentMethods?.yapePlin?.fieldConfig?.unit === '%' ? '%' : 'S/'
  );
  const [yapePlinAmount, setYapePlinAmount] = useState(
    settings.paymentMethods?.yapePlin?.fieldConfig?.amount || ''
  );
  const [yapePlinNote, setYapePlinNote] = useState(
    settings.paymentMethods?.yapePlin?.fieldConfig?.clientNote || ''
  );

  const [transferBankName, setTransferBankName] = useState<string>(
    settings.paymentMethods?.transfer?.bankName || 'BCP'
  );
  const [transferAccountHolder, setTransferAccountHolder] = useState<string>(
    settings.paymentMethods?.transfer?.accountHolder || ''
  );
  const [transferAccountNumber, setTransferAccountNumber] = useState<string>(
    settings.paymentMethods?.transfer?.accountNumber || ''
  );
  const [transferCciOrAlias, setTransferCciOrAlias] = useState<string>(
    settings.paymentMethods?.transfer?.cciOrAlias || ''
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
  const [newCouponValue, setNewCouponValue] = useState<number>(50);
  const [newCouponMin, setNewCouponMin] = useState<number>(0);
  const [newCouponExpDate, setNewCouponExpDate] = useState<string>('');

  const triggerSaveNotification = async () => {
    setErrorMessage('');
    const updatedPaymentMethods: PaymentMethodsConfig = {
      ...paymentMethods,
      cash: {
        ...paymentMethods.cash,
        isActive: cashActive,
        fieldConfig: {
          option: cashActive ? cashOption : 'Ninguna opción',
          unit: cashUnit,
          amount: (cashActive && cashOption !== 'Ninguna opción') ? cashAmount : '',
          clientNote: cashActive ? cashNote : '',
        },
      },
      transfer: {
        ...paymentMethods.transfer,
        isActive: transferActive,
        bankName: transferActive ? transferBankName : '',
        accountHolder: transferActive ? transferAccountHolder : '',
        accountNumber: transferActive ? transferAccountNumber : '',
        cciOrAlias: transferActive ? transferCciOrAlias : '',
        fieldConfig: {
          option: transferActive ? transferOption : 'Ninguna opción',
          unit: transferUnit,
          amount: (transferActive && transferOption !== 'Ninguna opción') ? transferAmount : '',
          clientNote: transferActive ? transferNote : '',
        },
      },
      coordinate: {
        ...paymentMethods.coordinate,
        isActive: coordinateActive,
        fieldConfig: {
          option: coordinateActive ? coordinateOption : 'Ninguna opción',
          unit: coordinateUnit,
          amount: (coordinateActive && coordinateOption !== 'Ninguna opción') ? coordinateAmount : '',
          clientNote: coordinateActive ? coordinateNote : '',
        },
      },
      yapePlin: {
        ...paymentMethods.yapePlin,
        isActive: yapePlinActive,
        phone: yapePlinActive ? yapePlinPhone : '',
        holderName: yapePlinActive ? yapePlinHolder : '',
        fieldConfig: {
          option: yapePlinActive ? yapePlinOption : 'Ninguna opción',
          unit: yapePlinUnit,
          amount: (yapePlinActive && yapePlinOption !== 'Ninguna opción') ? yapePlinAmount : '',
          clientNote: yapePlinActive ? yapePlinNote : '',
        },
      },
    };
    setPaymentMethods(updatedPaymentMethods);

    const sanitizedOrderFields = orderFields.map(f => ({
      ...f,
      isRequired: f.isActive ? f.isRequired : false,
      clientNote: f.isActive ? (f.clientNote || '') : '',
    }));

    const res: any = await onUpdateSettings({
      businessName,
      username,
      description,
      whatsappNumber,
      isWhatsappVerified,
      personalPhone,
      isPersonalPhoneVerified,
      address,
      highlightMessage,
      category,
      keywords,
      country,
      isDisabled: isAccountDisabled,
      hasBusinessHours,
      businessHoursTimezone,
      businessHoursSchedule,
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
      orderFields: sanitizedOrderFields,
      paymentMethods: updatedPaymentMethods,
      coupons,
      minOrder,
    });

    if (res && res.success === false) {
      setErrorMessage(res.error || 'No se pudieron guardar los cambios.');
      setTimeout(() => setErrorMessage(''), 6000);
      return;
    }

    if (res?.newUsername) {
      setUsername(res.newUsername);
    }

    setHasUnsavedFieldChanges(false);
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
    const toDelete = coupons.find((c) => c.id === id);
    const updated = coupons.filter((c) => c.id !== id);
    setCoupons(updated);
    onUpdateSettings({ coupons: updated });
    if (toDelete) {
      deleteCouponFromSupabase(toDelete.id || toDelete.code, username);
    }
  };

  const handleToggleCoupon = (id: string) => {
    const updated = coupons.map((c) => (c.id === id ? { ...c, isActive: !c.isActive } : c));
    setCoupons(updated);
    onUpdateSettings({ coupons: updated });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Horizontal Subtabs Scrollbar */}
      <SubTabsNav<ConfiguracionSubTab>
        activeTab={activeSubTab}
        onChange={handleSubTabChange}
        tabs={[
          { id: 'informacion-general', label: 'Información general' },
          { id: 'cuenta', label: 'Cuenta' },
          { id: 'personalizacion', label: 'Personalización' },
          { id: 'campos-adicionales', label: 'Campos adicionales' },
          { id: 'metodos-pago', label: 'Métodos de pago' },
          { id: 'cupones', label: 'Cupones y monto mínimo por pedido' },
        ]}
      />

      {/* Save Toast notification matching image 5 */}
      {savedSuccess && (
        <div className="fixed top-5 right-5 z-50 bg-[#10b981] text-white px-4 py-3 rounded-md shadow-2xl text-xs font-medium flex items-center gap-3 animate-fade-in border border-emerald-400/40">
          <div className="w-5 h-5 rounded-full border-2 border-white flex items-center justify-center shrink-0">
            <IoCheckmarkOutline className="w-3.5 h-3.5 stroke-[3]" />
          </div>
          <div>
            <div className="font-bold text-xs leading-tight">Cambios guardados con éxito</div>
          </div>
        </div>
      )}

      {/* Error Toast notification */}
      {errorMessage && (
        <div className="fixed top-5 right-5 z-50 bg-[#dc2626] text-white px-4 py-3 rounded-md shadow-2xl text-xs font-medium flex items-center gap-3 animate-fade-in border border-rose-400/40">
          <div className="w-5 h-5 rounded-full border-2 border-white flex items-center justify-center shrink-0 font-bold text-xs">
            !
          </div>
          <div>
            <div className="font-bold text-xs leading-tight">Error al guardar</div>
            <div className="text-[11px] text-rose-100 mt-0.5">{errorMessage}</div>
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
              className="px-5 py-2 text-xs font-bold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded-md transition-colors shadow-2xs cursor-pointer"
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
                    https://lidini.com/
                  </span>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-transparent outline-none"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Tu dirección será: https://lidini.com/{username || 'mitienda'}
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
                    onClick={() => {
                      const next = !isWhatsappVerified;
                      setIsWhatsappVerified(next);
                      onUpdateSettings({ whatsappNumber, isWhatsappVerified: next });
                    }}
                    className={`px-4 py-2 text-xs font-semibold rounded transition-colors cursor-pointer ${
                      isWhatsappVerified
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'bg-[#1b4d3e] text-white hover:bg-[#164034]'
                    }`}
                  >
                    {isWhatsappVerified ? '✓ Verificado' : 'Verificar'}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Código país + teléfono. Ej: 51987654321 (Perú)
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
                    onClick={() => {
                      const next = !isPersonalPhoneVerified;
                      setIsPersonalPhoneVerified(next);
                      onUpdateSettings({ personalPhone, isPersonalPhoneVerified: next });
                    }}
                    className={`px-4 py-2 text-xs font-semibold rounded transition-colors cursor-pointer ${
                      isPersonalPhoneVerified
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'bg-[#1b4d3e] text-white hover:bg-[#164034]'
                    }`}
                  >
                    {isPersonalPhoneVerified ? '✓ Verificado' : 'Verificar'}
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
                    className="w-full px-3 py-2.5 bg-[#edf2f7] rounded-md text-xs outline-none cursor-pointer font-semibold text-slate-800"
                  >
                    <option value="Perú">Perú 🇵🇪</option>
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Moneda oficial de la plataforma: Soles (PEN). Precios, saldo y pagos fijados en PEN.
                  </p>
                </div>
              </div>

              {/* Section: Horario de atención (image.png, image (1).png, image (2).png) */}
              <div className="pt-6 border-t border-slate-200 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-slate-900">
                    Mi tienda tiene horario de atención
                  </h3>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-4">
                    <input
                      type="checkbox"
                      checked={hasBusinessHours}
                      onChange={(e) => setHasBusinessHours(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-12 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#2563eb]"></div>
                  </label>
                </div>

                <p className="text-xs sm:text-sm text-slate-500 leading-relaxed -mt-2">
                  Si lo desactivas, tu tienda estará disponible a toda hora. Los días que no configures quedarán abiertos las 24 horas.
                </p>

                {hasBusinessHours && (
                  <div className="pt-2 space-y-3">
                    <div className="text-xs sm:text-sm font-normal text-slate-600">
                      Zona horaria: <span className="font-semibold text-slate-800">{businessHoursTimezone}</span>
                    </div>

                    <div className="space-y-3">
                      {businessHoursSchedule.map((dayItem) => {
                        const isConHorarios = dayItem.mode === 'con-horarios';
                        const isAbierto24h = dayItem.mode === 'abierto-24h';
                        const isCerrado = dayItem.mode === 'cerrado';

                        return (
                          <div
                            key={dayItem.day}
                            className="bg-white rounded-lg border border-slate-200/90 p-3.5 sm:p-4 shadow-2xs space-y-3 transition-all"
                          >
                            {/* Day Header & Segmented control */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <span className="font-bold text-slate-900 text-sm sm:text-base">
                                {dayItem.day}
                              </span>

                              {/* Segmented control matching image.png */}
                              <div className="inline-flex rounded-md border border-slate-200 overflow-hidden bg-white text-xs sm:text-sm font-semibold shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleDayModeChange(dayItem.day, 'con-horarios')}
                                  className={`px-3 py-1.5 transition-colors cursor-pointer border-r border-slate-200 ${
                                    isConHorarios
                                      ? 'bg-[#1b4d3e] text-white'
                                      : 'text-slate-800 hover:bg-slate-50'
                                  }`}
                                >
                                  Con horarios
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDayModeChange(dayItem.day, 'abierto-24h')}
                                  className={`px-3 py-1.5 transition-colors cursor-pointer border-r border-slate-200 ${
                                    isAbierto24h
                                      ? 'bg-[#1b4d3e] text-white'
                                      : 'text-slate-800 hover:bg-slate-50'
                                  }`}
                                >
                                  Abierto 24 h
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDayModeChange(dayItem.day, 'cerrado')}
                                  className={`px-3 py-1.5 transition-colors cursor-pointer ${
                                    isCerrado
                                      ? 'bg-[#1b4d3e] text-white'
                                      : 'text-slate-800 hover:bg-slate-50'
                                  }`}
                                >
                                  Cerrado
                                </button>
                              </div>
                            </div>

                            {/* When Con horarios is selected, show time ranges and add button (image (1).png) */}
                            {isConHorarios && (
                              <div className="pt-2 space-y-2.5">
                                {/* Labels */}
                                <div className="grid grid-cols-2 gap-3 max-w-[280px] sm:max-w-[320px]">
                                  <span className="text-xs font-bold text-slate-900">
                                    Apertura
                                  </span>
                                  <span className="text-xs font-bold text-slate-900">
                                    Cierre
                                  </span>
                                </div>

                                {/* Ranges */}
                                <div className="space-y-2">
                                  {dayItem.ranges.map((range) => (
                                    <div
                                      key={range.id}
                                      className="flex items-center gap-2 max-w-[340px] sm:max-w-[380px]"
                                    >
                                      {/* Apertura input */}
                                      <div className="flex-1 flex items-center justify-between bg-[#f1f5f9] hover:bg-slate-200/60 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#1b4d3e]/20 rounded-md px-3 py-2 transition-all">
                                        <input
                                          type="time"
                                          value={range.open}
                                          onChange={(e) =>
                                            handleRangeChange(dayItem.day, range.id, 'open', e.target.value)
                                          }
                                          className="w-full bg-transparent text-sm font-semibold text-slate-900 outline-none cursor-pointer"
                                        />
                                        <IoTimeOutline className="w-4 h-4 text-slate-800 pointer-events-none shrink-0 ml-1" />
                                      </div>

                                      {/* Cierre input */}
                                      <div className="flex-1 flex items-center justify-between bg-[#f1f5f9] hover:bg-slate-200/60 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#1b4d3e]/20 rounded-md px-3 py-2 transition-all">
                                        <input
                                          type="time"
                                          value={range.close}
                                          onChange={(e) =>
                                            handleRangeChange(dayItem.day, range.id, 'close', e.target.value)
                                          }
                                          className="w-full bg-transparent text-sm font-semibold text-slate-900 outline-none cursor-pointer"
                                        />
                                        <IoTimeOutline className="w-4 h-4 text-slate-800 pointer-events-none shrink-0 ml-1" />
                                      </div>

                                      {/* Trash remove range button */}
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveRange(dayItem.day, range.id)}
                                        className="p-1.5 text-slate-400 hover:text-red-500 rounded transition-colors cursor-pointer shrink-0 ml-1"
                                        title="Eliminar rango"
                                      >
                                        <IoTrashOutline className="w-4 h-4" />
                                      </button>
                                    </div>
                                  ))}
                                </div>

                                {/* Button + Añadir rango */}
                                <button
                                  type="button"
                                  onClick={() => handleAddRange(dayItem.day)}
                                  className="w-full py-2 bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 rounded-md text-center text-xs sm:text-sm font-bold text-slate-900 transition-colors cursor-pointer mt-1"
                                >
                                  + Añadir rango
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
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
                      LOGO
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
          SUBTAB 2: CUENTA (screenshots image_a6da977e.png, image_a41cfbe3.png, image_e9bdd890.png)
          ======================================================== */}
      {activeSubTab === 'cuenta' && (
        <div className="space-y-6 max-w-xl text-xs text-slate-800 animate-fade-in">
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
                className="flex-1 px-3 py-2 bg-[#edf2f7] rounded-md text-sm outline-none text-slate-700 font-normal"
              />
              <button
                type="button"
                onClick={() => {
                  setEmailChangeNew('');
                  setEmailChangePassword('');
                  setEmailChangeError(null);
                  setEmailChangeSentTo(null);
                  setShowEmailModal(true);
                }}
                className="px-4 py-2 bg-[#1b4d3e] text-white text-xs font-semibold rounded hover:bg-[#164034] transition-colors cursor-pointer"
              >
                Modificar
              </button>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-6 space-y-6">
            {/* Warning banner matching image_a6da977e.png */}
            {isAccountDisabled && (
              <div className="bg-[#edf2f7] rounded-lg p-4 flex items-center gap-3 border border-slate-200">
                <div className="w-5 h-5 rounded-full bg-amber-400 text-slate-900 font-bold flex items-center justify-center shrink-0 text-xs shadow-xs">
                  !
                </div>
                <p className="text-xs font-bold text-slate-800 leading-snug">
                  Tu cuenta se encuentra deshabilitada y tus clientes no pueden acceder a ella para hacer pedidos.
                </p>
              </div>
            )}

            {/* Habilitar / Deshabilitar cuenta section matching image_a6da977e.png */}
            <div className="space-y-2">
              <h3 className="text-lg font-bold text-slate-900">
                {isAccountDisabled ? 'Habilitar cuenta' : 'Deshabilitar cuenta'}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isAccountDisabled
                  ? 'Tu cuenta estará visible para tus clientes y podrás continuar accediendo al Panel Administrador.'
                  : 'Al deshabilitar tu cuenta, tu tienda NO será visible para los clientes. Sin embargo, podrás continuar accediendo al Panel Administrador y volver a habilitarla cuando desees.'}
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (isAccountDisabled) {
                      setShowEnableAccountModal(true);
                    } else {
                      setShowDisableAccountModal(true);
                    }
                  }}
                  className={`px-5 py-2.5 rounded border text-xs font-semibold cursor-pointer transition-colors ${
                    isAccountDisabled
                      ? 'border-[#1b4d3e] text-[#1b4d3e] bg-white hover:bg-emerald-50'
                      : 'border-rose-300 text-rose-700 bg-rose-50 hover:bg-rose-100'
                  }`}
                >
                  {isAccountDisabled ? 'Habilitar cuenta' : 'Deshabilitar cuenta'}
                </button>
              </div>
            </div>
          </div>

          {/* Modal Cambiar E-mail matching image_a41cfbe3.png */}
          {showEmailModal && (
            <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
              <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 relative space-y-4 animate-scale-in text-xs">
                <button
                  onClick={() => setShowEmailModal(false)}
                  className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded border border-slate-200"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>

                <h3 className="text-lg font-bold text-slate-900">
                  Cambiar e-mail
                </h3>
                <p className="text-xs text-slate-700 leading-relaxed">
                  Tu e-mail actual es <span className="font-semibold">{email}</span>
                </p>

                {emailChangeSentTo ? (
                  <div className="space-y-4 pt-1">
                    <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs space-y-1.5">
                      <p className="font-bold">Revisa tu correo para confirmar el cambio</p>
                      <p>
                        Enviamos un enlace de confirmación a <span className="font-semibold">{emailChangeSentTo}</span>.
                        Tu correo de acceso cambiará cuando lo confirmes; hasta entonces sigues ingresando con el actual.
                      </p>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setShowEmailModal(false)}
                        className="px-5 py-2 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded cursor-pointer text-xs transition-colors shadow-2xs"
                      >
                        Entendido
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                <div className="space-y-3.5 pt-1">
                  <div>
                    <label className="block font-semibold text-slate-800 mb-1">
                      Nuevo e-mail <span className="text-emerald-600 font-bold">*</span>
                    </label>
                    <input
                      type="email"
                      value={emailChangeNew}
                      onChange={(e) => setEmailChangeNew(e.target.value)}
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded text-xs outline-none text-slate-800 border border-transparent focus:border-slate-300 focus:bg-white"
                      required
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-800 mb-1">
                      Contraseña actual <span className="text-emerald-600 font-bold">*</span>
                    </label>
                    <input
                      type="password"
                      value={emailChangePassword}
                      onChange={(e) => setEmailChangePassword(e.target.value)}
                      placeholder="••••••••••••••"
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded text-xs outline-none text-slate-800 border border-transparent focus:border-slate-300 focus:bg-white"
                      required
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Ingresá la contraseña que utilizaste para ingresar
                    </p>
                  </div>
                </div>

                {emailChangeError && (
                  <p className="text-[11px] font-semibold text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
                    {emailChangeError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowEmailModal(false)}
                    className="px-4 py-2 bg-[#edf2f7] text-slate-700 font-bold rounded hover:bg-slate-200 cursor-pointer text-xs transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={emailChangeLoading}
                    onClick={handleChangeAccountEmail}
                    className="px-5 py-2 bg-[#1b4d3e] hover:bg-[#164034] disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold rounded cursor-pointer text-xs transition-colors shadow-2xs"
                  >
                    {emailChangeLoading ? 'Verificando...' : 'Guardar'}
                  </button>
                </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Modal Habilitar Cuenta matching image_e9bdd890.png and image_44cbb6b6.png */}
          {showEnableAccountModal && (
            <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
              <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 relative space-y-4 animate-scale-in text-xs">
                <button
                  onClick={() => setShowEnableAccountModal(false)}
                  className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded border border-slate-200"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>

                <h3 className="text-lg font-bold text-slate-900">
                  Habilitar cuenta
                </h3>
                <p className="text-xs text-slate-700 leading-relaxed">
                  Vuelve a habilitar tu cuenta para que tus clientes puedan acceder a ella y hacer pedidos.
                </p>

                <div className="flex items-center justify-end gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowEnableAccountModal(false)}
                    className="px-5 py-2 bg-[#edf2f7] text-slate-700 font-bold rounded hover:bg-slate-200 cursor-pointer text-xs transition-colors"
                  >
                    Volver
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setIsAccountDisabled(false);
                      await toggleStoreDisabledStatus(username, false);
                      await onUpdateSettings({ isDisabled: false });
                      setShowEnableAccountModal(false);
                      setSavedSuccess(true);
                      setTimeout(() => setSavedSuccess(false), 2500);
                    }}
                    className="px-5 py-2 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded cursor-pointer text-xs transition-colors shadow-2xs"
                  >
                    Habilitar
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Modal Deshabilitar Cuenta */}
          {showDisableAccountModal && (
            <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
              <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 relative space-y-4 animate-scale-in text-xs">
                <button
                  onClick={() => setShowDisableAccountModal(false)}
                  className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded border border-slate-200"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>

                <h3 className="text-lg font-bold text-slate-900">
                  Deshabilitar cuenta
                </h3>
                <p className="text-xs text-slate-700 leading-relaxed">
                  Al deshabilitar tu cuenta, tu tienda NO será visible para tus clientes y no podrán hacer pedidos hasta que la vuelvas a habilitar.
                </p>

                <div className="flex items-center justify-end gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowDisableAccountModal(false)}
                    className="px-5 py-2 bg-[#edf2f7] text-slate-700 font-bold rounded hover:bg-slate-200 cursor-pointer text-xs transition-colors"
                  >
                    Volver
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setIsAccountDisabled(true);
                      await toggleStoreDisabledStatus(username, true);
                      await onUpdateSettings({ isDisabled: true });
                      setShowDisableAccountModal(false);
                      setSavedSuccess(true);
                      setTimeout(() => setSavedSuccess(false), 2500);
                    }}
                    className="px-5 py-2 bg-rose-700 hover:bg-rose-800 text-white font-bold rounded cursor-pointer text-xs transition-colors shadow-2xs"
                  >
                    Deshabilitar
                  </button>
                </div>
              </div>
            </div>
          )}

        </div>
      )}

      {/* ========================================================
          SUBTAB 3: PERSONALIZACIÓN (screenshots 26, 27, 28)
          ======================================================== */}
      {activeSubTab === 'personalizacion' && (
        <div className="space-y-8 max-w-2xl text-xs text-slate-800">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Diseño</h2>
              <p className="text-xs text-slate-600 mt-1">Personaliza tu cuenta Lidini</p>
            </div>
            <button
              onClick={triggerSaveNotification}
              className="px-5 py-2 text-xs font-bold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded-md transition-colors shadow-2xs cursor-pointer"
            >
              Guardar
            </button>
          </div>

          {/* Logo e imagen de cabecera */}
          <div>
            <div className="mb-3">
              <span className="font-bold text-xs text-slate-900">Logo e imagen de cabecera</span>
            </div>

            {/* Hidden file inputs */}
            <input
              type="file"
              ref={bannerFileRef}
              accept="image/*"
              onChange={handleBannerFileChange}
              className="hidden"
            />
            <input
              type="file"
              ref={logoFileRef}
              accept="image/*"
              onChange={handleLogoFileChange}
              className="hidden"
            />

            <div className="space-y-4 mb-6">
              <div className="relative">
                {bannerUrl ? (
                  <div className="w-full h-36 rounded-xl overflow-hidden relative border border-slate-200">
                    <img src={bannerUrl} alt="Portada" className="w-full h-full object-cover" />
                    <button
                      onClick={handleRemoveBanner}
                      className="absolute top-2 right-2 px-2 py-1 bg-black/60 text-white rounded text-[10px] hover:bg-black cursor-pointer"
                    >
                      Quitar portada
                    </button>
                  </div>
                ) : (
                  <div 
                    onClick={() => bannerFileRef.current?.click()}
                    className="w-full h-44 bg-[#edf2f7] border border-dashed border-slate-400 rounded-lg flex flex-col items-center justify-center text-slate-600 cursor-pointer hover:bg-slate-200/80 transition-colors"
                  >
                    <span className="text-xl font-light mb-0.5 text-slate-800">+</span>
                    <span className="text-xs font-normal text-slate-800">Subir imagen</span>
                    <span className="text-[11px] text-slate-600 mt-0.5 font-normal">1120 x 224</span>
                  </div>
                )}

                {/* Overlapping circular logo uploader matching image_366093a3.png */}
                <div className="absolute -bottom-8 left-8">
                  {logoUrl ? (
                    <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-white shadow-lg relative bg-white">
                      <img src={logoUrl} alt="Logo" className="w-full h-full object-cover" />
                      <button
                        onClick={handleRemoveLogo}
                        className="absolute inset-0 bg-black/50 text-white text-[9px] font-bold flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity cursor-pointer"
                      >
                        Quitar
                      </button>
                    </div>
                  ) : (
                    <div 
                      onClick={() => logoFileRef.current?.click()}
                      className="w-20 h-20 rounded-full bg-white border border-dashed border-slate-400 shadow-sm flex flex-col items-center justify-center text-slate-700 cursor-pointer hover:bg-slate-50"
                    >
                      <span className="text-base font-light text-slate-800">+</span>
                      <span className="text-[10px] text-slate-800 text-center leading-tight">Subir logo<br/>600 x 600</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="h-6" />
            </div>
          </div>

          {/* Color principal matching image_366093a3.png and image_4ad9bf3b.png */}
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-2">
              Color principal <span className="text-emerald-600 font-bold">*</span>
            </label>
            <div className="flex items-center gap-2.5 flex-wrap">
              {colorPalette.map((col) => {
                const isSelected = selectedColor === col.hex;
                return (
                  <button
                    key={col.hex}
                    type="button"
                    onClick={() => setSelectedColor(col.hex)}
                    style={{ backgroundColor: col.hex }}
                    className={`w-9 h-9 rounded-lg transition-all cursor-pointer relative ${
                      isSelected
                        ? 'ring-4 ring-[#00b4d8]/40 shadow-md scale-105 border-2 border-white'
                        : 'hover:scale-105 border border-black/10'
                    }`}
                    title={col.name}
                  />
                );
              })}
            </div>
          </div>

          {/* Modo oscuro matching image_600c044a.png */}
          <div className="space-y-1 pt-1">
            <span className="block text-xs font-bold text-slate-900">Modo oscuro</span>
            <div className="flex items-center gap-3">
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDarkMode}
                  onChange={(e) => setIsDarkMode(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-8 h-4 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
              </label>
            </div>
            <p className="text-[11px] text-slate-500">
              Tu tienda se muestra con fondo oscuro. Tus clientes pueden cambiarlo desde la tienda.
            </p>
          </div>

          {/* Ocultar decimales matching image_600c044a.png */}
          <div className="space-y-1">
            <span className="block text-xs font-bold text-slate-900">Ocultar decimales</span>
            <div className="flex items-center gap-3">
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideDecimals}
                  onChange={(e) => setHideDecimals(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-8 h-4 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
              </label>
            </div>
            <p className="text-[11px] text-slate-500">
              Tus clientes ven los precios de tu tienda sin decimales.
            </p>
          </div>

          {/* Estructura Section matching screenshot image_600c044a.png, image_94322891.png */}
          <div className="pt-6 border-t border-slate-200 space-y-6">
            <div>
              <h3 className="text-xl font-bold text-slate-900">Estructura</h3>
              <p className="text-xs text-slate-600 mt-1">
                Elige la mejor forma de mostrar tus productos.
              </p>
            </div>

            {/* Agrupación */}
            <div>
              <span className="block text-xs font-bold text-slate-900 mb-2">
                Agrupación <span className="text-emerald-600 font-bold">*</span>
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Fluida */}
                <div
                  onClick={() => setGroupingMode('fluida')}
                  className={`bg-[#edf2f7] p-4 rounded-xl border transition-all cursor-pointer flex flex-col items-center text-center ${
                    groupingMode === 'fluida' ? 'border-[#1b4d3e]' : 'border-transparent'
                  }`}
                >
                  <div className="w-full bg-slate-400 h-2.5 rounded-sm mb-3" />
                  <div className="grid grid-cols-2 gap-2 w-full mb-4">
                    <div className="bg-slate-400 h-12 rounded-sm" />
                    <div className="bg-slate-400 h-12 rounded-sm" />
                  </div>
                  <span className="text-xs font-normal text-slate-900">Fluida</span>
                  <div className="w-5 h-5 rounded-full border-2 border-slate-300 bg-white mt-2 flex items-center justify-center">
                    {groupingMode === 'fluida' && <div className="w-2.5 h-2.5 rounded-full bg-[#164e43]" />}
                  </div>
                </div>

                {/* Colapsada matching image_600c044a.png */}
                <div
                  onClick={() => setGroupingMode('colapsada')}
                  className={`bg-[#edf2f7] p-4 rounded-xl border transition-all cursor-pointer flex flex-col items-center text-center ${
                    groupingMode === 'colapsada' ? 'border-[#1b4d3e]' : 'border-transparent'
                  }`}
                >
                  <div className="space-y-1.5 w-full mb-4">
                    <div className="bg-slate-400 h-4 rounded-sm flex items-center justify-between px-2 text-[9px] text-slate-600">
                      <span className="w-12 h-1 bg-slate-300 rounded" />
                      <span className="text-[8px] text-slate-700">▼</span>
                    </div>
                    <div className="bg-slate-400 h-4 rounded-sm flex items-center justify-between px-2 text-[9px] text-slate-600">
                      <span className="w-12 h-1 bg-slate-300 rounded" />
                      <span className="text-[8px] text-slate-700">▼</span>
                    </div>
                    <div className="bg-slate-400 h-4 rounded-sm flex items-center justify-between px-2 text-[9px] text-slate-600">
                      <span className="w-12 h-1 bg-slate-300 rounded" />
                      <span className="text-[8px] text-slate-700">▼</span>
                    </div>
                  </div>
                  <span className="text-xs font-normal text-slate-900">Colapsada</span>
                  <div className="w-5 h-5 rounded-full border-2 border-[#164e43] bg-white mt-2 flex items-center justify-center">
                    {groupingMode === 'colapsada' ? (
                      <div className="w-2.5 h-2.5 rounded-full bg-[#164e43]" />
                    ) : null}
                  </div>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-slate-500 leading-relaxed">
                La agrupación fluída muestra todas las categorías con sus productos, una debajo de otra. La colapsada sólo enseña la lista de categorías y es ideal si tienes más de 50 productos.
              </p>
            </div>

            {/* Bloque matching image_94322891.png */}
            <div>
              <span className="block text-xs font-bold text-slate-900 mb-2">
                Bloque <span className="text-emerald-600 font-bold">*</span>
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Vertical */}
                <div
                  onClick={() => setLayoutBlock('vertical')}
                  className={`bg-[#edf2f7] p-4 rounded-xl border transition-all cursor-pointer flex flex-col items-center text-center ${
                    layoutBlock === 'vertical' ? 'border-[#1b4d3e]' : 'border-transparent'
                  }`}
                >
                  <div className="grid grid-cols-3 gap-1.5 w-full mb-4">
                    <div className="bg-slate-400 h-14 rounded-sm flex flex-col justify-end p-0.5">
                      <div className="h-4 bg-slate-500/30 rounded-xs" />
                    </div>
                    <div className="bg-slate-400 h-14 rounded-sm flex flex-col justify-end p-0.5">
                      <div className="h-4 bg-slate-500/30 rounded-xs" />
                    </div>
                    <div className="bg-slate-400 h-14 rounded-sm flex flex-col justify-end p-0.5">
                      <div className="h-4 bg-slate-500/30 rounded-xs" />
                    </div>
                  </div>
                  <span className="text-xs font-normal text-slate-900">Vertical</span>
                  <div className="w-5 h-5 rounded-full border-2 border-slate-300 bg-white mt-2 flex items-center justify-center">
                    {layoutBlock === 'vertical' && <div className="w-2.5 h-2.5 rounded-full bg-[#164e43]" />}
                  </div>
                </div>

                {/* Horizontal matching image_94322891.png */}
                <div
                  onClick={() => setLayoutBlock('horizontal')}
                  className={`bg-[#edf2f7] p-4 rounded-xl border transition-all cursor-pointer flex flex-col items-center text-center ${
                    layoutBlock === 'horizontal' ? 'border-[#1b4d3e]' : 'border-transparent'
                  }`}
                >
                  <div className="space-y-1.5 w-full mb-4">
                    <div className="bg-slate-400 h-6 rounded-sm flex items-center p-1">
                      <div className="w-4 h-4 bg-slate-500/30 rounded-xs" />
                    </div>
                    <div className="bg-slate-400 h-6 rounded-sm flex items-center p-1">
                      <div className="w-4 h-4 bg-slate-500/30 rounded-xs" />
                    </div>
                  </div>
                  <span className="text-xs font-normal text-slate-900">Horizontal</span>
                  <div className="w-5 h-5 rounded-full border-2 border-[#164e43] bg-white mt-2 flex items-center justify-center">
                    {layoutBlock === 'horizontal' ? (
                      <div className="w-2.5 h-2.5 rounded-full bg-[#164e43]" />
                    ) : null}
                  </div>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-slate-500 leading-relaxed">
                El diseño vertical está pensado para rubros donde la imagen es central; el horizontal para rubros con muchos productos o donde la descripción es importante.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          SUBTAB 4: CAMPOS ADICIONALES (screenshots image_4b7fd4a4.png, image_dc725896.png, image_9276d562.png, image_dbdd1415.png, image_c7093681.png, image_ac42e9e7.png, image_8f752b09.png)
          ======================================================== */}
      {activeSubTab === 'campos-adicionales' && (
        <div className="space-y-6 max-w-2xl text-xs text-slate-800 animate-fade-in">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Campos adicionales</h2>
              <p className="text-xs text-slate-600 mt-1">
                Solicitá a tus clientes más información al momento de realizar el pedido. Por ejemplo: Forma de pago.
              </p>
            </div>
            <button
              onClick={triggerSaveNotification}
              className="px-5 py-2 text-xs font-bold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded-md transition-colors shadow-2xs cursor-pointer"
            >
              Guardar
            </button>
          </div>

          <div className="space-y-3">
            {orderFields.map((field, idx) => {
              const isExpanded = expandedOrderFieldId === field.id;
              const isPayment = field.name === 'Forma de pago';

              return (
                <div
                  key={field.id}
                  className="bg-white rounded-lg border border-slate-200 overflow-hidden flex shadow-2xs hover:border-slate-300 transition-colors"
                >
                  {/* Left drag handle with 3 vertical dots matching image_4b7fd4a4.png */}
                  <div className="w-8 border-r border-slate-100 flex flex-col items-center justify-center text-slate-400 py-3 shrink-0 bg-[#f8fafc]">
                    <div className="flex flex-col gap-1 cursor-grab" title="Arrastrar para ordenar">
                      <span className="w-1 h-1 rounded-full bg-slate-400" />
                      <span className="w-1 h-1 rounded-full bg-slate-400" />
                      <span className="w-1 h-1 rounded-full bg-slate-400" />
                    </div>
                  </div>

                  {/* Content area */}
                  <div className="flex-1 p-3.5 space-y-2.5">
                    <div 
                      onClick={() => setExpandedOrderFieldId(isExpanded ? null : field.id)}
                      className="flex items-center justify-between cursor-pointer select-none"
                    >
                      <span className="font-bold text-xs text-slate-900">{field.name}</span>
                      <IoChevronDownOutline className={`w-3.5 h-3.5 text-slate-500 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                    </div>

                    {isPayment ? (
                      <p className="text-[11px] text-slate-500">
                        Esta opción podrás modificarla desde - métodos de pago -.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between pt-1">
                          <label className="flex items-center gap-2 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={field.isActive}
                              onChange={(e) => {
                                const active = e.target.checked;
                                const updated = orderFields.map((f, i) =>
                                  i === idx ? { ...f, isActive: active, isRequired: active ? f.isRequired : false } : { ...f }
                                );
                                setOrderFields(updated);
                                setHasUnsavedFieldChanges(true);
                              }}
                              className="w-3.5 h-3.5 rounded text-[#1b4d3e] focus:ring-[#1b4d3e] cursor-pointer"
                            />
                            <span className="text-xs text-slate-700 font-normal">Activar</span>
                          </label>

                          <div className={`flex items-center gap-2 select-none ${!field.isActive ? 'opacity-40 cursor-not-allowed' : ''}`}>
                            <span className="text-xs text-slate-700 font-normal">Obligatorio</span>
                            <label className={`relative inline-flex items-center ${field.isActive ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
                              <input
                                type="checkbox"
                                disabled={!field.isActive}
                                checked={Boolean(field.isActive && field.isRequired)}
                                onChange={(e) => {
                                  if (!field.isActive) return;
                                  const updated = orderFields.map((f, i) =>
                                    i === idx ? { ...f, isRequired: e.target.checked } : { ...f }
                                  );
                                  setOrderFields(updated);
                                  setHasUnsavedFieldChanges(true);
                                }}
                                className="sr-only peer"
                              />
                              <div className="w-8 h-4 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
                            </label>
                          </div>
                        </div>

                        {/* Detalles cuando el campo está expandido */}
                        {isExpanded && (
                          <div className="pt-2 border-t border-slate-100 space-y-2 animate-fade-in">
                            {field.name === 'Método de entrega' ? (
                              <div className="space-y-1 text-[11px] text-slate-600">
                                <span className="font-semibold text-slate-700">Opciones de entrega habilitadas:</span>
                                <div className="flex flex-col gap-1 pl-2">
                                  <span>• Retiro en el comercio</span>
                                  <span>• Envío a domicilio</span>
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                <label className="text-[11px] text-slate-600 font-medium block">
                                  Nota o instrucción para tus clientes (opcional)
                                </label>
                                <input
                                  type="text"
                                  value={field.clientNote || ''}
                                  placeholder="Ej: Solo disponible para entregas en horario comercial..."
                                  onChange={(e) => {
                                    const updated = orderFields.map((f, i) =>
                                      i === idx ? { ...f, clientNote: e.target.value } : { ...f }
                                    );
                                    setOrderFields(updated);
                                    setHasUnsavedFieldChanges(true);
                                  }}
                                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded text-xs text-slate-800 outline-none focus:border-emerald-500 font-normal"
                                />
                              </div>
                            )}

                            {/* Botón para eliminar campos creados por el usuario */}
                            {!['Nombre completo', 'Forma de pago', 'Método de entrega', 'Dirección de envío', 'Aclaraciones del pedido'].includes(field.name) && (
                              <div className="pt-1 flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const fieldToDelete = orderFields[idx];
                                    const updated = orderFields.filter((_, i) => i !== idx);
                                    setOrderFields(updated);
                                    setHasUnsavedFieldChanges(true);
                                    if (fieldToDelete?.name) {
                                      deleteOrderFieldFromSupabase(fieldToDelete.name, username);
                                    }
                                  }}
                                  className="text-rose-600 hover:text-rose-800 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                                >
                                  <IoTrashOutline className="w-3.5 h-3.5" />
                                  <span>Eliminar campo</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* In-creation New Field Card matching image_9276d562.png, image_dbdd1415.png, image_ac42e9e7.png */}
            {addingNewField && (
              <div className="bg-white rounded-lg border border-emerald-400 overflow-visible relative z-20 flex shadow-xs animate-fade-in">
                {/* Left handle */}
                <div className="w-8 border-r border-slate-100 flex flex-col items-center justify-center text-slate-400 py-3 shrink-0 bg-[#f8fafc] rounded-l-lg">
                  <div className="flex flex-col gap-1">
                    <span className="w-1 h-1 rounded-full bg-slate-400" />
                    <span className="w-1 h-1 rounded-full bg-slate-400" />
                    <span className="w-1 h-1 rounded-full bg-slate-400" />
                  </div>
                </div>

                <div className="flex-1 p-4 space-y-3 rounded-r-lg">
                  {/* Header row with pencil and collapse */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 font-bold text-xs text-slate-900">
                      {newFieldEditingName ? (
                        <input
                          type="text"
                          value={newFieldCustomName}
                          onChange={(e) => setNewFieldCustomName(e.target.value)}
                          onBlur={() => setNewFieldEditingName(false)}
                          autoFocus
                          className="px-1.5 py-0.5 bg-slate-100 border border-slate-300 rounded text-xs outline-none font-bold"
                        />
                      ) : (
                        <span onClick={() => setNewFieldEditingName(true)} className="cursor-pointer hover:underline">
                          {newFieldCustomName}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setNewFieldEditingName(!newFieldEditingName)}
                        className="text-slate-500 hover:text-slate-800 cursor-pointer text-xs"
                      >
                        ✏️
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAddingNewField(false)}
                      className="text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      <IoChevronUpOutline className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Format Selection Cards (when not chosen yet) matching image_9276d562.png */}
                  {!newFieldFormatChoice && (
                    <div className="space-y-2">
                      <p className="text-xs text-slate-700 font-medium">¿Qué formato de pregunta necesitas crear?</p>

                      {/* Option 1: Respuesta corta */}
                      <div
                        onClick={() => setNewFieldFormatChoice('Respuesta corta')}
                        className="p-3 bg-[#f0fdf4] hover:bg-emerald-100/60 rounded-lg cursor-pointer transition-colors border border-emerald-200 flex items-start gap-3"
                      >
                        <span className="text-base text-emerald-700">💬</span>
                        <div>
                          <div className="font-bold text-xs text-slate-900">Respuesta corta</div>
                          <div className="text-[11px] text-slate-600">Permite a tus clientes escribir una respuesta corta en el pedido</div>
                        </div>
                      </div>

                      {/* Option 2: Respuesta larga */}
                      <div
                        onClick={() => setNewFieldFormatChoice('Respuesta larga')}
                        className="p-3 bg-[#f0fdf4] hover:bg-emerald-100/60 rounded-lg cursor-pointer transition-colors border border-emerald-200 flex items-start gap-3"
                      >
                        <span className="text-base text-emerald-700">💬</span>
                        <div>
                          <div className="font-bold text-xs text-slate-900">Respuesta larga</div>
                          <div className="text-[11px] text-slate-600">Permite a tus clientes escribir una respuesta larga en el pedido</div>
                        </div>
                      </div>

                      {/* Option 3: Selección única */}
                      <div
                        onClick={() => setNewFieldFormatChoice('Selección única')}
                        className="p-3 bg-[#f0fdf4] hover:bg-emerald-100/60 rounded-lg cursor-pointer transition-colors border border-emerald-200 flex items-start gap-3"
                      >
                        <span className="text-base text-emerald-700">✔</span>
                        <div>
                          <div className="font-bold text-xs text-slate-900">Selección única</div>
                          <div className="text-[11px] text-slate-600">Permite a tus clientes seleccionar una opción de los items que definas</div>
                        </div>
                      </div>

                      {/* Option 4: Nota al cliente */}
                      <div
                        onClick={() => setNewFieldFormatChoice('Nota al cliente')}
                        className="p-3 bg-[#f0fdf4] hover:bg-emerald-100/60 rounded-lg cursor-pointer transition-colors border border-emerald-200 flex items-start gap-3"
                      >
                        <span className="text-base text-emerald-700">📝</span>
                        <div>
                          <div className="font-bold text-xs text-slate-900">Nota al cliente</div>
                          <div className="text-[11px] text-slate-600">Escribe un mensaje para tus clientes</div>
                        </div>
                      </div>

                      {/* Bottom row with Activar and Trash icon matching image_9276d562.png */}
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={newFieldIsActive}
                            onChange={(e) => setNewFieldIsActive(e.target.checked)}
                            className="w-3.5 h-3.5 rounded text-[#1b4d3e] focus:ring-[#1b4d3e]"
                          />
                          <span className="text-xs text-slate-700 font-normal">Activar</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => setAddingNewField(false)}
                          className="text-slate-600 hover:text-rose-600 cursor-pointer p-1"
                        >
                          <IoTrashOutline className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Format Chosen View matching image_dbdd1415.png, image_c7093681.png, image_ac42e9e7.png */}
                  {newFieldFormatChoice && (
                    <div className="space-y-3 animate-fade-in">
                      {/* Format Dropdown Selector */}
                      <div className={`relative ${showFormatDropdown ? 'z-50' : 'z-10'}`}>
                        <button
                          type="button"
                          onClick={() => setShowFormatDropdown(!showFormatDropdown)}
                          className="w-full bg-white border border-blue-500 rounded px-3 py-2 text-xs flex items-center justify-between cursor-pointer ring-1 ring-blue-300"
                        >
                          <span className="text-slate-800">{newFieldFormatChoice}</span>
                          <IoChevronDownOutline className={`w-3.5 h-3.5 text-slate-600 transition-transform ${showFormatDropdown ? 'rotate-180' : ''}`} />
                        </button>

                        {showFormatDropdown && (
                          <div className="absolute left-0 top-full mt-1 w-full bg-white border border-slate-200 rounded-md shadow-2xl py-1 z-50 text-xs">
                            {(['Respuesta corta', 'Respuesta larga', 'Selección única', 'Nota al cliente'] as const).map((fmt) => (
                              <button
                                key={fmt}
                                type="button"
                                onClick={() => {
                                  setNewFieldFormatChoice(fmt);
                                  setShowFormatDropdown(false);
                                }}
                                className={`w-full text-left px-3 py-2 cursor-pointer ${
                                  newFieldFormatChoice === fmt ? 'bg-[#1877f2] text-white font-medium' : 'hover:bg-slate-100 text-slate-800'
                                }`}
                              >
                                {fmt}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {newFieldFormatChoice === 'Nota al cliente' ? (
                        /* Nota al cliente specific input matching image_ac42e9e7.png */
                        <div className="space-y-2">
                          <label className="block text-xs text-slate-700 font-normal">
                            Escribe una nota para tus clientes
                          </label>
                          <div className="bg-[#edf2f7] rounded p-2.5 space-y-1">
                            <input
                              type="text"
                              maxLength={70}
                              value={newFieldNoteText}
                              onChange={(e) => setNewFieldNoteText(e.target.value)}
                              placeholder="Nota al cliente"
                              className="w-full bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400 font-normal"
                            />
                            <div className="text-right text-[11px] text-slate-500 font-mono">
                              {newFieldNoteText.length}/70
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                            <label className="flex items-center gap-2 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={newFieldIsActive}
                                onChange={(e) => setNewFieldIsActive(e.target.checked)}
                                className="w-3.5 h-3.5 rounded text-[#1b4d3e] focus:ring-[#1b4d3e]"
                              />
                              <span className="text-xs text-slate-700 font-normal">Activar</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                setAddingNewField(false);
                                setNewFieldFormatChoice(null);
                              }}
                              className="text-slate-600 hover:text-rose-600 cursor-pointer p-1"
                            >
                              <IoTrashOutline className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        /* Short/Long text matching image_dbdd1415.png */
                        <div className="space-y-3">
                          <div className="border-t border-slate-200" />
                          <div className="space-y-1.5">
                            <label className="text-[11px] text-slate-600 font-medium block">
                              Nota o instrucción para tus clientes (opcional)
                            </label>
                            <input
                              type="text"
                              maxLength={70}
                              value={newFieldNoteText}
                              onChange={(e) => setNewFieldNoteText(e.target.value)}
                              placeholder="Ej: Solo disponible para entregas en horario comercial..."
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded text-xs text-slate-800 outline-none focus:border-emerald-500 font-normal"
                            />
                            <div className="text-right text-[10px] text-slate-400 font-mono">
                              {newFieldNoteText.length}/70
                            </div>
                          </div>
                          <div className="border-t border-slate-200" />

                          <div className="flex items-center justify-between pt-1">
                            <label className="flex items-center gap-2 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={newFieldIsActive}
                                onChange={(e) => setNewFieldIsActive(e.target.checked)}
                                className="w-3.5 h-3.5 rounded text-[#1b4d3e] focus:ring-[#1b4d3e]"
                              />
                              <span className="text-xs text-slate-700 font-normal">Activar</span>
                            </label>

                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => {
                                  setAddingNewField(false);
                                  setNewFieldFormatChoice(null);
                                }}
                                className="text-slate-600 hover:text-rose-600 cursor-pointer p-1"
                              >
                                <IoTrashOutline className="w-4 h-4" />
                              </button>
                              <span className="text-slate-300">|</span>
                              <div className="flex items-center gap-2 select-none">
                                <span className="text-xs text-slate-700 font-normal">Obligatorio</span>
                                <label className="relative inline-flex items-center cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={newFieldIsRequired}
                                    onChange={(e) => setNewFieldIsRequired(e.target.checked)}
                                    className="sr-only peer"
                                  />
                                  <div className="w-8 h-4 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
                                </label>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Confirm add field button */}
                      <div className="pt-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            const newId = `f-${Date.now()}`;
                            const newObj: OrderField = {
                              id: newId,
                              name: newFieldCustomName || 'Nuevo Campo',
                              isActive: newFieldIsActive,
                              isRequired: newFieldIsRequired,
                              type: newFieldFormatChoice === 'Respuesta larga' 
                                ? 'textarea' 
                                : newFieldFormatChoice === 'Selección única' 
                                ? 'radio' 
                                : newFieldFormatChoice === 'Nota al cliente' 
                                ? 'note' 
                                : 'text',
                              clientNote: newFieldNoteText || undefined,
                            };
                            setOrderFields([...orderFields, newObj]);
                            setAddingNewField(false);
                            setNewFieldFormatChoice(null);
                            setNewFieldCustomName('Nuevo Campo');
                            setNewFieldNoteText('');
                            setHasUnsavedFieldChanges(true);
                          }}
                          className="px-4 py-1.5 bg-[#1b4d3e] text-white rounded text-xs font-bold hover:bg-[#164034] cursor-pointer"
                        >
                          Crear Campo
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Button: + Agregar campo with dashed border matching image_dc725896.png */}
            <button
              type="button"
              onClick={() => {
                setAddingNewField(true);
                setNewFieldFormatChoice(null);
                setNewFieldCustomName('Nuevo Campo');
                setNewFieldIsActive(false);
                setNewFieldIsRequired(false);
                setNewFieldNoteText('');
              }}
              className="w-full py-2.5 px-4 border border-dashed border-emerald-600 rounded-md text-emerald-800 text-xs font-normal flex items-center justify-between hover:bg-emerald-50/50 transition-colors cursor-pointer mt-3"
            >
              <span>Agregar campo</span>
              <span className="text-base font-bold">+</span>
            </button>
          </div>

          {/* Modal Cambios sin guardar matching image_8f752b09.png */}
          {showUnsavedModal && (
            <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
              <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 relative space-y-4 animate-scale-in text-xs">
                <button
                  onClick={() => setShowUnsavedModal(false)}
                  className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded border border-slate-200"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>

                <h3 className="text-lg font-bold text-slate-900">
                  Cambios sin guardar
                </h3>
                <p className="text-xs text-slate-700 leading-relaxed">
                  Si sales ahora, perderás los últimos cambios realizados. ¡Guarda los cambios para no perder tu trabajo!
                </p>

                <div className="flex items-center justify-end gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowUnsavedModal(false);
                      setHasUnsavedFieldChanges(false);
                      if (pendingSubTabChange) {
                        setActiveSubTab(pendingSubTabChange);
                        setPendingSubTabChange(null);
                      }
                    }}
                    className="px-4 py-2 bg-[#edf2f7] text-slate-700 font-bold rounded hover:bg-slate-200 cursor-pointer text-xs transition-colors"
                  >
                    Descartar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerSaveNotification();
                      setShowUnsavedModal(false);
                      setHasUnsavedFieldChanges(false);
                      if (pendingSubTabChange) {
                        setActiveSubTab(pendingSubTabChange);
                        setPendingSubTabChange(null);
                      }
                    }}
                    className="px-5 py-2 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded cursor-pointer text-xs transition-colors shadow-2xs"
                  >
                    Aceptar
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================
          SUBTAB 5: MÉTODOS DE PAGO (screenshots 1 - 5)
          ======================================================== */}
      {activeSubTab === 'metodos-pago' && (
        <div className="space-y-6 animate-fade-in">
          {/* Header con título y botón Guardar */}
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Medios de Pago</h2>
              <p className="text-sm text-slate-600 mt-1">Configura las formas de pago habilitadas en tu tienda.</p>
            </div>
            <button
              onClick={triggerSaveNotification}
              className="px-5 py-2 text-xs font-bold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded-md transition-colors shadow-2xs cursor-pointer"
            >
              Guardar
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start text-xs text-slate-800">
            {/* Left Column: Medios de Pago */}
            <div className="lg:col-span-6 space-y-4">
              {/* Card 1: Efectivo */}
              <div className="border border-emerald-300 rounded-lg p-4 bg-white shadow-2xs">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm text-slate-900">Efectivo</h3>
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={cashActive}
                      onChange={async (e) => {
                        const next = e.target.checked;
                        setCashActive(next);
                        await updateStorePaymentMethodInSupabase(username, 'cash', {
                          isActive: next,
                          instructions: paymentMethods.cash?.instructions || 'Pago en efectivo al recibir el pedido.',
                          adjustmentOption: cashOption === 'Descuento' ? 'descuento' : cashOption === 'Recargo' ? 'recargo' : 'ninguna_opcion',
                          adjustmentUnit: cashUnit === '%' ? 'porcentaje' : 'dolar',
                          adjustmentAmount: cashAmount ? String(cashAmount) : '',
                          clientNote: cashNote || '',
                        });
                        const updatedPm: PaymentMethodsConfig = {
                          ...paymentMethods,
                          cash: {
                            ...paymentMethods.cash,
                            isActive: next,
                            fieldConfig: { option: cashOption, unit: cashUnit, amount: cashAmount, clientNote: cashNote },
                          },
                        };
                        setPaymentMethods(updatedPm);
                        await onUpdateSettings({ paymentMethods: updatedPm });
                        setSavedSuccess(true);
                        setTimeout(() => setSavedSuccess(false), 2000);
                      }}
                      className="w-4 h-4 rounded text-[#1b4d3e] focus:ring-[#1b4d3e] cursor-pointer"
                    />
                    <span className="text-xs font-medium text-slate-800">Activar</span>
                  </label>
                </div>
              </div>

              {/* Card 2: Yape / Plin */}
              <div className="border border-emerald-300 rounded-lg p-4 bg-white shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm text-slate-900">Yape / Plin</h3>
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={yapePlinActive}
                      onChange={async (e) => {
                        const next = e.target.checked;
                        setYapePlinActive(next);
                        await updateStorePaymentMethodInSupabase(username, 'yapePlin', {
                          isActive: next,
                          phone: yapePlinPhone,
                          holderName: yapePlinHolder,
                          adjustmentOption: yapePlinOption,
                          adjustmentUnit: yapePlinUnit === '%' ? 'porcentaje' : 'dolar',
                          adjustmentAmount: yapePlinAmount ? String(yapePlinAmount) : '',
                          clientNote: yapePlinNote || '',
                        });
                        const updatedPm: PaymentMethodsConfig = {
                          ...paymentMethods,
                          yapePlin: {
                            ...paymentMethods.yapePlin,
                            isActive: next,
                            phone: yapePlinPhone,
                            holderName: yapePlinHolder,
                            fieldConfig: { option: yapePlinOption, unit: yapePlinUnit, amount: yapePlinAmount, clientNote: yapePlinNote },
                          },
                        };
                        setPaymentMethods(updatedPm);
                        await onUpdateSettings({ paymentMethods: updatedPm });
                        setSavedSuccess(true);
                        setTimeout(() => setSavedSuccess(false), 2000);
                      }}
                      className="w-4 h-4 rounded text-[#1b4d3e] focus:ring-[#1b4d3e] cursor-pointer"
                    />
                    <span className="text-xs font-medium text-slate-800">Activar</span>
                  </label>
                </div>
                {yapePlinActive && (
                  <div className="space-y-2 pt-1 border-t border-slate-100">
                    <div>
                      <label className="text-[11px] text-slate-600 font-medium block mb-1">
                        Número de celular para Yape / Plin
                      </label>
                      <input
                        type="text"
                        value={yapePlinPhone}
                        onChange={(e) => setYapePlinPhone(e.target.value)}
                        placeholder="+51 987 654 321"
                        className="w-full px-3 py-1.5 border border-slate-200 rounded text-xs text-slate-800 outline-none focus:border-emerald-500 font-normal"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-600 font-medium block mb-1">
                        Nombre del titular de la cuenta
                      </label>
                      <input
                        type="text"
                        value={yapePlinHolder}
                        onChange={(e) => setYapePlinHolder(e.target.value)}
                        placeholder="Titular de la cuenta"
                        className="w-full px-3 py-1.5 border border-slate-200 rounded text-xs text-slate-800 outline-none focus:border-emerald-500 font-normal"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Card 3: Transferencia */}
              <div className="border border-emerald-300 rounded-lg p-4 bg-white shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm text-slate-900">Transferencia</h3>
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={transferActive}
                      onChange={async (e) => {
                        const next = e.target.checked;
                        setTransferActive(next);
                        await updateStorePaymentMethodInSupabase(username, 'transfer', {
                          isActive: next,
                          bankName: transferBankName,
                          accountHolder: transferAccountHolder,
                          accountNumber: transferAccountNumber,
                          cciOrAlias: transferCciOrAlias,
                          adjustmentOption: transferOption === 'Descuento' ? 'descuento' : transferOption === 'Recargo' ? 'recargo' : 'ninguna_opcion',
                          adjustmentUnit: transferUnit === '%' ? 'porcentaje' : 'dolar',
                          adjustmentAmount: transferAmount ? String(transferAmount) : '',
                          clientNote: transferNote || '',
                        });
                        const updatedPm: PaymentMethodsConfig = {
                          ...paymentMethods,
                          transfer: {
                            ...paymentMethods.transfer,
                            isActive: next,
                            bankName: transferBankName,
                            accountHolder: transferAccountHolder,
                            accountNumber: transferAccountNumber,
                            cciOrAlias: transferCciOrAlias,
                            fieldConfig: { option: transferOption, unit: transferUnit, amount: transferAmount, clientNote: transferNote },
                          },
                        };
                        setPaymentMethods(updatedPm);
                        await onUpdateSettings({ paymentMethods: updatedPm });
                        setSavedSuccess(true);
                        setTimeout(() => setSavedSuccess(false), 2000);
                      }}
                      className="w-4 h-4 rounded text-[#1b4d3e] focus:ring-[#1b4d3e] cursor-pointer"
                    />
                    <span className="text-xs font-medium text-slate-800">Activar</span>
                  </label>
                </div>
                {transferActive && (
                  <div className="space-y-2 pt-1 border-t border-slate-100">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] text-slate-600 font-medium block mb-1">
                          Banco / Entidad
                        </label>
                        <input
                          type="text"
                          value={transferBankName}
                          onChange={(e) => setTransferBankName(e.target.value)}
                          placeholder="Ej. BCP, BBVA, Interbank"
                          className="w-full px-3 py-1.5 border border-slate-200 rounded text-xs text-slate-800 outline-none focus:border-emerald-500 font-normal"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-600 font-medium block mb-1">
                          Titular de la cuenta
                        </label>
                        <input
                          type="text"
                          value={transferAccountHolder}
                          onChange={(e) => setTransferAccountHolder(e.target.value)}
                          placeholder="Nombre y Apellidos / Empresa"
                          className="w-full px-3 py-1.5 border border-slate-200 rounded text-xs text-slate-800 outline-none focus:border-emerald-500 font-normal"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] text-slate-600 font-medium block mb-1">
                          Número de cuenta
                        </label>
                        <input
                          type="text"
                          value={transferAccountNumber}
                          onChange={(e) => setTransferAccountNumber(e.target.value)}
                          placeholder="191-xxxxxxxx-0-xx"
                          className="w-full px-3 py-1.5 border border-slate-200 rounded text-xs text-slate-800 outline-none focus:border-emerald-500 font-normal"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-600 font-medium block mb-1">
                          CCI o Alias interbancario
                        </label>
                        <input
                          type="text"
                          value={transferCciOrAlias}
                          onChange={(e) => setTransferCciOrAlias(e.target.value)}
                          placeholder="002-191-xxxxxxxxxxxx-xx"
                          className="w-full px-3 py-1.5 border border-slate-200 rounded text-xs text-slate-800 outline-none focus:border-emerald-500 font-normal"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Card 4: A coordinar */}
              <div className="border border-emerald-300 rounded-lg p-4 bg-white shadow-2xs">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm text-slate-900">A coordinar</h3>
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={coordinateActive}
                      onChange={async (e) => {
                        const next = e.target.checked;
                        setCoordinateActive(next);
                        await updateStorePaymentMethodInSupabase(username, 'coordinate', {
                          isActive: next,
                          instructions: paymentMethods.coordinate?.instructions || 'Coordinar con el vendedor.',
                          adjustmentOption: coordinateOption === 'Descuento' ? 'descuento' : coordinateOption === 'Recargo' ? 'recargo' : 'ninguna_opcion',
                          adjustmentUnit: coordinateUnit === '%' ? 'porcentaje' : 'dolar',
                          adjustmentAmount: coordinateAmount ? String(coordinateAmount) : '',
                          clientNote: coordinateNote || '',
                        });
                        const updatedPm: PaymentMethodsConfig = {
                          ...paymentMethods,
                          coordinate: {
                            ...paymentMethods.coordinate,
                            isActive: next,
                            fieldConfig: { option: coordinateOption, unit: coordinateUnit, amount: coordinateAmount, clientNote: coordinateNote },
                          },
                        };
                        setPaymentMethods(updatedPm);
                        await onUpdateSettings({ paymentMethods: updatedPm });
                        setSavedSuccess(true);
                        setTimeout(() => setSavedSuccess(false), 2000);
                      }}
                      className="w-4 h-4 rounded text-[#1b4d3e] focus:ring-[#1b4d3e] cursor-pointer"
                    />
                    <span className="text-xs font-medium text-slate-800">Activar</span>
                  </label>
                </div>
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
              <div className="border border-emerald-300 rounded-lg bg-white overflow-visible flex shadow-2xs relative z-10">
                {/* Left drag handle column with 3 vertical dots */}
                <div className="w-8 border-r border-slate-100 flex flex-col items-center justify-center py-6 text-slate-400 shrink-0 rounded-l-lg bg-white">
                  <div className="flex flex-col gap-1 cursor-grab" title="Arrastrar para ordenar">
                    <span className="w-1 h-1 rounded-full bg-slate-400" />
                    <span className="w-1 h-1 rounded-full bg-slate-400" />
                    <span className="w-1 h-1 rounded-full bg-slate-400" />
                  </div>
                </div>

                {/* Content */}
                <div className="flex-1 p-5 space-y-5 rounded-r-lg">
                  <h3 className="font-bold text-base text-slate-900">Medios de Pago</h3>

                  {!cashActive && !yapePlinActive && !transferActive && !coordinateActive ? (
                    <div className="py-8 text-center text-slate-500 text-xs bg-slate-50 rounded-lg border border-dashed border-slate-200">
                      No hay medios de pago activados. Activa al menos una opción en la columna izquierda para configurar sus recargos o descuentos.
                    </div>
                  ) : (
                    <div className="space-y-5 divide-y divide-slate-100">
                      {/* Section 1: Efectivo */}
                      {cashActive && (
                        <div className="space-y-2.5 first:pt-0 pt-5">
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
                                  placeholder={cashOption === 'Descuento' ? 'S/ de descuento' : 'S/ de recargo'}
                                  className="flex-1 px-3 py-2 text-xs bg-transparent text-slate-800 outline-none placeholder:text-slate-500 font-normal"
                                />
                                <div className="flex items-stretch border-l border-slate-200">
                                  <button
                                    type="button"
                                    onClick={() => setCashUnit('S/')}
                                    className={`px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                                      cashUnit === 'S/'
                                          ? 'bg-[#1b4d3e] text-white'
                                          : 'bg-[#edf2f7] text-slate-700 hover:bg-slate-200'
                                    }`}
                                  >
                                    S/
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
                      )}

                      {/* Section: Yape / Plin */}
                      {yapePlinActive && (
                        <div className="space-y-2.5 first:pt-0 pt-5">
                          <div className="flex items-center justify-between">
                            <span className="text-sm text-slate-800 font-normal">Yape / Plin</span>
                            <PaymentOptionDropdown
                              value={yapePlinOption}
                              onChange={(opt) => setYapePlinOption(opt)}
                            />
                          </div>

                          {yapePlinOption !== 'Ninguna opción' && (
                            <>
                              <div className="flex items-center bg-[#edf2f7] rounded overflow-hidden">
                                <input
                                  type="text"
                                  value={yapePlinAmount}
                                  onChange={(e) => setYapePlinAmount(e.target.value)}
                                  placeholder={yapePlinOption === 'Descuento' ? 'S/ de descuento' : 'S/ de recargo'}
                                  className="flex-1 px-3 py-2 text-xs bg-transparent text-slate-800 outline-none placeholder:text-slate-500 font-normal"
                                />
                                <div className="flex items-stretch border-l border-slate-200">
                                  <button
                                    type="button"
                                    onClick={() => setYapePlinUnit('S/')}
                                    className={`px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                                      yapePlinUnit === 'S/'
                                        ? 'bg-[#1b4d3e] text-white'
                                        : 'bg-[#edf2f7] text-slate-700 hover:bg-slate-200'
                                    }`}
                                  >
                                    S/
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setYapePlinUnit('%')}
                                    className={`px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                                      yapePlinUnit === '%'
                                        ? 'bg-[#1b4d3e] text-white'
                                        : 'bg-[#edf2f7] text-slate-700 hover:bg-slate-200'
                                    }`}
                                  >
                                    %
                                  </button>
                                </div>
                              </div>

                              <p className="text-[11px] text-slate-500">
                                {yapePlinOption === 'Descuento'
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
                              value={yapePlinNote}
                              onChange={(e) => setYapePlinNote(e.target.value)}
                              placeholder="Nota al cliente"
                              className="flex-1 bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-500 font-normal"
                            />
                            <span className="text-[11px] text-slate-400 font-mono ml-2">
                              {yapePlinNote.length}/35
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Section 2: Transferencia */}
                      {transferActive && (
                        <div className="space-y-2.5 first:pt-0 pt-5">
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
                                  placeholder={transferOption === 'Descuento' ? 'S/ de descuento' : 'S/ de recargo'}
                                  className="flex-1 px-3 py-2 text-xs bg-transparent text-slate-800 outline-none placeholder:text-slate-500 font-normal"
                                />
                                <div className="flex items-stretch border-l border-slate-200">
                                  <button
                                    type="button"
                                    onClick={() => setTransferUnit('S/')}
                                    className={`px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                                      transferUnit === 'S/'
                                        ? 'bg-[#1b4d3e] text-white'
                                        : 'bg-[#edf2f7] text-slate-700 hover:bg-slate-200'
                                    }`}
                                  >
                                    S/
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
                      )}

                      {/* Section 3: A coordinar */}
                      {coordinateActive && (
                        <div className="space-y-2.5 first:pt-0 pt-5">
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
                                  placeholder={coordinateOption === 'Descuento' ? 'S/ de descuento' : 'S/ de recargo'}
                                  className="flex-1 px-3 py-2 text-xs bg-transparent text-slate-800 outline-none placeholder:text-slate-500 font-normal"
                                />
                                <div className="flex items-stretch border-l border-slate-200">
                                  <button
                                    type="button"
                                    onClick={() => setCoordinateUnit('S/')}
                                    className={`px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                                      coordinateUnit === 'S/'
                                        ? 'bg-[#1b4d3e] text-white'
                                        : 'bg-[#edf2f7] text-slate-700 hover:bg-slate-200'
                                    }`}
                                  >
                                    S/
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
                      )}
                    </div>
                  )}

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
          SUBTAB: CUPONES Y MONTO MÍNIMO (screenshots image_66d261e4.png, image_e49c0adb.png)
          ======================================================== */}
      {activeSubTab === 'cupones' && (
        <div className="space-y-6 text-xs text-slate-800 animate-fade-in">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            
            {/* Left Column: Monto mínimo de pedido */}
            <div className="lg:col-span-6 space-y-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Monto mínimo de pedido</h2>
                <p className="text-xs text-slate-600 mt-1">
                  Establece un monto mínimo que los clientes deben alcanzar para realizar un pedido.
                </p>
              </div>

              {/* Box with green border matching image_66d261e4.png */}
              <div className="border border-emerald-400 rounded-lg p-5 bg-white space-y-4 shadow-2xs">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                    Monto mínimo general
                  </label>
                  <input
                    type="number"
                    value={minOrder.general}
                    onChange={(e) => setMinOrder({ ...minOrder, general: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded text-xs text-slate-900 outline-none focus:border-emerald-500 font-normal"
                  />
                </div>

                <div className="space-y-3 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-800">
                      Monto mínimo por método de entrega
                    </label>
                    <p className="text-[11px] text-slate-500 mt-0.5 mb-2">
                      Deja un campo vacío para usar el general.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-normal text-slate-700 mb-1">
                      Retiro en tienda
                    </label>
                    <input
                      type="text"
                      value={minOrder.pickup !== undefined && minOrder.pickup !== null ? minOrder.pickup : ''}
                      onChange={(e) => {
                        const val = e.target.value === '' ? undefined : Number(e.target.value);
                        setMinOrder({ ...minOrder, pickup: val });
                      }}
                      placeholder="Usa el general"
                      className="w-full px-3 py-2 border border-slate-300 rounded text-xs text-slate-900 outline-none placeholder:text-slate-400 font-normal"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-normal text-slate-700 mb-1">
                      Envío a domicilio
                    </label>
                    <input
                      type="text"
                      value={minOrder.delivery !== undefined && minOrder.delivery !== null ? minOrder.delivery : ''}
                      onChange={(e) => {
                        const val = e.target.value === '' ? undefined : Number(e.target.value);
                        setMinOrder({ ...minOrder, delivery: val });
                      }}
                      placeholder="Usa el general"
                      className="w-full px-3 py-2 border border-slate-300 rounded text-xs text-slate-900 outline-none placeholder:text-slate-400 font-normal"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Cupones de descuento */}
            <div className="lg:col-span-6 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Cupones de descuento</h2>
                  <p className="text-xs text-slate-600 mt-1">
                    Crea y gestiona cupones de descuento para tus clientes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const newId = `c-${Date.now()}`;
                    const newC: Coupon = {
                      id: newId,
                      code: 'NUEVOCUPON',
                      title: 'Descuento',
                      description: '',
                      type: 'percentage',
                      value: 10,
                      minPurchase: 0,
                      isActive: true,
                    };
                    setCoupons([newC, ...coupons]);
                    setOpenCouponId(newId);
                  }}
                  className="px-4 py-2 bg-[#1b4d3e] hover:bg-[#164034] text-white text-xs font-bold rounded-md shadow-2xs transition-colors cursor-pointer shrink-0 ml-3"
                >
                  Agregar cupón
                </button>
              </div>

              {/* Coupons List matching image_66d261e4.png and image_e49c0adb.png */}
              <div className="space-y-3">
                {coupons.map((coupon, idx) => {
                  const isOpen = openCouponId === coupon.id;

                  return (
                    <div
                      key={coupon.id}
                      className="border border-emerald-400 rounded-lg bg-white overflow-visible relative z-10 shadow-2xs"
                    >
                      {/* Accordion Header matching image_e49c0adb.png */}
                      <div
                        onClick={() => setOpenCouponId(isOpen ? null : coupon.id)}
                        className="px-4 py-3 flex items-center justify-between cursor-pointer select-none bg-white hover:bg-slate-50/50"
                      >
                        <span className="font-bold text-xs text-slate-900">
                          {coupon.code} {coupon.title ? `- ${coupon.title}` : ''}
                        </span>
                        <IoChevronDownOutline
                          className={`w-3.5 h-3.5 text-slate-600 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                        />
                      </div>

                      {/* Open Coupon Form matching image_66d261e4.png */}
                      {isOpen && (
                        <div className="px-4 pb-4 pt-1 space-y-3.5 border-t border-slate-100 animate-fade-in text-xs">
                          {/* Row 1: Activo toggle on left, red trash button on right */}
                          <div className="flex items-center justify-between pt-1">
                            <div className="flex items-center gap-3">
                              <span className="text-xs text-slate-800 font-normal">Activo</span>
                              <label className="relative inline-flex items-center cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={coupon.isActive}
                                  onChange={(e) => {
                                    const updated = [...coupons];
                                    updated[idx].isActive = e.target.checked;
                                    setCoupons(updated);
                                  }}
                                  className="sr-only peer"
                                />
                                <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#2563eb]"></div>
                              </label>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleDeleteCoupon(coupon.id)}
                              className="w-7 h-7 bg-[#e53e3e] hover:bg-[#c53030] text-white rounded flex items-center justify-center cursor-pointer transition-colors shadow-2xs"
                              title="Eliminar cupón"
                            >
                              <IoTrashOutline className="w-4 h-4" />
                            </button>
                          </div>

                          {/* Título del cupón */}
                          <div>
                            <label className="block text-xs font-normal text-slate-800 mb-1">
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
                              className="w-full px-3 py-2 border border-slate-300 rounded text-xs text-slate-900 outline-none focus:border-emerald-500 font-normal"
                            />
                          </div>

                          {/* Código */}
                          <div>
                            <label className="block text-xs font-normal text-slate-800 mb-1">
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
                              className="w-full px-3 py-2 border border-slate-300 rounded text-xs text-slate-900 outline-none focus:border-emerald-500 font-normal uppercase"
                            />
                          </div>

                          {/* Descripción */}
                          <div>
                            <label className="block text-xs font-normal text-slate-800 mb-1">
                              Descripción
                            </label>
                            <textarea
                              rows={3}
                              value={coupon.description || ''}
                              onChange={(e) => {
                                const updated = [...coupons];
                                updated[idx].description = e.target.value;
                                setCoupons(updated);
                              }}
                              className="w-full px-3 py-2 border border-slate-300 rounded text-xs text-slate-900 outline-none focus:border-emerald-500 font-normal"
                            />
                          </div>

                          {/* Tipo de descuento & Valor */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-normal text-slate-800 mb-1">
                                Tipo de descuento <span className="text-rose-500">*</span>
                              </label>
                              <select
                                value={coupon.type === 'percentage' ? 'Porcentaje (%)' : 'Monto fijo (S/)'}
                                onChange={(e) => {
                                  const updated = [...coupons];
                                  updated[idx].type = e.target.value.includes('%') ? 'percentage' : 'fixed';
                                  setCoupons(updated);
                                }}
                                className="w-full px-3 py-2 border border-slate-300 rounded text-xs text-slate-900 outline-none focus:border-emerald-500 font-normal bg-white cursor-pointer"
                              >
                                <option value="Porcentaje (%)">Porcentaje (%)</option>
                                <option value="Monto fijo (S/)">Monto fijo (S/)</option>
                              </select>
                            </div>

                            <div>
                              <label className="block text-xs font-normal text-slate-800 mb-1">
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
                                className="w-full px-3 py-2 border border-slate-300 rounded text-xs text-slate-900 outline-none focus:border-emerald-500 font-normal"
                              />
                            </div>
                          </div>

                          {/* Fecha de vencimiento & Monto mínimo de compra */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-normal text-slate-800 mb-1">
                                Fecha de vencimiento
                              </label>
                              <input
                                type="text"
                                placeholder="dd/mm/aaaa 📅"
                                value={typeof coupon.expirationDate === 'string' ? coupon.expirationDate : coupon.expirationDate ? new Date(coupon.expirationDate).toLocaleDateString('es-PE') : ''}
                                onChange={(e) => {
                                  const updated = [...coupons];
                                  updated[idx].expirationDate = e.target.value;
                                  setCoupons(updated);
                                }}
                                className="w-full px-3 py-2 border border-slate-300 rounded text-xs text-slate-900 outline-none focus:border-emerald-500 font-normal"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-normal text-slate-800 mb-1">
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
                                className="w-full px-3 py-2 border border-slate-300 rounded text-xs text-slate-900 outline-none focus:border-emerald-500 font-normal"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Bottom right button: Guardar matching image_66d261e4.png */}
              <div className="flex justify-end pt-4">
                <button
                  type="button"
                  onClick={triggerSaveNotification}
                  className="px-6 py-2.5 bg-[#1b4d3e] hover:bg-[#164034] text-white text-xs font-bold rounded-md shadow-2xs transition-colors cursor-pointer"
                >
                  Guardar
                </button>
              </div>
            </div>

          </div>
        </div>
      )}
    </div>
  );
};
