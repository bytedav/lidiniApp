import React, { useState, useEffect, useRef, Suspense } from 'react';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../components/ui/alert-dialog';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { SaveBar } from '../components/ui/save-bar';
import { Spinner } from '../components/ui/spinner';
import { SettingsFormSkeleton } from '../components/Skeleton';
import { 
  ConfiguracionSubTab, 
  StoreSettings, 
  DaySchedule,
  MinimumOrderConfig,
  ShippingZone,
  PaymentPageConfig,
  Product,
  Order,
  OrderOnlinePaymentSummary,
} from '../types';
import { SubTabsNav } from '../components/SubTabsNav';
import { notifyAction } from '../components/ActionToast';
import type { MercadoPagoStatusSyncPatch } from './settings/MetodosDePagoView';
import type { BusinessConfigTabId } from './settings/BusinessConfigView';
import type { SaveSyncStatus } from './settings/SellerPageHeader';
import { pathFromState } from '../routing/dashboardRoutes';

const TuNegocioView = React.lazy(() =>
  import('./settings/TuNegocioView').then((m) => ({ default: m.TuNegocioView }))
);
const EnviosYPlazosView = React.lazy(() =>
  import('./settings/EnviosYPlazosView').then((m) => ({ default: m.EnviosYPlazosView }))
);
const MetodosDePagoView = React.lazy(() =>
  import('./settings/MetodosDePagoView').then((m) => ({ default: m.MetodosDePagoView }))
);
const AgentePersonalidadView = React.lazy(() =>
  import('./settings/SellerAgentSubViews').then((m) => ({ default: m.AgentePersonalidadView }))
);
const AgenteMensajesView = React.lazy(() =>
  import('./settings/SellerAgentSubViews').then((m) => ({ default: m.AgenteMensajesView }))
);
const AgenteFlujosView = React.lazy(() =>
  import('./settings/SellerAgentSubViews').then((m) => ({ default: m.AgenteFlujosView }))
);
const SellerRecordatoriosView = React.lazy(() =>
  import('./settings/SellerRecordatoriosView').then((m) => ({ default: m.SellerRecordatoriosView }))
);
const SellerFaqView = React.lazy(() =>
  import('./settings/SellerFaqTemplatesView').then((m) => ({ default: m.SellerFaqView }))
);
const SellerOverviewView = React.lazy(() =>
  import('./settings/SellerOverviewView').then((m) => ({ default: m.SellerOverviewView }))
);
const BusinessConfigView = React.lazy(() =>
  import('./settings/BusinessConfigView').then((m) => ({ default: m.BusinessConfigView }))
);
import { useUnsavedChanges, useUnsavedGuard } from '../hooks/useUnsavedChanges';
import { normalizeBusinessHoursSchedule, createDefaultPaymentPageConfig } from '../mockData';
import { translateAuthError } from '../services/storeService';
import { supabase } from '../utils/supabase';
import { authRedirectUrl } from '../services/authRedirect';
import { IoCloseOutline } from '../components/Icons';
import { isDraftOnlyField } from '../utils/dirtyIgnore';
import { publishAgentSnapshot } from '../services/workspaceConfigService';
import { resolveStorePermissions } from '../utils/rolePermissions';

interface SettingsViewProps {
  settings: StoreSettings;
  currentUserEmail?: string;
  onUpdateSettings: (newSettings: Partial<StoreSettings>) => Promise<{ success: boolean; error?: string; newUsername?: string }> | void;
  defaultSubTab?: ConfiguracionSubTab;
  onActiveSubTabChange?: (tab: ConfiguracionSubTab) => void;
  businessConfigTab?: BusinessConfigTabId;
  onBusinessConfigTabChange?: (tab: BusinessConfigTabId) => void;
  products?: Product[];
  sellerActive?: boolean;
  onToggleSellerActive?: (next: boolean) => void;
  onLogout?: () => Promise<void> | void;
  onOpenWhatsAppChannel?: () => void;
  onMercadoPagoStatusSync?: (patch: MercadoPagoStatusSyncPatch) => void;
  orders?: Order[];
  onOnlinePaymentGenerated?: (orderId: string, payment: OrderOnlinePaymentSummary) => void;
  onSyncModulesState?: (patch: Partial<Pick<StoreSettings, 'moduleMayoristas'>>) => void;
  onNavigateToProducts?: () => void;
  isPremiumPlan?: boolean;
  onNavigateToPlans?: () => void;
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
  if (raw === 'cuenta-api-keys') return 'cuenta-api-keys';
  if (raw === 'agente-personalidad') return 'agente-personalidad';
  if (raw === 'agente-mensajes') return 'agente-mensajes';
  if (raw === 'agente-flujos') return 'agente-flujos';
  if (raw === 'vendedor-resumen') return 'vendedor-resumen';
  if (raw === 'vendedor-recordatorios') return 'vendedor-recordatorios';
  if (raw === 'vendedor-faq') return 'vendedor-faq';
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
  currentUserEmail,
  onUpdateSettings,
  defaultSubTab = 'informacion-general',
  onSubTabChange,
  businessConfigTab,
  onBusinessConfigTabChange,
  onResetForm,
  products = [],
  sellerActive = true,
  onToggleSellerActive,
  onLogout,
  onOpenWhatsAppChannel,
  onMercadoPagoStatusSync,
  onSyncModulesState,
  onNavigateToProducts,
  isPremiumPlan = false,
  onNavigateToPlans,
}) => {
  const perms = resolveStorePermissions(settings);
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

  const handleSubTabChange = (tab: ConfiguracionSubTab) => {
    if (tab === activeSubTab) return;
    pendingTargetSubTabRef.current = tab;
    requestLeave(() => {
      pendingTargetSubTabRef.current = null;
      setActiveSubTab(tab);
      onSubTabChange(tab);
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
    Array.isArray(settings.shippingZones)
      ? JSON.parse(JSON.stringify(settings.shippingZones))
      : []
  );
  const [minOrder, setMinOrder] = useState<MinimumOrderConfig>(() => ({
    general: Number(settings.minOrder?.general || 0),
    pickup: settings.minOrder?.pickup != null ? Number(settings.minOrder.pickup) : undefined,
    delivery: settings.minOrder?.delivery != null ? Number(settings.minOrder.delivery) : undefined,
  }));
  const [paymentConfig, setPaymentConfig] = useState<PaymentPageConfig>(() =>
    settings.paymentConfig
      ? JSON.parse(JSON.stringify(settings.paymentConfig))
      : createDefaultPaymentPageConfig()
  );
  const [saveSyncStatus, setSaveSyncStatus] = useState<SaveSyncStatus>('synced');
  const savedNowTimerRef = useRef<number | null>(null);
  const autoSaveTimerRef = useRef<number | null>(null);
  const inFlightSavePromiseRef = useRef<Promise<boolean> | null>(null);

  const [category, setCategory] = useState(settings.category);
  const [keywords, setKeywords] = useState(settings.keywords);
  const [country, setCountry] = useState(settings.country);
  const [currency, setCurrency] = useState(settings.currency || 'PEN');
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
    shippingZones: string;
    paymentConfig: string;
  }>({
    schedule: JSON.stringify(normalizeBusinessHoursSchedule(settings.businessHoursSchedule)),
    shippingZones: JSON.stringify(
      Array.isArray(settings.shippingZones) ? settings.shippingZones : []
    ),
    paymentConfig: JSON.stringify(
      settings.paymentConfig || createDefaultPaymentPageConfig()
    ),
  });
  // Contador de ediciones del usuario. Permite saber si el usuario siguió editando mientras un
  // guardado estaba en vuelo (en ese caso NO se debe marcar el formulario como "limpio" ni
  // sobrescribir sus campos con la respuesta del servidor).
  const editRevisionRef = useRef(0);
  const lastSaveDoneAtRef = useRef(0);
  const activeSubTabRef = useRef<string>('');
  activeSubTabRef.current = activeSubTab;
  const noteUserEdit = () => {
    editRevisionRef.current += 1;
    dirtyRef.current = true;
    setHasUnsavedFieldChanges(true);
    setSaveSyncStatus('unsaved');
    try {
      window.dispatchEvent(new Event('lidini:settings-edited'));
    } catch {
      // ignore
    }
  };
  const markFormDirty = () => {
    noteUserEdit();
  };

  const handleMercadoPagoStatusSync = (patch: MercadoPagoStatusSyncPatch) => {
    setPaymentConfig((prev) => {
      const nextOnline =
        patch.onlinePaymentEnabled !== undefined
          ? patch.onlinePaymentEnabled
          : patch.mercadoPagoConnected
            ? prev.onlinePaymentEnabled
            : false;
      const next: PaymentPageConfig = {
        ...prev,
        mercadoPagoConnected: patch.mercadoPagoConnected,
        mercadoPagoAccountLabel: patch.mercadoPagoAccountLabel,
        mercadoPagoConnectedAt: patch.mercadoPagoConnectedAt,
        onlinePaymentEnabled: nextOnline,
      };
      try {
        const prevSaved = JSON.parse(savedRelationalSnapshotRef.current.paymentConfig || '{}');
        savedRelationalSnapshotRef.current.paymentConfig = JSON.stringify({
          ...prevSaved,
          mercadoPagoConnected: next.mercadoPagoConnected,
          mercadoPagoAccountLabel: next.mercadoPagoAccountLabel,
          mercadoPagoConnectedAt: next.mercadoPagoConnectedAt,
          onlinePaymentEnabled: next.onlinePaymentEnabled,
        });
      } catch {
        savedRelationalSnapshotRef.current.paymentConfig = JSON.stringify(next);
      }
      return next;
    });
    onMercadoPagoStatusSync?.(patch);
  };

  // Sincronizar estados locales cuando settings se cargan desde Supabase/BD
  useEffect(() => {
    const storeIdentity = settings.id || settings.username || '';
    const isSameStore = storeIdentity === lastStoreIdentityRef.current;
    lastStoreIdentityRef.current = storeIdentity;
    if (isSameStore && (dirtyRef.current || savingRef.current !== null)) {
      if (settings.paymentConfig) {
        const srvConnected = Boolean(settings.paymentConfig.mercadoPagoConnected);
        const srvLabel = String(settings.paymentConfig.mercadoPagoAccountLabel || '');
        const srvConnectedAt = settings.paymentConfig.mercadoPagoConnectedAt || null;
        setPaymentConfig((prev) => {
          if (
            prev.mercadoPagoConnected === srvConnected &&
            prev.mercadoPagoAccountLabel === srvLabel &&
            (prev.mercadoPagoConnectedAt || null) === srvConnectedAt &&
            (srvConnected || !prev.onlinePaymentEnabled)
          ) {
            return prev;
          }
          const nextOnline = srvConnected ? prev.onlinePaymentEnabled : false;
          try {
            const prevSaved = JSON.parse(savedRelationalSnapshotRef.current.paymentConfig || '{}');
            savedRelationalSnapshotRef.current.paymentConfig = JSON.stringify({
              ...prevSaved,
              mercadoPagoConnected: srvConnected,
              mercadoPagoAccountLabel: srvLabel,
              mercadoPagoConnectedAt: srvConnectedAt,
              onlinePaymentEnabled: nextOnline,
            });
          } catch {
            // ignore
          }
          return {
            ...prev,
            mercadoPagoConnected: srvConnected,
            mercadoPagoAccountLabel: srvLabel,
            mercadoPagoConnectedAt: srvConnectedAt,
            onlinePaymentEnabled: nextOnline,
          };
        });
      }
      return;
    }
    // Justo después de guardar, una recarga del servidor puede traer datos todavía incompletos
    // o anteriores: no se pisa lo que el usuario acaba de configurar.
    if (isSameStore && Date.now() - lastSaveDoneAtRef.current < 4000) {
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
    setCurrency(settings.currency || 'PEN');
    setHasBusinessHours(settings.hasBusinessHours ?? false);
    setBusinessHoursTimezone(settings.businessHoursTimezone || 'America/Lima');
    const nextSchedule = normalizeBusinessHoursSchedule(settings.businessHoursSchedule);
    setBusinessHoursSchedule(nextSchedule);
    setFacebookPage(settings.facebookPage || '');
    setInstagramUser(settings.instagramUser || '');
    setTwitterUser(settings.twitterUser || '');
    setTiktokUser(settings.tiktokUser || '');
    setEmail(settings.email || 'asoranaperu@gmail.com');
    setIsAccountDisabled(Boolean(settings.isDisabled));
    setTargetAudience(settings.targetAudience || '');
    setWebsiteUrl(settings.websiteUrl || '');
    setLastPublishedAt(settings.lastPublishedAt || '');
    const nextZones = Array.isArray(settings.shippingZones)
      ? JSON.parse(JSON.stringify(settings.shippingZones))
      : [];
    setShippingZones(nextZones);
    setMinOrder({
      general: Number(settings.minOrder?.general || 0),
      pickup: settings.minOrder?.pickup != null ? Number(settings.minOrder.pickup) : undefined,
      delivery: settings.minOrder?.delivery != null ? Number(settings.minOrder.delivery) : undefined,
    });
    const nextPaymentConfig: PaymentPageConfig = settings.paymentConfig
      ? JSON.parse(JSON.stringify(settings.paymentConfig))
      : createDefaultPaymentPageConfig();
    setPaymentConfig(nextPaymentConfig);
    savedRelationalSnapshotRef.current = {
      schedule: JSON.stringify(nextSchedule),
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
  const [isAccountDisabled, setIsAccountDisabled] = useState(
    Boolean(settings.isDisabled)
  );
  const [isTogglingAccount, setIsTogglingAccount] = useState(false);
  useEffect(() => {
    setIsAccountDisabled(Boolean(settings.isDisabled));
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
    if (!perms.canEditStoreIdentity) {
      setEmailChangeError('Solo el propietario del negocio puede cambiar el correo de acceso.');
      return;
    }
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
  const [collapseAllTick, setCollapseAllTick] = useState(0);
  dirtyRef.current = hasUnsavedFieldChanges;

  const triggerSaveNotification = async (
    buttonId: string = 'unsaved-modal',
    options?: { silent?: boolean; publishTimestamp?: string }
  ): Promise<boolean> => {
    if (!perms.canEditStoreSettings) {
      if (!options?.silent) {
        notifyAction('Tu rol Usuario no puede modificar la configuración del negocio.', 'error');
      }
      return false;
    }
    if (buttonId !== 'auto-save' && autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (inFlightSavePromiseRef.current) {
      if (buttonId === 'auto-save') return false;
      try {
        await inFlightSavePromiseRef.current;
      } catch {
        // continuar con el guardado explícito
      }
    }
    if (savingRef.current !== null) return false;

    const runSave = async (): Promise<boolean> => {
      savingRef.current = buttonId;
      setSavingButtonId(buttonId);
      setSaveSyncStatus('saving');
      const revisionAtStart = editRevisionRef.current;
      try {
        const scheduleJson = JSON.stringify(businessHoursSchedule);
        // Al publicar, todos los tipos de entrega quedan listos (no hace falta pulsar "Listo" en cada uno).
        const zonesToSave: ShippingZone[] = options?.publishTimestamp
          ? shippingZones.map((z) => ({
              ...z,
              deliveryTypes: z.deliveryTypes.map((d) => (d.isReady ? d : { ...d, isReady: true })),
            }))
          : shippingZones;
        if (options?.publishTimestamp && zonesToSave.some((z, i) => z.deliveryTypes.some((d, j) => d !== shippingZones[i].deliveryTypes[j]))) {
          setShippingZones(zonesToSave);
        }
        const shippingZonesJson = JSON.stringify(zonesToSave);
        const paymentConfigJson = JSON.stringify(paymentConfig);
        const nextPublishedAt = options?.publishTimestamp || lastPublishedAt;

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
        if (currency !== (settings.currency || 'PEN')) settingsPayload.currency = currency;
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
        if (shippingZonesJson !== savedRelationalSnapshotRef.current.shippingZones) {
          settingsPayload.shippingZones = zonesToSave;
        }
        if (
          Number(minOrder.general || 0) !== Number(settings.minOrder?.general || 0) ||
          (minOrder.pickup ?? null) !== (settings.minOrder?.pickup ?? null) ||
          (minOrder.delivery ?? null) !== (settings.minOrder?.delivery ?? null)
        ) {
          settingsPayload.minOrder = minOrder;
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
          shippingZones: shippingZonesJson,
          paymentConfig: paymentConfigJson,
        };
        if (editRevisionRef.current === revisionAtStart) {
          dirtyRef.current = false;
          setHasUnsavedFieldChanges(false);
          setSaveSyncStatus('saved-now');
          if (savedNowTimerRef.current !== null) window.clearTimeout(savedNowTimerRef.current);
          savedNowTimerRef.current = window.setTimeout(() => {
            setSaveSyncStatus('synced');
          }, 3500);
        } else {
          // El usuario siguió editando mientras se guardaba: se conserva el estado "sin guardar"
          // y el autoguardado se reprograma al terminar este guardado.
          dirtyRef.current = true;
          setHasUnsavedFieldChanges(true);
          setSaveSyncStatus('unsaved');
        }
        if (!options?.silent) {
          notifyAction(
            options?.publishTimestamp ? 'Cambios publicados correctamente' : 'Cambios guardados con éxito',
            'success'
          );
        }
        setCollapseAllTick((n) => n + 1);
        return true;
      } finally {
        lastSaveDoneAtRef.current = Date.now();
        savingRef.current = null;
        setSavingButtonId(null);
      }
    };

    const promise = runSave();
    inFlightSavePromiseRef.current = promise;
    try {
      return await promise;
    } finally {
      if (inFlightSavePromiseRef.current === promise) {
        inFlightSavePromiseRef.current = null;
      }
    }
  };

  // Sin autoguardado: los cambios de Tu negocio, Envíos y plazos y Métodos de pago se guardan
  // solo al pulsar "Publicar" (o al elegir "Guardar" en el aviso de cambios sin guardar).

  const publishSellerSectionWithResult = async (): Promise<boolean> => {
    if (!perms.canEditStoreSettings) {
      notifyAction('Tu rol Usuario no puede publicar cambios de configuración.', 'error');
      return false;
    }
    if (activeSubTab === 'envios-plazos') {
      const invalidZone = shippingZones.find((z) => !z.name.trim());
      if (invalidZone) {
        notifyAction('El nombre de la zona es obligatorio.', 'error');
        return false;
      }
      const missingPickup = shippingZones.some((z) =>
        z.deliveryTypes.some((d) => d.template === 'recojo_tienda' && !d.pickupAddress?.trim())
      );
      if (missingPickup) {
        notifyAction('La dirección del punto de recojo es obligatoria.', 'error');
        return false;
      }
    }
    const publishTs = new Date().toISOString();
    const ok = await triggerSaveNotification('publish', {
      publishTimestamp: publishTs,
    });
    if (ok && (activeSubTab === 'metodos-pago' || activeSubTab === 'vendedor-resumen')) {
      const cleanSlug = (username || settings.username || '').trim();
      if (cleanSlug) {
        await publishAgentSnapshot(cleanSlug, publishTs, settings.id);
      }
    }
    return ok;
  };

  const handlePublishSellerSection = async (): Promise<void> => {
    await publishSellerSectionWithResult();
  };

  // Cualquier edición en un campo de Configuración marca el formulario como "sin guardar"
  // (antes solo ocurría en "Campos adicionales"). Se limpia al guardar o al descartar.
  useEffect(() => {
    const markDirty = (e: Event) => {
      const t = e.target as HTMLElement | null;
      if (!t || !rootRef.current?.contains(t)) return;
      if (isDraftOnlyField(t)) return;
      // Las pantallas del vendedor (personalidad, mensajes, flujos, recordatorios, FAQ) guardan por su
      // cuenta en cada cambio: no usan el formulario compartido ni su autoguardado.
      const tab = activeSubTabRef.current;
      if (tab.startsWith('agente-') || tab.startsWith('vendedor-')) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) {
        noteUserEdit();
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
    activeSubTab === 'vendedor-resumen' ||
    activeSubTab === 'informacion-general' ||
    activeSubTab === 'envios-plazos' ||
    activeSubTab === 'metodos-pago' ||
    activeSubTab === 'agente-personalidad' ||
    activeSubTab === 'agente-mensajes' ||
    activeSubTab === 'agente-flujos' ||
    activeSubTab === 'vendedor-recordatorios' ||
    activeSubTab === 'vendedor-faq' ||
    activeSubTab === 'cuenta' ||
    activeSubTab === 'cuenta-api-keys';

  return (
    <div
      ref={rootRef}
      className={
        activeSubTab === 'agente-flujos'
          ? 'w-full flex-1 flex flex-col min-h-0 px-0 md:px-3.5 lg:px-4 pt-0 md:pt-1.5 pb-0 md:pb-2 overflow-hidden'
          : isModernSellerPage
            ? 'w-full max-w-[92.5rem] mx-auto px-3 sm:px-4 pt-1.5 pb-12 md:pb-4'
            : 'w-full max-w-[92.5rem] mx-auto px-3 sm:px-4 pt-1.5 pb-4 space-y-2.5'
      }
    >
      {/* Horizontal Subtabs Scrollbar */}
      {!isModernSellerPage && (
        <SubTabsNav<ConfiguracionSubTab>
          activeTab={activeSubTab}
          onChange={handleSubTabChange}
          getTabHref={(id) => pathFromState({ tab: 'configuracion', subtab: id })}
          labelClassName="text-base md:text-[0.9375rem]"
          tabs={[
            { id: 'informacion-general', label: 'Tu negocio' },
            { id: 'envios-plazos', label: 'Envíos y plazos' },
            { id: 'metodos-pago', label: 'Métodos de pago' },
            { id: 'cuenta', label: 'Cuenta' },
          ]}
        />
      )}

      <Suspense fallback={<SettingsFormSkeleton />}>
      {/* ========================================================
          SUBTAB 0: RESUMEN DE VENDEDOR
          ======================================================== */}
      {activeSubTab === 'vendedor-resumen' && (
        <SellerOverviewView
          settings={{ ...settings, shippingZones, paymentConfig, lastPublishedAt }}
          sellerActive={sellerActive}
          onToggleSellerActive={onToggleSellerActive}
          onNavigateSubTab={handleSubTabChange}
          onOpenWhatsAppChannel={onOpenWhatsAppChannel}
          onPublishAll={handlePublishSellerSection}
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
          twitterUser={twitterUser}
          setTwitterUser={setTwitterUser}
          address={address}
          setAddress={setAddress}
          hasBusinessHours={hasBusinessHours}
          setHasBusinessHours={setHasBusinessHours}
          businessHoursTimezone={businessHoursTimezone}
          setBusinessHoursTimezone={setBusinessHoursTimezone}
          businessHoursSchedule={businessHoursSchedule}
          setBusinessHoursSchedule={setBusinessHoursSchedule}
          lastPublishedAt={lastPublishedAt}
          saveStatus={saveSyncStatus}
          hasPendingChanges={hasUnsavedFieldChanges}
          onPublish={handlePublishSellerSection}
          settings={settings}
          onNavigateSubTab={handleSubTabChange}
          markDirty={markFormDirty}
          collapseSignal={collapseAllTick}
        />
      )}

      {/* ========================================================
          SUBTAB 1B: ENVÍOS Y PLAZOS
          ======================================================== */}
      {activeSubTab === 'envios-plazos' && (
        <EnviosYPlazosView
          zones={shippingZones}
          setZones={setShippingZones}
          minOrder={minOrder}
          onChangeMinOrder={setMinOrder}
          lastPublishedAt={lastPublishedAt}
          saveStatus={saveSyncStatus}
          hasPendingChanges={hasUnsavedFieldChanges}
          onPublish={handlePublishSellerSection}
          settings={{ ...settings, shippingZones, minOrder }}
          onNavigateSubTab={handleSubTabChange}
          markDirty={markFormDirty}
          collapseSignal={collapseAllTick}
        />
      )}

      {/* ========================================================
          SUBTAB 2: CUENTA & CONFIGURACIÓN DE EMPRESA (BusinessConfigView)
          ======================================================== */}
      {(activeSubTab === 'cuenta' || activeSubTab === 'cuenta-api-keys') && (
        <BusinessConfigView
          settings={settings}
          currentUserEmail={currentUserEmail}
          businessName={businessName}
          setBusinessName={setBusinessName}
          country={country}
          setCountry={setCountry}
          currency={currency}
          setCurrency={setCurrency}
          email={email}
          isAccountDisabled={isAccountDisabled}
          onOpenEmailModal={() => {
            if (!perms.canEditStoreIdentity) {
              notifyAction('Solo el propietario puede modificar el correo principal.', 'error');
              return;
            }
            setEmailChangeNew('');
            setEmailChangePassword('');
            setEmailChangeError(null);
            setEmailChangeSentTo(null);
            setShowEmailModal(true);
          }}
          onToggleDisableModal={() => {
            if (!perms.canEditStoreIdentity) {
              notifyAction('Solo el propietario puede pausar o habilitar la tienda.', 'error');
              return;
            }
            if (isAccountDisabled) {
              setShowEnableAccountModal(true);
            } else {
              setShowDisableAccountModal(true);
            }
          }}
          onSaveBusinessBasics={() => triggerSaveNotification('business-config')}
          onLogoutEverywhere={onLogout}
          onSyncModulesState={onSyncModulesState}
          onNavigateToProducts={onNavigateToProducts}
          isPremiumPlan={isPremiumPlan}
          onNavigateToPlans={onNavigateToPlans}
          initialTab={activeSubTab === 'cuenta-api-keys' ? 'api_keys' : businessConfigTab || 'cuenta'}
          activeTab={
            activeSubTab === 'cuenta-api-keys'
              ? 'api_keys'
              : businessConfigTab
          }
          onTabChange={onBusinessConfigTabChange}
          collapseSignal={collapseAllTick}
        />
      )}

      {/* ========================================================
          SUBTAB 3: AGENTE AI (PERSONALIDAD, MENSAJES, FLUJOS)
          ======================================================== */}
      {activeSubTab === 'agente-personalidad' && (
        <AgentePersonalidadView
          settings={settings}
          products={products}
          onNavigateSubTab={handleSubTabChange}
        />
      )}

      {activeSubTab === 'agente-mensajes' && (
        <AgenteMensajesView
          settings={settings}
          products={products}
          onNavigateSubTab={handleSubTabChange}
        />
      )}

      {activeSubTab === 'agente-flujos' && (
        <AgenteFlujosView
          settings={settings}
          products={products}
          onNavigateSubTab={handleSubTabChange}
        />
      )}

      {/* ========================================================
          SUBTAB 4: VENDEDOR -> RECORDATORIOS, FAQ
          ======================================================== */}
      {activeSubTab === 'vendedor-recordatorios' && (
        <SellerRecordatoriosView
          settings={settings}
          onNavigateSubTab={handleSubTabChange}
        />
      )}

      {activeSubTab === 'vendedor-faq' && (
        <SellerFaqView
          settings={settings}
          onNavigateSubTab={handleSubTabChange}
        />
      )}
      </Suspense>

          {/* Modal Cambiar E-mail */}
          <Dialog open={showEmailModal} onOpenChange={setShowEmailModal}>
            <DialogContent className="max-w-sm rounded-xl p-4 sm:p-5 text-xs">
              <DialogHeader>
                <DialogTitle>Cambiar e-mail</DialogTitle>
                <DialogDescription>
                  Tu e-mail actual es <span className="font-semibold text-slate-700">{email}</span>
                </DialogDescription>
              </DialogHeader>

              {emailChangeSentTo ? (
                <div className="space-y-2.5 pt-1">
                  <div className="py-2.5 px-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs space-y-1">
                    <p className="font-bold">Revisa tu correo para confirmar el cambio</p>
                    <p>
                      Enviamos un enlace de confirmación a <span className="font-semibold">{emailChangeSentTo}</span>.
                      Tu correo de acceso cambiará cuando lo confirmes; hasta entonces sigues ingresando con el actual.
                    </p>
                  </div>
                  <DialogFooter>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setShowEmailModal(false)}
                      className="px-4 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded"
                    >
                      Entendido
                    </Button>
                  </DialogFooter>
                </div>
              ) : (
                <>
                  <div className="space-y-2.5 pt-1">
                    <div>
                      <Label className="block font-semibold text-slate-800 mb-1">
                        Nuevo e-mail <span className="text-emerald-600 font-bold">*</span>
                      </Label>
                      <Input
                        type="email"
                        value={emailChangeNew}
                        data-dirty-ignore
                        onChange={(e) => setEmailChangeNew(e.target.value)}
                        className="bg-[#edf2f7] rounded md:text-xs text-slate-800 border-transparent focus:border-slate-300 focus:bg-white"
                        required
                      />
                    </div>

                    <div>
                      <Label className="block font-semibold text-slate-800 mb-1">
                        Contraseña actual <span className="text-emerald-600 font-bold">*</span>
                      </Label>
                      <Input
                        type="password"
                        value={emailChangePassword}
                        data-dirty-ignore
                        onChange={(e) => setEmailChangePassword(e.target.value)}
                        placeholder="••••••••••••••"
                        className="bg-[#edf2f7] rounded md:text-xs text-slate-800 border-transparent focus:border-slate-300 focus:bg-white"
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

                  <DialogFooter className="pt-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setShowEmailModal(false)}
                      className="bg-[#edf2f7] text-slate-700 font-bold hover:bg-slate-200 rounded"
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={emailChangeLoading}
                      onClick={handleChangeAccountEmail}
                      className="px-5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded"
                    >
                      {emailChangeLoading ? (
                        <span className="inline-flex items-center gap-2">
                          <Spinner className="size-3.5" />
                          <span>Guardando...</span>
                        </span>
                      ) : (
                        'Guardar'
                      )}
                    </Button>
                  </DialogFooter>
                </>
              )}
            </DialogContent>
          </Dialog>

          {/* Modal Habilitar Cuenta */}
          <AlertDialog
            open={showEnableAccountModal}
            onOpenChange={(open) => {
              if (!open && !isTogglingAccount) setShowEnableAccountModal(false);
            }}
          >
            <AlertDialogContent className="max-w-sm rounded-xl p-4 sm:p-5 text-xs">
              <AlertDialogHeader>
                <AlertDialogTitle>Habilitar tienda web</AlertDialogTitle>
                <AlertDialogDescription>
                  Vuelve a habilitar tu tienda web para que tus clientes puedan acceder a tu catálogo público y hacer pedidos.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isTogglingAccount}
                  onClick={() => setShowEnableAccountModal(false)}
                  className="px-5 bg-[#edf2f7] text-slate-700 font-bold hover:bg-slate-200 rounded"
                >
                  Volver
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={isTogglingAccount}
                  onClick={async () => {
                    if (isTogglingAccount) return;
                    setIsTogglingAccount(true);
                    try {
                      const res = await onUpdateSettings({
                        isDisabled: false,
                        disabledReason: '',
                        suspensionReason: null,
                      });
                      if (res && res.success === false) {
                        setShowEnableAccountModal(false);
                        notifyAction(res.error || 'No se pudo habilitar la tienda web.', 'error', {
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
                  className="px-5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded"
                >
                  {isTogglingAccount ? (
                    <span className="inline-flex items-center gap-2">
                      <Spinner className="size-3.5" />
                      <span>Habilitando...</span>
                    </span>
                  ) : (
                    'Habilitar'
                  )}
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          {/* Modal Deshabilitar Cuenta */}
          <AlertDialog
            open={showDisableAccountModal}
            onOpenChange={(open) => {
              if (!open && !isTogglingAccount) setShowDisableAccountModal(false);
            }}
          >
            <AlertDialogContent className="max-w-sm rounded-xl p-4 sm:p-5 text-xs">
              <AlertDialogHeader>
                <AlertDialogTitle>Pausar tienda web</AlertDialogTitle>
                <AlertDialogDescription>
                  Al pausar tu tienda web, tu catálogo público NO será visible para tus clientes hasta que lo vuelvas a habilitar. Tu panel y caja seguirán activos.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isTogglingAccount}
                  onClick={() => setShowDisableAccountModal(false)}
                  className="px-5 bg-[#edf2f7] text-slate-700 font-bold hover:bg-slate-200 rounded"
                >
                  Volver
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={isTogglingAccount}
                  onClick={async () => {
                    if (isTogglingAccount) return;
                    setIsTogglingAccount(true);
                    try {
                      const res = await onUpdateSettings({
                        isDisabled: true,
                        disabledReason:
                          (settings.disabledReason || '').trim() || 'Tienda pausada temporalmente',
                        suspensionReason: 'owner_pause',
                      });
                      if (res && res.success === false) {
                        setShowDisableAccountModal(false);
                        notifyAction(res.error || 'No se pudo pausar la tienda web.', 'error', {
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
                  className="px-5 bg-rose-700 hover:bg-rose-800 text-white font-bold rounded"
                >
                  {isTogglingAccount ? (
                    <span className="inline-flex items-center gap-2">
                      <Spinner className="size-3.5" />
                      <span>Deshabilitando...</span>
                    </span>
                  ) : (
                    'Deshabilitar'
                  )}
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

      {/* ========================================================
          SUBTAB 5: MÉTODOS DE PAGO
          ======================================================== */}
      {activeSubTab === 'metodos-pago' && (
        <Suspense fallback={<SettingsFormSkeleton />}>
          <MetodosDePagoView
            config={paymentConfig}
            setConfig={setPaymentConfig}
            lastPublishedAt={lastPublishedAt}
            saveStatus={saveSyncStatus}
            hasPendingChanges={hasUnsavedFieldChanges}
            onPublish={handlePublishSellerSection}
            settings={{ ...settings, paymentConfig }}
            onNavigateSubTab={handleSubTabChange}
            markDirty={markFormDirty}
            onMercadoPagoStatusSync={handleMercadoPagoStatusSync}
            collapseSignal={collapseAllTick}
          />
        </Suspense>
      )}

      {perms.canEditStoreSettings &&
        ['informacion-general', 'envios-plazos', 'metodos-pago', 'cuenta'].includes(activeSubTab) && (
        <SaveBar
          dirty={hasUnsavedFieldChanges}
          warnOnLeave={false}
          message="Tienes cambios sin publicar"
          savingMessage="Guardando..."
          savedMessage="Cambios guardados"
          errorMessage="Error al guardar"
          saveLabel={activeSubTab === 'cuenta' ? 'Guardar' : 'Publicar'}
          resetLabel="Descartar"
          retryLabel="Reintentar"
          onSave={async () => {
            const ok =
              activeSubTab === 'cuenta'
                ? await triggerSaveNotification('save-bar')
                : await publishSellerSectionWithResult();
            if (ok === false) {
              throw new Error('No se pudo guardar');
            }
          }}
          onReset={() => {
            dirtyRef.current = false;
            setHasUnsavedFieldChanges(false);
            onResetForm();
          }}
        />
      )}
    </div>
  );
};
