import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
  ConfiguracionSubTab, 
  StoreSettings, 
  PaymentMethodsConfig, 
  PaymentAdjustmentOption,
  PaymentAdjustmentUnit,
  DaySchedule,
  ShippingZone,
  ShalomIntegrationConfig,
  PaymentPageConfig
} from '../types';
import { SubTabsNav } from '../components/SubTabsNav';
import { notifyAction } from '../components/ActionToast';
import { AnchoredPopover } from '../components/AnchoredPopover';
import { TuNegocioView } from './settings/TuNegocioView';
import { EnviosYPlazosView } from './settings/EnviosYPlazosView';
import { MetodosDePagoView } from './settings/MetodosDePagoView';
import { SaveSyncStatus, formatPublishedTimestamp } from './settings/SellerPageHeader';
import { useUnsavedChanges, useUnsavedGuard } from '../hooks/useUnsavedChanges';
import { initialPaymentMethods, normalizeBusinessHoursSchedule, createDefaultShippingZones, createDefaultPaymentPageConfig } from '../mockData';
import { translateAuthError } from '../services/storeService';
import { supabase } from '../utils/supabase';
import { authRedirectUrl } from '../services/authRedirect';
import { 
  IoCheckmarkOutline, 
  IoAddOutline, 
  IoChevronDownOutline, 
  IoCardOutline, 
  IoCloseOutline,
} from '../components/Icons';

interface PaymentOptionDropdownProps {
  value: PaymentAdjustmentOption;
  onChange: (val: PaymentAdjustmentOption) => void;
}

const PaymentOptionDropdown: React.FC<PaymentOptionDropdownProps> = ({ value, onChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = React.useRef<HTMLDivElement>(null);

  const options: PaymentAdjustmentOption[] = ['Ninguna opción', 'Descuento', 'Recargo'];

  return (
    <div className="relative w-44 sm:w-48 max-w-full text-left" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full bg-white px-3 py-1.5 rounded text-xs flex items-center justify-between transition-all cursor-pointer ${
          isOpen
            ? 'border-2 border-blue-500 ring-1 ring-blue-300'
            : 'border border-slate-300 hover:border-slate-400'
        }`}
      >
        <span className="text-slate-900 font-normal truncate">{value}</span>
        <IoChevronDownOutline className={`w-3.5 h-3.5 text-slate-700 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      <AnchoredPopover
        open={isOpen}
        anchorRef={dropdownRef}
        onClose={() => setIsOpen(false)}
        placement="bottom-end"
        matchAnchorWidth
        zIndex={130}
        className="bg-white border border-slate-200 rounded-md shadow-2xl py-1 animate-fade-in"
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
      </AnchoredPopover>
    </div>
  );
};

interface SettingsViewProps {
  settings: StoreSettings;
  onUpdateSettings: (newSettings: Partial<StoreSettings>) => Promise<{ success: boolean; error?: string; newUsername?: string }> | void;
  defaultSubTab?: ConfiguracionSubTab;
  onActiveSubTabChange?: (tab: ConfiguracionSubTab) => void;
  productsCount?: number;
}

interface SettingsViewInnerProps extends SettingsViewProps {
  onSubTabChange: (tab: ConfiguracionSubTab) => void;
  onResetForm: () => void;
}

/**
 * Envoltorio: al "Descartar" cambios se vuelve a montar el formulario con los datos guardados,
 * así los valores editados no se quedan en pantalla (ni se guardan después por accidente).
 */
const normalizeSettingsSubTab = (raw?: string): ConfiguracionSubTab => {
  if (raw === 'envios' || raw === 'envios-plazos') return 'envios-plazos';
  if (raw === 'metodos-pago') return 'metodos-pago';
  if (raw === 'cuenta') return 'cuenta';
  return 'informacion-general';
};

export const SettingsView: React.FC<SettingsViewProps> = (props) => {
  const [resetKey, setResetKey] = useState(0);
  const subTabRef = useRef<ConfiguracionSubTab>(normalizeSettingsSubTab(props.defaultSubTab));
  return (
    <SettingsViewInner
      key={resetKey}
      {...props}
      defaultSubTab={normalizeSettingsSubTab(props.defaultSubTab ?? subTabRef.current)}
      onSubTabChange={(tab) => {
        subTabRef.current = tab;
        props.onActiveSubTabChange?.(tab);
      }}
      onResetForm={() => setResetKey((k) => k + 1)}
    />
  );
};

const SettingsViewInner: React.FC<SettingsViewInnerProps> = ({
  settings,
  onUpdateSettings,
  defaultSubTab = 'informacion-general',
  onSubTabChange,
  onResetForm,
  productsCount = 0,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<ConfiguracionSubTab>(
    normalizeSettingsSubTab(defaultSubTab)
  );
  const { requestLeave } = useUnsavedChanges();
  const rootRef = useRef<HTMLDivElement>(null);
  const pendingTargetSubTabRef = useRef<ConfiguracionSubTab | null>(null);

  useEffect(() => {
    const normalized = normalizeSettingsSubTab(defaultSubTab);
    if (normalized !== activeSubTab) {
      setActiveSubTab(normalized);
    }
  }, [defaultSubTab]);

  useEffect(() => {
    onSubTabChange(activeSubTab);
  }, [activeSubTab]);

  const handleSubTabChange = (tab: ConfiguracionSubTab) => {
    if (tab === activeSubTab) return;
    pendingTargetSubTabRef.current = tab;
    requestLeave(() => {
      pendingTargetSubTabRef.current = null;
      setActiveSubTab(tab);
    });
  };

  const [savingButtonId, setSavingButtonId] = useState<string | null>(null);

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
  const [targetAudience, setTargetAudience] = useState(settings.targetAudience || '');
  const [websiteUrl, setWebsiteUrl] = useState(settings.websiteUrl || '');
  const [lastPublishedAt, setLastPublishedAt] = useState(settings.lastPublishedAt || '');
  const [shippingZones, setShippingZones] = useState<ShippingZone[]>(() =>
    settings.shippingZones && settings.shippingZones.length > 0
      ? JSON.parse(JSON.stringify(settings.shippingZones))
      : createDefaultShippingZones()
  );
  const [shalomIntegration, setShalomIntegration] = useState<ShalomIntegrationConfig>(
    () => settings.shalomIntegration || { isConnected: false }
  );
  const [paymentConfig, setPaymentConfig] = useState<PaymentPageConfig>(() =>
    settings.paymentConfig
      ? JSON.parse(JSON.stringify(settings.paymentConfig))
      : createDefaultPaymentPageConfig(settings.paymentMethods)
  );
  const [saveSyncStatus, setSaveSyncStatus] = useState<SaveSyncStatus>('synced');
  const savedNowTimerRef = useRef<number | null>(null);
  const autoSaveTimerRef = useRef<number | null>(null);

  const [category, setCategory] = useState(settings.category);
  const [keywords, setKeywords] = useState(settings.keywords);
  const [country, setCountry] = useState(settings.country);
  const [hasBusinessHours, setHasBusinessHours] = useState(settings.hasBusinessHours ?? false);
  const [businessHoursTimezone, setBusinessHoursTimezone] = useState(
    settings.businessHoursTimezone || 'America/Lima'
  );
  const [businessHoursSchedule, setBusinessHoursSchedule] = useState<DaySchedule[]>(() =>
    normalizeBusinessHoursSchedule(settings.businessHoursSchedule)
  );

  const lastStoreIdentityRef = useRef<string>(settings.id || settings.username || '');
  const dirtyRef = useRef<boolean>(false);
  const savingRef = useRef<string | null>(null);
  savingRef.current = savingButtonId;
  const savedRelationalSnapshotRef = useRef<{
    schedule: string;
    paymentMethods: string;
    shippingZones: string;
    paymentConfig: string;
  }>({
    schedule: JSON.stringify(normalizeBusinessHoursSchedule(settings.businessHoursSchedule)),
    paymentMethods: JSON.stringify(settings.paymentMethods || initialPaymentMethods),
    shippingZones: JSON.stringify(
      settings.shippingZones && settings.shippingZones.length > 0
        ? settings.shippingZones
        : createDefaultShippingZones()
    ),
    paymentConfig: JSON.stringify(
      settings.paymentConfig || createDefaultPaymentPageConfig(settings.paymentMethods)
    ),
  });
  const markFormDirty = () => {
    dirtyRef.current = true;
    setHasUnsavedFieldChanges(true);
    setSaveSyncStatus('unsaved');
  };

  // Sincronizar estados locales cuando settings se cargan desde Supabase/BD
  useEffect(() => {
    const storeIdentity = settings.id || settings.username || '';
    const isSameStore = storeIdentity === lastStoreIdentityRef.current;
    lastStoreIdentityRef.current = storeIdentity;
    if (isSameStore && (dirtyRef.current || savingRef.current !== null)) {
      return;
    }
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
    const nextSchedule = normalizeBusinessHoursSchedule(settings.businessHoursSchedule);
    setBusinessHoursSchedule(nextSchedule);
    setFacebookPage(settings.facebookPage || '');
    setInstagramUser(settings.instagramUser || '');
    setTwitterUser(settings.twitterUser || '');
    setTiktokUser(settings.tiktokUser || '');
    setEmail(settings.email || 'asoranaperu@gmail.com');
    setIsAccountDisabled(settings.isDisabled ?? false);
    let nextPmSnapshot = savedRelationalSnapshotRef.current.paymentMethods;
    if (settings.paymentMethods) {
      setPaymentMethods(settings.paymentMethods);
      nextPmSnapshot = JSON.stringify(settings.paymentMethods);
      setCashActive(settings.paymentMethods.cash?.isActive ?? true);
      setTransferActive(settings.paymentMethods.transfer?.isActive ?? true);
      setCoordinateActive(settings.paymentMethods.coordinate?.isActive ?? true);
      setYapePlinActive(settings.paymentMethods.yapePlin?.isActive ?? true);
      setYapePlinPhone(settings.paymentMethods.yapePlin?.phone || settings.whatsappNumber || '');
      setYapePlinHolder(settings.paymentMethods.yapePlin?.accountHolder || settings.paymentMethods.yapePlin?.holderName || settings.businessName || '');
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
    setTargetAudience(settings.targetAudience || '');
    setWebsiteUrl(settings.websiteUrl || '');
    setLastPublishedAt(settings.lastPublishedAt || '');
    const nextZones =
      settings.shippingZones && settings.shippingZones.length > 0
        ? JSON.parse(JSON.stringify(settings.shippingZones))
        : createDefaultShippingZones();
    setShippingZones(nextZones);
    setShalomIntegration(settings.shalomIntegration || { isConnected: false });
    const nextPaymentConfig: PaymentPageConfig = settings.paymentConfig
      ? JSON.parse(JSON.stringify(settings.paymentConfig))
      : createDefaultPaymentPageConfig(settings.paymentMethods);
    setPaymentConfig(nextPaymentConfig);
    savedRelationalSnapshotRef.current = {
      schedule: JSON.stringify(nextSchedule),
      paymentMethods: nextPmSnapshot,
      shippingZones: JSON.stringify(nextZones),
      paymentConfig: JSON.stringify(nextPaymentConfig),
    };
  }, [settings]);

  useEffect(() => {
    return () => {
      if (savedNowTimerRef.current !== null) window.clearTimeout(savedNowTimerRef.current);
      if (autoSaveTimerRef.current !== null) window.clearTimeout(autoSaveTimerRef.current);
    };
  }, []);

  const [facebookPage, setFacebookPage] = useState(settings.facebookPage);
  const [instagramUser, setInstagramUser] = useState(settings.instagramUser);
  const [twitterUser, setTwitterUser] = useState(settings.twitterUser);
  const [tiktokUser, setTiktokUser] = useState(settings.tiktokUser);

  // Account & Email Modal
  const [email, setEmail] = useState(settings.email || 'asoranaperu@gmail.com');
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [showEnableAccountModal, setShowEnableAccountModal] = useState(false);
  const [showDisableAccountModal, setShowDisableAccountModal] = useState(false);
  const [isAccountDisabled, setIsAccountDisabled] = useState(settings.isDisabled ?? false);
  const [isTogglingAccount, setIsTogglingAccount] = useState(false);
  useEffect(() => {
    setIsAccountDisabled(settings.isDisabled ?? false);
  }, [settings.isDisabled]);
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

  const [hasUnsavedFieldChanges, setHasUnsavedFieldChanges] = useState(false);
  dirtyRef.current = hasUnsavedFieldChanges;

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
    settings.paymentMethods?.yapePlin?.accountHolder || settings.paymentMethods?.yapePlin?.holderName || settings.businessName || ''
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

  const triggerSaveNotification = async (
    buttonId: string = 'unsaved-modal',
    options?: { silent?: boolean; publishTimestamp?: string }
  ): Promise<boolean> => {
    if (savingButtonId !== null) return false;
    setSavingButtonId(buttonId);
    setSaveSyncStatus('saving');
    try {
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
          accountHolder: yapePlinActive ? yapePlinHolder : '',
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

      const scheduleJson = JSON.stringify(businessHoursSchedule);
      const shippingZonesJson = JSON.stringify(shippingZones);
      const paymentConfigJson = JSON.stringify(paymentConfig);
      const nextPublishedAt = options?.publishTimestamp || lastPublishedAt;

      let effectivePaymentMethods = updatedPaymentMethods;
      if (paymentConfigJson !== savedRelationalSnapshotRef.current.paymentConfig) {
        const hasCash = paymentConfig.manualMethods.some(
          (m) => m.isActive && (m.category === 'Efectivo' || /efectivo|cash/i.test(m.name))
        );
        const hasWallet = paymentConfig.manualMethods.some(
          (m) => m.isActive && (m.category === 'Billetera digital' || /yape|plin/i.test(m.name))
        );
        const hasTransfer = paymentConfig.manualMethods.some(
          (m) =>
            m.isActive &&
            (m.category === 'Transferencia bancaria' || /bcp|bbva|interbank|scotiabank|transfer/i.test(m.name))
        );
        effectivePaymentMethods = {
          ...updatedPaymentMethods,
          cash: { ...updatedPaymentMethods.cash, isActive: hasCash },
          yapePlin: { ...updatedPaymentMethods.yapePlin, isActive: hasWallet },
          transfer: { ...updatedPaymentMethods.transfer, isActive: hasTransfer },
        };
        setCashActive(hasCash);
        setYapePlinActive(hasWallet);
        setTransferActive(hasTransfer);
        setPaymentMethods(effectivePaymentMethods);
      }
      const pmJson = JSON.stringify(effectivePaymentMethods);

      const settingsPayload: Partial<StoreSettings> = {};
      if (businessName !== (settings.businessName || '')) settingsPayload.businessName = businessName;
      if (username !== (settings.username || '')) settingsPayload.username = username;
      if (description !== (settings.description || '')) settingsPayload.description = description;
      if (targetAudience !== (settings.targetAudience || '')) settingsPayload.targetAudience = targetAudience;
      if (websiteUrl !== (settings.websiteUrl || '')) settingsPayload.websiteUrl = websiteUrl;
      if (nextPublishedAt && nextPublishedAt !== (settings.lastPublishedAt || '')) {
        settingsPayload.lastPublishedAt = nextPublishedAt;
      }
      if (whatsappNumber !== (settings.whatsappNumber || '')) settingsPayload.whatsappNumber = whatsappNumber;
      if (isWhatsappVerified !== (settings.isWhatsappVerified ?? false)) settingsPayload.isWhatsappVerified = isWhatsappVerified;
      if (personalPhone !== (settings.personalPhone || '')) settingsPayload.personalPhone = personalPhone;
      if (isPersonalPhoneVerified !== (settings.isPersonalPhoneVerified ?? false)) settingsPayload.isPersonalPhoneVerified = isPersonalPhoneVerified;
      if (address !== (settings.address || '')) settingsPayload.address = address;
      if (highlightMessage !== (settings.highlightMessage || '')) settingsPayload.highlightMessage = highlightMessage;
      if (category !== (settings.category || 'Moda y accesorios')) settingsPayload.category = category;
      if (keywords !== (settings.keywords || '')) settingsPayload.keywords = keywords;
      if (country !== (settings.country || 'Perú')) settingsPayload.country = country;
      if (hasBusinessHours !== (settings.hasBusinessHours ?? false)) settingsPayload.hasBusinessHours = hasBusinessHours;
      if (businessHoursTimezone !== (settings.businessHoursTimezone || 'America/Lima')) settingsPayload.businessHoursTimezone = businessHoursTimezone;
      if (facebookPage !== (settings.facebookPage || '')) settingsPayload.facebookPage = facebookPage;
      if (instagramUser !== (settings.instagramUser || '')) settingsPayload.instagramUser = instagramUser;
      if (twitterUser !== (settings.twitterUser || '')) settingsPayload.twitterUser = twitterUser;
      if (tiktokUser !== (settings.tiktokUser || '')) settingsPayload.tiktokUser = tiktokUser;
      if (email !== (settings.email || 'asoranaperu@gmail.com')) settingsPayload.email = email;

      if (scheduleJson !== savedRelationalSnapshotRef.current.schedule) {
        settingsPayload.businessHoursSchedule = businessHoursSchedule;
      }
      if (pmJson !== savedRelationalSnapshotRef.current.paymentMethods) {
        settingsPayload.paymentMethods = effectivePaymentMethods;
      }
      if (shippingZonesJson !== savedRelationalSnapshotRef.current.shippingZones) {
        settingsPayload.shippingZones = shippingZones;
      }
      if (paymentConfigJson !== savedRelationalSnapshotRef.current.paymentConfig) {
        settingsPayload.paymentConfig = paymentConfig;
      }

      if (Object.keys(settingsPayload).length > 0) {
        const res: any = await Promise.resolve(onUpdateSettings(settingsPayload));

        if (res && res.success === false) {
          setSaveSyncStatus('unsaved');
          if (!options?.silent) {
            notifyAction(res.error || 'No se pudieron guardar los cambios.', 'error', {
              title: 'Error al guardar',
            });
          }
          return false;
        }

        if (res?.newUsername) {
          setUsername(res.newUsername);
        }
      }

      if (options?.publishTimestamp) {
        setLastPublishedAt(options.publishTimestamp);
      }

      savedRelationalSnapshotRef.current = {
        schedule: scheduleJson,
        paymentMethods: pmJson,
        shippingZones: shippingZonesJson,
        paymentConfig: paymentConfigJson,
      };
      dirtyRef.current = false;
      setHasUnsavedFieldChanges(false);
      setSaveSyncStatus('saved-now');
      if (savedNowTimerRef.current !== null) window.clearTimeout(savedNowTimerRef.current);
      savedNowTimerRef.current = window.setTimeout(() => {
        setSaveSyncStatus('synced');
      }, 3500);
      if (!options?.silent) {
        notifyAction(
          options?.publishTimestamp ? 'Cambios publicados correctamente' : 'Cambios guardados con éxito',
          'success'
        );
      }
      return true;
    } finally {
      setSavingButtonId(null);
    }
  };

  // Auto-guardado suave en Mi negocio, Envíos y plazos y Métodos de pago
  useEffect(() => {
    if (
      activeSubTab !== 'informacion-general' &&
      activeSubTab !== 'envios-plazos' &&
      activeSubTab !== 'metodos-pago'
    ) {
      return;
    }
    if (!hasUnsavedFieldChanges) return;

    if (activeSubTab === 'envios-plazos') {
      const hasInvalidZoneName = shippingZones.some((z) => !z.name.trim());
      const hasMissingPickupAddress = shippingZones.some((z) =>
        z.deliveryTypes.some((d) => d.template === 'recojo_tienda' && !d.pickupAddress?.trim())
      );
      if (hasInvalidZoneName || hasMissingPickupAddress) {
        return;
      }
    }

    if (autoSaveTimerRef.current !== null) window.clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = window.setTimeout(() => {
      void triggerSaveNotification('auto-save', { silent: true });
    }, 900);

    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [
    activeSubTab,
    hasUnsavedFieldChanges,
    businessName,
    description,
    targetAudience,
    websiteUrl,
    instagramUser,
    tiktokUser,
    facebookPage,
    shippingZones,
    paymentConfig,
  ]);

  const handlePublishSellerSection = async () => {
    if (activeSubTab === 'envios-plazos') {
      const invalidZone = shippingZones.find((z) => !z.name.trim());
      if (invalidZone) {
        notifyAction('El nombre de la zona es obligatorio.', 'error');
        return;
      }
    }
    await triggerSaveNotification('publish', {
      publishTimestamp: formatPublishedTimestamp(new Date()),
    });
  };

  // Cualquier edición en un campo de Configuración marca el formulario como "sin guardar"
  // (antes solo ocurría en "Campos adicionales"). Se limpia al guardar o al descartar.
  useEffect(() => {
    const markDirty = (e: Event) => {
      const t = e.target as HTMLElement | null;
      if (!t || !rootRef.current?.contains(t)) return;
      if (t.closest('[data-dirty-ignore]')) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) {
        dirtyRef.current = true;
        setHasUnsavedFieldChanges(true);
        setSaveSyncStatus('unsaved');
      }
    };
    document.addEventListener('input', markDirty, true);
    document.addEventListener('change', markDirty, true);
    return () => {
      document.removeEventListener('input', markDirty, true);
      document.removeEventListener('change', markDirty, true);
    };
  }, []);

  useUnsavedGuard({
    isDirty: hasUnsavedFieldChanges,
    save: () => triggerSaveNotification('unsaved-modal'),
    discard: () => {
      dirtyRef.current = false;
      setHasUnsavedFieldChanges(false);
      onSubTabChange(pendingTargetSubTabRef.current ?? activeSubTab);
      pendingTargetSubTabRef.current = null;
      onResetForm();
    },
  });

  const isModernSellerPage =
    activeSubTab === 'informacion-general' ||
    activeSubTab === 'envios-plazos' ||
    activeSubTab === 'metodos-pago';

  return (
    <div
      ref={rootRef}
      className={
        isModernSellerPage
          ? 'w-full px-3.5 sm:px-6 lg:px-8 pt-2 sm:pt-3 pb-24 md:pb-10'
          : 'w-full px-3 sm:px-5 pt-1 pb-6 space-y-6'
      }
    >
      {/* Horizontal Subtabs Scrollbar */}
      {!isModernSellerPage && (
        <SubTabsNav<ConfiguracionSubTab>
          activeTab={activeSubTab}
          onChange={handleSubTabChange}
          labelClassName="text-base sm:text-lg"
          tabs={[
            { id: 'informacion-general', label: 'Tu negocio' },
            { id: 'envios-plazos', label: 'Envíos y plazos' },
            { id: 'metodos-pago', label: 'Métodos de pago' },
            { id: 'cuenta', label: 'Cuenta' },
          ]}
        />
      )}

      {/* ========================================================
          SUBTAB 1: TU NEGOCIO / MI NEGOCIO
          ======================================================== */}
      {activeSubTab === 'informacion-general' && (
        <TuNegocioView
          businessName={businessName}
          setBusinessName={setBusinessName}
          description={description}
          setDescription={setDescription}
          targetAudience={targetAudience}
          setTargetAudience={setTargetAudience}
          websiteUrl={websiteUrl}
          setWebsiteUrl={setWebsiteUrl}
          instagramUser={instagramUser}
          setInstagramUser={setInstagramUser}
          tiktokUser={tiktokUser}
          setTiktokUser={setTiktokUser}
          facebookPage={facebookPage}
          setFacebookPage={setFacebookPage}
          lastPublishedAt={lastPublishedAt}
          saveStatus={saveSyncStatus}
          hasPendingChanges={hasUnsavedFieldChanges}
          onPublish={handlePublishSellerSection}
          settings={settings}
          productsCount={productsCount}
          onNavigateSubTab={handleSubTabChange}
          markDirty={markFormDirty}
        />
      )}

      {/* ========================================================
          SUBTAB 1B: ENVÍOS Y PLAZOS
          ======================================================== */}
      {activeSubTab === 'envios-plazos' && (
        <EnviosYPlazosView
          zones={shippingZones}
          setZones={setShippingZones}
          shalomIntegration={shalomIntegration}
          setShalomIntegration={(next) => {
            setShalomIntegration(next);
            void onUpdateSettings({ shalomIntegration: next });
          }}
          lastPublishedAt={lastPublishedAt}
          saveStatus={saveSyncStatus}
          hasPendingChanges={hasUnsavedFieldChanges}
          onPublish={handlePublishSellerSection}
          settings={{ ...settings, shippingZones }}
          productsCount={productsCount}
          onNavigateSubTab={handleSubTabChange}
          markDirty={markFormDirty}
        />
      )}

      {/* ========================================================
          SUBTAB 2: CUENTA (screenshots image_a6da977e.png, image_a41cfbe3.png, image_e9bdd890.png)
          ======================================================== */}
      {activeSubTab === 'cuenta' && (
        <div className="space-y-6 max-w-xl text-xs text-slate-800 animate-fade-in">
          <div>
            <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-4">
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
                className="flex-1 min-w-0 px-3 py-2 bg-[#edf2f7] rounded-md md:text-sm outline-none text-slate-700 font-normal"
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
                className="px-4 py-2 bg-[#1b4d3e] text-white text-xs font-semibold rounded hover:bg-[#164034] transition-colors cursor-pointer shrink-0"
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
              <h3 className="text-base font-bold text-slate-900">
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
          {showEmailModal && createPortal(
            <div className="fixed inset-0 z-[110] bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
              <div className="bg-white rounded-xl max-w-sm w-full max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-slate-200 relative space-y-4 animate-scale-in text-xs">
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
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded md:text-xs outline-none text-slate-800 border border-transparent focus:border-slate-300 focus:bg-white"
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
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded md:text-xs outline-none text-slate-800 border border-transparent focus:border-slate-300 focus:bg-white"
                      required
                    />
                    <p className="text-xs text-slate-500 mt-1">
                      Ingresá la contraseña que utilizaste para ingresar
                    </p>
                  </div>
                </div>

                {emailChangeError && (
                  <p className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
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
                    className="inline-flex items-center justify-center gap-2 px-5 py-2 bg-[#1b4d3e] hover:bg-[#164034] disabled:opacity-75 disabled:cursor-not-allowed text-white font-bold rounded cursor-pointer text-xs transition-colors shadow-2xs"
                  >
                    {emailChangeLoading ? (
                      <>
                        <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Guardando...</span>
                      </>
                    ) : (
                      'Guardar'
                    )}
                  </button>
                </div>
                  </>
                )}
              </div>
            </div>,
            document.body
          )}

          {/* Modal Habilitar Cuenta matching image_e9bdd890.png and image_44cbb6b6.png */}
          {showEnableAccountModal && createPortal(
            <div className="fixed inset-0 z-[110] bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
              <div className="bg-white rounded-xl max-w-sm w-full max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-slate-200 relative space-y-4 animate-scale-in text-xs">
                <button
                  type="button"
                  disabled={isTogglingAccount}
                  onClick={() => setShowEnableAccountModal(false)}
                  className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer p-1 rounded border border-slate-200"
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
                    disabled={isTogglingAccount}
                    onClick={() => setShowEnableAccountModal(false)}
                    className="px-5 py-2 bg-[#edf2f7] text-slate-700 font-bold rounded hover:bg-slate-200 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer text-xs transition-colors"
                  >
                    Volver
                  </button>
                  <button
                    type="button"
                    disabled={isTogglingAccount}
                    onClick={async () => {
                      if (isTogglingAccount) return;
                      setIsTogglingAccount(true);
                      try {
                        const res = await onUpdateSettings({ isDisabled: false, disabledReason: '' });
                        if (res && res.success === false) {
                          setShowEnableAccountModal(false);
                          notifyAction(res.error || 'No se pudo habilitar la cuenta.', 'error', {
                            title: 'Error al guardar',
                          });
                          return;
                        }
                        setIsAccountDisabled(false);
                        setShowEnableAccountModal(false);
                        notifyAction('Cambios guardados con éxito', 'success');
                      } finally {
                        setIsTogglingAccount(false);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2 bg-[#1b4d3e] hover:bg-[#164034] disabled:hover:bg-[#1b4d3e] disabled:opacity-75 disabled:cursor-not-allowed text-white font-bold rounded cursor-pointer text-xs transition-colors shadow-2xs"
                  >
                    {isTogglingAccount ? (
                      <>
                        <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Habilitando...</span>
                      </>
                    ) : (
                      'Habilitar'
                    )}
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}

          {/* Modal Deshabilitar Cuenta */}
          {showDisableAccountModal && createPortal(
            <div className="fixed inset-0 z-[110] bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
              <div className="bg-white rounded-xl max-w-sm w-full max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-slate-200 relative space-y-4 animate-scale-in text-xs">
                <button
                  type="button"
                  disabled={isTogglingAccount}
                  onClick={() => setShowDisableAccountModal(false)}
                  className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer p-1 rounded border border-slate-200"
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
                    disabled={isTogglingAccount}
                    onClick={() => setShowDisableAccountModal(false)}
                    className="px-5 py-2 bg-[#edf2f7] text-slate-700 font-bold rounded hover:bg-slate-200 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer text-xs transition-colors"
                  >
                    Volver
                  </button>
                  <button
                    type="button"
                    disabled={isTogglingAccount}
                    onClick={async () => {
                      if (isTogglingAccount) return;
                      setIsTogglingAccount(true);
                      try {
                        const res = await onUpdateSettings({
                          isDisabled: true,
                          disabledReason: 'Tienda pausada temporalmente',
                        });
                        if (res && res.success === false) {
                          setShowDisableAccountModal(false);
                          notifyAction(res.error || 'No se pudo deshabilitar la cuenta.', 'error', {
                            title: 'Error al guardar',
                          });
                          return;
                        }
                        setIsAccountDisabled(true);
                        setShowDisableAccountModal(false);
                        notifyAction('Cambios guardados con éxito', 'success');
                      } finally {
                        setIsTogglingAccount(false);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2 bg-rose-700 hover:bg-rose-800 disabled:hover:bg-rose-700 disabled:opacity-75 disabled:cursor-not-allowed text-white font-bold rounded cursor-pointer text-xs transition-colors shadow-2xs"
                  >
                    {isTogglingAccount ? (
                      <>
                        <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Deshabilitando...</span>
                      </>
                    ) : (
                      'Deshabilitar'
                    )}
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}

        </div>
      )}

      {/* ========================================================
          SUBTAB 5: MÉTODOS DE PAGO
          ======================================================== */}
      {activeSubTab === 'metodos-pago' && (
        <MetodosDePagoView
          config={paymentConfig}
          setConfig={setPaymentConfig}
          lastPublishedAt={lastPublishedAt}
          saveStatus={saveSyncStatus}
          hasPendingChanges={hasUnsavedFieldChanges}
          onPublish={handlePublishSellerSection}
          settings={{ ...settings, paymentConfig }}
          productsCount={productsCount}
          onNavigateSubTab={handleSubTabChange}
          markDirty={markFormDirty}
        />
      )}

    </div>
  );
};
