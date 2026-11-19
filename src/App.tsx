import { useUnsavedChanges } from './hooks/useUnsavedChanges';
import React, { useState, useEffect, useRef, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { useLiveSync } from './hooks/useLiveSync';
import { processAuthRedirect, isAuthRedirect } from './services/authRedirect';
import { 
  AppScreen, 
  MainTab, 
  InicioSubTab,
  PromocionarSubTab,
  StoreSettings, 
  Product,
  BalanceTransaction,
  StoreVisit,
  Order,
  OrderStatus,
  OrderWorkflowStage,
  StoreCustomer,
  CajaOrderFieldsConfig,
  TeamModulesConfig
} from './types';
import { 
  initialSettings,
  getStoreDataBySlug
} from './mockData';
import { 
  loadStoreData, 
  syncStoreSettingsToSupabase, 
  syncProductToSupabase, 
  syncProductsBulkToSupabase,
  deleteProductFromSupabase,
  syncCategoryRenameToSupabase,
  syncCatalogOrderToSupabase,
  addCategoryToSupabase,
  addBalanceTransactionToSupabase,
  refreshBalanceData,
  updateOrderStatusInBackend,
  bulkUpdateOrderStatusInBackend,
  patchOrderInBackend,
  deleteOrderFromSupabase,
  createOrderInSupabase,
  getActiveSession,
  setActiveSession,
  clearActiveSession,
  purgeLegacyLocalStorageCache,
  getVerifiedSession,
  hasBrowserAuthHints,
  completePendingStoreRegistration,
  primeStoreDataCache,
  primeClientAccessToken,
  clearClientAccessToken,
  submitFeedbackToSupabase,
  saveCajaFieldsToDB
} from './services/storeService';
import { deleteImageFromR2 } from './services/r2Service';
import { supabase } from './utils/supabase';
import { DashboardLayout } from './components/Header';
import { ActionToastHost, notifyAction } from './components/ActionToast';
import {
  IoAlertCircleOutline,
  IoCheckmarkCircle,
  IoCloseOutline,
  IoSparklesOutline,
} from './components/Icons';
import { BalanceModal } from './components/BalanceModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AppUpdateBanner } from './components/AppUpdateBanner';
import { AdminShellSkeleton, DashboardShellSkeleton, Skeleton } from './components/Skeleton';
import { HomeView } from './views/HomeView';
import { CajaView } from './views/CajaView';
import { getEffectiveWorkflowStage, OrderTableTab } from './views/orders/orderHelpers';
import { ProductsView } from './views/ProductsView';
import { PromotionsView } from './views/PromotionsView';
import { ContactsView } from './views/ContactsView';
import { PlansView } from './views/PlansView';
import { ReportsView } from './views/ReportsView';
import { SettingsView } from './views/SettingsView';
import { PromoteView } from './views/PromoteView';
import { ChatbotView } from './views/ChatbotView';
import { CampaignsView } from './views/CampaignsView';
import { MiWebView } from './views/MiWebView';
import { IntegrationsView } from './views/IntegrationsView';
import {
  CatalogoVisualView,
  ExtraChannelKey,
  ExtraChannelView,
} from './views/ExtraChannelsAndCatalogView';
import { LoginView } from './views/LoginView';
import { SignupView } from './views/SignupView';
import { WelcomeView } from './views/WelcomeView';
import { AuthResultView, AuthResultKind } from './views/AuthResultView';
import { OrderTrackingView } from './views/OrderTrackingView';
import { fetchSaasConfig } from './services/saasPublicService';
import { fetchTeamModulesApi, updateTeamModulesApi } from './services/campaignService';
import { fetchAgentConfigApi } from './services/chatbotService';
import { ComentariosView } from './views/ComentariosView';
import { TestSellerMayaWidget } from './components/TestSellerMayaWidget';
import {
  hydrateWorkspaceConfigFromServer,
  loadWorkspaceConfig,
  saveWorkspaceConfigSection,
} from './services/workspaceConfigService';
import { syncExistingPushSubscription } from './services/pushNotificationService';

const AdminPortalView = React.lazy(() =>
  import('./views/admin/AdminPortalView').then((m) => ({ default: m.AdminPortalView }))
);

// Rutas de la app. El panel del negocio vive en la raíz '/' (sin slug ni /panel en la URL):
// el negocio se obtiene de la sesión verificada en el servidor, no de la URL.
const PANEL_PATH = '/';

const getRouteScreen = (): AppScreen => {
  if (typeof window === 'undefined') return 'login';
  const cleanPath = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  const parts = cleanPath.split('/');
  const first = parts[0];
  if (first === 'signup') return 'signup';
  if (first === 'admin') return 'admin';
  if (first === 'welcome') return 'welcome';
  if (first === 'auth') return 'login'; // enlaces de correo (/auth/...): los procesa processAuthRedirect
  if (first === '' || first === 'login') return 'login';
  // Cualquier otra ruta se resuelve contra la sesión
  return 'dashboard';
};

// Normaliza la URL a la ruta canónica de la pantalla (solo si el path es distinto).
// Evita que se queden en la barra rutas inventadas como /demo2 o /cualquiercosa.
const normPath = (p: string) => p.replace(/\/+$/, '') || '/';
const setCanonicalUrl = (path: string) => {
  if (typeof window === 'undefined') return;
  if (normPath(window.location.pathname) !== normPath(path)) {
    window.history.replaceState(null, '', path);
  }
};

// Rutas válidas de la app. Cualquier otra ruta se reescribe a '/' al instante,
// sin esperar a que responda el servidor (así nunca se queda una URL inventada en la barra).
const KNOWN_PATHS = new Set(['/', '/login', '/signup', '/welcome', '/admin']);
const normalizeUnknownUrl = () => {
  if (typeof window === 'undefined') return;
  const { pathname, search, hash } = window.location;
  if (!KNOWN_PATHS.has(normPath(pathname).toLowerCase())) {
    window.history.replaceState(null, '', '/' + search + hash);
  }
};

export default function App() {
  const initialScreen = getRouteScreen();
  const canRenderPublicImmediately =
    initialScreen === 'signup' ||
    ((initialScreen === 'login' || initialScreen === 'admin') && !hasBrowserAuthHints() && !isAuthRedirect());
  // Mientras no se verifique la sesión no se pinta nada protegido (evita ver el panel sin sesión),
  // pero si no hay cookies/tokens en el navegador el login/registro se muestra al instante.
  const [booting, setBooting] = useState<boolean>(!canRenderPublicImmediately);
  const [screen, setScreen] = useState<AppScreen>(
    initialScreen === 'signup' ? 'signup' : 'login'
  );
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [trackOrderId, setTrackOrderId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const t = params.get('id') || params.get('track');
    return t && t.trim() ? t.trim() : null;
  });

  const [activeTab, setActiveTab] = useState<MainTab>('inicio');
  const { requestLeave } = useUnsavedChanges();
  const [settings, setSettings] = useState<StoreSettings>(() => ({ ...initialSettings }));
  const [products, setProducts] = useState<Product[]>([]);
  const [inicioSubTab, setInicioSubTab] = useState<InicioSubTab>('general');
  const [ordersInitialTab, setOrdersInitialTab] = useState<OrderTableTab>('por-confirmar');
  const [focusOrderId, setFocusOrderId] = useState<string | null>(null);
  const [settingsSubTab, setSettingsSubTab] = useState<any>('informacion-general');
  const [productsSubTab, setProductsSubTab] = useState<'mis-productos' | 'catalogo-visual'>('mis-productos');
  const [promoteSubTab, setPromoteSubTab] = useState<PromocionarSubTab>('compartir');
  const [chatbotSubTab, setChatbotSubTab] = useState<'inbox' | 'canal-whatsapp' | ExtraChannelKey>('inbox');
  const [chatbotFilter, setChatbotFilter] = useState<'all' | 'unattended' | 'sales'>('all');
  const [targetChatPhone, setTargetChatPhone] = useState<string | null>(null);
  const [contactsSyncTick, setContactsSyncTick] = useState<number>(0);
  const [hideMobileBottomNav, setHideMobileBottomNav] = useState<boolean>(false);
  const [teamModules, setTeamModules] = useState<TeamModulesConfig>({
    sellerActive: true,
    showCommentsModule: true,
    showCampaignsModule: true,
    showMiWebModule: true,
  });
  const [campaignQuickAction, setCampaignQuickAction] = useState<{
    kind: 'new_campaign' | 'new_automation' | 'sync_meta' | null;
    tick: number;
  }>({ kind: null, tick: 0 });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('chat')) {
      setActiveTab('chatbot');
    } else if (params.get('tab') === 'inicio' && params.get('subtab') === 'pedidos') {
      setActiveTab('inicio');
      setInicioSubTab('pedidos');
      setOrdersInitialTab('por-confirmar');
      const targetOrderId = params.get('orderId');
      if (targetOrderId) {
        setFocusOrderId(targetOrderId);
      }
      window.history.replaceState(null, '', window.location.pathname || '/');
    }
  }, []);

  useEffect(() => {
    if (activeTab !== 'chatbot' && activeTab !== 'contactos') {
      setHideMobileBottomNav(false);
    }
  }, [activeTab]);
  const [balance, setBalance] = useState<number>(0);
  const [transactions, setTransactions] = useState<BalanceTransaction[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<StoreCustomer[]>([]);
  const [visits, setVisits] = useState<StoreVisit[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [subscription, setSubscription] = useState<any>(null);
  const [isBalanceModalOpen, setIsBalanceModalOpen] = useState(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
  const [globalFeedbackText, setGlobalFeedbackText] = useState('');
  const [globalFeedbackSent, setGlobalFeedbackSent] = useState(false);
  const [isUserAdmin, setIsUserAdmin] = useState<boolean>(false);
  const [supportWhatsapp, setSupportWhatsapp] = useState<string>('');
  const [autoOpenPlanModal, setAutoOpenPlanModal] = useState<boolean>(false);
  const [isPasswordRecoveryMode, setIsPasswordRecoveryMode] = useState<boolean>(false);
  // Aviso global (resultado de enlaces de correo: confirmado, vencido, contraseña actualizada...)
  // Pantalla de resultado de enlaces de correo (confirmado, correo actualizado, enlace no válido)
  const [authResult, setAuthResult] = useState<{ kind: AuthResultKind; message?: string } | null>(null);
  const [authNotice, setAuthNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  useEffect(() => {
    if (!authNotice) return;
    const t = window.setTimeout(() => setAuthNotice(null), authNotice.type === 'error' ? 15000 : 9000);
    return () => window.clearTimeout(t);
  }, [authNotice]);

  useEffect(() => {
    const onOpenFeedback = () => setIsFeedbackModalOpen(true);
    window.addEventListener('lidini:open-feedback-modal', onOpenFeedback);
    return () => window.removeEventListener('lidini:open-feedback-modal', onOpenFeedback);
  }, []);

  const recoveryRef = useRef(false);
  const welcomeStoreRef = useRef<StoreSettings | null>(null);
  const settingsRef = useRef<StoreSettings>(settings);
  settingsRef.current = settings;

  const lastStoreLoadedAtRef = useRef(0);

  const resetStoreState = () => {
    lastStoreLoadedAtRef.current = 0;
    setProducts([]);
    setCategories([]);
    setTransactions([]);
    setOrders([]);
    setCustomers([]);
    setVisits([]);
    setBalance(0);
    setSubscription(null);
    setSettings({ ...initialSettings });
    setTeamModules({
      sellerActive: true,
      showCommentsModule: true,
      showCampaignsModule: true,
      showMiWebModule: true,
    });
  };

  // Carga los datos del negocio. NO toca la URL ni la pantalla: eso lo decide quien llama.
  const loadDataForSlug = async (slug: string): Promise<boolean> => {
    const targetSlug = (slug || '').toLowerCase().trim();
    if (!targetSlug) return false;

    const data = await loadStoreData(targetSlug);
    if (!data) return false;

    lastStoreLoadedAtRef.current = Date.now();
    setSettings(data.settings);
    setProducts(data.products || []);
    setCategories(data.categories || []);
    setBalance(data.balance || 0);
    setTransactions(data.transactions || []);
    setOrders(data.orders || []);
    setCustomers(data.customers || []);
    setVisits(data.visits || []);
    setSubscription(data.subscription || null);
    const wsComments = loadWorkspaceConfig(targetSlug).comments;
    setTeamModules((prev) => ({
      ...prev,
      showCommentsModule: wsComments.showCommentsModule ?? true,
    }));
    void fetchTeamModulesApi(targetSlug).then((tmRes) => {
      if (tmRes.success && tmRes.teamModules) {
        setTeamModules({
          ...tmRes.teamModules,
          showCommentsModule: wsComments.showCommentsModule ?? true,
        });
      }
    }).catch(() => {});
    void fetchAgentConfigApi(targetSlug, data.settings.id).then((agentRes) => {
      if (agentRes.success) {
        hydrateWorkspaceConfigFromServer(targetSlug, agentRes.bundle, agentRes.dbSummary);
      }
    }).catch(() => {});
    return true;
  };

  const handleUpdateTeamModules = async (patch: Partial<TeamModulesConfig>) => {
    const targetSlug = settings.username || getActiveSession()?.slug || '';
    const prevModules = teamModules;
    const nextModules = { ...teamModules, ...patch };
    setTeamModules(nextModules);
    if (patch.showCommentsModule !== undefined && targetSlug) {
      const currentComments = loadWorkspaceConfig(targetSlug).comments;
      saveWorkspaceConfigSection(targetSlug, 'comments', {
        ...currentComments,
        showCommentsModule: patch.showCommentsModule,
      });
    }
    if (patch.showCommentsModule === false && activeTab === 'comentarios') {
      setActiveTab('inicio');
    }
    if (patch.showCampaignsModule === false && activeTab === 'campanas') {
      setActiveTab('inicio');
    }
    if (patch.showMiWebModule === false && activeTab === 'mi-web') {
      setActiveTab('inicio');
    }
    if (!targetSlug) return;
    const backendPatch: Partial<TeamModulesConfig> = {};
    if (patch.sellerActive !== undefined) backendPatch.sellerActive = patch.sellerActive;
    if (patch.showCampaignsModule !== undefined) backendPatch.showCampaignsModule = patch.showCampaignsModule;
    if (patch.showMiWebModule !== undefined) backendPatch.showMiWebModule = patch.showMiWebModule;
    if (Object.keys(backendPatch).length === 0) return;

    const res = await updateTeamModulesApi(targetSlug, backendPatch);
    if (!res.success) {
      setTeamModules(prevModules);
      notifyAction(res.error || 'No se pudo actualizar Tu equipo.', 'error');
      return;
    }
    if (res.teamModules) {
      setTeamModules({
        ...res.teamModules,
        showCommentsModule: nextModules.showCommentsModule ?? true,
      });
    }
  };

  // Decide qué pantalla mostrar según la URL y la sesión verificada en el servidor.
  const resolveRoute = async () => {
    normalizeUnknownUrl();
    const route = getRouteScreen();
    const verified = await getVerifiedSession({ includeStore: true });
    if (recoveryRef.current) return; // flujo "nueva contraseña": no redirigir
    const liveRoute = getRouteScreen();
    // Si durante la verificación el usuario navegó a /signup o completó el registro y pasó a /welcome, no pisar su estado
    if (liveRoute === 'welcome' && (welcomeStoreRef.current?.username || settingsRef.current.username)) {
      setScreen('welcome');
      setCanonicalUrl('/welcome');
      return;
    }
    if (route !== 'signup' && liveRoute === 'signup' && !verified) {
      setScreen('signup');
      setCanonicalUrl('/signup');
      return;
    }

    setIsUserAdmin(Boolean(verified?.isAdmin));

    if (verified) {
      if (route === 'admin' && verified.isAdmin) {
        setScreen('admin');
        setCanonicalUrl('/admin');
        return;
      }
      if (verified.slug) {
        const ok = await loadDataForSlug(verified.slug);
        if (ok) {
          if (getRouteScreen() === 'welcome') {
            setScreen('welcome');
            setCanonicalUrl('/welcome');
          } else {
            setScreen('dashboard');
            setCanonicalUrl(PANEL_PATH);
          }
          return;
        }
      } else if (verified.isAdmin) {
        setScreen('admin');
        setCanonicalUrl('/admin');
        return;
      }
    }

    // Sin sesión (o sesión sin negocio asociado): solo rutas públicas
    if (getRouteScreen() === 'welcome' && (welcomeStoreRef.current?.username || settingsRef.current.username)) {
      setScreen('welcome');
      setCanonicalUrl('/welcome');
      return;
    }
    resetStoreState();
    if (liveRoute === 'signup') {
      setScreen('signup');
      setCanonicalUrl('/signup');
    } else if (liveRoute === 'welcome' && (welcomeStoreRef.current?.username || settingsRef.current.username)) {
      setScreen('welcome');
      setCanonicalUrl('/welcome');
    } else if (route === 'admin') {
      // Se conserva /admin para que el login sepa que se pidió el panel admin
      setScreen('login');
      setCanonicalUrl('/admin');
    } else {
      setScreen('login');
      // '/' y '/login' se respetan; cualquier otra ruta inventada vuelve a la raíz
      if (route !== 'login') setCanonicalUrl('/');
      else setCanonicalUrl(window.location.pathname.toLowerCase().startsWith('/login') ? '/login' : '/');
    }
  };

  // Procesa los enlaces de los correos de Supabase (confirmar registro, recuperar contraseña,
  // invitación, cambio de correo). Devuelve true si ya decidió la pantalla a mostrar.
  const handleAuthRedirect = async (): Promise<boolean> => {
    const outcome = await processAuthRedirect();
    if (!outcome) return false;

    // Enlace vencido / usado / abierto en otro navegador
    if (!outcome.ok) {
      resetStoreState();
      setAuthResult({ kind: 'link_error', message: outcome.message });
      setScreen('auth-result');
      setCanonicalUrl('/login');
      return true;
    }

    // Recuperación de contraseña o invitación: el usuario debe elegir una contraseña
    if (outcome.needsPassword) {
      recoveryRef.current = true;
      setIsPasswordRecoveryMode(true);
      setAuthNotice({
        type: 'info',
        text: outcome.flow === 'invite'
          ? 'Invitación aceptada. Crea una contraseña para activar tu cuenta.'
          : 'Elige tu nueva contraseña.',
      });
      setScreen('login');
      setCanonicalUrl('/login');
      return true;
    }

    // Registro confirmado en este mismo navegador: se crea la tienda con los datos guardados y se pasa a la bienvenida
    if (outcome.flow === 'signup' && outcome.hasSession) {
      const pending = await completePendingStoreRegistration();
      if (pending.success && pending.slug) {
        const ok = await loadDataForSlug(pending.slug);
        if (ok) {
          setIsUserAdmin(false);
          if (pending.created) {
            setAuthNotice({ type: 'success', text: '¡Correo confirmado! Tu tienda está lista.' });
            setScreen('welcome');
            setCanonicalUrl('/welcome');
          } else {
            setAuthNotice({ type: 'success', text: '¡Correo confirmado! Bienvenido de nuevo.' });
            setScreen('dashboard');
            setCanonicalUrl(PANEL_PATH);
          }
          return true;
        }
      }
      resetStoreState();
      setAuthNotice({
        type: 'error',
        text: pending.error
          ? `Tu correo quedó confirmado, pero no pudimos crear la tienda: ${pending.error}`
          : 'Tu correo quedó confirmado, pero no pudimos cargar tu tienda. Inicia sesión para continuar.',
      });
      setScreen('login');
      setCanonicalUrl('/login');
      return true;
    }

    // Confirmación o cambio de correo abiertos sin sesión (otro navegador): pantalla de resultado
    if (!outcome.hasSession && (outcome.flow === 'signup' || outcome.flow === 'email_change')) {
      resetStoreState();
      setAuthResult({ kind: outcome.flow === 'signup' ? 'confirmed' : 'email_changed' });
      setScreen('auth-result');
      setCanonicalUrl('/login');
      return true;
    }

    // Cambio de correo con sesión o magic link: se continúa con la ruta normal
    setAuthNotice({
      type: 'success',
      text: outcome.message
        || (outcome.flow === 'email_change' ? 'Tu correo fue actualizado.' : 'Sesión iniciada correctamente.'),
    });
    return false;
  };

  useEffect(() => {
    purgeLegacyLocalStorageCache();
    normalizeUnknownUrl();

    let cancelled = false;
    handleAuthRedirect()
      .then((handled) => (handled ? undefined : resolveRoute()))
      .catch((e) => {
        console.warn('Error resolviendo la ruta inicial:', e);
        setScreen('login');
      })
      .finally(() => {
        if (!cancelled) setBooting(false);
      });

    // IMPORTANTE: este callback debe ser síncrono y NO llamar a supabase.* ni a fetch con await.
    // Hacerlo dentro de onAuthStateChange provoca un deadlock con el lock interno de auth
    // (signInWithPassword/setSession quedaban esperando y el login se quedaba en "Iniciando sesión...").
    const { data: { subscription: authSub } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.access_token) {
        primeClientAccessToken(session.access_token, session.expires_at, session.refresh_token);
      }

      if (event === 'PASSWORD_RECOVERY') {
        recoveryRef.current = true;
        setIsPasswordRecoveryMode(true);
        setScreen('login');
        setBooting(false);
        return;
      }

      if (event === 'SIGNED_OUT') {
        clearClientAccessToken();
        setIsUserAdmin(false);
        setIsPasswordRecoveryMode(false);
        recoveryRef.current = false;
        resetStoreState();
        const current = getRouteScreen();
        if (current === 'dashboard' || current === 'admin') {
          setScreen('login');
        }
      }
    });

    const onPopState = () => {
      resolveRoute().catch((e) => console.warn('Error resolviendo ruta popstate:', e));
    };
    window.addEventListener('popstate', onPopState);

    return () => {
      cancelled = true;
      window.removeEventListener('popstate', onPopState);
      authSub.unsubscribe();
    };
  }, []);

  // Sincronización en vivo del saldo y movimientos (sin recargar la página):
  // - Realtime de Supabase (si está habilitado en las tablas)
  // - Polling cada 8 s mientras la pestaña está visible (respaldo siempre activo)
  // - Refresco inmediato al volver a la pestaña y al abrir el modal de saldo
  const isSyncingBalanceRef = useRef(false);
  const lastLocalTxAtRef = useRef(0);

  const syncBalance = async () => {
    const slug = settingsRef.current.username;
    if (!slug || isSyncingBalanceRef.current) return;
    // Evita pisar el estado optimista justo después de crear una recarga local
    if (Date.now() - lastLocalTxAtRef.current < 2500) return;
    isSyncingBalanceRef.current = true;
    try {
      const fresh = await refreshBalanceData(slug);
      if (!fresh) return;
      setBalance((prev) => (prev === fresh.balance ? prev : fresh.balance));
      setTransactions((prev) => {
        const same =
          prev.length === fresh.transactions.length &&
          prev.every((t, i) => {
            const f = fresh.transactions[i];
            return f && t.id === f.id && t.status === f.status && t.amount === f.amount;
          });
        return same ? prev : fresh.transactions;
      });
    } finally {
      isSyncingBalanceRef.current = false;
    }
  };

  // Saldo y movimientos en vivo: Realtime (stores + balance_transactions) con polling de respaldo.
  const storeId = settings.id;
  const liveEnabled = screen === 'dashboard' && Boolean(settings.username) && Boolean(storeId);

  useLiveSync({
    enabled: liveEnabled,
    channelName: `balance-sync-${storeId}`,
    tables: [
      { table: 'stores', filter: `id=eq.${storeId}` },
      { table: 'balance_transactions', filter: `storeId=eq.${storeId}` },
    ],
    onSync: () => syncBalance(),
    syncOnMount: false,
    pollMs: 8000,
    safetyPollMs: 30000,
  });

  // Sincronización en vivo de productos (con variantes), categorías, pedidos y plan.
  // No toca `settings` para no pisar formularios que el usuario esté editando.
  const pendingWritesRef = useRef(0);
  const lastWriteAtRef = useRef(0);
  const isSyncingCatalogRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);

  // Envuelve cualquier escritura a la BD: mientras haya una en curso no se sobrescribe el estado local.
  const trackWrite = async <T,>(job: () => Promise<T> | T): Promise<T> => {
    pendingWritesRef.current += 1;
    try {
      return await job();
    } finally {
      pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
      lastWriteAtRef.current = Date.now();
      // al terminar la escritura, se refleja lo que realmente quedó guardado (después de la ventana anti-pisado de 1.5s)
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
      syncTimerRef.current = window.setTimeout(() => {
        syncTimerRef.current = null;
        syncCatalog();
      }, 1600);
    }
  };

  // Si el usuario está editando formularios en Configuración, no se reemplazan sus campos con datos remotos.
  // La marca se limpia al guardar o al salir de la pestaña (al volver, el formulario carga lo más reciente).
  const settingsDirtyRef = useRef(false);
  const activeTabRef = useRef<MainTab>('inicio');
  activeTabRef.current = activeTab;

  useEffect(() => {
    const markDirty = (e: Event) => {
      if (activeTabRef.current !== 'configuracion') return;
      const t = e.target as HTMLElement | null;
      if (t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) settingsDirtyRef.current = true;
    };
    document.addEventListener('input', markDirty, true);
    document.addEventListener('change', markDirty, true);
    return () => {
      document.removeEventListener('input', markDirty, true);
      document.removeEventListener('change', markDirty, true);
    };
  }, []);

  useEffect(() => {
    if (activeTab !== 'configuracion') settingsDirtyRef.current = false;
  }, [activeTab]);

  const sameJson = (a: unknown, b: unknown) => {
    try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
  };

  const syncCatalog = async () => {
    const slug = settingsRef.current.username;
    if (!slug || isSyncingCatalogRef.current) return;
    if (pendingWritesRef.current > 0) return;
    if (Date.now() - lastWriteAtRef.current < 1500) return;
    isSyncingCatalogRef.current = true;
    const startedAt = Date.now();
    try {
      const fresh = await loadStoreData(slug);
      // Si durante la consulta empezó o terminó otra escritura, se descarta este resultado para no revertir cambios recién guardados
      if (
        !fresh ||
        pendingWritesRef.current > 0 ||
        lastWriteAtRef.current >= startedAt ||
        Date.now() - lastWriteAtRef.current < 1500
      ) {
        return;
      }
      // Configuración (datos del negocio, horarios, medios de pago, campos del pedido, cupones, apariencia)
      if (!(activeTabRef.current === 'configuracion' && settingsDirtyRef.current)) {
        setSettings((prev) => {
          const strip = (s: StoreSettings) => ({ ...s, balance: 0, transactions: [] });
          return sameJson(strip(prev), strip(fresh.settings)) ? prev : { ...fresh.settings, balance: prev.balance };
        });
      } else {
        // Incluso con el formulario sucio, sincronizar estado de suspensión/pausa del servidor
        setSettings((prev) => {
          if (
            prev.isDisabled === fresh.settings.isDisabled &&
            (prev.disabledReason || '') === (fresh.settings.disabledReason || '')
          ) {
            return prev;
          }
          return {
            ...prev,
            isDisabled: fresh.settings.isDisabled,
            disabledReason: fresh.settings.disabledReason,
          };
        });
      }
      setProducts((prev) => (sameJson(prev, fresh.products || []) ? prev : fresh.products || []));
      setCategories((prev) => (sameJson(prev, fresh.categories || []) ? prev : fresh.categories || []));
      setOrders((prev) => (sameJson(prev, fresh.orders || []) ? prev : fresh.orders || []));
      setCustomers((prev) => (sameJson(prev, fresh.customers || []) ? prev : fresh.customers || []));
      setVisits((prev) => (sameJson(prev, fresh.visits || []) ? prev : fresh.visits || []));
      setSubscription((prev: any) => (sameJson(prev, fresh.subscription || null) ? prev : fresh.subscription || null));
      if (typeof fresh.balance === 'number') setBalance((prev) => (prev === fresh.balance ? prev : fresh.balance));
      if (fresh.transactions) {
        setTransactions((prev) => (sameJson(prev, fresh.transactions) ? prev : fresh.transactions));
      }
    } finally {
      isSyncingCatalogRef.current = false;
    }
  };

  // Catálogo, pedidos, categorías, configuración y plan en vivo.
  // Los cambios en variantes/opciones llegan por `products` (trigger en BD que actualiza el producto padre).
  useLiveSync({
    enabled: liveEnabled,
    channelName: `catalog-sync-${storeId}`,
    tables: [
      { table: 'products', filter: `storeId=eq.${storeId}` },
      { table: 'orders', filter: `storeId=eq.${storeId}` },
      { table: 'order_items' },
      { table: 'order_history' },
      { table: 'store_customers', filter: `storeId=eq.${storeId}` },
      { table: 'store_customer_tags' },
      { table: 'store_customer_events', filter: `storeId=eq.${storeId}` },
      { table: 'contact_custom_fields', filter: `storeId=eq.${storeId}` },
      { table: 'store_customer_field_values' },
      { table: 'contact_segments', filter: `storeId=eq.${storeId}` },
      { table: 'store_visits', filter: `storeId=eq.${storeId}` },
      { table: 'categories', filter: `storeId=eq.${storeId}` },
      { table: 'stores', filter: `id=eq.${storeId}` },
      { table: 'day_schedules', filter: `storeId=eq.${storeId}` },
      { table: 'time_ranges' },
      { table: 'shipping_zones', filter: `storeId=eq.${storeId}` },
      { table: 'shipping_delivery_types' },
      { table: 'store_payment_configs', filter: `storeId=eq.${storeId}` },
      { table: 'store_manual_payment_methods', filter: `storeId=eq.${storeId}` },
      { table: 'subscriptions', filter: `storeId=eq.${storeId}` },
      { table: 'plans' },
    ],
    onSync: () => {
      void syncCatalog();
      setContactsSyncTick((t) => t + 1);
    },
    syncOnMount: false,
    pollMs: 8000,
    safetyPollMs: 30000,
  });

  useEffect(() => {
    if (!liveEnabled || !storeId) return;
    void syncExistingPushSubscription(storeId);
  }, [liveEnabled, storeId]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'LIDINI_PUSH_RECEIVED') {
        void syncCatalog();
      } else if (msg.type === 'LIDINI_PUSH_NOTIFICATION_CLICK') {
        setActiveTab('inicio');
        setInicioSubTab('pedidos');
        setOrdersInitialTab('por-confirmar');
        if (msg.payload?.orderId) {
          setFocusOrderId(String(msg.payload.orderId));
        }
        void syncCatalog();
      } else if (msg.type === 'LIDINI_PUSH_SUBSCRIPTION_CHANGED' && storeId) {
        void syncExistingPushSubscription(storeId);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  // Al cambiar de pestaña del panel o volver desde /admin, se refresca al instante lo que se va a mostrar
  useEffect(() => {
    if (screen === 'dashboard' && Date.now() - lastStoreLoadedAtRef.current >= 4000) {
      syncCatalog();
      syncBalance();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, screen]);

  // Al abrir el modal de saldo, refrescar al instante
  useEffect(() => {
    if (isBalanceModalOpen) {
      lastLocalTxAtRef.current = 0;
      syncBalance();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBalanceModalOpen]);

  // Botón "atrás/adelante": siempre se vuelve a verificar la sesión en el servidor
  useEffect(() => {
    const handlePopState = () => {
      resolveRoute().catch(() => setScreen('login'));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleLoginSuccess = async (slug: string, isAdmin: boolean = false): Promise<boolean> => {
    const ok = await loadDataForSlug(slug);
    if (!ok) return false;
    setIsUserAdmin(isAdmin);
    setScreen('dashboard');
    window.history.pushState(null, '', PANEL_PATH);
    return true;
  };

  const handleAdminLoginSuccess = () => {
    setIsUserAdmin(true);
    setScreen('admin');
    window.history.pushState(null, '', '/admin');
  };

  const handleNavigateToSignup = () => {
    window.history.pushState(null, '', '/signup');
    setScreen('signup');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateToLogin = () => {
    window.history.pushState(null, '', '/login');
    setScreen('login');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSignupSuccess = (newStore: StoreSettings) => {
    welcomeStoreRef.current = newStore;
    if (newStore.username) {
      primeStoreDataCache(newStore.username, newStore);
    }
    setIsUserAdmin(false);
    setSettings(newStore);
    if (typeof newStore.balance === 'number') {
      setBalance(newStore.balance);
    }
    window.history.pushState(null, '', '/welcome');
    setScreen('welcome');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleWelcomeFinish = async (updatedStore: StoreSettings) => {
    welcomeStoreRef.current = null;
    setSettings(updatedStore);
    const ok = await loadDataForSlug(updatedStore.username);
    if (ok) {
      setScreen('dashboard');
      window.history.pushState(null, '', PANEL_PATH);
    } else {
      setScreen('login');
      window.history.pushState(null, '', '/');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Cierre de sesión REAL: limpia cookies/tokens/estado al instante y vuelve al login sin recargar la página
  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await clearActiveSession();
    } catch (e) {
      console.warn('Error cerrando sesión:', e);
    } finally {
      welcomeStoreRef.current = null;
      setIsUserAdmin(false);
      setIsPasswordRecoveryMode(false);
      recoveryRef.current = false;
      resetStoreState();
      setActiveTab('inicio');
      setAuthNotice(null);
      setScreen('login');
      setCanonicalUrl('/login');
      setIsLoggingOut(false);
    }
  };

  const handleNavigateToCatalog = async () => {
    if (settings.username) {
      window.history.pushState(null, '', PANEL_PATH);
      setScreen('dashboard');
      return;
    }
    let slug = getActiveSession()?.slug;
    if (!slug) {
      const verified = await getVerifiedSession({ includeStore: true }).catch(() => null);
      slug = verified?.slug || undefined;
    }
    if (slug) {
      const ok = await loadDataForSlug(slug);
      if (ok) {
        window.history.pushState(null, '', PANEL_PATH);
        setScreen('dashboard');
        return;
      }
    }
    setAuthNotice({ type: 'info', text: 'Tu cuenta de administrador no tiene un negocio asociado.' });
  };

  const handleAddTransaction = (tx: BalanceTransaction, opts?: { localOnly?: boolean }) => {
    setTransactions((prev) => [tx, ...prev]);
    lastLocalTxAtRef.current = Date.now();
    if (opts?.localOnly) return;
    addBalanceTransactionToSupabase(tx, settings.username).finally(() => {
      lastLocalTxAtRef.current = 0;
      syncBalance();
    });
  };

  const handleDeductBalance = (amount: number) => {
    setBalance((prev) => Math.max(0, +(prev - amount).toFixed(2)));
  };

  const handleAddBalance = (amount: number) => {
    setBalance((prev) => +(prev + amount).toFixed(2));
  };

  const pendingRechargesCount = transactions.filter((t) => t.status === 'pendiente_verificacion').length;

  const handleUpdateSettings = async (
    newSettings: Partial<StoreSettings>
  ): Promise<{ success: boolean; error?: string; newUsername?: string }> => {
    const res = await trackWrite(() => syncStoreSettingsToSupabase(settings.username, newSettings));
    if (!res.success) {
      return res;
    }
    settingsDirtyRef.current = false;
    const finalUsername = res.newUsername || newSettings.username || settings.username;
    setSettings((prev) => ({
      ...prev,
      ...newSettings,
      ...(res.isDisabled !== undefined ? { isDisabled: res.isDisabled } : {}),
      ...(res.disabledReason !== undefined ? { disabledReason: res.disabledReason } : {}),
      username: finalUsername,
    }));
    return res;
  };

  const handleAddProduct = async (newProd: Product) => {
    const cleanCat = (newProd.category || 'General').trim() || 'General';
    const nextSortOrder =
      typeof newProd.sortOrder === 'number' && Number.isFinite(newProd.sortOrder)
        ? newProd.sortOrder
        : products.reduce((max, p) => Math.max(max, p.sortOrder ?? -1), -1) + 1;
    const finalProd: Product = {
      ...newProd,
      category: cleanCat,
      sortOrder: nextSortOrder,
    };
    const isNewCategory = !categories.some((c) => c.trim().toLowerCase() === cleanCat.toLowerCase());
    setProducts((prev) => [...prev, finalProd]);
    if (isNewCategory) {
      setCategories((prev) => [...prev, cleanCat]);
    }
    const targetSlug = settings.username || getActiveSession()?.slug || '';
    try {
      return await trackWrite(() => syncProductToSupabase(finalProd, targetSlug));
    } catch (err) {
      setProducts((prev) => prev.filter((p) => p.id !== finalProd.id));
      if (isNewCategory) {
        setCategories((prev) => prev.filter((c) => c.trim().toLowerCase() !== cleanCat.toLowerCase()));
      }
      throw err;
    }
  };

  const syncLocalCategoriesFromProducts = (nextProducts: Product[]) => {
    const activeLower = new Set(
      nextProducts.map((p) => (p.category || 'General').trim().toLowerCase()).filter(Boolean)
    );
    setCategories((prev) => {
      const kept = prev.filter((c) => activeLower.has((c || '').trim().toLowerCase()));
      const keptLower = new Set(kept.map((c) => (c || '').trim().toLowerCase()));
      const added: string[] = [];
      for (const p of nextProducts) {
        const cat = (p.category || 'General').trim();
        if (cat && !keptLower.has(cat.toLowerCase())) {
          keptLower.add(cat.toLowerCase());
          added.push(cat);
        }
      }
      return [...kept, ...added];
    });
  };

  const handleUpdateProduct = async (updatedProd: Product) => {
    const prevProducts = products;
    const prevCategories = categories;
    const nextProducts = products.map((p) => (p.id === updatedProd.id ? updatedProd : p));
    setProducts(nextProducts);
    syncLocalCategoriesFromProducts(nextProducts);
    const targetSlug = settings.username || getActiveSession()?.slug || '';
    try {
      return await trackWrite(() => syncProductToSupabase(updatedProd, targetSlug));
    } catch (err) {
      setProducts(prevProducts);
      setCategories(prevCategories);
      throw err;
    }
  };

  const handleUpdateProducts = async (updatedProducts: Product[]) => {
    const prevProducts = products;
    const prevCategories = categories;
    setProducts(updatedProducts);
    syncLocalCategoriesFromProducts(updatedProducts);
    const targetSlug = settings.username || getActiveSession()?.slug || '';
    // Sincronizar solo los productos que tuvieron cambios para evitar sobrecargar la base de datos
    const changed = updatedProducts.filter((p) => {
      const prev = products.find((old) => old.id === p.id);
      return !prev || JSON.stringify(prev) !== JSON.stringify(p);
    });
    const toSync = changed.length > 0 ? changed : updatedProducts;
    try {
      return await trackWrite(() => syncProductsBulkToSupabase(toSync, targetSlug));
    } catch (err) {
      setProducts(prevProducts);
      setCategories(prevCategories);
      throw err;
    }
  };

  const handleRenameCategory = (oldName: string, newName: string) => {
    setCategories((prev) => prev.map((c) => (c === oldName ? newName : c)));
    trackWrite(() => syncCategoryRenameToSupabase(oldName, newName, settings.username));
  };

  const handleAddCategory = (catName: string) => {
    const clean = catName.trim();
    if (!clean || categories.includes(clean)) return;
    setCategories((prev) => [...prev, clean]);
    trackWrite(() => addCategoryToSupabase(clean, settings.username));
  };

  const handleSaveCatalogOrder = async (orderedCategories: string[], orderedProducts: Product[]) => {
    const activeLower = new Set(
      orderedProducts.map((p) => (p.category || 'General').trim().toLowerCase()).filter(Boolean)
    );
    const filteredCats = orderedCategories.filter((c) => activeLower.has((c || '').trim().toLowerCase()));
    setProducts(orderedProducts);
    setCategories(filteredCats);
    const targetSlug = settings.username || getActiveSession()?.slug || '';
    await trackWrite(() => syncCatalogOrderToSupabase(filteredCats, orderedProducts, targetSlug));
  };

  const handleDeleteProduct = async (id: string) => {
    const prodToDelete = products.find((p) => p.id === id);
    const nextProducts = products.filter((p) => p.id !== id);
    setProducts(nextProducts);
    syncLocalCategoriesFromProducts(nextProducts);
    const delResult = await trackWrite(() => deleteProductFromSupabase(id, settings.username));
    if (delResult?.success && !delResult.mediaCleanedOnServer && prodToDelete) {
      const allImgs = [
        ...(prodToDelete.images || []),
        prodToDelete.imageUrl,
      ].filter(Boolean) as string[];
      allImgs.forEach((imgUrl) => {
        deleteImageFromR2(imgUrl);
      });
    }
  };

  // Salir de una pestaña con cambios sin guardar muestra el modal único de "Cambios sin guardar".
  const handleTabChange = (tab: MainTab) => {
    if (tab === activeTab) return;
    requestLeave(() => setActiveTab(tab));
  };

  const handleNavigateToTab = (tab: MainTab, subtab?: string) => {
    requestLeave(() => {
      setActiveTab(tab);
      if (tab === 'inicio' && (subtab === 'general' || subtab === 'pedidos')) {
        setInicioSubTab(subtab);
      } else if (tab === 'productos') {
        setProductsSubTab(subtab === 'catalogo-visual' ? 'catalogo-visual' : 'mis-productos');
      } else if (tab === 'configuracion' && subtab) {
        setSettingsSubTab(subtab);
      } else if (tab === 'promocionar' && (subtab === 'compartir' || subtab === 'disenos-impresos')) {
        setPromoteSubTab(subtab);
      } else if (tab === 'chatbot') {
        const validChannels = new Set([
          'canal-whatsapp',
          'canal-instagram',
          'canal-messenger',
          'canal-tiktok',
          'canal-telegram',
          'canal-chatweb',
          'canal-metaads',
        ]);
        setChatbotSubTab(
          subtab && validChannels.has(subtab)
            ? (subtab as 'canal-whatsapp' | ExtraChannelKey)
            : 'inbox'
        );
      }
      setScreen('dashboard');
    });
  };

  const handleSidebarSubTabChange = (tab: string, subTab: string) => {
    handleNavigateToTab(tab as MainTab, subTab);
  };

  const handleLocalStockDeduct = (
    deductItems: Array<{ productId?: string | null; quantity: number; variantOptionIds?: string[] }>
  ) => {
    if (!deductItems || deductItems.length === 0) return;
    setProducts((prev) =>
      prev.map((prod) => {
        const matching = deductItems.filter((it) => it.productId && it.productId === prod.id);
        if (matching.length === 0) return prod;

        let nextProd = prod;
        const totalQty = matching.reduce((sum, it) => sum + Math.max(0, Number(it.quantity || 0)), 0);

        if (prod.manageStock && typeof prod.stockQuantity === 'number') {
          const nextStock = Math.max(0, prod.stockQuantity - totalQty);
          nextProd = {
            ...nextProd,
            stockQuantity: nextStock,
            hasStock: nextStock > 0,
          };
        }

        const optionQtyMap = new Map<string, number>();
        matching.forEach((it) => {
          (it.variantOptionIds || []).forEach((optId) => {
            optionQtyMap.set(optId, (optionQtyMap.get(optId) || 0) + Math.max(0, Number(it.quantity || 0)));
          });
        });

        if (optionQtyMap.size > 0 && Array.isArray(nextProd.variants) && nextProd.variants.length > 0) {
          nextProd = {
            ...nextProd,
            variants: nextProd.variants.map((variant) => ({
              ...variant,
              options: variant.options.map((opt) => {
                const sub = optionQtyMap.get(opt.id);
                if (!sub || typeof opt.stockQuantity !== 'number') return opt;
                const nextOptStock = Math.max(0, opt.stockQuantity - sub);
                return {
                  ...opt,
                  stockQuantity: nextOptStock,
                  hasStock: opt.hasStock,
                };
              }),
            })),
          };
        }

        return nextProd;
      })
    );
  };

  const handleCreateOrder = async (
    newOrder: Order,
    opts?: { silentToast?: boolean }
  ): Promise<{ success: boolean; order?: Order; error?: string }> => {
    setOrders((prev) => [newOrder, ...prev]);
    const res = await trackWrite(() => createOrderInSupabase(newOrder, settings.username));
    if (!res.success) {
      setOrders((prev) => prev.filter((o) => o.id !== newOrder.id));
      notifyAction(res.error || 'No se pudo guardar el pedido en la base de datos', 'error');
      return { success: false, error: res.error };
    }
    const savedOrder = res.order || newOrder;
    setOrders((prev) => prev.map((o) => (o.id === newOrder.id ? savedOrder : o)));
    if (settings.username) {
      void loadStoreData(settings.username)
        .then((refreshed) => {
          if (refreshed?.orders) setOrders(refreshed.orders);
          if (refreshed?.products) setProducts(refreshed.products);
          if (refreshed?.customers) setCustomers(refreshed.customers);
        })
        .catch(() => {});
    }
    if (!opts?.silentToast) {
      notifyAction(`Pedido #${savedOrder.orderNumber || savedOrder.id} registrado`);
    }
    return { success: true, order: savedOrder };
  };

  const effectiveProductLimit: number | null = (() => {
    if (subscription && 'productLimit' in subscription && subscription.productLimit !== undefined) {
      return subscription.productLimit;
    }
    const rawPlan = (subscription?.planName || '').toUpperCase();
    if (rawPlan.includes('PREMIUM')) return null;
    if (rawPlan.includes('COMERCIAL')) return 100;
    if (rawPlan.includes('INICIAL')) return 50;
    return 25;
  })();

  const rawSubPlanName = String(subscription?.planName || '').toUpperCase();
  const isFreePlan = !rawSubPlanName || rawSubPlanName === 'PLAN_GRATUITO';

  const isClientSelfPaused =
    Boolean(settings.isDisabled) &&
    (settings.disabledReason || '').trim().toLowerCase() === 'tienda pausada temporalmente';

  const isSystemSuspended =
    Boolean(settings.isDisabled) && !isClientSelfPaused;

  const isStorePlanDeactivated =
    !isFreePlan && subscription?.planIsActive === false;

  const [supportConfigLoaded, setSupportConfigLoaded] = useState(false);

  const syncSupportConfig = (forceFresh = false) => {
    fetchSaasConfig(forceFresh)
      .then((cfg) => {
        setSupportConfigLoaded(true);
        setSupportWhatsapp((cfg?.supportWhatsapp || '').trim());
      })
      .catch(() => setSupportConfigLoaded(true));
  };

  useEffect(() => {
    if (!isSystemSuspended && !isHelpModalOpen) return;
    syncSupportConfig(false);
  }, [isSystemSuspended, isHelpModalOpen]);

  useLiveSync({
    enabled: Boolean(isSystemSuspended || isHelpModalOpen),
    channelName: 'saas-support-live',
    tables: [{ table: 'saas_settings' }],
    onSync: () => syncSupportConfig(true),
    syncOnMount: false,
    pollMs: 12000,
    safetyPollMs: 45000,
  });

  const hasExceededProductLimit =
    products.some((p) => Boolean(p.isArchived)) ||
    (effectiveProductLimit !== null && products.length > effectiveProductLimit);

  const handleOpenUpgradePlanFromBanner = () => {
    requestLeave(() => {
      setActiveTab('planes');
    });
  };

  if (trackOrderId) {
    return (
      <OrderTrackingView
        orderId={trackOrderId}
        onGoToApp={() => {
          setTrackOrderId(null);
          window.history.replaceState(null, '', '/');
        }}
      />
    );
  }

  if (booting) {
    return <DashboardShellSkeleton />;
  }

  const isChatbotTab =
    screen === 'dashboard' &&
    !isSystemSuspended &&
    activeTab === 'chatbot' &&
    chatbotSubTab === 'inbox';
  const isMiWebTab = screen === 'dashboard' && !isSystemSuspended && activeTab === 'mi-web';
  const isOrdersTab =
    screen === 'dashboard' &&
    !isSystemSuspended &&
    activeTab === 'inicio' &&
    inicioSubTab === 'pedidos';
  const isProductsTab =
    screen === 'dashboard' &&
    !isSystemSuspended &&
    activeTab === 'productos' &&
    productsSubTab !== 'catalogo-visual';
  const isImmersiveWorkspace =
    activeTab === 'chatbot' ||
    activeTab === 'caja' ||
    activeTab === 'mi-web' ||
    activeTab === 'contactos' ||
    (activeTab === 'inicio' && inicioSubTab === 'pedidos') ||
    (activeTab === 'productos' && productsSubTab !== 'catalogo-visual');

  return (
    <div
      className={`${
        isChatbotTab || isOrdersTab || isMiWebTab
          ? 'h-[100dvh] overflow-hidden'
          : isProductsTab
            ? 'min-h-screen md:h-[100dvh] md:overflow-hidden'
            : 'min-h-screen'
      } flex flex-col bg-[#f8fafc] text-slate-900 font-sans antialiased selection:bg-emerald-100 selection:text-emerald-900`}
    >
      {isLoggingOut && (
        <div className="fixed inset-0 z-[200] bg-white/90 backdrop-blur-sm flex flex-col items-center justify-center gap-3">
          <div className="w-10 h-10 rounded-full border-4 border-[#1e5144]/20 border-t-[#1e5144] animate-spin" />
          <p className="text-sm font-semibold text-slate-700">Cerrando sesión...</p>
        </div>
      )}
      {screen === 'dashboard' && isSystemSuspended && (
        <div className="min-h-screen flex flex-col bg-[#f8fafc]">
          <header className="bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-lg font-black tracking-tight text-[#1b4d3e]">LIDINI</span>
              {settings.businessName && (
                <span className="text-xs font-semibold text-slate-500 truncate max-w-[180px] sm:max-w-xs">
                  • {settings.businessName}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {isUserAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    window.history.pushState(null, '', '/admin');
                    setScreen('admin');
                  }}
                  className="px-3 py-1.5 text-xs font-bold text-[#1b4d3e] bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors cursor-pointer"
                >
                  Panel Admin
                </button>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                Cerrar sesión
              </button>
            </div>
          </header>

          <main className="flex-1 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 sm:p-8 shadow-sm text-center space-y-5">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center text-2xl font-bold">
                !
              </div>
              <div className="space-y-2">
                <h1 className="text-2xl md:text-[28px] font-bold text-slate-900">
                  Cuenta suspendida
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Tu tienda pública y tu panel administrador han sido suspendidos temporalmente por el equipo de administración.
                </p>
              </div>

              {settings.disabledReason && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-left text-xs text-slate-700">
                  <span className="font-bold text-slate-900">Motivo registrado: </span>
                  {settings.disabledReason}
                </div>
              )}

              <div className="pt-1 flex flex-col sm:flex-row gap-2.5">
                {(() => {
                  const rawWa = supportWhatsapp.replace(/\D/g, '');
                  if (!rawWa) return null;
                  const msg = encodeURIComponent(
                    `Hola soporte LIDINI, mi tienda "${settings.businessName || settings.username}" aparece suspendida y quisiera revisar mi caso.`
                  );
                  return (
                    <a
                      href={`https://wa.me/${rawWa}?text=${msg}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 inline-flex items-center justify-center px-4 py-2.5 bg-[#1b4d3e] hover:bg-[#164034] text-white text-xs font-bold rounded-lg transition-colors"
                    >
                      Contactar Soporte
                    </a>
                  );
                })()}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex-1 px-4 py-2.5 bg-[#edf2f7] hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg transition-colors cursor-pointer"
                >
                  Cerrar sesión
                </button>
              </div>
            </div>
          </main>
        </div>
      )}

      {screen === 'dashboard' && !isSystemSuspended && activeTab === 'caja' && (
        <CajaView
          settings={settings}
          products={products}
          orders={orders}
          customers={customers}
          pendingOrdersCount={
            orders.filter(
              (o) => o.workflowStage === 'en_validacion' || (!o.workflowStage && o.status === 'Pendiente')
            ).length
          }
          onClose={() => {
            setInicioSubTab('pedidos');
            setActiveTab('inicio');
          }}
          onEditPaymentMethods={() => {
            setSettingsSubTab('metodos-pago');
            setActiveTab('configuracion');
          }}
          onOpenPlans={() => handleOpenUpgradePlanFromBanner()}
          onOpenHelp={() => setIsHelpModalOpen(true)}
          onOpenMaya={() => setActiveTab('chatbot')}
          onOpenPendingOrders={() => {
            setOrdersInitialTab('por-confirmar');
            setInicioSubTab('pedidos');
            setActiveTab('inicio');
          }}
          onCreateOrder={(newOrder) => handleCreateOrder(newOrder, { silentToast: true })}
          onLocalStockDeduct={handleLocalStockDeduct}
          onCustomerSaved={(savedCust) => {
            setCustomers((prev) => {
              const idx = prev.findIndex((c) => c.id === savedCust.id);
              if (idx >= 0) return prev.map((c, i) => (i === idx ? savedCust : c));
              return [savedCust, ...prev];
            });
          }}
          onSaveFieldsConfig={async (nextFields: CajaOrderFieldsConfig) => {
            const targetSlug = settings.username || getActiveSession()?.slug || '';
            setSettings((prev) => ({
              ...prev,
              cajaAskName: nextFields.nombre,
              cajaAskEmail: nextFields.correo,
              cajaAskNote: nextFields.observacion,
            }));
            const res = await trackWrite(() => saveCajaFieldsToDB(targetSlug, nextFields));
            if (!res.success) {
              notifyAction(res.error || 'No se pudo guardar la configuración de Caja', 'error');
            }
            return res;
          }}
          onOpenOrderInTerminados={(ord) => {
            setOrdersInitialTab('terminados');
            setFocusOrderId(ord.id);
            setInicioSubTab('pedidos');
            setActiveTab('inicio');
          }}
        />
      )}

      {screen === 'dashboard' && !isSystemSuspended && activeTab !== 'caja' && (
        <DashboardLayout
          activeTab={activeTab}
          activeSubTab={
            activeTab === 'inicio'
              ? inicioSubTab
              : activeTab === 'productos'
                ? productsSubTab
                : activeTab === 'configuracion'
                  ? settingsSubTab
                  : activeTab === 'promocionar'
                    ? promoteSubTab
                    : activeTab === 'chatbot'
                      ? chatbotSubTab
                      : undefined
          }
          onTabChange={handleTabChange}
          onSubTabChange={handleSidebarSubTabChange}
          chatbotFilter={chatbotFilter}
          onChatbotFilterChange={setChatbotFilter}
          hideMobileBottomNav={
            activeTab === 'mi-web' ||
            (((activeTab === 'chatbot' && chatbotSubTab === 'inbox') ||
              activeTab === 'contactos') &&
              hideMobileBottomNav)
          }
          onOpenPlans={handleOpenUpgradePlanFromBanner}
          storeSlug={settings.username}
          storeName={settings.businessName}
          userEmail={settings.email}
          accountId={settings.id}
          balance={balance}
          pendingCount={pendingRechargesCount}
          pendingOrdersCount={orders.filter((o) => o.workflowStage === 'en_validacion' || (!o.workflowStage && o.status === 'Pendiente')).length}
          onOpenBalance={() => setIsBalanceModalOpen(true)}
          onNavigateToAdmin={
            isUserAdmin
              ? () => {
                  window.history.pushState(null, '', '/admin');
                  setScreen('admin');
                }
              : undefined
          }
          onLogout={handleLogout}
          onOpenHelp={() => setIsHelpModalOpen(true)}
          onOpenFeedback={() => setIsFeedbackModalOpen(true)}
          teamModules={teamModules}
          onUpdateTeamModules={handleUpdateTeamModules}
          onTriggerQuickAction={(kind) =>
            setCampaignQuickAction((prev) => ({ kind, tick: prev.tick + 1 }))
          }
          banner={
            isStorePlanDeactivated ? (
              <div role="alert" className="mx-4 sm:mx-6 lg:mx-8 mt-3 rounded-2xl border border-[#e55663]/30 bg-white px-4 sm:px-5 py-3 shadow-2xs shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#e55663]/10 text-[#e55663] text-[11px] font-bold uppercase tracking-wide shrink-0">
                      Plan inactivo
                    </span>
                    <p className="text-sm leading-snug text-slate-700">
                      Tu cuenta ha sido desactivada debido a tu plan actual.{' '}
                      <strong className="font-semibold text-slate-900">¡Ya está disponible el nuevo Plan Inicial!</strong>{' '}
                      Activalo en tu cuenta.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenUpgradePlanFromBanner}
                    className="px-4 py-2 bg-[#e55663] hover:bg-[#d64552] text-white font-semibold text-xs sm:text-sm rounded-xl shadow-2xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Mejorar Plan
                  </button>
                </div>
              </div>
            ) : hasExceededProductLimit ? (
              <div role="alert" className="mx-4 sm:mx-6 lg:mx-8 mt-3 rounded-2xl border border-[#e55663]/30 bg-white px-4 sm:px-5 py-3 shadow-2xs shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#e55663]/10 text-[#e55663] text-[11px] font-bold uppercase tracking-wide shrink-0">
                      Límite excedido
                    </span>
                    <p className="text-sm leading-snug text-slate-700">
                      <strong className="font-semibold text-slate-900">¡La cantidad de productos cargados excede el límite de tu plan!</strong>{' '}
                      Seguirás visualizándolos en el administrador, pero no en tu tienda.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenUpgradePlanFromBanner}
                    className="px-4 py-2 bg-[#e55663] hover:bg-[#d64552] text-white font-semibold text-xs sm:text-sm rounded-xl shadow-2xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Mejorar mi plan
                  </button>
                </div>
              </div>
            ) : null
          }
        >
          <main
            className={
              activeTab === 'mi-web'
                ? 'flex-1 flex flex-col min-h-0 overflow-hidden pb-0'
                : activeTab === 'chatbot' && chatbotSubTab === 'inbox'
                  ? 'flex-1 flex flex-col min-h-0 overflow-hidden pb-0'
                  : activeTab === 'chatbot' && chatbotSubTab !== 'inbox'
                    ? 'flex-1 flex flex-col min-h-0 overflow-y-auto pb-12'
                    : activeTab === 'inicio' && inicioSubTab === 'pedidos'
                      ? 'flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden pb-0 md:pb-2'
                      : activeTab === 'productos' && productsSubTab !== 'catalogo-visual'
                        ? 'flex-1 flex flex-col min-h-0 min-w-0 md:overflow-hidden pb-0 md:pb-2'
                        : 'flex-1 pb-16'
            }
          >
            {activeTab === 'inicio' && (
              <HomeView
                settings={settings}
                subscription={subscription}
                products={products}
                onNavigateToTab={handleNavigateToTab}
                userBalance={balance}
                pendingRechargesCount={pendingRechargesCount}
                autoOpenPlanModal={autoOpenPlanModal}
                onClearAutoOpenPlanModal={() => setAutoOpenPlanModal(false)}
                onAddTransaction={handleAddTransaction}
                onDeductBalance={handleDeductBalance}
                onOpenBalanceModal={() => setIsBalanceModalOpen(true)}
                orders={orders}
                visits={visits}
                subTab={inicioSubTab}
                onSubTabChange={setInicioSubTab}
                onOpenCaja={() => setActiveTab('caja')}
                ordersInitialTab={ordersInitialTab}
                focusOrderId={focusOrderId}
                onClearFocusOrder={() => setFocusOrderId(null)}
                onCreateOrder={(newOrder) => handleCreateOrder(newOrder)}
                onUpdateOrderStatus={async (orderId, newStatusOrPayload) => {
                  const prevOrder = orders.find((o) => o.id === orderId);
                  const payload =
                    typeof newStatusOrPayload === 'string'
                      ? { status: newStatusOrPayload as OrderStatus }
                      : newStatusOrPayload;
                  setOrders((prev) =>
                    prev.map((o) =>
                      o.id === orderId
                        ? {
                            ...o,
                            ...(payload.status ? { status: payload.status } : {}),
                            ...(payload.workflowStage ? { workflowStage: payload.workflowStage } : {}),
                            ...(payload.rejectionReason !== undefined ? { rejectionReason: payload.rejectionReason } : {}),
                            ...(payload.rejectionComment !== undefined ? { rejectionComment: payload.rejectionComment } : {}),
                          }
                        : o
                    )
                  );
                  const res = await trackWrite(() =>
                    updateOrderStatusInBackend(orderId, {
                      ...payload,
                      actor: settings.businessName || settings.email || 'Admin',
                    })
                  );
                  if (!res.success) {
                    if (prevOrder) {
                      setOrders((prev) => prev.map((o) => (o.id === orderId ? prevOrder : o)));
                    }
                    notifyAction(res.error || 'No se pudo actualizar el estado del pedido', 'error');
                    return { success: false, error: res.error };
                  }
                  if (res.order) {
                    setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order! : o)));
                  }
                  return { success: true, order: res.order };
                }}
                onPatchOrder={async (orderId, payload) => {
                  const prevOrder = orders.find((o) => o.id === orderId);
                  const res = await trackWrite(() =>
                    patchOrderInBackend(orderId, {
                      ...payload,
                      actor: settings.businessName || settings.email || 'Admin',
                    })
                  );
                  if (!res.success) {
                    if (prevOrder) {
                      setOrders((prev) => prev.map((o) => (o.id === orderId ? prevOrder : o)));
                    }
                    notifyAction(res.error || 'No se pudo actualizar el pedido', 'error');
                    return { success: false, error: res.error };
                  }
                  if (res.order) {
                    setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order! : o)));
                  }
                  return { success: true, order: res.order };
                }}
                onBulkUpdateOrderStatus={async (orderIds, payload) => {
                  const prevOrders = orders;
                  const res = await trackWrite(() =>
                    bulkUpdateOrderStatusInBackend(orderIds, {
                      ...payload,
                      actor: settings.businessName || settings.email || 'Admin',
                    })
                  );
                  if (!res.success) {
                    setOrders(prevOrders);
                    notifyAction(res.error || 'No se pudieron actualizar los pedidos seleccionados', 'error');
                    return { success: false, error: res.error };
                  }
                  if (res.orders && res.orders.length > 0) {
                    const updatedMap = new Map(res.orders.map((o) => [o.id, o]));
                    setOrders((prev) => prev.map((o) => updatedMap.get(o.id) || o));
                  }
                  return { success: true, orders: res.orders };
                }}
                onRefreshStore={() => void syncCatalog()}
                onDeleteOrder={async (orderId) => {
                  const prevOrder = orders.find((o) => o.id === orderId);
                  if (prevOrder && getEffectiveWorkflowStage(prevOrder) === 'finalizado') {
                    notifyAction('Un pedido finalizado es de solo vista y no se puede eliminar.', 'error');
                    return { success: false, error: 'Un pedido finalizado es de solo vista y no se puede eliminar.' };
                  }
                  setOrders((prev) => prev.filter((o) => o.id !== orderId));
                  const res = await trackWrite(() => deleteOrderFromSupabase(orderId, settings.username));
                  if (!res.success) {
                    if (prevOrder) {
                      setOrders((prev) => (prev.some((o) => o.id === orderId) ? prev : [prevOrder, ...prev]));
                    }
                    notifyAction(res.error || 'No se pudo eliminar el pedido', 'error');
                    return { success: false, error: res.error };
                  }
                  notifyAction('Pedido eliminado');
                  return { success: true };
                }}
                onUpdateSubscription={(newSub) => {
                  setSubscription(newSub);
                  if (settings.username) {
                    void loadStoreData(settings.username).then((refreshed) => {
                      if (!refreshed) return;
                      setProducts(refreshed.products || []);
                      setSubscription(refreshed.subscription || newSub);
                      if (typeof refreshed.balance === 'number') {
                        setBalance(refreshed.balance);
                      }
                      if (refreshed.transactions) {
                        setTransactions(refreshed.transactions);
                      }
                    }).catch(() => {});
                  }
                }}
              />
            )}
            {activeTab === 'productos' && productsSubTab === 'catalogo-visual' && (
              <CatalogoVisualView
                products={products}
                categories={categories}
                settings={settings}
                onBackToProducts={() => setProductsSubTab('mis-productos')}
                onOpenMiWeb={() => handleNavigateToTab('mi-web')}
              />
            )}
            {activeTab === 'productos' && productsSubTab !== 'catalogo-visual' && (
              <ProductsView
                products={products}
                categories={categories}
                subscription={subscription}
                storeSlug={settings.username || getActiveSession()?.slug || ''}
                onOpenPlanModal={() => {
                  setAutoOpenPlanModal(true);
                  setActiveTab('inicio');
                }}
                onAddProduct={handleAddProduct}
                onUpdateProduct={handleUpdateProduct}
                onDeleteProduct={handleDeleteProduct}
                onUpdateProducts={handleUpdateProducts}
                onRenameCategory={handleRenameCategory}
                onAddCategory={handleAddCategory}
                onSaveCatalogOrder={handleSaveCatalogOrder}
              />
            )}
            {activeTab === 'reportes' && (
              <ReportsView
                orders={orders}
                visits={visits}
                products={products}
                categories={categories}
                storeSlug={settings.username}
              />
            )}
            {activeTab === 'configuracion' && (
              <SettingsView
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                defaultSubTab={settingsSubTab}
                onActiveSubTabChange={setSettingsSubTab}
                productsCount={products.length}
                products={products}
                onLogout={handleLogout}
                onOpenWhatsAppChannel={() => handleNavigateToTab('chatbot', 'canal-whatsapp')}
              />
            )}
            {activeTab === 'comentarios' && (
              <ComentariosView settings={settings} />
            )}
            {activeTab === 'promocionar' && (
              <PromoteView
                settings={settings}
                subTab={promoteSubTab}
                onSubTabChange={setPromoteSubTab}
              />
            )}
            {activeTab === 'promociones' && (
              <PromotionsView
                settings={settings}
                products={products}
                categories={categories}
              />
            )}
            {activeTab === 'contactos' && (
              <ContactsView
                settings={settings}
                balance={balance}
                externalSyncTick={contactsSyncTick}
                onMobileDetailOpenChange={setHideMobileBottomNav}
                onOpenConversation={(phoneOrId) => {
                  setTargetChatPhone(phoneOrId);
                  setChatbotSubTab('inbox');
                  handleNavigateToTab('chatbot', 'inbox');
                }}
                onOpenWhatsAppChannel={() => {
                  setChatbotSubTab('canal-whatsapp');
                  handleNavigateToTab('chatbot', 'canal-whatsapp');
                }}
                onOpenOrderFromContact={(ord) => {
                  const stage = (ord.workflowStage || '').toLowerCase();
                  if (stage === 'entregado' || stage === 'finalizado' || stage === 'cancelado' || stage === 'rechazado') {
                    setOrdersInitialTab('terminados');
                  } else if (stage === 'en_preparacion' || stage === 'listo_para_envio' || stage === 'enviado') {
                    setOrdersInitialTab('en-curso');
                  } else {
                    setOrdersInitialTab('por-confirmar');
                  }
                  setFocusOrderId(ord.id);
                  setInicioSubTab('pedidos');
                  setActiveTab('inicio');
                }}
              />
            )}
            {activeTab === 'planes' && (
              <PlansView
                settings={settings}
                subscription={subscription}
                products={products}
                userBalance={balance}
                onAddTransaction={handleAddTransaction}
                onDeductBalance={handleDeductBalance}
                onOpenBalanceModal={() => setIsBalanceModalOpen(true)}
                onOpenHelp={() => setIsHelpModalOpen(true)}
                onUpdateSubscription={(newSub) => {
                  setSubscription(newSub);
                  if (settings.username) {
                    void loadStoreData(settings.username)
                      .then((refreshed) => {
                        if (!refreshed) return;
                        setProducts(refreshed.products || []);
                        setSubscription(refreshed.subscription || newSub);
                        if (typeof refreshed.balance === 'number') {
                          setBalance(refreshed.balance);
                        }
                        if (refreshed.transactions) {
                          setTransactions(refreshed.transactions);
                        }
                      })
                      .catch(() => {});
                  }
                }}
              />
            )}
            {activeTab === 'chatbot' &&
              (chatbotSubTab === 'inbox' || chatbotSubTab === 'canal-whatsapp') && (
              <ChatbotView
                settings={settings}
                products={products}
                orders={orders}
                customers={customers}
                onCreateOrder={handleCreateOrder}
                viewMode={chatbotSubTab}
                onViewModeChange={(mode) => setChatbotSubTab(mode)}
                inboxFilter={chatbotFilter}
                onInboxFilterChange={setChatbotFilter}
                onMobileThreadOpenChange={setHideMobileBottomNav}
                onOrderCreated={() => void syncCatalog()}
                onNavigateToProducts={() => handleNavigateToTab('productos')}
                onNavigateToAgentSection={(subTab) => handleNavigateToTab('configuracion', subTab)}
                initialConversationPhone={targetChatPhone}
                onConsumeInitialConversationPhone={() => setTargetChatPhone(null)}
              />
            )}
            {activeTab === 'chatbot' &&
              chatbotSubTab !== 'inbox' &&
              chatbotSubTab !== 'canal-whatsapp' && (
              <ExtraChannelView
                channelKey={chatbotSubTab}
                settings={settings}
                onOpenInbox={() => handleNavigateToTab('chatbot', 'inbox')}
                onOpenSellerFlow={() => handleNavigateToTab('configuracion', 'agente-flujos')}
              />
            )}
            {activeTab === 'integraciones' && (
              <IntegrationsView
                settings={settings}
                onNavigateToTab={(t, st) => handleNavigateToTab(t, st)}
                onOpenHelp={() => setIsHelpModalOpen(true)}
              />
            )}
            {activeTab === 'mi-web' && (
              <MiWebView
                settings={settings}
                products={products}
                categories={categories}
                onUpdateSettings={(nextSettings) => {
                  setSettings(nextSettings);
                  if (nextSettings.categoriesFull) {
                    setCategories(nextSettings.categoriesFull.map((c) => c.name));
                  }
                }}
                onBackToHome={() => handleNavigateToTab('inicio')}
                onNavigateToSettings={(subTab) => {
                  setSettingsSubTab(subTab);
                  handleNavigateToTab('configuracion', subTab);
                }}
                onOpenHelp={() => setIsHelpModalOpen(true)}
              />
            )}
            {activeTab === 'campanas' && (
              <CampaignsView
                settings={settings}
                externalAction={campaignQuickAction}
                onNavigateToWhatsAppChannel={() => {
                  setChatbotSubTab('canal-whatsapp');
                  handleNavigateToTab('chatbot', 'canal-whatsapp');
                }}
                onNavigateToShippingSettings={() => {
                  setSettingsSubTab('envios-plazos');
                  handleNavigateToTab('configuracion', 'envios-plazos');
                }}
                onTeamModulesSync={(tm) => setTeamModules(tm)}
              />
            )}
          </main>
        </DashboardLayout>
      )}

      {screen === 'signup' && (
        <SignupView
          onSuccess={handleSignupSuccess}
          onNavigateToLogin={handleNavigateToLogin}
        />
      )}

      {screen === 'welcome' && (
        <WelcomeView
          store={settings}
          onFinish={handleWelcomeFinish}
        />
      )}

      {screen === 'auth-result' && authResult && (
        <AuthResultView
          kind={authResult.kind}
          message={authResult.message}
          onContinue={() => {
            setAuthResult(null);
            handleNavigateToLogin();
          }}
        />
      )}

      {screen === 'login' && (
        <LoginView
          onSuccess={handleLoginSuccess}
          onAdminSuccess={handleAdminLoginSuccess}
          onNavigateToSignup={handleNavigateToSignup}
          isPasswordRecoveryMode={isPasswordRecoveryMode}
          onPasswordRecoveryFinished={() => {
            // La sesión de recuperación/invitación ya está activa: se entra directo al panel
            recoveryRef.current = false;
            setIsPasswordRecoveryMode(false);
            setAuthNotice({ type: 'success', text: 'Contraseña guardada. ¡Listo!' });
            resolveRoute().catch(() => setScreen('login'));
          }}
        />
      )}

      {authNotice && (
        <div
          role={authNotice.type === 'error' ? 'alert' : 'status'}
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[10050] w-auto max-w-[calc(100vw-2rem)] sm:max-w-md animate-fade-in"
        >
          <div className="bg-[#062019] text-white px-4 py-3 rounded-2xl shadow-[0_14px_34px_rgba(6,32,25,0.34)] border border-emerald-500/25 flex items-center gap-3">
            {authNotice.type === 'error' ? (
              <span className="w-5 h-5 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                <IoAlertCircleOutline className="w-4 h-4" />
              </span>
            ) : authNotice.type === 'info' ? (
              <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-[#34d399] flex items-center justify-center shrink-0">
                <IoSparklesOutline className="w-3.5 h-3.5" />
              </span>
            ) : (
              <IoCheckmarkCircle className="w-5 h-5 text-[#22c55e] shrink-0" />
            )}
            <span className="flex-1 text-[13px] font-medium leading-snug text-white">
              {authNotice.text}
            </span>
            <button
              type="button"
              onClick={() => setAuthNotice(null)}
              aria-label="Cerrar aviso"
              className="p-1 -mr-1 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <IoCloseOutline className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {screen === 'admin' && (
        <Suspense fallback={<AdminShellSkeleton />}>
          <AdminPortalView
            onNavigateToCatalog={handleNavigateToCatalog}
            onNavigateToLogin={() => {
              window.history.pushState(null, '', '/login?next=admin');
              setScreen('login');
            }}
            onLogout={handleLogout}
          />
        </Suspense>
      )}

      {!isSystemSuspended && (
        <BalanceModal
          isOpen={isBalanceModalOpen}
          onClose={() => setIsBalanceModalOpen(false)}
          balance={balance}
          transactions={transactions}
          onAddTransaction={handleAddTransaction}
          onAddBalance={handleAddBalance}
        />
      )}

      {/* Help Modal */}
      {isHelpModalOpen && createPortal(
        <div className="fixed inset-0 z-[130] bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-sm w-full max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-slate-200 relative space-y-4 animate-scale-in text-xs">
            <button
              onClick={() => setIsHelpModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded-full hover:bg-slate-100"
            >
              ✕
            </button>
            <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center text-2xl font-bold">
              💬
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Centro de Ayuda LIDINI</h3>
              <p className="text-xs text-slate-600 mt-1">
                ¿Necesitas soporte técnico o tienes dudas con tu tienda? Estamos listos para ayudarte vía WhatsApp oficial.
              </p>
            </div>
            {supportWhatsapp.replace(/\D/g, '') ? (
              <a
                href={`https://wa.me/${supportWhatsapp.replace(/\D/g, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="p-3 bg-emerald-50/70 hover:bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-900 font-medium flex items-center justify-between transition-colors"
              >
                <span>WhatsApp de Soporte</span>
                <span className="font-bold">{supportWhatsapp}</span>
              </a>
            ) : supportConfigLoaded ? (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-600 text-xs">
                Aún no se ha configurado un número de WhatsApp de soporte en la plataforma.
              </div>
            ) : (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3">
                <Skeleton className="w-32 h-3.5 rounded" />
                <Skeleton className="w-20 h-3.5 rounded" />
              </div>
            )}
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setIsHelpModalOpen(false)}
                className="px-5 py-2 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-lg cursor-pointer text-xs transition-colors"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
      {/* Global Feedback Modal ("Comparte tu sugerencia") */}
      {isFeedbackModalOpen && createPortal(
        <div
          onClick={() => setIsFeedbackModalOpen(false)}
          className="fixed inset-0 z-[150] bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="feedback-modal-title"
            className="bg-white rounded-3xl shadow-2xl max-w-[500px] w-full max-h-[90dvh] overflow-y-auto p-6 sm:p-7 relative border border-slate-200/80 animate-scale-in"
          >
            <button
              type="button"
              onClick={() => setIsFeedbackModalOpen(false)}
              aria-label="Cerrar"
              className="absolute top-5 right-5 text-slate-400 hover:text-slate-600 cursor-pointer p-1.5 rounded-full hover:bg-slate-100 transition-colors"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>
            <h3 id="feedback-modal-title" className="text-[19px] font-bold text-slate-900 pr-8">
              Comparte tu sugerencia
            </h3>
            <p className="text-[13.5px] text-slate-500 mt-1 mb-5 leading-relaxed">
              ¡Ayúdanos a mejorar LIDINI! Leemos cada mensaje para seguir mejorando.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const text = globalFeedbackText.trim();
                if (!text || globalFeedbackSent) return;
                setGlobalFeedbackSent(true);
                await submitFeedbackToSupabase(settings.username, text);
                notifyAction('¡Gracias por tu sugerencia! La hemos recibido.', 'success');
                window.setTimeout(() => {
                  setGlobalFeedbackSent(false);
                  setIsFeedbackModalOpen(false);
                  setGlobalFeedbackText('');
                }, 300);
              }}
            >
              <label className="block text-[13px] font-semibold text-slate-800 mb-2">
                Tu sugerencia
              </label>
              <textarea
                value={globalFeedbackText}
                onChange={(e) => setGlobalFeedbackText(e.target.value)}
                placeholder="Cuéntanos qué te gustaría mejorar o qué te gustaría ver..."
                rows={4}
                className="w-full p-3.5 text-[13.5px] bg-white rounded-2xl border-2 border-[#164e43]/35 focus:border-[#164e43] focus:ring-2 focus:ring-[#10b981]/20 outline-none resize-y text-slate-900 placeholder:text-slate-400 transition-colors"
                required
              />
              <div className="flex justify-end gap-2.5 mt-5">
                <button
                  type="button"
                  onClick={() => setIsFeedbackModalOpen(false)}
                  className="px-4 py-2 text-[13.5px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={globalFeedbackSent || !globalFeedbackText.trim()}
                  className="px-5 py-2 text-[13.5px] font-semibold text-white bg-[#164e43] hover:bg-[#123e35] disabled:bg-[#164e43]/40 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer"
                >
                  {globalFeedbackSent ? '¡Enviado!' : 'Enviar'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {screen === 'dashboard' && !isSystemSuspended && !isImmersiveWorkspace && (
        <TestSellerMayaWidget
          settings={settings}
          products={products}
          onPublishSettings={async () => {
            await handleUpdateSettings({ lastPublishedAt: new Date().toISOString() });
          }}
          onNavigate={(tab, subTab) => handleNavigateToTab(tab, subTab)}
        />
      )}

      <ActionToastHost />
      <OfflineIndicator />
      <AppUpdateBanner />
    </div>
  );
}
