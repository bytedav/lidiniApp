import { useUnsavedChanges } from './hooks/useUnsavedChanges';
import React, { useState, useEffect, useRef, useMemo, Suspense } from 'react';
import { useLiveSync } from './hooks/useLiveSync';
import { processAuthRedirect, isAuthRedirect } from './services/authRedirect';
import { clearBootSnapshot, readBootSnapshot, scheduleBootSnapshotSave } from './lib/bootSnapshot';
import { createSessionSwrStore, hasPersistedSwrEntry } from './lib/swrStorage';
import { resolveVariantOptionImages } from '../lib/variantImages';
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
  OrderOnlinePaymentSummary,
  OrderStatus,
  OrderWorkflowStage,
  StoreCustomer,
  StoreCategoryItem,
  StoreBrandItem,
  CajaOrderFieldsConfig,
  TeamModulesConfig,
  AccessibleBusinessSummary,
  StoreCreationQuota
} from './types';
import { 
  initialSettings,
  getStoreDataBySlug
} from './mockData';
import { 
  loadStoreData, 
  fetchStoreSections,
  fetchPaginatedProducts,
  fetchPaginatedOrders,
  type PartialStoreSectionsPayload,
  type StoreSectionKey,
  syncStoreSettingsToSupabase, 
  syncProductToSupabase, 
  syncProductsBulkToSupabase,
  deleteProductFromSupabase,
  deleteProductsBulkFromSupabase,
  syncCategoryRenameToSupabase,
  syncCategoryUpdateToSupabase,
  createCategoryWithMetaToSupabase,
  deleteCategoryFromSupabase,
  syncBrandUpdateToSupabase,
  createBrandWithMetaToSupabase,
  deleteBrandFromSupabase,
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
  setPreferredStoreSlug,
  submitFeedbackToSupabase,
  saveCajaFieldsToDB,
  respondToStoreInvitation,
  getPendingInviteToken,
  setPendingInviteToken,
  clearPendingInviteToken,
  markExplicitOnboardingIntent,
  clearExplicitOnboardingIntent,
  hasExplicitOnboardingIntent,
  fetchStoreInvitationPreview,
  acceptStoreInvitationByToken,
  invalidateResolvedStoreCache,
  type StoreInvitePreview
} from './services/storeService';
import {
  clearAllWorkspaceConfigs,
  clearWorkspaceConfigForSlug,
  hasPendingWorkspaceWrites,
  hydrateStoreWorkspaceFromSettings,
  loadWorkspaceConfig,
  migrateWorkspaceConfigSlug,
  setStoreDomainsLocally,
} from './services/workspaceConfigService';
import {
  getCustomDomainPlanAllowance,
  syncStoreDomainsToWorkspace,
} from './services/domainService';
import { deleteImageFromR2 } from './services/r2Service';
import {
  subscribeChatbotEvents,
  type StoreInvalidateScope,
} from './services/chatbotService';
import { usePlatformRealtimeInvalidator } from './hooks/usePlatformQueries';
import { supabase } from './utils/supabase';
import { isDraftOnlyField } from './utils/dirtyIgnore';
import { CLIENT_TAB_ID } from './utils/clientTabId';
import { resolveStorePermissions } from './utils/rolePermissions';
import { DashboardLayout } from './components/Header';
import { ActionToastHost, notifyAction } from './components/ActionToast';
import {
  IoAlertCircleOutline,
  IoCheckmarkCircle,
  IoCloseOutline,
  IoSparklesOutline,
} from './components/Icons';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AppUpdateBanner } from './components/AppUpdateBanner';
import {
  AdminShellSkeleton,
  AuthScreenSkeleton,
  CajaPosSkeleton,
  ChatbotSplitSkeleton,
  ContactsTableSkeleton,
  DashboardShellSkeleton,
  ProductsTableSkeleton,
  SettingsFormSkeleton,
  Skeleton,
  TabContentSkeleton,
} from './components/Skeleton';
import { HomeView } from './views/HomeView';
import {
  getEffectiveWorkflowStage,
  OrderBoardTab,
  OrderTableTab,
} from './views/orders/orderHelpers';
import type { BusinessConfigTabId } from './views/settings/BusinessConfigView';
import {
  adminPathFromState,
  adminStateFromPath,
  type AdminStoreSection,
  AdminTabId,
  buildLoginWithNextUrl,
  buildWelcomeFormPath,
  ChatbotInboxFilter,
  type ContactRouteTab,
  type ConversationRoutePanel,
  DashboardRouteState,
  DEFAULT_DASHBOARD_PATH,
  extractSafeAdminNext,
  extractSafeDashboardNext,
  extractSafeMcpOAuthNext,
  getAdminPageTitle,
  getDashboardPageTitle,
  getFallbackDashboardState,
  type IntegrationRouteSection,
  IntegrationsCategorySlug,
  isAdminPath,
  isDashboardPath,
  isDashboardStateAllowed,
  isTabAllowedByTeamModules,
  MCP_OAUTH_AUTHORIZE_PATH,
  MiWebDrill,
  MiWebRail,
  normalizePathname,
  type OrderRouteSection,
  parsePublicAppRoute,
  pathFromState,
  PromotionsStatusTab,
  type ReportsSection,
  resolveAccessibleDashboardState,
  stateFromPath,
} from './routing/dashboardRoutes';
import type { AuthResultKind } from './views/AuthResultView';
import { fetchSaasConfig } from './services/saasPublicService';
import { fetchTeamModulesApi, updateTeamModulesApi } from './services/storeService';
import { fetchAgentConfigApi } from './services/chatbotService';
import {
  hydrateWorkspaceConfigFromServer,
} from './services/workspaceConfigService';
import { syncExistingPushSubscription } from './services/pushNotificationService';
import { preloadDashboardViews } from './utils/preloadDashboard';

const LoginView = React.lazy(() =>
  import('./views/LoginView').then((m) => ({ default: m.LoginView }))
);
const SignupView = React.lazy(() =>
  import('./views/SignupView').then((m) => ({ default: m.SignupView }))
);
const BusinessesView = React.lazy(() =>
  import('./views/BusinessesView').then((m) => ({ default: m.BusinessesView }))
);
const CapturePhoneView = React.lazy(() =>
  import('./views/onboarding/CapturePhoneView').then((m) => ({ default: m.CapturePhoneView }))
);
const WelcomeSurveyView = React.lazy(() =>
  import('./views/onboarding/WelcomeSurveyView').then((m) => ({ default: m.WelcomeSurveyView }))
);
const CreateOrganizationView = React.lazy(() =>
  import('./views/onboarding/CreateOrganizationView').then((m) => ({ default: m.CreateOrganizationView }))
);
const WelcomeView = React.lazy(() =>
  import('./views/WelcomeView').then((m) => ({ default: m.WelcomeView }))
);
const AuthResultView = React.lazy(() =>
  import('./views/AuthResultView').then((m) => ({ default: m.AuthResultView }))
);
const OrderTrackingView = React.lazy(() =>
  import('./views/OrderTrackingView').then((m) => ({ default: m.OrderTrackingView }))
);
const InviteView = React.lazy(() =>
  import('./views/InviteView').then((m) => ({ default: m.InviteView }))
);
const CustomerOAuthAuthorizeView = React.lazy(() =>
  import('./views/CustomerOAuthAuthorizeView').then((m) => ({
    default: m.CustomerOAuthAuthorizeView,
  }))
);
const McpOAuthAuthorizeView = React.lazy(() =>
  import('./views/McpOAuthAuthorizeView').then((m) => ({
    default: m.McpOAuthAuthorizeView,
  }))
);
const TestSellerMayaWidget = React.lazy(() =>
  import('./components/TestSellerMayaWidget').then((m) => ({ default: m.TestSellerMayaWidget }))
);
const BalanceModal = React.lazy(() =>
  import('./components/BalanceModal').then((m) => ({ default: m.BalanceModal }))
);
import { Button } from './components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './components/ui/dialog';
import { Label } from './components/ui/label';
import { Spinner } from './components/ui/spinner';
import { Textarea } from './components/ui/textarea';

const ProductsView = React.lazy(() =>
  import('./views/ProductsView').then((m) => ({ default: m.ProductsView }))
);
const PromotionsView = React.lazy(() =>
  import('./views/PromotionsView').then((m) => ({ default: m.PromotionsView }))
);
const ContactsView = React.lazy(() =>
  import('./views/ContactsView').then((m) => ({ default: m.ContactsView }))
);
const PlansView = React.lazy(() =>
  import('./views/PlansView').then((m) => ({ default: m.PlansView }))
);
const ReportsView = React.lazy(() =>
  import('./views/ReportsView').then((m) => ({ default: m.ReportsView }))
);
const SettingsView = React.lazy(() =>
  import('./views/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const PromoteView = React.lazy(() =>
  import('./views/PromoteView').then((m) => ({ default: m.PromoteView }))
);
const ChatbotView = React.lazy(() =>
  import('./views/ChatbotView').then((m) => ({ default: m.ChatbotView }))
);
const MiWebView = React.lazy(() =>
  import('./views/MiWebView').then((m) => ({ default: m.MiWebView }))
);
const IntegrationsView = React.lazy(() =>
  import('./views/IntegrationsView').then((m) => ({ default: m.IntegrationsView }))
);
const CatalogoVisualView = React.lazy(() =>
  import('./views/ExtraChannelsAndCatalogView').then((m) => ({ default: m.CatalogoVisualView }))
);
const CajaView = React.lazy(() =>
  import('./views/CajaView').then((m) => ({ default: m.CajaView }))
);
const TutorialesView = React.lazy(() =>
  import('./views/TutorialesView').then((m) => ({ default: m.TutorialesView }))
);
const BlogView = React.lazy(() =>
  import('./views/BlogView').then((m) => ({ default: m.BlogView }))
);
const AdminPortalView = React.lazy(() =>
  import('./views/admin/AdminPortalView').then((m) => ({ default: m.AdminPortalView }))
);

const getRouteScreen = (): AppScreen => {
  if (typeof window === 'undefined') return 'login';
  const norm = normalizePathname(window.location.pathname).toLowerCase();
  const publicRoute = parsePublicAppRoute(window.location.pathname, window.location.search);
  if (publicRoute?.kind === 'invite') return 'invite';
  if (publicRoute?.kind === 'welcome-form') return 'welcome-form';
  if (norm === '/signup' || norm.startsWith('/signup/')) return 'signup';
  if (norm === '/capture-phone' || norm.startsWith('/capture-phone/')) return 'capture-phone';
  if (
    norm === '/create-organization' ||
    norm.startsWith('/create-organization/') ||
    norm === '/crear-negocio' ||
    norm === '/crear-tienda'
  ) {
    return 'create-organization';
  }
  if (
    norm === '/negocios' ||
    norm.startsWith('/negocios/') ||
    norm === '/cuentas' ||
    norm === '/businesses'
  ) {
    return 'businesses';
  }
  if (isAdminPath(norm)) return 'admin';
  if (norm === '/oauth/authorize' || norm.startsWith('/oauth/authorize/')) {
    return 'oauth-authorize';
  }
  if (norm === '/mcp/oauth/authorize' || norm.startsWith('/mcp/oauth/authorize/')) {
    return 'mcp-oauth-authorize';
  }
  if (norm === '/welcome' || norm.startsWith('/welcome/')) return 'welcome';
  if (norm === '/auth' || norm.startsWith('/auth/')) return 'login'; // enlaces de correo (/auth/...): los procesa processAuthRedirect
  if (norm === '/' || norm === '/login' || norm.startsWith('/login/')) return 'login';
  return 'dashboard';
};

const getWelcomeFormStepFromLocation = (): number => {
  if (typeof window === 'undefined') return 1;
  const parsed = parsePublicAppRoute(window.location.pathname, window.location.search);
  if (parsed?.kind === 'welcome-form') return parsed.step;
  return 1;
};

const normPath = normalizePathname;
const setCanonicalUrl = (path: string, search: string = '') => {
  if (typeof window === 'undefined') return;
  const currentFull = `${normPath(window.location.pathname)}${window.location.search || ''}`;
  const targetFull = `${normPath(path)}${search}`;
  if (currentFull !== targetFull) {
    window.history.replaceState(null, '', targetFull);
  }
};

interface BusinessesBootCache {
  userId: string;
  email: string;
  isAdmin: boolean;
  businesses: AccessibleBusinessSummary[];
  storeCreationQuota: StoreCreationQuota | null;
}

const businessesSwrCache = createSessionSwrStore<BusinessesBootCache>('businesses', {
  ttlMs: 6 * 60 * 60 * 1000,
  maxEntries: 2,
});

export default function App() {
  const initialScreen = getRouteScreen();
  const hasHints = typeof window !== 'undefined' && !isAuthRedirect() && hasBrowserAuthHints();
  const [bootSnapshot] = useState(() =>
    hasHints &&
    (initialScreen === 'dashboard' || initialScreen === 'businesses' || initialScreen === 'welcome')
      ? readBootSnapshot()
      : null
  );
  const [businessesBootCache] = useState<BusinessesBootCache | null>(() => {
    if (!hasHints || initialScreen !== 'businesses') return null;
    const cached = businessesSwrCache.get('current') ?? null;
    if (!cached) return null;
    if (cached.businesses.length === 0 && !cached.isAdmin) {
      businessesSwrCache.clear();
      return null;
    }
    return cached;
  });

  const canHydrateDashboard = Boolean(
    initialScreen === 'dashboard' &&
      bootSnapshot &&
      typeof window !== 'undefined' &&
      isDashboardPath(normPath(window.location.pathname))
  );
  const canHydrateBusinesses = Boolean(
    initialScreen === 'businesses' &&
      (businessesBootCache ||
        (bootSnapshot &&
          Array.isArray(bootSnapshot.userBusinesses) &&
          (bootSnapshot.userBusinesses.length > 0 || bootSnapshot.isUserAdmin)))
  );
  const canHydrateAdmin = Boolean(
    initialScreen === 'admin' && hasHints && hasPersistedSwrEntry('admin-portal', 'portal')
  );
  const canHydrateWelcome = Boolean(initialScreen === 'welcome' && bootSnapshot);

  const canRenderPublicImmediately =
    initialScreen === 'signup' ||
    initialScreen === 'oauth-authorize' ||
    ((initialScreen === 'login' || initialScreen === 'admin') && !hasBrowserAuthHints() && !isAuthRedirect());

  const [initialDash] = useState<DashboardRouteState | null>(() =>
    canHydrateDashboard ? stateFromPath(window.location.pathname) ?? getFallbackDashboardState() : null
  );
  const bootIdentityRef = useRef<{ userId: string; slug: string } | null>(
    bootSnapshot ? { userId: bootSnapshot.userId, slug: bootSnapshot.slug } : null
  );
  const [booting, setBooting] = useState<boolean>(
    !(
      canRenderPublicImmediately ||
      canHydrateDashboard ||
      canHydrateBusinesses ||
      canHydrateAdmin ||
      canHydrateWelcome
    )
  );
  const [screen, setScreen] = useState<AppScreen>(
    canHydrateDashboard
      ? 'dashboard'
      : canHydrateBusinesses
        ? 'businesses'
        : canHydrateAdmin
          ? 'admin'
          : canHydrateWelcome
            ? 'welcome'
            : initialScreen === 'oauth-authorize'
              ? 'oauth-authorize'
              : initialScreen === 'signup'
                ? 'signup'
                : initialScreen === 'invite'
                  ? 'invite'
                  : 'login'
  );
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [trackOrderId, setTrackOrderId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const parsedPublic = parsePublicAppRoute(window.location.pathname, window.location.search);
    if (parsedPublic?.kind === 'track' && parsedPublic.orderId) {
      return parsedPublic.orderId;
    }
    return null;
  });

  const [activeTab, setActiveTab] = useState<MainTab>(initialDash?.tab ?? 'inicio');
  const { requestLeave } = useUnsavedChanges();
  const [settings, setSettings] = useState<StoreSettings>(() =>
    bootSnapshot ? { ...initialSettings, ...bootSnapshot.settings } : { ...initialSettings }
  );
  const [products, setProducts] = useState<Product[]>(() => bootSnapshot?.products ?? []);
  const [inicioSubTab, setInicioSubTab] = useState<InicioSubTab>(
    initialDash?.tab === 'inicio' && initialDash.subtab === 'pedidos' ? 'pedidos' : 'general'
  );
  const [ordersInitialTab, setOrdersInitialTab] = useState<OrderTableTab>(
    initialDash?.ordersTab ?? 'por-confirmar'
  );
  const [focusOrderId, setFocusOrderId] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<string | null>(
    initialDash?.tab === 'inicio' && initialDash.subtab === 'pedidos'
      ? initialDash.orderId ?? null
      : null
  );
  const [orderStage, setOrderStage] = useState<OrderWorkflowStage | null>(
    initialDash?.tab === 'inicio' && initialDash.subtab === 'pedidos'
      ? initialDash.orderStage ?? null
      : null
  );
  const [orderSection, setOrderSection] = useState<OrderRouteSection | null>(
    initialDash?.tab === 'inicio' && initialDash.subtab === 'pedidos'
      ? initialDash.orderSection ?? null
      : null
  );
  const [settingsSubTab, setSettingsSubTab] = useState<any>(
    (initialDash?.tab === 'configuracion' && initialDash.subtab) || 'cuenta'
  );
  const [businessConfigTab, setBusinessConfigTab] = useState<BusinessConfigTabId>(
    initialDash?.subtab === 'cuenta-api-keys' ? 'api_keys' : initialDash?.businessConfigTab ?? 'cuenta'
  );
  const [flowNodeId, setFlowNodeId] = useState<string | null>(
    initialDash?.tab === 'configuracion' ? initialDash.flowNodeId ?? null : null
  );
  const [productsSubTab, setProductsSubTab] = useState<'mis-productos' | 'catalogo-visual'>(
    initialDash?.tab === 'productos' && initialDash.subtab === 'catalogo-visual'
      ? 'catalogo-visual'
      : 'mis-productos'
  );
  const [promoteSubTab, setPromoteSubTab] = useState<PromocionarSubTab>(
    initialDash?.tab === 'promocionar' && initialDash.subtab === 'disenos-impresos'
      ? 'disenos-impresos'
      : 'compartir'
  );
  const [chatbotSubTab, setChatbotSubTab] = useState<'inbox' | 'canal-whatsapp'>(
    initialDash?.tab === 'chatbot' && initialDash.subtab === 'canal-whatsapp'
      ? 'canal-whatsapp'
      : 'inbox'
  );
  const [chatbotFilter, setChatbotFilter] = useState<ChatbotInboxFilter>(
    initialDash?.tab === 'chatbot' ? initialDash.chatbotFilter ?? 'all' : 'all'
  );
  const [conversationId, setConversationId] = useState<string | null>(
    initialDash?.tab === 'chatbot' ? initialDash.conversationId ?? null : null
  );
  const [conversationPanel, setConversationPanel] = useState<ConversationRoutePanel | null>(
    initialDash?.tab === 'chatbot' ? initialDash.conversationPanel ?? null : null
  );
  const [channelSection, setChannelSection] = useState<string | null>(
    initialDash?.tab === 'chatbot' ? initialDash.channelSection ?? null : null
  );
  const [ordersView, setOrdersView] = useState<'table' | 'board'>(
    initialDash?.ordersView === 'board' ? 'board' : 'table'
  );
  const [ordersBoardTab, setOrdersBoardTab] = useState<OrderBoardTab>(
    initialDash?.ordersBoardTab ?? 'por-confirmar'
  );
  const [reportsSection, setReportsSection] = useState<ReportsSection>(
    initialDash?.tab === 'reportes' ? initialDash.reportsSection ?? 'principales' : 'principales'
  );
  const [promoFilter, setPromoFilter] = useState<PromotionsStatusTab>(
    initialDash?.promoFilter ?? 'todas'
  );
  const [promoAction, setPromoAction] = useState<'new' | 'edit' | null>(
    initialDash?.tab === 'promociones' ? initialDash.promoAction ?? null : null
  );
  const [promoId, setPromoId] = useState<string | null>(
    initialDash?.tab === 'promociones' ? initialDash.promoId ?? null : null
  );
  const [productAction, setProductAction] = useState<'new' | 'edit' | 'variants' | null>(
    initialDash?.tab === 'productos' ? initialDash.productAction ?? null : null
  );
  const [productId, setProductId] = useState<string | null>(
    initialDash?.tab === 'productos' ? initialDash.productId ?? null : null
  );
  const [productVariantSection, setProductVariantSection] = useState<string | null>(
    initialDash?.tab === 'productos' ? initialDash.productVariantSection ?? null : null
  );
  const [catalogCategory, setCatalogCategory] = useState<string | null>(
    initialDash?.tab === 'productos' ? initialDash.catalogCategory ?? null : null
  );
  const [contactId, setContactId] = useState<string | null>(
    initialDash?.tab === 'contactos' ? initialDash.contactId ?? null : null
  );
  const [contactSegmentId, setContactSegmentId] = useState<string | null>(
    initialDash?.tab === 'contactos' ? initialDash.contactSegmentId ?? null : null
  );
  const [contactTab, setContactTab] = useState<ContactRouteTab | null>(
    initialDash?.tab === 'contactos' ? initialDash.contactTab ?? null : null
  );
  const [miWebRail, setMiWebRail] = useState<MiWebRail>(initialDash?.miWebRail ?? 'diseno');
  const [miWebDrill, setMiWebDrill] = useState<MiWebDrill | null>(initialDash?.miWebDrill ?? null);
  const [integrationsCategory, setIntegrationsCategory] = useState<IntegrationsCategorySlug>(
    initialDash?.integrationsCategory ?? 'todas'
  );
  const [integrationId, setIntegrationId] = useState<string | null>(
    initialDash?.tab === 'integraciones' ? initialDash.integrationId ?? null : null
  );
  const [integrationSection, setIntegrationSection] = useState<IntegrationRouteSection | null>(
    initialDash?.tab === 'integraciones' ? initialDash.integrationSection ?? null : null
  );
  const [plansCompare, setPlansCompare] = useState<boolean>(Boolean(initialDash?.plansCompare));
  const [tutorialId, setTutorialId] = useState<string | null>(
    initialDash?.tab === 'tutoriales' ? initialDash.tutorialId ?? null : null
  );
  const [blogSlug, setBlogSlug] = useState<string | null>(
    initialDash?.tab === 'blog' ? initialDash.blogSlug ?? null : null
  );
  const initialAdminState =
    typeof window !== 'undefined' && initialScreen === 'admin'
      ? adminStateFromPath(window.location.pathname).state
      : { tab: 'resumen' as AdminTabId, storeId: null, storeSection: null };
  const [adminActiveTab, setAdminActiveTab] = useState<AdminTabId>(initialAdminState.tab);
  const [adminStoreId, setAdminStoreId] = useState<string | null>(initialAdminState.storeId ?? null);
  const [adminStoreSection, setAdminStoreSection] = useState<AdminStoreSection | null>(
    initialAdminState.storeSection ?? null
  );
  const [targetChatPhone, setTargetChatPhone] = useState<string | null>(null);
  const [contactsSyncTick, setContactsSyncTick] = useState<number>(0);
  const [sseConnected, setSseConnected] = useState<boolean>(false);

  usePlatformRealtimeInvalidator(screen === 'dashboard');
  const [hideMobileBottomNav, setHideMobileBottomNav] = useState<boolean>(false);
  const [teamModules, setTeamModules] = useState<TeamModulesConfig>(() =>
    bootSnapshot?.teamModules ?? {
      sellerActive: true,
      showMiWebModule: true,
    }
  );

  const currentCanonicalUrlRef = useRef<string>(DEFAULT_DASHBOARD_PATH);
  const screenRef = useRef<AppScreen>(screen);
  screenRef.current = screen;
  const teamModulesRef = useRef<TeamModulesConfig>(teamModules);
  teamModulesRef.current = teamModules;
  const pendingChatbotFilterRef = useRef<ChatbotInboxFilter>(chatbotFilter);
  pendingChatbotFilterRef.current = chatbotFilter;
  const trackOrderIdRef = useRef<string | null>(trackOrderId);
  trackOrderIdRef.current = trackOrderId;

  useEffect(() => {
    const onTeamModulesEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<Partial<TeamModulesConfig>>)?.detail;
      if (!detail || typeof detail !== 'object') return;
      const nextSeller =
        typeof detail.sellerActive === 'boolean'
          ? detail.sellerActive
          : teamModulesRef.current.sellerActive;
      const nextMiWeb =
        typeof detail.showMiWebModule === 'boolean'
          ? detail.showMiWebModule
          : teamModulesRef.current.showMiWebModule;
      if (
        nextSeller === teamModulesRef.current.sellerActive &&
        nextMiWeb === teamModulesRef.current.showMiWebModule
      ) {
        return;
      }
      const nextState: TeamModulesConfig = {
        sellerActive: nextSeller,
        showMiWebModule: nextMiWeb,
      };
      teamModulesRef.current = nextState;
      setTeamModules(nextState);
    };
    window.addEventListener('lidini:team-modules-changed', onTeamModulesEvent);
    return () => window.removeEventListener('lidini:team-modules-changed', onTeamModulesEvent);
  }, []);

  const getCurrentDashboardState = (): DashboardRouteState => ({
    tab: activeTab,
    subtab:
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
                : undefined,
    chatbotFilter,
    conversationId,
    conversationPanel,
    channelSection,
    ordersView,
    ordersTab: ordersInitialTab,
    ordersBoardTab,
    orderId,
    orderStage,
    orderSection,
    businessConfigTab,
    flowNodeId,
    reportsSection,
    promoFilter,
    promoAction,
    promoId,
    productAction,
    productId,
    productVariantSection,
    catalogCategory,
    contactId,
    contactSegmentId,
    contactTab,
    miWebRail,
    miWebDrill,
    integrationsCategory,
    integrationId,
    integrationSection,
    plansCompare,
    tutorialId,
    blogSlug,
  });

  const applyDashboardState = (nextState: DashboardRouteState) => {
    const safeTab = nextState.tab;
    setActiveTab(safeTab);
    setInicioSubTab(safeTab === 'inicio' && nextState.subtab === 'pedidos' ? 'pedidos' : 'general');
    setProductsSubTab(
      safeTab === 'productos' && nextState.subtab === 'catalogo-visual'
        ? 'catalogo-visual'
        : 'mis-productos'
    );
    if (safeTab === 'productos') {
      setProductAction(nextState.productAction ?? null);
      setProductId(nextState.productId ?? null);
      setProductVariantSection(nextState.productVariantSection ?? null);
      setCatalogCategory(nextState.catalogCategory ?? null);
    } else {
      setProductAction(null);
      setProductId(null);
      setProductVariantSection(null);
      setCatalogCategory(null);
    }
    if (safeTab === 'configuracion') {
      const nextSub = nextState.subtab || 'cuenta';
      setSettingsSubTab(nextSub);
      setFlowNodeId(nextState.flowNodeId ?? null);
      if (nextSub === 'cuenta-api-keys') {
        setBusinessConfigTab('api_keys');
      } else if (nextSub === 'cuenta') {
        setBusinessConfigTab(nextState.businessConfigTab || 'cuenta');
      }
    } else {
      setFlowNodeId(null);
    }
    if (safeTab === 'promocionar') {
      setPromoteSubTab(nextState.subtab === 'disenos-impresos' ? 'disenos-impresos' : 'compartir');
    }
    if (safeTab === 'chatbot') {
      const nextSub =
        nextState.subtab === 'canal-whatsapp'
          ? 'canal-whatsapp'
          : 'inbox';
      const nextFilter = nextState.chatbotFilter || 'all';
      setChatbotSubTab(nextSub);
      setChatbotFilter(nextFilter);
      setConversationId(nextSub === 'inbox' ? nextState.conversationId ?? null : null);
      setConversationPanel(nextSub === 'inbox' ? nextState.conversationPanel ?? null : null);
      setChannelSection(nextSub === 'canal-whatsapp' ? nextState.channelSection ?? null : null);
      pendingChatbotFilterRef.current = nextFilter;
    } else {
      setConversationId(null);
      setConversationPanel(null);
      setChannelSection(null);
    }
    if (safeTab === 'inicio' && nextState.subtab === 'pedidos') {
      setOrdersView(nextState.ordersView === 'board' ? 'board' : 'table');
      setOrdersInitialTab(nextState.ordersTab || 'por-confirmar');
      setOrdersBoardTab(nextState.ordersBoardTab || 'por-confirmar');
      setOrderId(nextState.orderId ?? null);
      setOrderStage(nextState.orderStage ?? null);
      setOrderSection(nextState.orderSection ?? null);
    } else {
      setOrderId(null);
      setOrderStage(null);
      setOrderSection(null);
    }
    if (safeTab === 'reportes') {
      setReportsSection(nextState.reportsSection || 'principales');
    }
    if (safeTab === 'promociones') {
      setPromoFilter(nextState.promoFilter || 'todas');
      setPromoAction(nextState.promoAction ?? null);
      setPromoId(nextState.promoId ?? null);
    } else {
      setPromoAction(null);
      setPromoId(null);
    }
    if (safeTab === 'contactos') {
      setContactId(nextState.contactId ?? null);
      setContactSegmentId(nextState.contactSegmentId ?? null);
      setContactTab(nextState.contactTab ?? null);
    } else {
      setContactId(null);
      setContactSegmentId(null);
      setContactTab(null);
    }
    if (safeTab === 'mi-web') {
      setMiWebRail(nextState.miWebRail || 'diseno');
      setMiWebDrill(nextState.miWebDrill ?? null);
    } else {
      setMiWebDrill(null);
    }
    if (safeTab === 'integraciones') {
      setIntegrationsCategory(nextState.integrationsCategory || 'todas');
      setIntegrationId(nextState.integrationId ?? null);
      setIntegrationSection(nextState.integrationSection ?? null);
    } else {
      setIntegrationId(null);
      setIntegrationSection(null);
    }
    if (safeTab === 'planes') {
      setPlansCompare(Boolean(nextState.plansCompare));
    } else {
      setPlansCompare(false);
    }
    if (safeTab === 'tutoriales') {
      setTutorialId(nextState.tutorialId ?? null);
    } else {
      setTutorialId(null);
    }
    if (safeTab === 'blog') {
      setBlogSlug(nextState.blogSlug ?? null);
    } else {
      setBlogSlug(null);
    }
  };

  const navigateDashboardRoute = (
    targetState: DashboardRouteState,
    mode: 'push' | 'replace' = 'push',
    opts?: { force?: boolean; onCancel?: () => void }
  ) => {
    const resolved = resolveAccessibleDashboardState(
      targetState,
      teamModulesRef.current,
      settingsRef.current.currentUserAccessRole
    );
    const canonicalPath = pathFromState(resolved.state);
    const currentPath =
      typeof window !== 'undefined' ? normPath(window.location.pathname) : DEFAULT_DASHBOARD_PATH;
    const effectiveMode: 'push' | 'replace' =
      resolved.redirected || currentPath === normPath(canonicalPath) ? 'replace' : mode;

    const commit = () => {
      applyDashboardState(resolved.state);
      setScreen('dashboard');
      currentCanonicalUrlRef.current = canonicalPath;
      if (typeof window !== 'undefined') {
        if (effectiveMode === 'push') {
          window.history.pushState(null, '', canonicalPath);
        } else {
          window.history.replaceState(null, '', canonicalPath);
        }
        document.title = getDashboardPageTitle(resolved.state);
      }
    };

    if (opts?.force) {
      commit();
    } else {
      requestLeave(commit, opts?.onCancel);
    }
  };

  const handleChatbotFilterChange = (nextFilter: ChatbotInboxFilter) => {
    pendingChatbotFilterRef.current = nextFilter;
    setChatbotFilter(nextFilter);
    if (screenRef.current === 'dashboard' && activeTab === 'chatbot' && chatbotSubTab === 'inbox') {
      navigateDashboardRoute(
        {
          tab: 'chatbot',
          subtab: 'inbox',
          chatbotFilter: nextFilter,
          conversationId: null,
          conversationPanel: null,
        },
        'push'
      );
    }
  };

  useEffect(() => {
    if (screen !== 'dashboard') return;
    if (
      !isDashboardStateAllowed(
        getCurrentDashboardState(),
        teamModules,
        settings.currentUserAccessRole
      )
    ) {
      navigateDashboardRoute(getFallbackDashboardState(), 'replace', { force: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    screen,
    activeTab,
    inicioSubTab,
    productsSubTab,
    chatbotSubTab,
    settings.currentUserAccessRole,
    teamModules,
  ]);

  useEffect(() => {
    if (activeTab !== 'chatbot' && activeTab !== 'contactos') {
      setHideMobileBottomNav(false);
    }
  }, [activeTab]);
  const [balance, setBalance] = useState<number>(() => bootSnapshot?.balance ?? 0);
  const [transactions, setTransactions] = useState<BalanceTransaction[]>(() => bootSnapshot?.transactions ?? []);
  const [orders, setOrders] = useState<Order[]>(() => bootSnapshot?.orders ?? []);
  const [customers, setCustomers] = useState<StoreCustomer[]>([]);
  const [visits, setVisits] = useState<StoreVisit[]>(() => bootSnapshot?.visits ?? []);
  const [categories, setCategories] = useState<string[]>(() => bootSnapshot?.categories ?? []);
  const [subscription, setSubscription] = useState<any>(() => bootSnapshot?.subscription ?? null);
  const [catalogReady, setCatalogReady] = useState<boolean>(() => Boolean(bootSnapshot?.products));
  const [ordersReady, setOrdersReady] = useState<boolean>(() => Boolean(bootSnapshot?.orders));
  const [isBalanceModalOpen, setIsBalanceModalOpen] = useState(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
  const [globalFeedbackText, setGlobalFeedbackText] = useState('');
  const [globalFeedbackSent, setGlobalFeedbackSent] = useState(false);
  const [isUserAdmin, setIsUserAdmin] = useState<boolean>(
    () => bootSnapshot?.isUserAdmin ?? businessesBootCache?.isAdmin ?? false
  );
  const [supportWhatsapp, setSupportWhatsapp] = useState<string>('');
  const [autoOpenPlanModal, setAutoOpenPlanModal] = useState<boolean>(false);
  const [isPasswordRecoveryMode, setIsPasswordRecoveryMode] = useState<boolean>(false);
  // Aviso global (resultado de enlaces de correo: confirmado, vencido, contraseña actualizada...)
  // Pantalla de resultado de enlaces de correo (confirmado, correo actualizado, enlace no válido)
  const [authResult, setAuthResult] = useState<{ kind: AuthResultKind; message?: string } | null>(null);
  const [authNotice, setAuthNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [oauthPendingEmail, setOauthPendingEmail] = useState<string | null>(null);
  const [userBusinesses, setUserBusinesses] = useState<AccessibleBusinessSummary[]>(
    () => bootSnapshot?.userBusinesses ?? businessesBootCache?.businesses ?? []
  );
  const [storeCreationQuota, setStoreCreationQuota] = useState<StoreCreationQuota | null>(
    () => bootSnapshot?.storeCreationQuota ?? businessesBootCache?.storeCreationQuota ?? null
  );
  const [userAccountEmail, setUserAccountEmail] = useState<string>(
    () => bootSnapshot?.userAccountEmail ?? businessesBootCache?.email ?? ''
  );
  const [businessesLoadError, setBusinessesLoadError] = useState<string | null>(null);
  const [isRefreshingBusinesses, setIsRefreshingBusinesses] = useState<boolean>(false);
  const [isCreatingAdditionalBusiness, setIsCreatingAdditionalBusiness] = useState<boolean>(false);
  const pendingBusinessSelectorRef = useRef(false);
  const [inviteToken, setInviteToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const parsedPublic = parsePublicAppRoute(window.location.pathname, window.location.search);
    if (parsedPublic?.kind === 'invite' && parsedPublic.token) {
      return parsedPublic.token;
    }
    return getPendingInviteToken();
  });
  const [invitePreview, setInvitePreview] = useState<StoreInvitePreview | null>(null);
  const [inviteLoading, setInviteLoading] = useState<boolean>(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteAlreadyAccepted, setInviteAlreadyAccepted] = useState<boolean>(false);
  const [isAcceptingInvite, setIsAcceptingInvite] = useState<boolean>(false);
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
  const hasFullStoreRef = useRef(false);
  const customersLoadedRef = useRef(false);
  const isFetchingCustomersRef = useRef(false);
  const sectionLoadedAtRef = useRef<Partial<Record<StoreSectionKey, number>>>({});

  const resetStoreState = () => {
    lastStoreLoadedAtRef.current = 0;
    hasFullStoreRef.current = false;
    customersLoadedRef.current = false;
    isFetchingCustomersRef.current = false;
    sectionLoadedAtRef.current = {};
    clearBootSnapshot();
    setCatalogReady(false);
    setOrdersReady(false);
    setProducts([]);
    setCategories([]);
    setTransactions([]);
    setOrders([]);
    setCustomers([]);
    setVisits([]);
    setBalance(0);
    setSubscription(null);
    const emptySettings = { ...initialSettings };
    settingsRef.current = emptySettings;
    setSettings(emptySettings);
    setTeamModules({
      sellerActive: true,
      showMiWebModule: true,
    });
  };

  const loadCustomersOnDemand = async (slug: string, force = false) => {
    const clean = (slug || '').toLowerCase().trim();
    if (!clean || isFetchingCustomersRef.current) return;
    if (!force && customersLoadedRef.current) return;
    isFetchingCustomersRef.current = true;
    try {
      const { fetchContactsData } = await import('./services/contactService');
      const res = await fetchContactsData(clean);
      if (res.success && res.data) {
        customersLoadedRef.current = true;
        setCustomers((prev) =>
          sameJson(prev, res.data!.contacts) ? prev : res.data!.contacts
        );
      }
    } catch {
      // silent background/on-demand failure
    } finally {
      isFetchingCustomersRef.current = false;
    }
  };

  // Carga los datos del negocio. NO toca la URL ni la pantalla: eso lo decide quien llama.
  const loadDataForSlug = async (slug: string): Promise<boolean> => {
    const targetSlug = (slug || '').toLowerCase().trim();
    if (!targetSlug) return false;

    const data = await loadStoreData(targetSlug);
    if (!data) return false;

    const prevSettings = settingsRef.current;
    const isSwitchingStore =
      Boolean(prevSettings.username) && prevSettings.username.toLowerCase().trim() !== targetSlug;
    if (isSwitchingStore) {
      lastStoreLoadedAtRef.current = 0;
      hasFullStoreRef.current = false;
      customersLoadedRef.current = false;
      isFetchingCustomersRef.current = false;
      sectionLoadedAtRef.current = {};
      clearBootSnapshot();
      setCatalogReady(false);
      setOrdersReady(false);
      setProducts([]);
      setCategories([]);
      setTransactions([]);
      setOrders([]);
      setCustomers([]);
      setVisits([]);
    }

    const isLite = Boolean(data.isLite);
    hasFullStoreRef.current = !isLite;
    const loadedNow = Date.now();
    lastStoreLoadedAtRef.current = isLite ? 0 : loadedNow;

    hydrateStoreWorkspaceFromSettings(data.settings);
    // El bootstrap "lite" no trae envíos/pagos/promos/categorías: si ya hay valores del MISMO negocio
    // (snapshot o carga previa) se conservan hasta que lleguen las secciones frescas.
    const keepSectionFields = isLite && prevSettings.username === targetSlug;
    const nextSettings = keepSectionFields
      ? {
          ...data.settings,
          shippingZones: prevSettings.shippingZones ?? data.settings.shippingZones,
          paymentConfig: prevSettings.paymentConfig ?? data.settings.paymentConfig,
          promotions: prevSettings.promotions ?? data.settings.promotions,
          categoriesFull: prevSettings.categoriesFull ?? data.settings.categoriesFull,
          brandsFull: prevSettings.brandsFull ?? data.settings.brandsFull,
        }
      : data.settings;
    settingsRef.current = nextSettings;
    setSettings(nextSettings);
    setSubscription(data.subscription || null);
    setBalance(data.balance || 0);

    if (!isLite) {
      sectionLoadedAtRef.current = {
        core: loadedNow,
        catalog: loadedNow,
        orders: loadedNow,
        visits: loadedNow,
        balance: loadedNow,
        promotions: loadedNow,
        shipping: loadedNow,
        payment: loadedNow,
        workspace: loadedNow,
        settings: loadedNow,
      };
      setProducts(data.products || []);
      setCatalogReady(true);
      setCategories(data.categories || []);
      setTransactions(data.transactions || []);
      setOrders(data.orders || []);
      setOrdersReady(true);
      setVisits(data.visits || []);
      const nextCustomers = Array.isArray(data.customers) ? data.customers : [];
      customersLoadedRef.current = nextCustomers.length > 0;
      setCustomers(nextCustomers);
    } else {
      // Arranque ligero: solo se marca core como cargado; el resto se carga bajo demanda según la vista activa.
      sectionLoadedAtRef.current = { core: loadedNow };
    }

    void fetchTeamModulesApi(targetSlug).then((tmRes) => {
      if (tmRes.success && tmRes.teamModules) {
        teamModulesRef.current = tmRes.teamModules;
        setTeamModules(tmRes.teamModules);
        window.dispatchEvent(
          new CustomEvent('lidini:team-modules-changed', { detail: tmRes.teamModules })
        );
      }
    }).catch(() => {});
    void fetchAgentConfigApi(targetSlug, data.settings.id).then((agentRes) => {
      if (agentRes.success) {
        hydrateWorkspaceConfigFromServer(targetSlug, agentRes.bundle, agentRes.dbSummary);
      }
    }).catch(() => {});
    void syncStoreDomainsToWorkspace(targetSlug).catch(() => {});
    return true;
  };

  const handleUpdateTeamModules = async (patch: Partial<TeamModulesConfig>) => {
    if (!resolveStorePermissions(settingsRef.current).canEditStoreSettings) {
      notifyAction('Tu rol Usuario no puede modificar la configuración del equipo.', 'error');
      return;
    }
    const targetSlug = settings.username || getActiveSession()?.slug || '';
    const prevModules = teamModules;
    const nextModules = { ...teamModules, ...patch };
    setTeamModules(nextModules);
    const updatedModules: TeamModulesConfig = {
      ...teamModulesRef.current,
      ...patch,
    };
    teamModulesRef.current = updatedModules;
    window.dispatchEvent(new CustomEvent('lidini:team-modules-changed', { detail: updatedModules }));
    if (screenRef.current === 'dashboard' && !isTabAllowedByTeamModules(activeTab, updatedModules)) {
      navigateDashboardRoute(getFallbackDashboardState(), 'replace', { force: true });
    }
    if (!targetSlug) return;
    const backendPatch: Partial<TeamModulesConfig> = {};
    if (patch.sellerActive !== undefined) backendPatch.sellerActive = patch.sellerActive;
    if (patch.showMiWebModule !== undefined) backendPatch.showMiWebModule = patch.showMiWebModule;
    if (Object.keys(backendPatch).length === 0) return;

    const res = await updateTeamModulesApi(targetSlug, backendPatch);
    if (!res.success) {
      setTeamModules(prevModules);
      teamModulesRef.current = prevModules;
      window.dispatchEvent(new CustomEvent('lidini:team-modules-changed', { detail: prevModules }));
      notifyAction(res.error || 'No se pudo actualizar Tu equipo.', 'error');
      return;
    }
    if (res.teamModules) {
      teamModulesRef.current = res.teamModules;
      setTeamModules(res.teamModules);
      window.dispatchEvent(
        new CustomEvent('lidini:team-modules-changed', { detail: res.teamModules })
      );
    }
  };

  const resolveDashboardStateFromLocation = (): DashboardRouteState => {
    if (typeof window === 'undefined') return getFallbackDashboardState();
    const rawPath = normPath(window.location.pathname);
    const params = new URLSearchParams(window.location.search);

    const chatParam = params.get('chat');
    if (chatParam !== null) {
      const cleanChat = chatParam.trim();
      if (cleanChat) {
        setTargetChatPhone(cleanChat);
      }
      return {
        tab: 'chatbot',
        subtab: 'inbox',
        chatbotFilter: 'all',
        conversationId: cleanChat || null,
      };
    }

    if (params.get('tab') === 'inicio' && params.get('subtab') === 'pedidos') {
      const targetOrderId = (params.get('orderId') || '').trim() || null;
      return {
        tab: 'inicio',
        subtab: 'pedidos',
        ordersView: 'table',
        ordersTab: 'por-confirmar',
        orderId: targetOrderId,
      };
    }

    if (rawPath === '/') {
      return getFallbackDashboardState();
    }

    if (isDashboardPath(rawPath)) {
      let parsed = stateFromPath(rawPath);
      if (parsed?.tab === 'inicio' && parsed.subtab === 'pedidos' && !parsed.orderId) {
        const orderIdParam = (params.get('orderId') || '').trim();
        if (orderIdParam) {
          parsed = { ...parsed, orderId: orderIdParam };
        }
      }
      const { state } = resolveAccessibleDashboardState(
        parsed,
        teamModulesRef.current,
        settingsRef.current.currentUserAccessRole
      );
      return state;
    }

    return getFallbackDashboardState();
  };

  const loadInvitePreviewForToken = async (rawToken: string): Promise<StoreInvitePreview | null> => {
    const clean = String(rawToken || '').trim();
    if (!clean) {
      setInvitePreview(null);
      setInviteError('El enlace de invitación no contiene un token válido.');
      setInviteAlreadyAccepted(false);
      setInviteLoading(false);
      return null;
    }
    setInviteLoading(true);
    setInviteError(null);
    setInviteAlreadyAccepted(false);
    const res = await fetchStoreInvitationPreview(clean);
    setInviteLoading(false);
    if (!res.success || !res.invitation) {
      setInvitePreview(null);
      setInviteAlreadyAccepted(res.code === 'ALREADY_ACCEPTED');
      setInviteError(res.error || 'Esta invitación no es válida o ya venció.');
      if (res.code !== 'ALREADY_ACCEPTED') {
        clearPendingInviteToken();
      }
      return null;
    }
    setInvitePreview(res.invitation);
    setInviteError(null);
    setInviteAlreadyAccepted(false);
    return res.invitation;
  };

  useEffect(() => {
    if (screen !== 'login' && screen !== 'signup') return;
    const pending = getPendingInviteToken();
    if (!pending || invitePreview || inviteLoading || inviteError) return;
    setInviteToken(pending);
    void loadInvitePreviewForToken(pending);
  }, [screen]);

  const tryAcceptPendingInviteAndEnter = async (
    tokenOverride?: string | null,
    opts?: { isNewAccount?: boolean }
  ): Promise<'accepted' | 'mismatch' | 'failed' | 'none'> => {
    const token = String(tokenOverride ?? getPendingInviteToken() ?? '').trim();
    if (!token) return 'none';

    setIsAcceptingInvite(true);
    try {
      const res = await acceptStoreInvitationByToken(token);
      if (res.success && res.storeUsername) {
        clearExplicitOnboardingIntent();
        clearPendingInviteToken();
        setInviteToken(null);
        setInvitePreview(null);
        setInviteError(null);
        setInviteAlreadyAccepted(false);
        if (res.stores) setUserBusinesses(res.stores);
        if (res.storeCreationQuota !== undefined) {
          setStoreCreationQuota(res.storeCreationQuota || null);
        }
        setOauthPendingEmail(null);
        setIsCreatingAdditionalBusiness(false);
        setPreferredStoreSlug(res.storeUsername);
        setActiveSession({ slug: res.storeUsername });
        const ok = await loadDataForSlug(res.storeUsername);
        if (ok) {
          const teamLabel = res.storeName || res.storeUsername;
          setAuthNotice({
            type: 'success',
            text: opts?.isNewAccount
              ? `¡Cuenta creada! Ya eres parte del equipo de ${teamLabel}.`
              : `¡Bienvenido al equipo de ${teamLabel}!`,
          });
          navigateDashboardRoute(getFallbackDashboardState(), 'push', { force: true });
          return 'accepted';
        }
        setScreen('businesses');
        setCanonicalUrl('/negocios');
        document.title = 'Selecciona una cuenta · Lidini';
        return 'accepted';
      }

      if (res.code === 'EMAIL_MISMATCH') {
        setPendingInviteToken(token);
        setInviteToken(token);
        await loadInvitePreviewForToken(token);
        setScreen('invite');
        setCanonicalUrl('/invitacion', `?token=${encodeURIComponent(token)}`);
        document.title = 'Invitación al equipo · Lidini';
        return 'mismatch';
      }

      clearPendingInviteToken();
      setInviteToken(null);
      setInvitePreview(null);
      setAuthNotice({
        type: 'error',
        text: res.error || 'No se pudo aceptar la invitación.',
      });
      return 'failed';
    } finally {
      setIsAcceptingInvite(false);
    }
  };

  // Decide qué pantalla mostrar según la URL y la sesión verificada en el servidor.
  const resolveRoute = async (opts?: { fromPopstate?: boolean }) => {
    if (trackOrderIdRef.current) return;
    const rawPath = typeof window !== 'undefined' ? normPath(window.location.pathname) : '/';
    const publicParsed =
      typeof window !== 'undefined'
        ? parsePublicAppRoute(window.location.pathname, window.location.search)
        : null;
    const urlInviteToken =
      publicParsed?.kind === 'invite' && publicParsed.token ? publicParsed.token : '';
    const route = getRouteScreen();
    if (route === 'oauth-authorize') {
      const preservedSearch = typeof window !== 'undefined' ? window.location.search : '';
      setScreen('oauth-authorize');
      setCanonicalUrl('/oauth/authorize', preservedSearch);
      document.title = 'Continuar con Lidini';
      return;
    }
    if (route === 'mcp-oauth-authorize') {
      const preservedSearch = typeof window !== 'undefined' ? window.location.search : '';
      setScreen('mcp-oauth-authorize');
      setCanonicalUrl(MCP_OAUTH_AUTHORIZE_PATH, preservedSearch);
      document.title = 'Conectar con Lidini · MCP';
      return;
    }
    const verified = await getVerifiedSession({ includeStore: true });
    if (recoveryRef.current) return; // flujo "nueva contraseña": no redirigir
    const liveRoute = getRouteScreen();
    // Si durante la verificación el usuario navegó a /signup o completó el registro y pasó a /welcome, no pisar su estado
    if (liveRoute === 'welcome' && (welcomeStoreRef.current?.username || settingsRef.current.username)) {
      setScreen('welcome');
      setCanonicalUrl('/welcome');
      document.title = 'Bienvenido · Lidini';
      return;
    }
    if (route !== 'signup' && liveRoute === 'signup' && !verified) {
      setScreen('signup');
      setCanonicalUrl('/signup');
      document.title = 'Crear cuenta · Lidini';
      return;
    }

    const hydrated = bootIdentityRef.current;
    if (hydrated) {
      bootIdentityRef.current = null;
      if (!verified || verified.userId !== hydrated.userId || (verified.slug && verified.slug !== hydrated.slug)) {
        resetStoreState(); // otro usuario/negocio: no mostrar datos ajenos
      }
    }

    if (verified?.isDegradedFallback) {
      const cachedSameUser =
        businessesBootCache && businessesBootCache.userId === verified.userId
          ? businessesBootCache
          : null;
      if (cachedSameUser && (cachedSameUser.businesses.length > 0 || cachedSameUser.isAdmin)) {
        setIsUserAdmin(Boolean(cachedSameUser.isAdmin));
        setUserAccountEmail(verified.email || cachedSameUser.email || '');
        setUserBusinesses(cachedSameUser.businesses);
        setStoreCreationQuota(cachedSameUser.storeCreationQuota || null);
        setBusinessesLoadError(null);
      } else {
        setIsUserAdmin(Boolean(verified.isAdmin));
        setUserAccountEmail(verified.email || '');
        setUserBusinesses(verified.stores || []);
        setStoreCreationQuota(verified.storeCreationQuota || null);
        setBusinessesLoadError(
          verified.loadError ||
            'No pudimos verificar tus negocios con el servidor en este momento. Intenta recargar.'
        );
      }
    } else {
      setBusinessesLoadError(null);
      setIsUserAdmin(Boolean(verified?.isAdmin));
      setUserAccountEmail(verified?.email || '');
      setUserBusinesses(verified?.stores || []);
      setStoreCreationQuota(verified?.storeCreationQuota || null);
      if (verified?.userId) {
        businessesSwrCache.set('current', {
          userId: verified.userId,
          email: verified.email || '',
          isAdmin: Boolean(verified.isAdmin),
          businesses: verified.stores || [],
          storeCreationQuota: verified.storeCreationQuota || null,
        });
      } else {
        businessesSwrCache.clear();
      }
    }

    if (route === 'invite' || liveRoute === 'invite') {
      const tokenToUse = (urlInviteToken || getPendingInviteToken() || '').trim();
      if (tokenToUse) {
        setInviteToken(tokenToUse);
        setPendingInviteToken(tokenToUse);
      }
      setScreen('invite');
      if (tokenToUse) {
        setCanonicalUrl('/invitacion', `?token=${encodeURIComponent(tokenToUse)}`);
      } else {
        setCanonicalUrl('/invitacion');
      }
      document.title = 'Invitación al equipo · Lidini';
      await loadInvitePreviewForToken(tokenToUse);
      return;
    }

    if (verified) {
      const safeMcpNext =
        typeof window !== 'undefined' ? extractSafeMcpOAuthNext(window.location.search) : null;
      if (safeMcpNext && (route === 'login' || rawPath.toLowerCase().startsWith('/login'))) {
        setScreen('mcp-oauth-authorize');
        setCanonicalUrl(MCP_OAUTH_AUTHORIZE_PATH, safeMcpNext.search);
        document.title = 'Conectar con Lidini · MCP';
        return;
      }
      const pendingInvite = getPendingInviteToken();
      if (pendingInvite) {
        const inviteOutcome = await tryAcceptPendingInviteAndEnter(pendingInvite);
        if (inviteOutcome === 'accepted' || inviteOutcome === 'mismatch') {
          return;
        }
      }
      if ((isAdminPath(rawPath) || route === 'admin') && verified.isAdmin) {
        clearExplicitOnboardingIntent();
        pendingBusinessSelectorRef.current = false;
        setOauthPendingEmail(null);
        setIsCreatingAdditionalBusiness(false);
        const parsedAdmin = adminStateFromPath(rawPath).state;
        const canonicalAdmin = adminPathFromState(parsedAdmin);
        const commitAdmin = () => {
          setAdminActiveTab(parsedAdmin.tab);
          setAdminStoreId(parsedAdmin.storeId ?? null);
          setAdminStoreSection(parsedAdmin.storeSection ?? null);
          setScreen('admin');
          currentCanonicalUrlRef.current = canonicalAdmin;
          setCanonicalUrl(canonicalAdmin);
          document.title = getAdminPageTitle(parsedAdmin);
        };
        if (opts?.fromPopstate && screenRef.current === 'dashboard') {
          requestLeave(commitAdmin, () => {
            window.history.pushState(null, '', currentCanonicalUrlRef.current);
          });
        } else {
          commitAdmin();
        }
        return;
      }

      const hasBusinesses = Boolean(verified.slug || (verified.stores && verified.stores.length > 0));
      const hasOwnedBusiness = Boolean(
        (verified.stores &&
          verified.stores.some(
            (s) => s.accessType === 'owner' || s.accessRole === 'Propietario'
          )) ||
          (verified.storeCreationQuota && verified.storeCreationQuota.ownedStoreCount > 0)
      );
      const wantsCreateOrg =
        route === 'create-organization' ||
        liveRoute === 'create-organization' ||
        route === 'create-store' ||
        liveRoute === 'create-store';
      const hasExplicitOnboarding = hasExplicitOnboardingIntent();

      if (!hasBusinesses && !verified.isAdmin) {
        pendingBusinessSelectorRef.current = false;
        if (hasExplicitOnboarding || wantsCreateOrg) {
          setOauthPendingEmail(verified.email || null);
          setIsCreatingAdditionalBusiness(false);

          if (hasExplicitOnboarding && !verified.hasPhone) {
            setScreen('capture-phone');
            setCanonicalUrl('/capture-phone');
            document.title = 'Tu teléfono · Lidini';
            return;
          }
          if (
            hasExplicitOnboarding &&
            (route === 'welcome-form' ||
              liveRoute === 'welcome-form' ||
              (!verified.hasCompletedOnboarding && !wantsCreateOrg))
          ) {
            const step = getWelcomeFormStepFromLocation();
            setScreen('welcome-form');
            setCanonicalUrl(buildWelcomeFormPath(step));
            document.title = `Configuración (${step}/6) · Lidini`;
            return;
          }
          setScreen('create-organization');
          setCanonicalUrl('/crear-negocio');
          document.title = 'Sobre tu negocio · Lidini';
          return;
        }

        // Si el usuario inició sesión (contraseña o Google) o perdió su invitación sin haber iniciado
        // explícitamente un registro/creación de negocio, enviarlo al selector /negocios en lugar de atraparlo en onboarding.
        setOauthPendingEmail(null);
        setIsCreatingAdditionalBusiness(false);
        setScreen('businesses');
        setCanonicalUrl('/negocios');
        document.title = 'Selecciona una cuenta · Lidini';
        return;
      }

      if (wantsCreateOrg) {
        const canCreateByQuota = verified.storeCreationQuota
          ? verified.storeCreationQuota.canCreateStore
          : !hasOwnedBusiness;
        if (!canCreateByQuota) {
          clearExplicitOnboardingIntent();
          pendingBusinessSelectorRef.current = false;
          setOauthPendingEmail(null);
          setIsCreatingAdditionalBusiness(false);
          setScreen('businesses');
          setCanonicalUrl('/negocios');
          document.title = 'Selecciona una cuenta · Lidini';
          return;
        }
        pendingBusinessSelectorRef.current = false;
        setOauthPendingEmail(verified.email || null);
        setIsCreatingAdditionalBusiness(hasOwnedBusiness);
        setScreen('create-organization');
        setCanonicalUrl('/crear-negocio');
        document.title = 'Sobre tu negocio · Lidini';
        return;
      }

      if (
        route === 'businesses' ||
        route === 'signup' ||
        liveRoute === 'signup' ||
        pendingBusinessSelectorRef.current
      ) {
        clearExplicitOnboardingIntent();
        pendingBusinessSelectorRef.current = false;
        setOauthPendingEmail(null);
        setIsCreatingAdditionalBusiness(false);
        setScreen('businesses');
        setCanonicalUrl('/negocios');
        document.title = 'Selecciona una cuenta · Lidini';
        return;
      }

      if (verified.slug) {
        clearExplicitOnboardingIntent();
        setOauthPendingEmail(null);
        setIsCreatingAdditionalBusiness(false);
        const needsLoad =
          !opts?.fromPopstate ||
          !settingsRef.current.username ||
          settingsRef.current.username !== verified.slug;
        const ok = needsLoad ? await loadDataForSlug(verified.slug) : true;
        if (ok) {
          if (getRouteScreen() === 'welcome') {
            setScreen('welcome');
            setCanonicalUrl('/welcome');
            document.title = 'Bienvenido · Lidini';
          } else {
            const targetState = resolveDashboardStateFromLocation();
            const canonicalDash = pathFromState(targetState);
            const commitDashboard = () => {
              applyDashboardState(targetState);
              setScreen('dashboard');
              currentCanonicalUrlRef.current = canonicalDash;
              setCanonicalUrl(canonicalDash);
              document.title = getDashboardPageTitle(targetState);
            };
            if (opts?.fromPopstate && screenRef.current === 'dashboard') {
              requestLeave(commitDashboard, () => {
                window.history.pushState(null, '', currentCanonicalUrlRef.current);
              });
            } else {
              commitDashboard();
            }
          }
          return;
        }
      } else if (verified.isAdmin) {
        clearExplicitOnboardingIntent();
        setOauthPendingEmail(null);
        setIsCreatingAdditionalBusiness(false);
        const parsedAdmin = adminStateFromPath(rawPath).state;
        const canonicalAdmin = adminPathFromState(parsedAdmin);
        setAdminActiveTab(parsedAdmin.tab);
        setAdminStoreId(parsedAdmin.storeId ?? null);
        setAdminStoreSection(parsedAdmin.storeSection ?? null);
        setScreen('admin');
        currentCanonicalUrlRef.current = canonicalAdmin;
        setCanonicalUrl(canonicalAdmin);
        document.title = getAdminPageTitle(parsedAdmin);
        return;
      } else if (verified.email) {
        clearExplicitOnboardingIntent();
        pendingBusinessSelectorRef.current = false;
        resetStoreState();
        setOauthPendingEmail(null);
        setIsCreatingAdditionalBusiness(false);
        setScreen('businesses');
        setCanonicalUrl('/negocios');
        document.title = 'Selecciona una cuenta · Lidini';
        return;
      }
    }

    pendingBusinessSelectorRef.current = false;
    setOauthPendingEmail(null);
    setIsCreatingAdditionalBusiness(false);
    // Sin sesión (o sesión sin negocio asociado): solo rutas públicas
    if (getRouteScreen() === 'welcome' && (welcomeStoreRef.current?.username || settingsRef.current.username)) {
      setScreen('welcome');
      setCanonicalUrl('/welcome');
      document.title = 'Bienvenido · Lidini';
      return;
    }
    resetStoreState();
    if (liveRoute === 'signup') {
      setScreen('signup');
      setCanonicalUrl('/signup');
      document.title = 'Crear cuenta · Lidini';
    } else if (liveRoute === 'welcome' && (welcomeStoreRef.current?.username || settingsRef.current.username)) {
      setScreen('welcome');
      setCanonicalUrl('/welcome');
      document.title = 'Bienvenido · Lidini';
    } else if (isAdminPath(rawPath) || route === 'admin') {
      const parsedAdmin = adminStateFromPath(rawPath).state;
      const targetAdminPath = adminPathFromState(parsedAdmin);
      setScreen('login');
      const nextSearch = `?next=${encodeURIComponent(targetAdminPath)}`;
      setCanonicalUrl('/login', nextSearch);
      document.title = 'Iniciar sesión · Lidini';
    } else if (isDashboardPath(rawPath)) {
      const parsedDash = stateFromPath(rawPath);
      const targetDashPath = parsedDash ? pathFromState(parsedDash) : DEFAULT_DASHBOARD_PATH;
      const targetSearch = parsedDash && typeof window !== 'undefined' ? window.location.search : '';
      const fullTarget = `${targetDashPath}${targetSearch}`;
      setScreen('login');
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', buildLoginWithNextUrl(fullTarget));
        document.title = 'Iniciar sesión · Lidini';
      }
    } else {
      setScreen('login');
      document.title = 'Iniciar sesión · Lidini';
      if (route === 'login' && rawPath.toLowerCase().startsWith('/login')) {
        const preservedSearch = typeof window !== 'undefined' ? window.location.search : '';
        setCanonicalUrl('/login', preservedSearch);
      } else {
        setCanonicalUrl('/');
      }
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

    // Registro confirmado en este mismo navegador: si hay invitación pendiente se une directo; si no, crea la tienda pendiente
    if (outcome.flow === 'signup' && outcome.hasSession) {
      const pendingInvite = getPendingInviteToken();
      if (pendingInvite) {
        const inviteOutcome = await tryAcceptPendingInviteAndEnter(pendingInvite, { isNewAccount: true });
        if (inviteOutcome === 'accepted' || inviteOutcome === 'mismatch') {
          return true;
        }
      }
      const pending = await completePendingStoreRegistration();
      if (pending.success && pending.slug) {
        const ok = await loadDataForSlug(pending.slug);
        if (ok) {
          setIsUserAdmin(false);
          if (pending.created) {
            setAuthNotice({ type: 'success', text: '¡Correo confirmado! Tu tienda está lista.' });
            setScreen('welcome');
            setCanonicalUrl('/welcome');
            document.title = 'Bienvenido · Lidini';
          } else {
            const fallbackState = getFallbackDashboardState();
            setAuthNotice({ type: 'success', text: '¡Correo confirmado! Bienvenido de nuevo.' });
            applyDashboardState(fallbackState);
            setScreen('dashboard');
            currentCanonicalUrlRef.current = DEFAULT_DASHBOARD_PATH;
            setCanonicalUrl(DEFAULT_DASHBOARD_PATH);
            document.title = getDashboardPageTitle(fallbackState);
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

    // Callback OAuth (Google): continúa hacia resolveRoute para mostrar el selector de negocios o completar alta explícita
    if (outcome.flow === 'oauth' && outcome.hasSession) {
      if (!hasExplicitOnboardingIntent()) {
        pendingBusinessSelectorRef.current = true;
      }
      return false;
    }

    // Cambio de correo con sesión o magic link: se continúa con la ruta normal
    setAuthNotice({
      type: 'success',
      text: outcome.message
        || (outcome.flow === 'email_change' ? 'Tu correo fue actualizado.' : 'Sesión iniciada correctamente.'),
    });
    return false;
  };

  const resolveRouteRef = useRef(resolveRoute);
  resolveRouteRef.current = resolveRoute;

  useEffect(() => {
    purgeLegacyLocalStorageCache();

    let cancelled = false;
    handleAuthRedirect()
      .then((handled) => (handled ? undefined : resolveRouteRef.current()))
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
          setCanonicalUrl('/login');
        }
      }
    });

    const onPopState = () => {
      resolveRouteRef
        .current({ fromPopstate: true })
        .catch((e) => console.warn('Error resolviendo ruta popstate:', e));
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
    if (!resolveStorePermissions(settingsRef.current).canManageBilling) return;
    const slug = settingsRef.current.username;
    const lookupKey = settingsRef.current.id || slug;
    if (!lookupKey || isSyncingBalanceRef.current) return;
    // Evita pisar el estado optimista justo después de crear una recarga local
    if (Date.now() - lastLocalTxAtRef.current < 2500) return;
    isSyncingBalanceRef.current = true;
    try {
      const fresh = await refreshBalanceData(lookupKey);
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

  // Precarga de vistas y datos pesados en segundo plano una vez que el panel ya es visible.
  useEffect(() => {
    if (screen !== 'dashboard' || !settings.username || !storeId) return;
    preloadDashboardViews(settings.username, storeId);
  }, [screen, settings.username, storeId]);

  // Sincronización en vivo de productos (con variantes), categorías, pedidos y plan.
  // No toca `settings` para no pisar formularios que el usuario esté editando.
  const pendingWritesRef = useRef(0);
  const lastWriteAtRef = useRef(0);
  const isSyncingCatalogRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const pendingWriteScopesRef = useRef<Set<StoreInvalidateScope>>(new Set());
  const sseFlushTimerRef = useRef<number | null>(null);
  const sseRetryTimerRef = useRef<number | null>(null);
  const pendingSseScopesRef = useRef<Set<StoreInvalidateScope>>(new Set());
  const pendingCatalogEntityIdsRef = useRef<Set<string>>(new Set());
  const catalogNeedsFullReloadRef = useRef<boolean>(false);
  const sseConnectedRef = useRef<boolean>(false);
  sseConnectedRef.current = sseConnected;

  // Envuelve cualquier escritura a la BD: mientras haya una en curso no se sobrescribe el estado local.
  const trackWrite = async <T,>(
    job: () => Promise<T> | T,
    scopes: StoreInvalidateScope[] = ['all'],
    opts?: { skipPostWriteRefetch?: boolean; entityId?: string }
  ): Promise<T> => {
    pendingWritesRef.current += 1;
    if (!opts?.skipPostWriteRefetch) {
      scopes.forEach((s) => pendingWriteScopesRef.current.add(s));
      if (scopes.includes('catalog') || scopes.includes('all')) {
        if (
          opts?.entityId &&
          !scopes.includes('all') &&
          !scopes.includes('promotions') &&
          !catalogNeedsFullReloadRef.current &&
          pendingCatalogEntityIdsRef.current.size < 4
        ) {
          pendingCatalogEntityIdsRef.current.add(opts.entityId);
        } else {
          catalogNeedsFullReloadRef.current = true;
          pendingCatalogEntityIdsRef.current.clear();
        }
      }
    }
    try {
      return await job();
    } finally {
      pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
      lastWriteAtRef.current = Date.now();
      if (!opts?.skipPostWriteRefetch) {
        // al terminar la escritura, se refleja lo que realmente quedó guardado (después de la ventana anti-pisado de 1.5s)
        if (syncTimerRef.current) {
          window.clearTimeout(syncTimerRef.current);
        }
        syncTimerRef.current = window.setTimeout(() => {
          syncTimerRef.current = null;
          const collected = Array.from(pendingWriteScopesRef.current);
          pendingWriteScopesRef.current.clear();
          if (collected.length === 0 || collected.includes('all')) {
            void syncCatalog();
          } else {
            void syncStoreSections(collected);
          }
        }, 1600);
      }
    }
  };

  // Si el usuario está editando formularios en Configuración, no se reemplazan sus campos con datos remotos.
  // La marca se limpia al guardar o al salir de la pestaña (al volver, el formulario carga lo más reciente).
  const settingsDirtyRef = useRef(false);
  const activeTabRef = useRef<MainTab>('inicio');
  activeTabRef.current = activeTab;
  const inicioSubTabRef = useRef<InicioSubTab>(inicioSubTab);
  inicioSubTabRef.current = inicioSubTab;

  // Contador de ediciones en Configuración: permite saber si el usuario siguió editando mientras
  // un guardado estaba en vuelo (en ese caso no se limpia la marca de "formulario sucio").
  const settingsEditRevisionRef = useRef(0);

  useEffect(() => {
    const markDirty = (e: Event) => {
      if (activeTabRef.current !== 'configuracion') return;
      const t = e.target as HTMLElement | null;
      if (!t || !['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
      if (isDraftOnlyField(t)) return;
      settingsDirtyRef.current = true;
      settingsEditRevisionRef.current += 1;
    };
    // Ediciones que no son eventos de input (clics en chips, interruptores, menús, etc.)
    const markEdited = () => {
      if (activeTabRef.current !== 'configuracion') return;
      settingsDirtyRef.current = true;
      settingsEditRevisionRef.current += 1;
    };
    document.addEventListener('input', markDirty, true);
    document.addEventListener('change', markDirty, true);
    window.addEventListener('lidini:settings-edited', markEdited);
    return () => {
      document.removeEventListener('input', markDirty, true);
      document.removeEventListener('change', markDirty, true);
      window.removeEventListener('lidini:settings-edited', markEdited);
    };
  }, []);

  useEffect(() => {
    if (activeTab !== 'configuracion') settingsDirtyRef.current = false;
  }, [activeTab]);

  const sameJson = (a: unknown, b: unknown, depth = 0): boolean => {
    if (Object.is(a, b)) return true;
    if (a == null || b == null) return a === b;
    if (typeof a !== typeof b) return false;
    if (typeof a !== 'object') return false;
    if (depth > 10) return false;
    if (Array.isArray(a)) {
      if (!Array.isArray(b) || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i += 1) {
        if (!sameJson(a[i], b[i], depth + 1)) return false;
      }
      return true;
    }
    if (Array.isArray(b)) return false;
    if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
    const objA = a as Record<string, unknown>;
    const objB = b as Record<string, unknown>;
    const keysA = Object.keys(objA);
    const keysB = Object.keys(objB);
    let countA = 0;
    for (let i = 0; i < keysA.length; i += 1) {
      const k = keysA[i];
      const va = objA[k];
      if (va === undefined) continue;
      countA += 1;
      if (!sameJson(va, objB[k], depth + 1)) return false;
    }
    let countB = 0;
    for (let i = 0; i < keysB.length; i += 1) {
      if (objB[keysB[i]] !== undefined) countB += 1;
    }
    return countA === countB;
  };

  const applySuspensionAndMpPatch = (
    prev: StoreSettings,
    patch: {
      isDisabled?: boolean;
      disabledReason?: string;
      suspensionReason?: string | null;
      paymentConfig?: StoreSettings['paymentConfig'];
    }
  ): StoreSettings => {
    const freshMpConnected = Boolean(patch.paymentConfig?.mercadoPagoConnected);
    const prevMpConnected = Boolean(prev.paymentConfig?.mercadoPagoConnected);
    const freshMpLabel = String(patch.paymentConfig?.mercadoPagoAccountLabel || '');
    const prevMpLabel = String(prev.paymentConfig?.mercadoPagoAccountLabel || '');
    const freshMpAt = patch.paymentConfig?.mercadoPagoConnectedAt || null;
    const prevMpAt = prev.paymentConfig?.mercadoPagoConnectedAt || null;
    const mpChanged =
      Boolean(patch.paymentConfig) &&
      (prevMpConnected !== freshMpConnected ||
        prevMpLabel !== freshMpLabel ||
        prevMpAt !== freshMpAt ||
        (!freshMpConnected && Boolean(prev.paymentConfig?.onlinePaymentEnabled)));

    const nextDisabled =
      patch.isDisabled !== undefined ? patch.isDisabled : prev.isDisabled;
    const nextDisabledReason =
      patch.disabledReason !== undefined ? patch.disabledReason : prev.disabledReason;
    const nextSuspensionReason =
      patch.suspensionReason !== undefined ? patch.suspensionReason : prev.suspensionReason ?? null;

    const suspensionChanged =
      prev.isDisabled !== nextDisabled ||
      (prev.disabledReason || '') !== (nextDisabledReason || '') ||
      (prev.suspensionReason || null) !== (nextSuspensionReason || null);

    if (!suspensionChanged && !mpChanged) {
      return prev;
    }

    return {
      ...prev,
      isDisabled: nextDisabled,
      disabledReason: nextDisabledReason,
      suspensionReason: nextSuspensionReason,
      ...(mpChanged && prev.paymentConfig
        ? {
            paymentConfig: {
              ...prev.paymentConfig,
              mercadoPagoConnected: freshMpConnected,
              mercadoPagoAccountLabel: freshMpLabel,
              mercadoPagoConnectedAt: freshMpAt,
              onlinePaymentEnabled: freshMpConnected
                ? prev.paymentConfig.onlinePaymentEnabled
                : false,
            },
          }
        : {}),
    };
  };

  const applyStoreUsernameChange = (
    oldSlug?: string | null,
    newSlug?: string | null,
    storeIdHint?: string | null
  ) => {
    const cleanOld = (oldSlug || '').toLowerCase().trim();
    const cleanNew = (newSlug || '').toLowerCase().trim();
    if (!cleanNew || cleanOld === cleanNew) return;

    migrateWorkspaceConfigSlug(cleanOld, cleanNew);
    setPreferredStoreSlug(cleanNew);
    if (cleanOld) invalidateResolvedStoreCache(cleanOld);
    invalidateResolvedStoreCache(cleanNew);
    if (storeIdHint) invalidateResolvedStoreCache(storeIdHint);

    const activeSess = getActiveSession();
    if (activeSess) {
      const nextStores = Array.isArray(activeSess.stores)
        ? activeSess.stores.map((s) =>
            (storeIdHint && s.id === storeIdHint) ||
            (cleanOld && s.username.toLowerCase() === cleanOld)
              ? { ...s, username: cleanNew }
              : s
          )
        : activeSess.stores;
      setActiveSession({
        ...activeSess,
        slug:
          !activeSess.slug || activeSess.slug.toLowerCase() === cleanOld
            ? cleanNew
            : activeSess.slug,
        ...(nextStores ? { stores: nextStores } : {}),
      });
    }

    setUserBusinesses((prev) => {
      const updated = prev.map((b) =>
        (storeIdHint && b.id === storeIdHint) ||
        (cleanOld && b.username.toLowerCase() === cleanOld)
          ? { ...b, username: cleanNew }
          : b
      );
      const cached = businessesSwrCache.get('current');
      if (cached) {
        businessesSwrCache.set('current', {
          ...cached,
          businesses: updated,
        });
      }
      return updated;
    });

    void syncStoreDomainsToWorkspace(cleanNew).catch(() => {});
  };

  const applyPartialSectionsPayload = (partial: PartialStoreSectionsPayload) => {
    const prevUsername = settingsRef.current.username;
    const prevStoreId = settingsRef.current.id;
    const incomingUsername = partial.settings?.username || partial.username;
    if (
      incomingUsername &&
      prevUsername &&
      incomingUsername.toLowerCase().trim() !== prevUsername.toLowerCase().trim()
    ) {
      applyStoreUsernameChange(prevUsername, incomingUsername, partial.storeId || prevStoreId);
    }
    const slug = incomingUsername || prevUsername;
    const skipWorkspaceHydration =
      (activeTabRef.current === 'configuracion' && settingsDirtyRef.current) ||
      hasPendingWorkspaceWrites(slug);

    if (partial.settings) {
      if (!skipWorkspaceHydration) {
        const mergedForHydration: StoreSettings = {
          ...partial.settings,
          ...(partial.shippingZones ? { shippingZones: partial.shippingZones } : {}),
          ...(partial.paymentConfig ? { paymentConfig: partial.paymentConfig } : {}),
          ...(partial.workspacePatch || {}),
        };
        hydrateStoreWorkspaceFromSettings(mergedForHydration);
        setSettings((prev) => {
          const strip = (s: StoreSettings) => ({ ...s, balance: 0, transactions: [] });
          const next = { ...mergedForHydration };
          return sameJson(strip(prev), strip(next)) ? prev : { ...next, balance: prev.balance };
        });
      } else {
        setSettings((prev) =>
          applySuspensionAndMpPatch(prev, {
            isDisabled: partial.settings!.isDisabled,
            disabledReason: partial.settings!.disabledReason,
            suspensionReason: partial.settings!.suspensionReason,
            paymentConfig: partial.paymentConfig || partial.settings!.paymentConfig,
          })
        );
      }
    } else {
      if (!skipWorkspaceHydration && (partial.shippingZones || partial.paymentConfig || partial.workspacePatch || partial.promotions || partial.categoriesFull || partial.brandsFull)) {
        if (partial.workspacePatch) {
          hydrateStoreWorkspaceFromSettings({
            ...settingsRef.current,
            ...(partial.shippingZones ? { shippingZones: partial.shippingZones } : {}),
            ...(partial.paymentConfig ? { paymentConfig: partial.paymentConfig } : {}),
            ...partial.workspacePatch,
          });
        }
        setSettings((prev) => {
          const next: StoreSettings = { ...prev };
          if (partial.suspensionPatch) {
            next.isDisabled = partial.suspensionPatch.isDisabled;
            next.disabledReason = partial.suspensionPatch.disabledReason;
            next.suspensionReason = partial.suspensionPatch.suspensionReason;
          }
          if (partial.shippingZones) next.shippingZones = partial.shippingZones;
          if (partial.paymentConfig) next.paymentConfig = partial.paymentConfig;
          if (partial.workspacePatch) Object.assign(next, partial.workspacePatch);
          if (partial.promotions) next.promotions = partial.promotions;
          if (partial.categoriesFull) next.categoriesFull = partial.categoriesFull;
          if (partial.brandsFull) next.brandsFull = partial.brandsFull;
          return sameJson(prev, next) ? prev : next;
        });
      } else if (partial.suspensionPatch || partial.paymentConfig) {
        setSettings((prev) =>
          applySuspensionAndMpPatch(prev, {
            isDisabled: partial.suspensionPatch?.isDisabled,
            disabledReason: partial.suspensionPatch?.disabledReason,
            suspensionReason: partial.suspensionPatch?.suspensionReason,
            paymentConfig: partial.paymentConfig,
          })
        );
      }
    }

    if (partial.products !== undefined) {
      setCatalogReady(true);
      setProducts((prev) => (sameJson(prev, partial.products) ? prev : partial.products!));
    }
    if (partial.categories !== undefined) {
      setCategories((prev) => (sameJson(prev, partial.categories) ? prev : partial.categories!));
    }
    if (partial.orders !== undefined) {
      setOrdersReady(true);
      setOrders((prev) => (sameJson(prev, partial.orders) ? prev : partial.orders!));
    }
    if (partial.visits !== undefined) {
      setVisits((prev) => (sameJson(prev, partial.visits) ? prev : partial.visits!));
    }
    if (partial.subscription !== undefined) {
      setSubscription((prev: any) =>
        sameJson(prev, partial.subscription || null) ? prev : partial.subscription || null
      );
    }
    if (typeof partial.balance === 'number') {
      setBalance((prev) => (prev === partial.balance ? prev : partial.balance!));
    }
    if (partial.transactions !== undefined) {
      setTransactions((prev) => (sameJson(prev, partial.transactions) ? prev : partial.transactions!));
    }
  };

  const loadFullPaginatedCatalog = async (slug: string) => {
    const first = await fetchPaginatedProducts(slug, { limit: 250 });
    if (!first) return null;
    const allProducts = [...first.products];
    let cursor = first.nextCursor;
    let hasMore = first.hasMore;
    let guard = 0;
    while (hasMore && cursor && guard < 20) {
      guard += 1;
      const nextPage = await fetchPaginatedProducts(slug, { limit: 250, cursor });
      if (!nextPage) break;
      allProducts.push(...nextPage.products);
      cursor = nextPage.nextCursor;
      hasMore = nextPage.hasMore;
    }
    return {
      products: allProducts,
      categories: first.categories,
      categoriesFull: first.categoriesFull,
      brandsFull: first.brandsFull,
    };
  };

  const getSectionsForActiveView = (): StoreSectionKey[] => {
    const perms = resolveStorePermissions(settingsRef.current);
    const curTab = activeTabRef.current;
    const curSub = inicioSubTabRef.current;
    if (
      perms.isRestrictedUser &&
      (curTab === 'reportes' ||
        curTab === 'configuracion' ||
        curTab === 'promociones' ||
        curTab === 'promocionar' ||
        curTab === 'planes' ||
        curTab === 'mi-web' ||
        curTab === 'integraciones')
    ) {
      return ['core'];
    }
    switch (curTab) {
      case 'inicio':
        return curSub === 'pedidos'
          ? ['orders', 'catalog', 'shipping', 'payment', 'promotions']
          : ['core', 'orders', 'visits', 'catalog'];
      case 'productos':
        return ['catalog', 'core'];
      case 'reportes':
        return ['orders', 'visits', 'catalog'];
      case 'configuracion':
        return ['settings', 'shipping', 'payment', 'workspace', 'core'];
      case 'promociones':
        return ['promotions', 'catalog'];
      case 'promocionar':
        return ['core'];
      case 'planes':
        return perms.canManageBilling
          ? ['core', 'balance', 'catalog']
          : ['core', 'catalog'];
      case 'caja':
        return ['catalog', 'orders', 'shipping', 'payment', 'promotions'];
      case 'chatbot':
        return ['orders', 'catalog', 'promotions', 'shipping', 'payment'];
      case 'mi-web':
        return ['core', 'settings', 'catalog', 'promotions', 'shipping', 'payment'];
      case 'integraciones':
        return ['workspace', 'payment'];
      case 'contactos':
        return ['orders'];
      default:
        return ['core'];
    }
  };

  const scheduleDeferredSseSync = (scopes: StoreInvalidateScope[], targetedCatalogIds: string[], needsFullCatalog: boolean) => {
    if (needsFullCatalog) {
      catalogNeedsFullReloadRef.current = true;
      pendingCatalogEntityIdsRef.current.clear();
    } else if (!catalogNeedsFullReloadRef.current) {
      for (const id of targetedCatalogIds) pendingCatalogEntityIdsRef.current.add(id);
    }
    for (const s of scopes) pendingSseScopesRef.current.add(s);
    if (sseRetryTimerRef.current) return;
    const waitMs =
      pendingWritesRef.current > 0
        ? 600
        : Math.max(250, 1550 - (Date.now() - lastWriteAtRef.current));
    sseRetryTimerRef.current = window.setTimeout(() => {
      sseRetryTimerRef.current = null;
      const batch = Array.from(pendingSseScopesRef.current);
      pendingSseScopesRef.current.clear();
      if (batch.length > 0) {
        void syncStoreSections(batch);
      }
    }, waitMs);
  };

  const loadTargetedCatalogProducts = async (slug: string, productIds: string[]) => {
    const pages = await Promise.all(
      productIds.map((id) => fetchPaginatedProducts(slug, { productId: id, limit: 1 }))
    );
    const byId = new Map<string, Product | null>();
    productIds.forEach((id, idx) => {
      const page = pages[idx];
      if (!page) return;
      byId.set(id, page.products[0] ?? null);
    });
    return byId;
  };

  const syncStoreSections = async (scopes: StoreInvalidateScope[]) => {
    const slug = settingsRef.current.username;
    const storeLookupKey = settingsRef.current.id || slug;
    if (!storeLookupKey || scopes.length === 0) return;

    const targetedIds = !catalogNeedsFullReloadRef.current
      ? Array.from(pendingCatalogEntityIdsRef.current)
      : [];
    const needsFullCatalog = catalogNeedsFullReloadRef.current;
    pendingCatalogEntityIdsRef.current.clear();
    catalogNeedsFullReloadRef.current = false;

    if (pendingWritesRef.current > 0 || Date.now() - lastWriteAtRef.current < 1500) {
      scheduleDeferredSseSync(scopes, targetedIds, needsFullCatalog);
      return;
    }

    if (scopes.includes('all')) {
      await syncCatalog();
      return;
    }

    const scopeSet = new Set(scopes);
    if (scopeSet.has('contacts')) {
      setContactsSyncTick((t) => t + 1);
      if (customersLoadedRef.current) {
        void loadCustomersOnDemand(storeLookupKey, true);
      }
    }

    const sectionKeys = new Set<StoreSectionKey>();
    if (scopeSet.has('core')) sectionKeys.add('core');
    if (scopeSet.has('catalog')) sectionKeys.add('catalog');
    if (scopeSet.has('orders')) sectionKeys.add('orders');
    if (scopeSet.has('visits')) sectionKeys.add('visits');
    if (scopeSet.has('balance')) sectionKeys.add('balance');
    if (scopeSet.has('promotions')) sectionKeys.add('promotions');
    if (scopeSet.has('workspace')) sectionKeys.add('workspace');
    if (scopeSet.has('shipping')) sectionKeys.add('shipping');
    if (scopeSet.has('payment')) sectionKeys.add('payment');
    if (scopeSet.has('settings')) {
      sectionKeys.add('settings');
      sectionKeys.add('shipping');
      sectionKeys.add('payment');
    }

    if (sectionKeys.size === 0) return;

    const wantsCatalog = sectionKeys.has('catalog');
    const useTargetedCatalog =
      wantsCatalog &&
      !needsFullCatalog &&
      !scopeSet.has('promotions') &&
      targetedIds.length > 0 &&
      targetedIds.length <= 4;
    const wantsOrders = sectionKeys.has('orders');
    const metadataSections = Array.from(sectionKeys).filter(
      (k) => k !== 'catalog' && k !== 'orders'
    );

    const startedAt = Date.now();
    const [catalogPage, targetedProductsMap, ordersPage, partial] = await Promise.all([
      wantsCatalog && !useTargetedCatalog ? loadFullPaginatedCatalog(storeLookupKey) : Promise.resolve(null),
      useTargetedCatalog ? loadTargetedCatalogProducts(storeLookupKey, targetedIds) : Promise.resolve(null),
      wantsOrders ? fetchPaginatedOrders(storeLookupKey, { limit: 30 }) : Promise.resolve(null),
      metadataSections.length > 0
        ? fetchStoreSections(storeLookupKey, metadataSections)
        : Promise.resolve(null),
    ]);

    if (
      pendingWritesRef.current > 0 ||
      lastWriteAtRef.current >= startedAt ||
      Date.now() - lastWriteAtRef.current < 1500
    ) {
      scheduleDeferredSseSync(scopes, targetedIds, needsFullCatalog);
      return;
    }

    const completedAt = Date.now();
    if (partial) {
      hasFullStoreRef.current = true;
      lastStoreLoadedAtRef.current = completedAt;
      metadataSections.forEach((sec) => {
        sectionLoadedAtRef.current[sec] = completedAt;
      });
      applyPartialSectionsPayload(partial);
    }

    if (catalogPage) {
      sectionLoadedAtRef.current.catalog = completedAt;
      setCatalogReady(true);
      setProducts((prev) => (sameJson(prev, catalogPage.products) ? prev : catalogPage.products));
      if (catalogPage.categories !== undefined) {
        setCategories((prev) =>
          sameJson(prev, catalogPage.categories) ? prev : catalogPage.categories!
        );
      }
      if (catalogPage.categoriesFull !== undefined) {
        setSettings((prev) =>
          sameJson(prev.categoriesFull, catalogPage.categoriesFull)
            ? prev
            : { ...prev, categoriesFull: catalogPage.categoriesFull }
        );
      }
      if (catalogPage.brandsFull !== undefined) {
        setSettings((prev) =>
          sameJson(prev.brandsFull, catalogPage.brandsFull)
            ? prev
            : { ...prev, brandsFull: catalogPage.brandsFull }
        );
      }
    } else if (targetedProductsMap && targetedProductsMap.size > 0) {
      sectionLoadedAtRef.current.catalog = completedAt;
      setCatalogReady(true);
      setProducts((prev) => {
        const next = [...prev];
        let changed = false;
        for (const [prodId, fetchedProd] of targetedProductsMap.entries()) {
          const idx = next.findIndex((p) => p.id === prodId);
          if (fetchedProd === null) {
            if (idx >= 0) {
              next.splice(idx, 1);
              changed = true;
            }
          } else if (idx >= 0) {
            if (!sameJson(next[idx], fetchedProd)) {
              next[idx] = fetchedProd;
              changed = true;
            }
          } else {
            next.push(fetchedProd);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
      const addedCategories = Array.from(targetedProductsMap.values())
        .map((p) => p?.category)
        .filter((c): c is string => Boolean(c && c.trim()));
      if (addedCategories.length > 0) {
        setCategories((prev) => {
          const missing = addedCategories.filter((c) => !prev.includes(c));
          return missing.length > 0 ? [...prev, ...Array.from(new Set(missing))] : prev;
        });
      }
    }

    if (ordersPage) {
      sectionLoadedAtRef.current.orders = completedAt;
      setOrdersReady(true);
      setOrders((prev) => (sameJson(prev, ordersPage.orders) ? prev : ordersPage.orders));
    }
  };

  const enqueueSseStoreSync = (scopes: StoreInvalidateScope[], entityId?: string | null) => {
    if (scopes.includes('catalog') || scopes.includes('all')) {
      if (
        entityId &&
        !scopes.includes('promotions') &&
        !scopes.includes('all') &&
        !catalogNeedsFullReloadRef.current &&
        pendingCatalogEntityIdsRef.current.size < 4
      ) {
        pendingCatalogEntityIdsRef.current.add(entityId);
      } else {
        catalogNeedsFullReloadRef.current = true;
        pendingCatalogEntityIdsRef.current.clear();
      }
    }
    scopes.forEach((s) => pendingSseScopesRef.current.add(s));
    if (sseFlushTimerRef.current) {
      window.clearTimeout(sseFlushTimerRef.current);
    }
    sseFlushTimerRef.current = window.setTimeout(() => {
      sseFlushTimerRef.current = null;
      const batch = Array.from(pendingSseScopesRef.current);
      pendingSseScopesRef.current.clear();
      if (batch.length > 0) {
        void syncStoreSections(batch);
      }
    }, 240);
  };

  const syncCatalog = async () => {
    const slug = settingsRef.current.username;
    const storeLookupKey = settingsRef.current.id || slug;
    if (!storeLookupKey || isSyncingCatalogRef.current) return;
    if (pendingWritesRef.current > 0) return;
    if (Date.now() - lastWriteAtRef.current < 1500) return;
    isSyncingCatalogRef.current = true;
    const startedAt = Date.now();
    try {
      const fresh = await loadStoreData(storeLookupKey, { forceFull: true });
      // Si durante la consulta empezó o terminó otra escritura, se descarta este resultado para no revertir cambios recién guardados
      if (
        !fresh ||
        pendingWritesRef.current > 0 ||
        lastWriteAtRef.current >= startedAt ||
        Date.now() - lastWriteAtRef.current < 1500
      ) {
        return;
      }
      hasFullStoreRef.current = true;
      lastStoreLoadedAtRef.current = Date.now();
      const freshUsername = fresh.settings.username;
      if (
        freshUsername &&
        slug &&
        freshUsername.toLowerCase().trim() !== slug.toLowerCase().trim()
      ) {
        applyStoreUsernameChange(slug, freshUsername, fresh.settings.id || settingsRef.current.id);
      }
      // Configuración (datos del negocio, horarios, medios de pago, campos del pedido, cupones, apariencia)
      const skipWorkspaceHydration =
        (activeTabRef.current === 'configuracion' && settingsDirtyRef.current) ||
        hasPendingWorkspaceWrites(freshUsername || slug);
      if (!skipWorkspaceHydration) {
        hydrateStoreWorkspaceFromSettings(fresh.settings);
        setSettings((prev) => {
          const strip = (s: StoreSettings) => ({ ...s, balance: 0, transactions: [] });
          return sameJson(strip(prev), strip(fresh.settings)) ? prev : { ...fresh.settings, balance: prev.balance };
        });
      } else {
        setSettings((prev) =>
          applySuspensionAndMpPatch(prev, {
            isDisabled: fresh.settings.isDisabled,
            disabledReason: fresh.settings.disabledReason,
            suspensionReason: fresh.settings.suspensionReason,
            paymentConfig: fresh.settings.paymentConfig,
          })
        );
      }
      setCatalogReady(true);
      setProducts((prev) => (sameJson(prev, fresh.products || []) ? prev : fresh.products || []));
      setCategories((prev) => (sameJson(prev, fresh.categories || []) ? prev : fresh.categories || []));
      setOrdersReady(true);
      setOrders((prev) => (sameJson(prev, fresh.orders || []) ? prev : fresh.orders || []));
      if (Array.isArray(fresh.customers) && fresh.customers.length > 0) {
        customersLoadedRef.current = true;
        setCustomers((prev) => (sameJson(prev, fresh.customers!) ? prev : fresh.customers!));
      }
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

  const syncActiveViewSections = () => {
    const activeSections = getSectionsForActiveView() as StoreInvalidateScope[];
    if (activeSections.includes('catalog')) {
      catalogNeedsFullReloadRef.current = true;
      pendingCatalogEntityIdsRef.current.clear();
    }
    void syncStoreSections(activeSections);
    if (activeTabRef.current === 'contactos' || activeTabRef.current === 'chatbot') {
      setContactsSyncTick((t) => t + 1);
    }
  };

  // Respaldo de sincronización: SSE multiplexado cubre cambios inmediatos por sección;
  // si SSE cae hace fallback cada 25s por secciones activas y, con SSE conectado, safety poll ligero cada 120s.
  useLiveSync({
    enabled: liveEnabled,
    channelName: `store-fallback-${storeId}`,
    tables: [],
    onSync: syncActiveViewSections,
    syncOnMount: false,
    paused: sseConnected,
    pollMs: 25000,
    safetyPollMs: 120000,
  });

  useEffect(() => {
    if (!liveEnabled || !storeId) return;
    void syncExistingPushSubscription(storeId);
  }, [liveEnabled, storeId]);

  useEffect(() => {
    if (!liveEnabled || !storeId || !settings.username) return;
    const onSseReconnected = (ev: Event) => {
      const detail = (ev as CustomEvent<{ storeId?: string; storeSlug?: string }>)?.detail;
      if (detail?.storeId && detail.storeId !== storeId) return;
      if (detail?.storeSlug && detail.storeSlug !== settingsRef.current.username) return;
      syncActiveViewSections();
    };
    window.addEventListener('lidini:sse-reconnected', onSseReconnected);
    const unsubscribe = subscribeChatbotEvents({
      storeId,
      storeSlug: settings.username,
      onConnectionChange: (connected) => {
        setSseConnected(connected);
      },
      onEvent: (ev) => {
        if (ev.type === 'store:invalidate') {
          if (ev.originClientId && ev.originClientId === CLIENT_TAB_ID) {
            return;
          }
          enqueueSseStoreSync(ev.scopes, ev.entityId);
          return;
        }
        if (ev.type === 'receipt:received') {
          enqueueSseStoreSync(['orders']);
          if (settingsRef.current.paymentConfig?.notifyNewReceipts) {
            const customer = ev.customerName || ev.customerPhone || 'Un cliente';
            const ref = ev.orderNumber
              ? ` #${String(ev.orderNumber).replace(/^#/, '')}`
              : ev.orderId
                ? ` #${ev.orderId.slice(0, 6)}`
                : '';
            notifyAction(`${customer} envió un comprobante${ref} en Pagos por validar.`, 'info');
          }
        }
      },
    });
    return () => {
      window.removeEventListener('lidini:sse-reconnected', onSseReconnected);
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveEnabled, storeId, settings.username]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'LIDINI_PUSH_RECEIVED') {
        if (!sseConnectedRef.current) {
          enqueueSseStoreSync(['orders', 'contacts']);
        }
      } else if (msg.type === 'LIDINI_PUSH_NOTIFICATION_CLICK') {
        const pushOrderId = msg.payload?.orderId ? String(msg.payload.orderId) : null;
        navigateDashboardRoute(
          {
            tab: 'inicio',
            subtab: 'pedidos',
            ordersView: 'table',
            ordersTab:
              msg.payload?.type === 'receipt.received' ? 'pagos-por-validar' : 'por-confirmar',
            orderId: pushOrderId,
          },
          'push',
          { force: true }
        );
        enqueueSseStoreSync(['orders']);
      } else if (msg.type === 'LIDINI_PUSH_SUBSCRIPTION_CHANGED' && storeId) {
        void syncExistingPushSubscription(storeId);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  // Carga perezosa por vista: al entrar a cada pestaña solo pide las secciones que esa vista requiere y que no están frescas.
  useEffect(() => {
    if (screen !== 'dashboard' || !settingsRef.current.username) return;

    const SECTION_TTL_MS = 45_000;
    const now = Date.now();
    const required = getSectionsForActiveView();
    const missingOrStale = required.filter((sec) => {
      const loadedAt = sectionLoadedAtRef.current[sec] || 0;
      return loadedAt === 0 || now - loadedAt >= SECTION_TTL_MS;
    });

    if (missingOrStale.length > 0) {
      void syncStoreSections(missingOrStale as StoreInvalidateScope[]);
    }

    if (activeTab === 'chatbot' && !customersLoadedRef.current && settingsRef.current.username) {
      void loadCustomersOnDemand(settingsRef.current.username);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, inicioSubTab, screen, settings.username]);

  // Snapshot de arranque: guarda el último estado conocido (debounce + al ocultar/recargar la pestaña).
  // Solo se escribe con sesión ya verificada (userId).
  useEffect(() => {
    if (screen !== 'dashboard' || !settings.username) return;
    scheduleBootSnapshotSave(() => {
      const session = getActiveSession();
      if (!session?.userId || !settings.username) return null;
      const loaded = (k: StoreSectionKey, snap: unknown) => Boolean(sectionLoadedAtRef.current[k]) || Boolean(snap);
      return {
        userId: session.userId, slug: settings.username, settings, subscription, balance,
        teamModules, isUserAdmin, userAccountEmail, userBusinesses, storeCreationQuota,
        ...(catalogReady ? { products, categories } : {}),
        ...(ordersReady ? { orders } : {}),
        ...(loaded('visits', bootSnapshot?.visits) ? { visits } : {}),
        ...(loaded('balance', bootSnapshot?.transactions) ? { transactions } : {}),
      };
    });
  }, [screen, settings, products, categories, orders, visits, transactions, balance,
      subscription, teamModules, isUserAdmin, userAccountEmail, userBusinesses, storeCreationQuota, catalogReady, ordersReady]);

  // Al abrir el modal de saldo, refrescar al instante
  useEffect(() => {
    if (isBalanceModalOpen) {
      lastLocalTxAtRef.current = 0;
      syncBalance();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBalanceModalOpen]);

  const refreshBusinessesList = async () => {
    setIsRefreshingBusinesses(true);
    setBusinessesLoadError(null);
    try {
      const verified = await getVerifiedSession({ includeStore: false });
      if (!verified) {
        setBusinessesLoadError(
          'No pudimos verificar tu sesión en este momento. Intenta nuevamente.'
        );
        return;
      }
      if (verified.email) setUserAccountEmail(verified.email);
      if (verified.isDegradedFallback) {
        setBusinessesLoadError(
          verified.loadError ||
            'No pudimos conectar con el servidor para cargar tus negocios.'
        );
        return;
      }
      setBusinessesLoadError(null);
      setIsUserAdmin(Boolean(verified.isAdmin));
      if (verified.stores) setUserBusinesses(verified.stores);
      if (verified.storeCreationQuota !== undefined) {
        setStoreCreationQuota(verified.storeCreationQuota || null);
      }
      if (verified.userId) {
        businessesSwrCache.set('current', {
          userId: verified.userId,
          email: verified.email || '',
          isAdmin: Boolean(verified.isAdmin),
          businesses: verified.stores || [],
          storeCreationQuota: verified.storeCreationQuota || null,
        });
      }
    } catch {
      setBusinessesLoadError(
        'No pudimos conectar con el servidor para cargar tus negocios.'
      );
    } finally {
      setIsRefreshingBusinesses(false);
    }
  };

  const handleOpenBusinessesSelector = () => {
    const commit = () => {
      clearExplicitOnboardingIntent();
      setOauthPendingEmail(null);
      setIsCreatingAdditionalBusiness(false);
      setBusinessesLoadError(null);
      const sess = getActiveSession();
      if (sess?.email) setUserAccountEmail(sess.email);
      if (sess?.stores && sess.stores.length > 0) {
        setUserBusinesses(sess.stores);
      }
      if (sess?.storeCreationQuota) {
        setStoreCreationQuota(sess.storeCreationQuota);
      }
      setScreen('businesses');
      if (typeof window !== 'undefined') {
        window.history.pushState(null, '', '/negocios');
        document.title = 'Selecciona una cuenta · Lidini';
      }
      void refreshBusinessesList();
    };

    if (screenRef.current === 'dashboard') {
      requestLeave(commit);
    } else {
      commit();
    }
  };

  const handleSelectBusiness = async (slug: string): Promise<boolean> => {
    setPreferredStoreSlug(slug);
    const ok = await loadDataForSlug(slug);
    if (!ok) {
      setAuthNotice({
        type: 'error',
        text: 'No se pudo cargar ese negocio. Inténtalo de nuevo.',
      });
      return false;
    }

    setOauthPendingEmail(null);
    setIsCreatingAdditionalBusiness(false);
    setActiveSession({ slug });

    const safeDashNext =
      typeof window !== 'undefined' ? extractSafeDashboardNext(window.location.search) : null;
    if (safeDashNext) {
      let targetNextState = safeDashNext.state;
      if (safeDashNext.search) {
        const params = new URLSearchParams(safeDashNext.search);
        const oId = (params.get('orderId') || '').trim();
        if (oId && !targetNextState.orderId) {
          targetNextState = { ...targetNextState, orderId: oId };
        }
        const chatP = (params.get('chat') || '').trim();
        if (chatP) {
          setTargetChatPhone(chatP);
          if (!targetNextState.conversationId) {
            targetNextState = { ...targetNextState, conversationId: chatP };
          }
        }
      }
      navigateDashboardRoute(targetNextState, 'push', { force: true });
    } else {
      navigateDashboardRoute(getFallbackDashboardState(), 'push', { force: true });
    }
    return true;
  };

  const handleCreateBusinessFromSelector = () => {
    const sess = getActiveSession();
    const activeQuota = storeCreationQuota || sess?.storeCreationQuota || null;
    const hasOwnedBusiness =
      userBusinesses.some(
        (b) => b.accessType === 'owner' || b.accessRole === 'Propietario'
      ) || Boolean(activeQuota && activeQuota.ownedStoreCount > 0);
    const canCreateByQuota = activeQuota ? activeQuota.canCreateStore : !hasOwnedBusiness;
    if (!canCreateByQuota) {
      return;
    }

    const emailForAccount =
      userAccountEmail || sess?.email || settings.email || '';
    const hasInvitedOrAccessibleBusinesses = userBusinesses.length > 0;
    setIsCreatingAdditionalBusiness(hasOwnedBusiness);
    setOauthPendingEmail(emailForAccount || null);

    if (!hasOwnedBusiness && !hasInvitedOrAccessibleBusinesses && !isUserAdmin) {
      markExplicitOnboardingIntent();
      if (!sess?.hasPhone) {
        window.history.pushState(null, '', '/capture-phone');
        setScreen('capture-phone');
        document.title = 'Tu teléfono · Lidini';
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (!sess?.hasCompletedOnboarding) {
        window.history.pushState(null, '', buildWelcomeFormPath(1));
        setScreen('welcome-form');
        document.title = 'Configuración (1/6) · Lidini';
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
    } else {
      clearExplicitOnboardingIntent();
    }

    window.history.pushState(null, '', '/crear-negocio');
    setScreen('create-organization');
    document.title = 'Sobre tu negocio · Lidini';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRespondInvitation = async (
    memberId: string,
    action: 'accept' | 'reject'
  ): Promise<boolean> => {
    const res = await respondToStoreInvitation(memberId, action);
    if (!res.success) {
      setAuthNotice({
        type: 'error',
        text: res.error || 'No se pudo procesar la invitación.',
      });
      return false;
    }

    if (res.stores) {
      setUserBusinesses(res.stores);
    } else {
      setUserBusinesses((prev) =>
        action === 'accept'
          ? prev.map((b) => (b.memberId === memberId ? { ...b, membershipStatus: 'active' } : b))
          : prev.filter((b) => b.memberId !== memberId)
      );
    }
    if (res.storeCreationQuota) {
      setStoreCreationQuota(res.storeCreationQuota);
    }
    setAuthNotice({
      type: 'success',
      text:
        action === 'accept'
          ? 'Invitación aceptada. Ya puedes ingresar al negocio.'
          : 'Invitación rechazada.',
    });
    return true;
  };

  const handleLoginSuccess = async (
    slug: string,
    isAdmin: boolean = false,
    stores?: AccessibleBusinessSummary[]
  ): Promise<boolean> => {
    setIsUserAdmin(isAdmin);
    const sess = getActiveSession();
    if (sess?.email) setUserAccountEmail(sess.email);
    const resolvedStores =
      stores && stores.length > 0 ? stores : sess?.stores || [];
    setUserBusinesses(resolvedStores);
    setStoreCreationQuota(sess?.storeCreationQuota || null);
    if (sess?.isDegradedFallback && resolvedStores.length === 0 && !isAdmin) {
      setBusinessesLoadError(
        sess.loadError ||
          'No pudimos verificar tus negocios con el servidor en este momento.'
      );
    } else {
      setBusinessesLoadError(null);
      if (sess?.userId) {
        businessesSwrCache.set('current', {
          userId: sess.userId,
          email: sess.email || '',
          isAdmin,
          businesses: resolvedStores,
          storeCreationQuota: sess.storeCreationQuota || null,
        });
      }
    }

    const pendingInvite = getPendingInviteToken();
    if (pendingInvite) {
      const inviteOutcome = await tryAcceptPendingInviteAndEnter(pendingInvite);
      if (inviteOutcome === 'accepted' || inviteOutcome === 'mismatch') {
        return true;
      }
    }

    const safeMcpNext =
      typeof window !== 'undefined' ? extractSafeMcpOAuthNext(window.location.search) : null;
    if (safeMcpNext) {
      setScreen('mcp-oauth-authorize');
      if (typeof window !== 'undefined') {
        window.history.pushState(null, '', safeMcpNext.fullUrl);
        document.title = 'Conectar con Lidini · MCP';
      }
      return true;
    }

    const safeDashNext =
      typeof window !== 'undefined' ? extractSafeDashboardNext(window.location.search) : null;
    if (safeDashNext && slug) {
      setPreferredStoreSlug(slug);
      const ok = await loadDataForSlug(slug);
      if (!ok) return false;
      let targetNextState = safeDashNext.state;
      if (safeDashNext.search) {
        const params = new URLSearchParams(safeDashNext.search);
        const oId = (params.get('orderId') || '').trim();
        if (oId && !targetNextState.orderId) {
          targetNextState = { ...targetNextState, orderId: oId };
        }
        const chatP = (params.get('chat') || '').trim();
        if (chatP) {
          setTargetChatPhone(chatP);
          if (!targetNextState.conversationId) {
            targetNextState = { ...targetNextState, conversationId: chatP };
          }
        }
      }
      navigateDashboardRoute(targetNextState, 'push', { force: true });
      return true;
    }

    if (!slug && !isAdmin && resolvedStores.length === 0) {
      if (hasExplicitOnboardingIntent()) {
        setOauthPendingEmail(sess?.email || userAccountEmail || null);
        setIsCreatingAdditionalBusiness(false);
        if (!sess?.hasPhone) {
          setScreen('capture-phone');
          if (typeof window !== 'undefined') {
            window.history.pushState(null, '', '/capture-phone');
            document.title = 'Tu teléfono · Lidini';
          }
        } else if (!sess?.hasCompletedOnboarding) {
          setScreen('welcome-form');
          if (typeof window !== 'undefined') {
            window.history.pushState(null, '', buildWelcomeFormPath(1));
            document.title = 'Configuración (1/6) · Lidini';
          }
        } else {
          setScreen('create-organization');
          if (typeof window !== 'undefined') {
            window.history.pushState(null, '', '/crear-negocio');
            document.title = 'Sobre tu negocio · Lidini';
          }
        }
        return true;
      }

      setOauthPendingEmail(null);
      setIsCreatingAdditionalBusiness(false);
      setScreen('businesses');
      if (typeof window !== 'undefined') {
        window.history.pushState(null, '', '/negocios');
        document.title = 'Selecciona una cuenta · Lidini';
      }
      return true;
    }

    if (resolvedStores.length > 0 || isAdmin || !slug) {
      clearExplicitOnboardingIntent();
      setOauthPendingEmail(null);
      setIsCreatingAdditionalBusiness(false);
      setScreen('businesses');
      if (typeof window !== 'undefined') {
        window.history.pushState(null, '', '/negocios');
        document.title = 'Selecciona una cuenta · Lidini';
      }
      return true;
    }

    clearExplicitOnboardingIntent();
    setPreferredStoreSlug(slug);
    const ok = await loadDataForSlug(slug);
    if (!ok) return false;
    navigateDashboardRoute(getFallbackDashboardState(), 'push', { force: true });
    return true;
  };

  const handleAdminLoginSuccess = () => {
    setIsUserAdmin(true);
    const safeMcpNext =
      typeof window !== 'undefined' ? extractSafeMcpOAuthNext(window.location.search) : null;
    if (safeMcpNext) {
      setScreen('mcp-oauth-authorize');
      if (typeof window !== 'undefined') {
        window.history.pushState(null, '', safeMcpNext.fullUrl);
        document.title = 'Conectar con Lidini · MCP';
      }
      return;
    }
    const safeAdminNext =
      typeof window !== 'undefined' ? extractSafeAdminNext(window.location.search) : null;
    const targetAdminState = safeAdminNext?.state || { tab: 'resumen' as AdminTabId };
    const canonicalAdmin = adminPathFromState(targetAdminState);
    setAdminActiveTab(targetAdminState.tab);
    setAdminStoreId(targetAdminState.storeId ?? null);
    setAdminStoreSection(targetAdminState.storeSection ?? null);
    setScreen('admin');
    currentCanonicalUrlRef.current = canonicalAdmin;
    window.history.pushState(null, '', canonicalAdmin);
    document.title = getAdminPageTitle(targetAdminState);
  };

  const handleNavigateToSignup = () => {
    setIsCreatingAdditionalBusiness(false);
    window.history.pushState(null, '', '/signup');
    setScreen('signup');
    document.title = 'Crear cuenta · Lidini';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateToLogin = async () => {
    if (isCreatingAdditionalBusiness) {
      setIsCreatingAdditionalBusiness(false);
      setOauthPendingEmail(null);
      window.history.pushState(null, '', '/negocios');
      setScreen('businesses');
      document.title = 'Selecciona una cuenta · Lidini';
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    clearExplicitOnboardingIntent();
    if (oauthPendingEmail) {
      try {
        await clearActiveSession();
      } catch {}
      setOauthPendingEmail(null);
    }
    window.history.pushState(null, '', '/login');
    setScreen('login');
    document.title = 'Iniciar sesión · Lidini';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUserSignupSuccess = async (account: { email: string; fullName: string; hasPhone?: boolean }) => {
    setOauthPendingEmail(account.email);
    setIsCreatingAdditionalBusiness(false);
    setIsUserAdmin(false);
    setUserAccountEmail(account.email);
    setUserBusinesses([]);
    setStoreCreationQuota(null);
    setPreferredStoreSlug(null);

    const pendingInvite = getPendingInviteToken();
    const hadInvite = Boolean(pendingInvite || inviteToken || invitePreview);
    if (pendingInvite) {
      const inviteOutcome = await tryAcceptPendingInviteAndEnter(pendingInvite, { isNewAccount: true });
      if (inviteOutcome === 'accepted' || inviteOutcome === 'mismatch') {
        clearExplicitOnboardingIntent();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
    }

    if (hadInvite) {
      clearExplicitOnboardingIntent();
      setOauthPendingEmail(null);
      setScreen('businesses');
      setCanonicalUrl('/negocios');
      document.title = 'Selecciona una cuenta · Lidini';
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    markExplicitOnboardingIntent();
    const hasPhone =
      typeof account.hasPhone === 'boolean'
        ? account.hasPhone
        : Boolean(getActiveSession()?.hasPhone);
    if (!hasPhone) {
      window.history.pushState(null, '', '/capture-phone');
      setScreen('capture-phone');
      document.title = 'Tu teléfono · Lidini';
    } else {
      window.history.pushState(null, '', buildWelcomeFormPath(1));
      setScreen('welcome-form');
      document.title = 'Configuración (1/6) · Lidini';
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCreateStoreSuccess = (newStore: StoreSettings) => {
    const wasAdditional = isCreatingAdditionalBusiness;
    clearExplicitOnboardingIntent();
    setOauthPendingEmail(null);
    setIsCreatingAdditionalBusiness(false);
    resetStoreState();
    welcomeStoreRef.current = newStore;
    if (newStore.username) {
      clearWorkspaceConfigForSlug(newStore.username);
      invalidateResolvedStoreCache(newStore.username);
      if (newStore.id) invalidateResolvedStoreCache(newStore.id);
      hydrateStoreWorkspaceFromSettings(newStore);
      setPreferredStoreSlug(newStore.username);
      setActiveSession({ slug: newStore.username });
      const sessAfterCreate = getActiveSession();
      if (sessAfterCreate?.storeCreationQuota) {
        setStoreCreationQuota(sessAfterCreate.storeCreationQuota);
      }
      setUserBusinesses((prev) => {
        const entry: AccessibleBusinessSummary = {
          id: newStore.id || '',
          username: newStore.username,
          businessName: newStore.businessName || newStore.username,
          category: newStore.category || '',
          logoUrl: newStore.logoUrl || null,
          isDisabled: false,
          suspensionReason: null,
          accessType: 'owner',
          accessRole: 'Propietario',
          membershipStatus: 'active',
        };
        const exists = prev.some((b) => b.username === newStore.username);
        return exists ? prev.map((b) => (b.username === newStore.username ? entry : b)) : [...prev, entry];
      });
    }
    if (!wasAdditional) {
      setIsUserAdmin(false);
    }
    settingsRef.current = newStore;
    setSettings(newStore);
    setBalance(typeof newStore.balance === 'number' ? newStore.balance : 0);
    window.history.pushState(null, '', '/welcome');
    setScreen('welcome');
    document.title = 'Bienvenido · Lidini';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleWelcomeFinish = async (updatedStore: StoreSettings) => {
    welcomeStoreRef.current = null;
    setSettings(updatedStore);
    if (updatedStore.username) {
      setPreferredStoreSlug(updatedStore.username);
    }
    const ok = await loadDataForSlug(updatedStore.username);
    if (ok) {
      navigateDashboardRoute(getFallbackDashboardState(), 'push', { force: true });
    } else {
      setScreen('login');
      window.history.pushState(null, '', '/');
      document.title = 'Iniciar sesión · Lidini';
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
      try {
        // Limpiar la caché persistente de conversaciones (datos personales de clientes).
        Object.keys(window.sessionStorage)
          .filter((k) => k.startsWith('lidini:chatbot-inbox:'))
          .forEach((k) => window.sessionStorage.removeItem(k));
      } catch {
        /* storage no disponible */
      }
      welcomeStoreRef.current = null;
      pendingBusinessSelectorRef.current = false;
      setUserBusinesses([]);
      setStoreCreationQuota(null);
      setUserAccountEmail('');
      setBusinessesLoadError(null);
      setIsRefreshingBusinesses(false);
      setOauthPendingEmail(null);
      setIsCreatingAdditionalBusiness(false);
      setIsUserAdmin(false);
      setIsPasswordRecoveryMode(false);
      recoveryRef.current = false;
      businessesSwrCache.clear();
      clearAllWorkspaceConfigs();
      resetStoreState();
      clearPendingInviteToken();
      setInviteToken(null);
      setInvitePreview(null);
      setInviteError(null);
      setInviteAlreadyAccepted(false);
      setActiveTab('inicio');
      setAuthNotice(null);
      setScreen('login');
      setCanonicalUrl('/login');
      document.title = 'Iniciar sesión · Lidini';
      setIsLoggingOut(false);
    }
  };

  const handleInviteSwitchAccount = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    const preservedToken = inviteToken || getPendingInviteToken();
    try {
      await clearActiveSession();
    } catch (e) {
      console.warn('Error cerrando sesión en invitación:', e);
    } finally {
      welcomeStoreRef.current = null;
      pendingBusinessSelectorRef.current = false;
      setUserBusinesses([]);
      setStoreCreationQuota(null);
      setUserAccountEmail('');
      setOauthPendingEmail(null);
      setIsCreatingAdditionalBusiness(false);
      setIsUserAdmin(false);
      setIsPasswordRecoveryMode(false);
      recoveryRef.current = false;
      resetStoreState();
      if (preservedToken) {
        setPendingInviteToken(preservedToken);
        setInviteToken(preservedToken);
        setCanonicalUrl('/invitacion', `?token=${encodeURIComponent(preservedToken)}`);
      }
      setScreen('invite');
      document.title = 'Invitación al equipo · Lidini';
      setIsLoggingOut(false);
    }
  };

  const handleRejectInviteFromView = async () => {
    if (!invitePreview?.memberId || isAcceptingInvite) return;
    setIsAcceptingInvite(true);
    try {
      const res = await respondToStoreInvitation(invitePreview.memberId, 'reject');
      clearPendingInviteToken();
      setInviteToken(null);
      setInvitePreview(null);
      if (!res.success) {
        setAuthNotice({
          type: 'error',
          text: res.error || 'No se pudo rechazar la invitación.',
        });
      } else {
        if (res.stores) setUserBusinesses(res.stores);
        setAuthNotice({
          type: 'info',
          text: 'Invitación rechazada.',
        });
      }
      if (userAccountEmail || getActiveSession()?.email) {
        handleOpenBusinessesSelector();
      } else {
        await handleNavigateToLogin();
      }
    } finally {
      setIsAcceptingInvite(false);
    }
  };

  const handleNavigateToCatalog = async () => {
    if (settings.username) {
      navigateDashboardRoute(getFallbackDashboardState(), 'push', { force: true });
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
        navigateDashboardRoute(getFallbackDashboardState(), 'push', { force: true });
        return;
      }
    }
    setAuthNotice({ type: 'info', text: 'Tu cuenta de administrador no tiene un negocio asociado.' });
  };

  const handleAddTransaction = async (
    tx: BalanceTransaction,
    opts?: { localOnly?: boolean }
  ): Promise<{ success: boolean; error?: string }> => {
    if (!resolveStorePermissions(settingsRef.current).canManageBilling) {
      const msg = 'Tu rol Usuario no puede gestionar saldo ni recargas.';
      notifyAction(msg, 'error');
      return { success: false, error: msg };
    }
    setTransactions((prev) => [tx, ...prev]);
    lastLocalTxAtRef.current = Date.now();
    if (opts?.localOnly) return { success: true };
    try {
      const res = await addBalanceTransactionToSupabase(tx, settings.username);
      if (!res.success) {
        setTransactions((prev) => prev.filter((item) => item.id !== tx.id));
        const errMsg = res.error || 'No se pudo registrar la recarga.';
        notifyAction(errMsg, 'error');
        return { success: false, error: errMsg };
      }
      return { success: true };
    } finally {
      lastLocalTxAtRef.current = 0;
      syncBalance();
    }
  };

  const handleDeductBalance = (amount: number) => {
    setBalance((prev) => Math.max(0, +(prev - amount).toFixed(2)));
  };

  const handleAddBalance = (amount: number) => {
    setBalance((prev) => +(prev + amount).toFixed(2));
  };

  const pendingRechargesCount = useMemo(
    () => transactions.filter((t) => t.status === 'pendiente_verificacion').length,
    [transactions]
  );

  const pendingOrdersCount = useMemo(
    () =>
      orders.filter(
        (o) => o.workflowStage === 'en_validacion' || (!o.workflowStage && o.status === 'Pendiente')
      ).length,
    [orders]
  );

  const pendingValidationCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.paymentCondition === 'por_validar' &&
          o.workflowStage !== 'finalizado' &&
          o.workflowStage !== 'cancelado' &&
          o.workflowStage !== 'rechazado'
      ).length,
    [orders]
  );

  const handleUpdateSettings = async (
    newSettings: Partial<StoreSettings>
  ): Promise<{
    success: boolean;
    error?: string;
    newUsername?: string;
    isDisabled?: boolean;
    disabledReason?: string;
    suspensionReason?: string | null;
  }> => {
    const editRevisionAtStart = settingsEditRevisionRef.current;
    const prevSettingsSnapshot = settingsRef.current;

    // Actualización optimista inmediata en el estado local sin esperar refetch completo
    setSettings((prev) => ({
      ...prev,
      ...newSettings,
      username: newSettings.username || prev.username,
    }));

    const res = await trackWrite(
      () =>
        syncStoreSettingsToSupabase(
          prevSettingsSnapshot.username,
          newSettings,
          prevSettingsSnapshot.id
        ),
      ['settings'],
      { skipPostWriteRefetch: true }
    );

    if (!res.success) {
      // Rollback al estado previo si el guardado falló y el usuario no siguió editando encima
      if (settingsEditRevisionRef.current === editRevisionAtStart) {
        setSettings(prevSettingsSnapshot);
      }
      return res;
    }

    // Solo se limpia la marca si el usuario NO siguió editando mientras se guardaba.
    if (settingsEditRevisionRef.current === editRevisionAtStart) {
      settingsDirtyRef.current = false;
    }

    const now = Date.now();
    sectionLoadedAtRef.current.settings = now;
    if (newSettings.shippingZones !== undefined) sectionLoadedAtRef.current.shipping = now;
    if (newSettings.paymentConfig !== undefined) sectionLoadedAtRef.current.payment = now;

    const finalUsername = res.newUsername || newSettings.username || prevSettingsSnapshot.username;
    if (
      finalUsername &&
      prevSettingsSnapshot.username &&
      finalUsername.toLowerCase().trim() !== prevSettingsSnapshot.username.toLowerCase().trim()
    ) {
      applyStoreUsernameChange(
        prevSettingsSnapshot.username,
        finalUsername,
        prevSettingsSnapshot.id
      );
    }
    const uf = res.updatedFields;
    setSettings((prev) => ({
      ...prev,
      ...newSettings,
      ...(uf?.store || {}),
      ...(uf?.businessHoursSchedule ? { businessHoursSchedule: uf.businessHoursSchedule } : {}),
      ...(uf?.shippingZones ? { shippingZones: uf.shippingZones } : {}),
      ...(uf?.paymentConfig ? { paymentConfig: uf.paymentConfig } : {}),
      ...(res.isDisabled !== undefined ? { isDisabled: res.isDisabled } : {}),
      ...(res.disabledReason !== undefined ? { disabledReason: res.disabledReason } : {}),
      ...(res.suspensionReason !== undefined ? { suspensionReason: res.suspensionReason } : {}),
      username: finalUsername,
    }));
    return res;
  };

  const collectProductCategoryNames = (prod: Product): string[] => {
    const raw = [
      (prod.category || 'General').trim() || 'General',
      ...(Array.isArray(prod.categories) ? prod.categories : []),
    ];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of raw) {
      const clean = (item || '').trim();
      if (!clean) continue;
      const low = clean.toLowerCase();
      if (!seen.has(low)) {
        seen.add(low);
        out.push(clean);
      }
    }
    return out;
  };

  const handleAddProduct = async (newProd: Product) => {
    if (!resolveStorePermissions(settingsRef.current).canManageCatalog) {
      notifyAction('Tu rol Usuario no puede agregar productos al catálogo.', 'error');
      return { success: false, error: 'Permisos insuficientes' } as any;
    }
    const cleanCat = (newProd.category || 'General').trim() || 'General';
    const nextCatsList = collectProductCategoryNames({ ...newProd, category: cleanCat });
    const nextSortOrder =
      typeof newProd.sortOrder === 'number' && Number.isFinite(newProd.sortOrder)
        ? newProd.sortOrder
        : products.reduce((max, p) => Math.max(max, p.sortOrder ?? -1), -1) + 1;
    const finalProd: Product = {
      ...newProd,
      category: cleanCat,
      categories: nextCatsList,
      sortOrder: nextSortOrder,
    };
    const prevCategories = categories;
    const prevCategoriesFull = settingsRef.current.categoriesFull;
    const prevBrandsFull = settingsRef.current.brandsFull;
    setProducts((prev) => [...prev, finalProd]);
    syncLocalCategoriesFromProducts([...products, finalProd]);
    syncLocalBrandsFromProducts([...products, finalProd]);
    const targetSlug = settings.username || getActiveSession()?.slug || '';
    try {
      return await trackWrite(() => syncProductToSupabase(finalProd, targetSlug), ['catalog'], {
        entityId: finalProd.id,
      });
    } catch (err) {
      setProducts((prev) => prev.filter((p) => p.id !== finalProd.id));
      setCategories(prevCategories);
      setSettings((prev) => ({
        ...prev,
        categoriesFull: prevCategoriesFull,
        brandsFull: prevBrandsFull,
      }));
      throw err;
    }
  };

  const syncLocalBrandsFromProducts = (nextProducts: Product[]) => {
    const brandNames: string[] = [];
    const seenLower = new Set<string>();
    for (const p of nextProducts) {
      const clean = (p.brand || '').trim();
      if (!clean) continue;
      const low = clean.toLowerCase();
      if (!seenLower.has(low)) {
        seenLower.add(low);
        brandNames.push(clean);
      }
    }
    if (brandNames.length === 0) return;

    setSettings((prev) => {
      const keptFull = Array.isArray(prev.brandsFull) ? [...prev.brandsFull] : [];
      const keptLower = new Set(
        keptFull.map((b) => (b.name || '').trim().toLowerCase()).filter(Boolean)
      );
      const addedFull: StoreBrandItem[] = [];
      for (const bName of brandNames) {
        const low = bName.toLowerCase();
        if (!keptLower.has(low)) {
          keptLower.add(low);
          addedFull.push({
            id: `brand_local_${keptFull.length + addedFull.length}`,
            name: bName,
            sortOrder: keptFull.length + addedFull.length,
            isVisible: true,
            imageUrl: null,
          });
        }
      }
      return addedFull.length > 0 ? { ...prev, brandsFull: [...keptFull, ...addedFull] } : prev;
    });
  };

  const syncLocalCategoriesFromProducts = (nextProducts: Product[]) => {
    const productCatNames: string[] = [];
    const seenInputLower = new Set<string>();
    for (const p of nextProducts) {
      for (const cat of collectProductCategoryNames(p)) {
        const low = cat.toLowerCase();
        if (!seenInputLower.has(low)) {
          seenInputLower.add(low);
          productCatNames.push(cat);
        }
      }
    }

    setCategories((prev) => {
      const kept = [...prev];
      const keptLower = new Set(kept.map((c) => (c || '').trim().toLowerCase()).filter(Boolean));
      const added: string[] = [];
      for (const cat of productCatNames) {
        const low = cat.toLowerCase();
        if (!keptLower.has(low)) {
          keptLower.add(low);
          added.push(cat);
        }
      }
      return added.length > 0 ? [...kept, ...added] : prev;
    });

    setSettings((prev) => {
      if (!Array.isArray(prev.categoriesFull)) return prev;
      const keptFull = [...prev.categoriesFull];
      const keptLower = new Set(
        keptFull.map((c) => (c.name || '').trim().toLowerCase()).filter(Boolean)
      );
      const addedFull: StoreCategoryItem[] = [];
      for (const cat of productCatNames) {
        const low = cat.toLowerCase();
        if (!keptLower.has(low)) {
          keptLower.add(low);
          addedFull.push({
            id: `cat_local_${keptFull.length + addedFull.length}`,
            name: cat,
            sortOrder: keptFull.length + addedFull.length,
            isVisible: true,
            imageUrl: null,
            parentId: null,
          });
        }
      }
      return addedFull.length > 0 ? { ...prev, categoriesFull: [...keptFull, ...addedFull] } : prev;
    });
  };

  const handleUpdateProduct = async (updatedProd: Product) => {
    if (!resolveStorePermissions(settingsRef.current).canManageCatalog) {
      notifyAction('Tu rol Usuario no puede editar productos del catálogo.', 'error');
      return { success: false, error: 'Permisos insuficientes' } as any;
    }
    const prevProducts = products;
    const prevCategories = categories;
    const prevBrandsFull = settingsRef.current.brandsFull;
    const nextProducts = products.map((p) => (p.id === updatedProd.id ? updatedProd : p));
    setProducts(nextProducts);
    syncLocalCategoriesFromProducts(nextProducts);
    syncLocalBrandsFromProducts(nextProducts);
    const targetSlug = settings.username || getActiveSession()?.slug || '';
    try {
      return await trackWrite(() => syncProductToSupabase(updatedProd, targetSlug), ['catalog'], {
        entityId: updatedProd.id,
      });
    } catch (err) {
      setProducts(prevProducts);
      setCategories(prevCategories);
      setSettings((prev) => ({ ...prev, brandsFull: prevBrandsFull }));
      throw err;
    }
  };

  const handleUpdateProducts = async (updatedProducts: Product[]) => {
    if (!resolveStorePermissions(settingsRef.current).canManageCatalog) {
      notifyAction('Tu rol Usuario no puede editar productos del catálogo.', 'error');
      return { success: false, error: 'Permisos insuficientes' } as any;
    }
    const prevProducts = products;
    const prevCategories = categories;
    const prevBrandsFull = settingsRef.current.brandsFull;
    setProducts(updatedProducts);
    syncLocalCategoriesFromProducts(updatedProducts);
    syncLocalBrandsFromProducts(updatedProducts);
    const targetSlug = settings.username || getActiveSession()?.slug || '';
    // Sincronizar solo los productos que tuvieron cambios para evitar sobrecargar la base de datos
    const changed = updatedProducts.filter((p) => {
      const prev = products.find((old) => old.id === p.id);
      return !prev || JSON.stringify(prev) !== JSON.stringify(p);
    });
    const toSync = changed.length > 0 ? changed : updatedProducts;
    try {
      return await trackWrite(() => syncProductsBulkToSupabase(toSync, targetSlug), ['catalog']);
    } catch (err) {
      setProducts(prevProducts);
      setCategories(prevCategories);
      setSettings((prev) => ({ ...prev, brandsFull: prevBrandsFull }));
      throw err;
    }
  };

  const handleCreateCategory = async (params: {
    name: string;
    parentId?: string | null;
    imageUrl?: string | null;
  }): Promise<{ success: boolean; category?: StoreCategoryItem | null; error?: string }> => {
    if (!resolveStorePermissions(settingsRef.current).canManageCatalog) {
      notifyAction('Tu rol Usuario no puede crear categorías.', 'error');
      return { success: false, error: 'Permisos insuficientes' };
    }
    const cleanName = (params.name || '').trim();
    if (!cleanName) {
      return { success: false, error: 'Nombre de categoría inválido.' };
    }
    const targetSlug = settingsRef.current.username || getActiveSession()?.slug || '';
    try {
      const res = await trackWrite(
        () =>
          createCategoryWithMetaToSupabase({
            storeSlug: targetSlug,
            name: cleanName,
            parentId: params.parentId,
            imageUrl: params.imageUrl,
          }),
        ['catalog'],
        { skipPostWriteRefetch: true }
      );
      if (!res?.success) {
        return { success: false, error: res?.error || 'No se pudo crear la categoría.' };
      }
      if (Array.isArray(res.categories) && res.categories.length > 0) {
        setCategories(res.categories.map((c) => c.name));
        setSettings((prev) => ({ ...prev, categoriesFull: res.categories }));
      } else {
        setCategories((prev) =>
          prev.some((c) => (c || '').trim().toLowerCase() === cleanName.toLowerCase())
            ? prev
            : [...prev, cleanName]
        );
      }
      return { success: true, category: res.category || null };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error al crear la categoría.' };
    }
  };

  const handleUpdateCategory = async (params: {
    categoryId?: string | null;
    oldName: string;
    newName: string;
    imageUrl?: string | null;
    parentId?: string | null;
  }): Promise<{ success: boolean; error?: string }> => {
    if (!resolveStorePermissions(settingsRef.current).canManageCatalog) {
      notifyAction('Tu rol Usuario no puede editar categorías.', 'error');
      return { success: false, error: 'Permisos insuficientes' };
    }
    const cleanOld = (params.oldName || '').trim();
    const cleanNew = (params.newName || cleanOld).trim();
    if (!cleanOld || !cleanNew) {
      return { success: false, error: 'Nombre de categoría inválido.' };
    }
    const oldLower = cleanOld.toLowerCase();
    const newLower = cleanNew.toLowerCase();
    const prevProducts = products;
    const prevCategories = categories;
    const prevCategoriesFull = settingsRef.current.categoriesFull;

    const targetIsMerge =
      oldLower !== newLower &&
      categories.some((c) => (c || '').trim().toLowerCase() === newLower);

    setProducts((prev) =>
      prev.map((p) => {
        const prodCat = (p.category || 'General').trim();
        const nextPrimary = prodCat.toLowerCase() === oldLower ? cleanNew : prodCat;
        let nextCategories = Array.isArray(p.categories) ? [...p.categories] : [prodCat];
        let changedList = false;
        nextCategories = nextCategories.map((cName) => {
          if ((cName || '').trim().toLowerCase() === oldLower) {
            changedList = true;
            return cleanNew;
          }
          return cName;
        });
        if (prodCat.toLowerCase() === oldLower || changedList) {
          const seen = new Set<string>();
          const deduped = [nextPrimary, ...nextCategories].filter((cName) => {
            const low = (cName || '').trim().toLowerCase();
            if (!low || seen.has(low)) return false;
            seen.add(low);
            return true;
          });
          return { ...p, category: nextPrimary, categories: deduped };
        }
        return p;
      })
    );
    setCategories((prev) => {
      if (targetIsMerge) {
        return prev.filter((c) => (c || '').trim().toLowerCase() !== oldLower);
      }
      const next = prev.map((c) => ((c || '').trim().toLowerCase() === oldLower ? cleanNew : c));
      if (!next.some((c) => (c || '').trim().toLowerCase() === newLower)) {
        next.push(cleanNew);
      }
      return next;
    });
    setSettings((prev) => {
      const currentFull = Array.isArray(prev.categoriesFull) ? prev.categoriesFull : [];
      const existingIdx = currentFull.findIndex(
        (c) =>
          (params.categoryId && c.id === params.categoryId) ||
          (c.name || '').trim().toLowerCase() === oldLower
      );
      let nextFull: StoreCategoryItem[];
      if (targetIsMerge) {
        const withoutOld = currentFull.filter(
          (c) =>
            !(
              (params.categoryId && c.id === params.categoryId) ||
              (c.name || '').trim().toLowerCase() === oldLower
            )
        );
        nextFull = withoutOld.map((c) =>
          (c.name || '').trim().toLowerCase() === newLower
            ? {
                ...c,
                name: cleanNew,
                ...(params.imageUrl !== undefined ? { imageUrl: params.imageUrl } : {}),
                ...(params.parentId !== undefined ? { parentId: params.parentId } : {}),
              }
            : c
        );
      } else if (existingIdx >= 0) {
        nextFull = currentFull.map((c, idx) =>
          idx === existingIdx
            ? {
                ...c,
                name: cleanNew,
                ...(params.imageUrl !== undefined ? { imageUrl: params.imageUrl } : {}),
                ...(params.parentId !== undefined ? { parentId: params.parentId } : {}),
              }
            : c
        );
      } else {
        nextFull = [
          ...currentFull,
          {
            id: params.categoryId || `cat_${Date.now()}`,
            name: cleanNew,
            sortOrder: currentFull.length,
            isVisible: true,
            imageUrl: params.imageUrl ?? null,
            parentId: params.parentId ?? null,
          },
        ];
      }
      return { ...prev, categoriesFull: nextFull };
    });

    const targetSlug = settingsRef.current.username || getActiveSession()?.slug || '';
    try {
      const res = await trackWrite(
        () =>
          syncCategoryUpdateToSupabase({
            storeSlug: targetSlug,
            categoryId: params.categoryId,
            oldName: cleanOld,
            newName: cleanNew,
            imageUrl: params.imageUrl,
            parentId: params.parentId,
          }),
        ['catalog'],
        { skipPostWriteRefetch: true }
      );
      if (!res?.success) {
        setProducts(prevProducts);
        setCategories(prevCategories);
        setSettings((prev) => ({ ...prev, categoriesFull: prevCategoriesFull }));
        return { success: false, error: res?.error || 'No se pudo actualizar la categoría.' };
      }
      if (Array.isArray(res.categories) && res.categories.length > 0) {
        setCategories(res.categories.map((c) => c.name));
        setSettings((prev) => ({ ...prev, categoriesFull: res.categories }));
      }
      return { success: true };
    } catch (err: any) {
      setProducts(prevProducts);
      setCategories(prevCategories);
      setSettings((prev) => ({ ...prev, categoriesFull: prevCategoriesFull }));
      return { success: false, error: err?.message || 'Error al actualizar la categoría.' };
    }
  };

  const handleDeleteCategory = async (params: {
    categoryId?: string | null;
    name: string;
  }): Promise<{ success: boolean; error?: string }> => {
    if (!resolveStorePermissions(settingsRef.current).canManageCatalog) {
      notifyAction('Tu rol Usuario no puede eliminar categorías.', 'error');
      return { success: false, error: 'Permisos insuficientes' };
    }
    const cleanName = (params.name || '').trim();
    const targetLower = cleanName.toLowerCase();
    const targetSlug = settingsRef.current.username || getActiveSession()?.slug || '';
    try {
      const res = await trackWrite(
        () =>
          deleteCategoryFromSupabase({
            storeSlug: targetSlug,
            categoryId: params.categoryId,
            name: cleanName,
          }),
        ['catalog'],
        { skipPostWriteRefetch: true }
      );
      if (!res?.success) {
        return { success: false, error: res?.error || 'No se pudo eliminar la categoría.' };
      }
      const deletedId = res.deletedId || params.categoryId || null;
      const deletedLower = (res.deletedName || cleanName).trim().toLowerCase() || targetLower;

      setProducts((prev) =>
        prev.map((p) => {
          const nextCats = (Array.isArray(p.categories) ? p.categories : [p.category])
            .map((c) => (c || '').trim())
            .filter((c) => c && c.toLowerCase() !== deletedLower);
          const nextCatIds = deletedId
            ? (p.categoryIds || []).filter((id) => id !== deletedId)
            : p.categoryIds;
          const primaryLower = (p.category || '').trim().toLowerCase();
          if (
            primaryLower === deletedLower ||
            (deletedId && p.categoryId === deletedId) ||
            (Array.isArray(p.categories) &&
              p.categories.some((c) => (c || '').trim().toLowerCase() === deletedLower))
          ) {
            const fallbackPrimary = nextCats[0] || 'General';
            return {
              ...p,
              category: fallbackPrimary,
              categoryId: primaryLower === deletedLower ? nextCatIds?.[0] || null : p.categoryId,
              categoryIds: nextCatIds,
              categories: nextCats.length > 0 ? nextCats : [fallbackPrimary],
            };
          }
          return p;
        })
      );

      if (Array.isArray(res.categories)) {
        setCategories(res.categories.map((c) => c.name));
        setSettings((prev) => ({ ...prev, categoriesFull: res.categories }));
      } else {
        setCategories((prev) => prev.filter((c) => (c || '').trim().toLowerCase() !== deletedLower));
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error al eliminar la categoría.' };
    }
  };

  const handleCreateBrand = async (params: {
    name: string;
    imageUrl?: string | null;
  }): Promise<{ success: boolean; brand?: StoreBrandItem | null; error?: string }> => {
    if (!resolveStorePermissions(settingsRef.current).canManageCatalog) {
      notifyAction('Tu rol Usuario no puede crear marcas.', 'error');
      return { success: false, error: 'Permisos insuficientes' };
    }
    const cleanName = (params.name || '').trim();
    if (!cleanName) {
      return { success: false, error: 'Nombre de marca inválido.' };
    }
    const targetSlug = settingsRef.current.username || getActiveSession()?.slug || '';
    try {
      const res = await trackWrite(
        () =>
          createBrandWithMetaToSupabase({
            storeSlug: targetSlug,
            name: cleanName,
            imageUrl: params.imageUrl,
          }),
        ['catalog'],
        { skipPostWriteRefetch: true }
      );
      if (!res?.success) {
        return { success: false, error: res?.error || 'No se pudo crear la marca.' };
      }
      if (Array.isArray(res.brands)) {
        setSettings((prev) => ({ ...prev, brandsFull: res.brands }));
      }
      return { success: true, brand: res.brand || null };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error al crear la marca.' };
    }
  };

  const handleUpdateBrand = async (params: {
    brandId?: string | null;
    oldName: string;
    newName: string;
    imageUrl?: string | null;
  }): Promise<{ success: boolean; error?: string }> => {
    if (!resolveStorePermissions(settingsRef.current).canManageCatalog) {
      notifyAction('Tu rol Usuario no puede editar marcas.', 'error');
      return { success: false, error: 'Permisos insuficientes' };
    }
    const cleanOld = (params.oldName || '').trim();
    const cleanNew = (params.newName || cleanOld).trim();
    if (!cleanOld || !cleanNew) {
      return { success: false, error: 'Nombre de marca inválido.' };
    }
    const oldLower = cleanOld.toLowerCase();
    const newLower = cleanNew.toLowerCase();
    const prevProducts = products;
    const prevBrandsFull = settingsRef.current.brandsFull;
    const targetIsMerge =
      oldLower !== newLower &&
      (prevBrandsFull || []).some((b) => (b.name || '').trim().toLowerCase() === newLower);

    setProducts((prev) =>
      prev.map((p) => {
        const prodBrand = (p.brand || '').trim();
        if (
          (params.brandId && p.brandId === params.brandId) ||
          prodBrand.toLowerCase() === oldLower
        ) {
          return { ...p, brand: cleanNew };
        }
        return p;
      })
    );
    setSettings((prev) => {
      const currentFull = Array.isArray(prev.brandsFull) ? prev.brandsFull : [];
      const existingIdx = currentFull.findIndex(
        (b) =>
          (params.brandId && b.id === params.brandId) ||
          (b.name || '').trim().toLowerCase() === oldLower
      );
      let nextFull: StoreBrandItem[];
      if (targetIsMerge) {
        const withoutOld = currentFull.filter(
          (b) =>
            !(
              (params.brandId && b.id === params.brandId) ||
              (b.name || '').trim().toLowerCase() === oldLower
            )
        );
        nextFull = withoutOld.map((b) =>
          (b.name || '').trim().toLowerCase() === newLower
            ? {
                ...b,
                name: cleanNew,
                ...(params.imageUrl !== undefined ? { imageUrl: params.imageUrl } : {}),
              }
            : b
        );
      } else if (existingIdx >= 0) {
        nextFull = currentFull.map((b, idx) =>
          idx === existingIdx
            ? {
                ...b,
                name: cleanNew,
                ...(params.imageUrl !== undefined ? { imageUrl: params.imageUrl } : {}),
              }
            : b
        );
      } else {
        nextFull = [
          ...currentFull,
          {
            id: params.brandId || `brand_${Date.now()}`,
            name: cleanNew,
            sortOrder: currentFull.length,
            isVisible: true,
            imageUrl: params.imageUrl ?? null,
          },
        ];
      }
      return { ...prev, brandsFull: nextFull };
    });

    const targetSlug = settingsRef.current.username || getActiveSession()?.slug || '';
    try {
      const res = await trackWrite(
        () =>
          syncBrandUpdateToSupabase({
            storeSlug: targetSlug,
            brandId: params.brandId,
            oldName: cleanOld,
            newName: cleanNew,
            imageUrl: params.imageUrl,
          }),
        ['catalog'],
        { skipPostWriteRefetch: true }
      );
      if (!res?.success) {
        setProducts(prevProducts);
        setSettings((prev) => ({ ...prev, brandsFull: prevBrandsFull }));
        return { success: false, error: res?.error || 'No se pudo actualizar la marca.' };
      }
      if (Array.isArray(res.brands)) {
        setSettings((prev) => ({ ...prev, brandsFull: res.brands }));
      }
      return { success: true };
    } catch (err: any) {
      setProducts(prevProducts);
      setSettings((prev) => ({ ...prev, brandsFull: prevBrandsFull }));
      return { success: false, error: err?.message || 'Error al actualizar la marca.' };
    }
  };

  const handleDeleteBrand = async (params: {
    brandId?: string | null;
    name: string;
  }): Promise<{ success: boolean; error?: string }> => {
    if (!resolveStorePermissions(settingsRef.current).canManageCatalog) {
      notifyAction('Tu rol Usuario no puede eliminar marcas.', 'error');
      return { success: false, error: 'Permisos insuficientes' };
    }
    const cleanName = (params.name || '').trim();
    const targetLower = cleanName.toLowerCase();
    const targetSlug = settingsRef.current.username || getActiveSession()?.slug || '';
    try {
      const res = await trackWrite(
        () =>
          deleteBrandFromSupabase({
            storeSlug: targetSlug,
            brandId: params.brandId,
            name: cleanName,
          }),
        ['catalog'],
        { skipPostWriteRefetch: true }
      );
      if (!res?.success) {
        return { success: false, error: res?.error || 'No se pudo eliminar la marca.' };
      }
      const deletedId = res.deletedId || params.brandId || null;
      const deletedLower = (res.deletedName || cleanName).trim().toLowerCase() || targetLower;

      setProducts((prev) =>
        prev.map((p) => {
          const brandLower = (p.brand || '').trim().toLowerCase();
          if (brandLower === deletedLower || (deletedId && p.brandId === deletedId)) {
            return {
              ...p,
              brand: undefined,
              brandId: null,
            };
          }
          return p;
        })
      );

      if (Array.isArray(res.brands)) {
        setSettings((prev) => ({ ...prev, brandsFull: res.brands }));
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error al eliminar la marca.' };
    }
  };

  const handleRenameCategory = async (oldName: string, newName: string) => {
    if (!resolveStorePermissions(settingsRef.current).canManageCatalog) {
      notifyAction('Tu rol Usuario no puede renombrar categorías.', 'error');
      return;
    }
    const prevCategories = categories;
    const prevCategoriesFull = settingsRef.current.categoriesFull;
    setCategories((prev) => prev.map((c) => (c === oldName ? newName : c)));
    setSettings((prev) =>
      Array.isArray(prev.categoriesFull)
        ? {
            ...prev,
            categoriesFull: prev.categoriesFull.map((c) =>
              (c.name || '').trim().toLowerCase() === oldName.trim().toLowerCase()
                ? { ...c, name: newName }
                : c
            ),
          }
        : prev
    );
    try {
      const res = await trackWrite(
        () => syncCategoryRenameToSupabase(oldName, newName, settings.username),
        ['catalog'],
        { skipPostWriteRefetch: true }
      );
      if (res && !res.success) {
        setCategories(prevCategories);
        setSettings((prev) => ({ ...prev, categoriesFull: prevCategoriesFull }));
        notifyAction(res.error || 'No se pudo renombrar la categoría.', 'error');
      }
    } catch (err: any) {
      setCategories(prevCategories);
      setSettings((prev) => ({ ...prev, categoriesFull: prevCategoriesFull }));
      notifyAction(err?.message || 'No se pudo renombrar la categoría.', 'error');
    }
  };

  const handleAddCategory = async (catName: string) => {
    if (!resolveStorePermissions(settingsRef.current).canManageCatalog) {
      notifyAction('Tu rol Usuario no puede crear categorías.', 'error');
      return;
    }
    const clean = catName.trim();
    if (!clean || categories.includes(clean)) return;
    const prevCategories = categories;
    const prevCategoriesFull = settingsRef.current.categoriesFull;
    setCategories((prev) => [...prev, clean]);
    setSettings((prev) => {
      const currentFull = Array.isArray(prev.categoriesFull) ? prev.categoriesFull : [];
      if (currentFull.some((c) => (c.name || '').trim().toLowerCase() === clean.toLowerCase())) {
        return prev;
      }
      return {
        ...prev,
        categoriesFull: [
          ...currentFull,
          {
            id: `cat_local_${currentFull.length}`,
            name: clean,
            sortOrder: currentFull.length,
            isVisible: true,
            imageUrl: null,
          },
        ],
      };
    });
    try {
      const res = await trackWrite(
        () => addCategoryToSupabase(clean, settings.username),
        ['catalog'],
        { skipPostWriteRefetch: true }
      );
      if (!res?.success) {
        setCategories(prevCategories);
        setSettings((prev) => ({ ...prev, categoriesFull: prevCategoriesFull }));
        notifyAction(res?.error || 'No se pudo crear la categoría.', 'error');
        return;
      }
      if (Array.isArray(res.categories) && res.categories.length > 0) {
        setCategories(res.categories.map((c) => c.name));
        setSettings((prev) => ({ ...prev, categoriesFull: res.categories }));
      }
    } catch (err: any) {
      setCategories(prevCategories);
      setSettings((prev) => ({ ...prev, categoriesFull: prevCategoriesFull }));
      notifyAction(err?.message || 'No se pudo crear la categoría.', 'error');
    }
  };

  const handleSaveCatalogOrder = async (orderedCategories: string[], orderedProducts: Product[]) => {
    if (!resolveStorePermissions(settingsRef.current).canManageCatalog) {
      notifyAction('Tu rol Usuario no puede reordenar el catálogo.', 'error');
      return;
    }
    const prevProducts = products;
    const prevCategories = categories;
    const prevCategoriesFull = settingsRef.current.categoriesFull;
    const knownLower = new Set<string>();
    const mergedCats: string[] = [];
    for (const c of [
      ...orderedCategories,
      ...(settingsRef.current.categoriesFull || []).map((cf) => cf.name),
      ...orderedProducts.flatMap((p) => collectProductCategoryNames(p)),
    ]) {
      const clean = (c || '').trim();
      if (!clean) continue;
      const low = clean.toLowerCase();
      if (!knownLower.has(low)) {
        knownLower.add(low);
        mergedCats.push(clean);
      }
    }
    setProducts(orderedProducts);
    setCategories(mergedCats);
    setSettings((prev) => {
      if (!Array.isArray(prev.categoriesFull)) return prev;
      const byLower = new Map(
        prev.categoriesFull.map((c) => [(c.name || '').trim().toLowerCase(), c])
      );
      const reorderedFull: StoreCategoryItem[] = mergedCats.map((catName, idx) => {
        const existing = byLower.get(catName.trim().toLowerCase());
        return existing
          ? { ...existing, name: catName, sortOrder: idx }
          : {
              id: `cat_local_${idx}`,
              name: catName,
              sortOrder: idx,
              isVisible: true,
              imageUrl: null,
              parentId: null,
            };
      });
      return { ...prev, categoriesFull: reorderedFull };
    });
    const targetSlug = settings.username || getActiveSession()?.slug || '';
    try {
      const ok = await trackWrite(
        () => syncCatalogOrderToSupabase(mergedCats, orderedProducts, targetSlug),
        ['catalog'],
        { skipPostWriteRefetch: true }
      );
      if (!ok) {
        setProducts(prevProducts);
        setCategories(prevCategories);
        setSettings((prev) => ({ ...prev, categoriesFull: prevCategoriesFull }));
        notifyAction('No se pudo guardar el orden del catálogo.', 'error');
      }
    } catch (err: any) {
      setProducts(prevProducts);
      setCategories(prevCategories);
      setSettings((prev) => ({ ...prev, categoriesFull: prevCategoriesFull }));
      notifyAction(err?.message || 'No se pudo guardar el orden del catálogo.', 'error');
    }
  };

  const handleDeleteProduct = async (
    id: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!resolveStorePermissions(settingsRef.current).canManageCatalog) {
      notifyAction('Tu rol Usuario no puede eliminar productos del catálogo.', 'error');
      return { success: false, error: 'Permisos insuficientes' };
    }
    const prevProducts = products;
    const prevCategories = categories;
    const prodToDelete = prevProducts.find((p) => p.id === id);
    const nextProducts = prevProducts.filter((p) => p.id !== id);
    setProducts(nextProducts);
    syncLocalCategoriesFromProducts(nextProducts);
    try {
      const delResult = await trackWrite(
        () => deleteProductFromSupabase(id, settings.username),
        ['catalog'],
        { skipPostWriteRefetch: true }
      );
      if (!delResult?.success) {
        setProducts(prevProducts);
        setCategories(prevCategories);
        notifyAction(delResult?.error || 'No se pudo eliminar el producto.', 'error');
        return { success: false, error: delResult?.error || 'No se pudo eliminar el producto.' };
      }
      if (!delResult.mediaCleanedOnServer && prodToDelete) {
        const optionImgs = (prodToDelete.variants || []).flatMap((v) =>
          (v.options || []).flatMap((o) => resolveVariantOptionImages(o))
        );
        const allImgs = [
          ...(prodToDelete.images || []),
          prodToDelete.imageUrl,
          ...optionImgs,
        ].filter(Boolean) as string[];
        allImgs.forEach((imgUrl) => {
          deleteImageFromR2(imgUrl);
        });
      }
      return { success: true };
    } catch (err: any) {
      setProducts(prevProducts);
      setCategories(prevCategories);
      notifyAction(err?.message || 'Error al eliminar el producto.', 'error');
      return { success: false, error: err?.message || 'Error al eliminar el producto.' };
    }
  };

  const handleDeleteProducts = async (
    ids: string[]
  ): Promise<{ success: boolean; error?: string }> => {
    if (!resolveStorePermissions(settingsRef.current).canManageCatalog) {
      notifyAction('Tu rol Usuario no puede eliminar productos del catálogo.', 'error');
      return { success: false, error: 'Permisos insuficientes' };
    }
    const idSet = new Set(ids.filter(Boolean));
    if (idSet.size === 0) return { success: true };
    const prevProducts = products;
    const prodsToDelete = prevProducts.filter((p) => idSet.has(p.id));
    const nextProducts = prevProducts.filter((p) => !idSet.has(p.id));
    setProducts(nextProducts);
    syncLocalCategoriesFromProducts(nextProducts);
    const delResult = await trackWrite(
      () => deleteProductsBulkFromSupabase(Array.from(idSet), settings.username),
      ['catalog'],
      { skipPostWriteRefetch: true }
    );
    if (!delResult?.success) {
      setProducts(prevProducts);
      syncLocalCategoriesFromProducts(prevProducts);
      const errMsg = delResult?.error || 'No se pudieron eliminar los productos.';
      notifyAction(errMsg, 'error');
      return { success: false, error: errMsg };
    }
    if (!delResult.mediaCleanedOnServer && prodsToDelete.length > 0) {
      for (const prodToDelete of prodsToDelete) {
        const optionImgs = (prodToDelete.variants || []).flatMap((v) =>
          (v.options || []).flatMap((o) => resolveVariantOptionImages(o))
        );
        const allImgs = [
          ...(prodToDelete.images || []),
          prodToDelete.imageUrl,
          ...optionImgs,
        ].filter(Boolean) as string[];
        allImgs.forEach((imgUrl) => {
          deleteImageFromR2(imgUrl);
        });
      }
    }
    return { success: true };
  };

  // Salir de una pestaña con cambios sin guardar muestra el modal único de "Cambios sin guardar".
  const buildTargetStateFromTabNav = (tab: MainTab, subtab?: string): DashboardRouteState => {
    if (tab === 'inicio') {
      if (subtab === 'pedidos') {
        return {
          tab: 'inicio',
          subtab: 'pedidos',
          ordersView,
          ordersTab: ordersInitialTab,
          ordersBoardTab,
          orderId: null,
          orderStage: null,
          orderSection: null,
        };
      }
      return { tab: 'inicio', subtab: 'general' };
    }
    if (tab === 'productos') {
      return {
        tab: 'productos',
        subtab: subtab === 'catalogo-visual' ? 'catalogo-visual' : 'mis-productos',
        productAction: null,
        productId: null,
        productVariantSection: null,
        catalogCategory: null,
      };
    }
    if (tab === 'configuracion') {
      const nextSub = subtab || 'cuenta';
      if (nextSub === 'cuenta-api-keys') {
        return {
          tab: 'configuracion',
          subtab: 'cuenta-api-keys',
          businessConfigTab: 'api_keys',
        };
      }
      if (nextSub === 'cuenta') {
        return {
          tab: 'configuracion',
          subtab: 'cuenta',
          businessConfigTab: businessConfigTab === 'api_keys' ? 'cuenta' : businessConfigTab,
        };
      }
      return { tab: 'configuracion', subtab: nextSub, flowNodeId: null };
    }
    if (tab === 'promocionar') {
      return {
        tab: 'promocionar',
        subtab: subtab === 'disenos-impresos' ? 'disenos-impresos' : 'compartir',
      };
    }
    if (tab === 'chatbot') {
      if (subtab === 'canal-whatsapp') {
        return { tab: 'chatbot', subtab, channelSection: null };
      }
      return {
        tab: 'chatbot',
        subtab: 'inbox',
        chatbotFilter: pendingChatbotFilterRef.current || 'all',
        conversationId: null,
        conversationPanel: null,
      };
    }
    if (tab === 'reportes') {
      return { tab: 'reportes', reportsSection: 'principales' };
    }
    if (tab === 'promociones') {
      return { tab: 'promociones', promoFilter, promoAction: null, promoId: null };
    }
    if (tab === 'contactos') {
      return { tab: 'contactos', contactId: null, contactSegmentId: null, contactTab: null };
    }
    if (tab === 'mi-web') {
      return { tab: 'mi-web', miWebRail, miWebDrill: null };
    }
    if (tab === 'integraciones') {
      return {
        tab: 'integraciones',
        integrationsCategory,
        integrationId: null,
        integrationSection: null,
      };
    }
    if (tab === 'planes') {
      return { tab: 'planes', plansCompare };
    }
    if (tab === 'tutoriales') {
      return { tab: 'tutoriales', tutorialId: null };
    }
    if (tab === 'blog') {
      return { tab: 'blog', blogSlug: null };
    }
    return { tab };
  };

  const handleTabChange = (tab: MainTab) => {
    navigateDashboardRoute(buildTargetStateFromTabNav(tab), 'push');
  };

  const handleNavigateToTab = (tab: MainTab, subtab?: string) => {
    navigateDashboardRoute(buildTargetStateFromTabNav(tab, subtab), 'push');
  };

  const handleSidebarSubTabChange = (tab: string, subTab: string) => {
    handleNavigateToTab(tab as MainTab, subTab);
  };

  const handleLocalStockDeduct = (
    deductItems: Array<{
      productId?: string | null;
      quantity: number;
      variantOptionIds?: string[];
      skuId?: string | null;
    }>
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

        const skuQtyMap = new Map<string, number>();
        const optionQtyMap = new Map<string, number>();
        matching.forEach((it) => {
          const qty = Math.max(0, Number(it.quantity || 0));
          if (it.skuId) {
            skuQtyMap.set(it.skuId, (skuQtyMap.get(it.skuId) || 0) + qty);
          }
          (it.variantOptionIds || []).forEach((optId) => {
            optionQtyMap.set(optId, (optionQtyMap.get(optId) || 0) + qty);
          });
        });

        if (skuQtyMap.size > 0 && Array.isArray(nextProd.skus) && nextProd.skus.length > 0) {
          nextProd = {
            ...nextProd,
            skus: nextProd.skus.map((sku) => {
              const sub = skuQtyMap.get(sku.id);
              if (!sub || !sku.manageStock || typeof sku.stockQuantity !== 'number') return sku;
              const nextSkuStock = Math.max(0, sku.stockQuantity - sub);
              return {
                ...sku,
                stockQuantity: nextSkuStock,
                hasStock: nextSkuStock > 0,
              };
            }),
          };
        }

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
                  hasStock: nextOptStock > 0,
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
    opts?: { silentToast?: boolean; skipLocalStockDeduct?: boolean }
  ): Promise<{ success: boolean; order?: Order; error?: string }> => {
    setOrders((prev) => [newOrder, ...prev]);
    const res = await trackWrite(
      () => createOrderInSupabase(newOrder, settings.username),
      ['orders', 'catalog', 'contacts'],
      { skipPostWriteRefetch: true }
    );
    if (!res.success) {
      setOrders((prev) => prev.filter((o) => o.id !== newOrder.id));
      notifyAction(res.error || 'No se pudo guardar el pedido en la base de datos', 'error');
      return { success: false, error: res.error };
    }
    const savedOrder = res.order || newOrder;
    setOrders((prev) => prev.map((o) => (o.id === newOrder.id ? savedOrder : o)));
    if (!opts?.skipLocalStockDeduct && Array.isArray(savedOrder.items) && savedOrder.items.length > 0) {
      handleLocalStockDeduct(
        savedOrder.items.map((it) => ({
          productId: it.productId,
          quantity: it.quantity,
          variantOptionIds: it.variantOptionIds,
          skuId: it.skuId,
        }))
      );
    }
    const now = Date.now();
    sectionLoadedAtRef.current.orders = now;
    sectionLoadedAtRef.current.catalog = now;
    setContactsSyncTick((t) => t + 1);
    if (settings.username && customersLoadedRef.current) {
      void loadCustomersOnDemand(settings.username, true);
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
    (settings.suspensionReason === 'owner_pause' ||
      (!settings.suspensionReason &&
        (settings.disabledReason || '').trim().toLowerCase() === 'tienda pausada temporalmente'));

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
    const onPlatformInvalidate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ scope?: string }>)?.detail;
      if (detail?.scope === 'saas_config') {
        syncSupportConfig(true);
      }
    };
    window.addEventListener('lidini:platform-invalidate', onPlatformInvalidate);
    return () => window.removeEventListener('lidini:platform-invalidate', onPlatformInvalidate);
  }, [isSystemSuspended, isHelpModalOpen]);

  useLiveSync({
    enabled: Boolean(isSystemSuspended || isHelpModalOpen),
    channelName: 'saas-support-live',
    tables: [],
    onSync: () => syncSupportConfig(true),
    syncOnMount: false,
    paused: sseConnected,
    pollMs: 30000,
    safetyPollMs: 120000,
  });

  const hasExceededProductLimit =
    products.some((p) => Boolean(p.isArchived)) ||
    (effectiveProductLimit !== null && products.length > effectiveProductLimit);

  const handleOpenUpgradePlanFromBanner = () => {
    navigateDashboardRoute({ tab: 'planes', plansCompare: false }, 'push');
  };

  if (trackOrderId) {
    return (
      <Suspense fallback={<TabContentSkeleton fullPage />}>
        <OrderTrackingView
          orderId={trackOrderId}
          onGoToApp={() => {
            setTrackOrderId(null);
            window.history.replaceState(null, '', '/');
            resolveRouteRef.current().catch(() => {});
          }}
        />
      </Suspense>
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
  const isContactsTab =
    screen === 'dashboard' &&
    !isSystemSuspended &&
    activeTab === 'contactos';
  const isSellerFlowsTab =
    screen === 'dashboard' &&
    !isSystemSuspended &&
    activeTab === 'configuracion' &&
    settingsSubTab === 'agente-flujos';
  const isImmersiveWorkspace =
    activeTab === 'chatbot' ||
    activeTab === 'caja' ||
    activeTab === 'mi-web' ||
    activeTab === 'contactos' ||
    (activeTab === 'inicio' && inicioSubTab === 'pedidos') ||
    (activeTab === 'productos' && productsSubTab !== 'catalogo-visual') ||
    (activeTab === 'configuracion' && settingsSubTab === 'agente-flujos');

  return (
    <div
      className={`${
        isChatbotTab || isOrdersTab || isMiWebTab || isSellerFlowsTab
          ? 'h-dvh overflow-hidden'
          : isProductsTab || isContactsTab
            ? 'min-h-dvh md:h-dvh md:overflow-hidden'
            : 'min-h-dvh'
      } flex flex-col bg-background text-slate-900 font-sans antialiased selection:bg-emerald-100 selection:text-emerald-900`}
    >
      {isLoggingOut && (
        <div className="fixed inset-0 z-[200] bg-white/90 backdrop-blur-sm flex flex-col items-center justify-center gap-3">
          <Spinner className="size-10 text-[#1e5144]" />
          <p className="text-sm font-semibold text-slate-700">Cerrando sesión...</p>
        </div>
      )}
      {screen === 'dashboard' && isSystemSuspended && (
        <div className="min-h-dvh flex flex-col bg-background">
          <header className="bg-white border-b border-slate-200 px-3.5 sm:px-4 h-13 md:h-12 flex items-center justify-between pt-[env(safe-area-inset-top)] md:pt-0">
            <div className="flex items-center gap-2">
              <span className="text-lg font-black tracking-tight text-[#1b4d3e]">LIDINI</span>
              {settings.businessName && (
                <span className="text-xs font-semibold text-slate-500 truncate max-w-[11.25rem] sm:max-w-xs">
                  • {settings.businessName}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {isUserAdmin && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const currentAdminState = {
                      tab: adminActiveTab,
                      storeId: adminStoreId,
                      storeSection: adminStoreSection,
                    };
                    const canonicalAdmin = adminPathFromState(currentAdminState);
                    window.history.pushState(null, '', canonicalAdmin);
                    setScreen('admin');
                    document.title = getAdminPageTitle(currentAdminState);
                  }}
                  className="text-xs font-bold text-[#1b4d3e] bg-emerald-50 hover:bg-emerald-100 border-emerald-200 rounded-lg"
                >
                  Panel Admin
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleLogout}
                className="text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg"
              >
                Cerrar sesión
              </Button>
            </div>
          </header>

          <main className="flex-1 flex items-center justify-center p-3">
            <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-4 sm:p-5 shadow-sm text-center space-y-3.5">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center text-xl font-bold">
                !
              </div>
              <div className="space-y-1.5">
                <h1 className="text-xl md:text-2xl font-bold text-slate-900">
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
        <Suspense fallback={<CajaPosSkeleton />}>
          <CajaView
            settings={settings}
            products={products}
            orders={orders}
            customers={customers}
            pendingOrdersCount={pendingOrdersCount}
            onNewsSeen={(seenAt) =>
              setSettings((prev) => ({ ...prev, lastSeenNewsAt: seenAt }))
            }
            onClose={() => {
              handleNavigateToTab('inicio', 'pedidos');
            }}
            onEditPaymentMethods={
              resolveStorePermissions(settings).canEditStoreSettings
                ? () => {
                    handleNavigateToTab('configuracion', 'metodos-pago');
                  }
                : () => {}
            }
            onOpenPlans={
              resolveStorePermissions(settings).canAccessPlans
                ? () => handleOpenUpgradePlanFromBanner()
                : undefined
            }
            onOpenHelp={
              resolveStorePermissions(settings).canAccessHelpSupport
                ? () => setIsHelpModalOpen(true)
                : undefined
            }
            onOpenMaya={() => handleNavigateToTab('chatbot', 'inbox')}
            onOpenPendingOrders={() => {
              navigateDashboardRoute(
                {
                  tab: 'inicio',
                  subtab: 'pedidos',
                  ordersView: 'table',
                  ordersTab: 'por-confirmar',
                },
                'push'
              );
            }}
            onCreateOrder={(newOrder) =>
              handleCreateOrder(newOrder, { silentToast: true, skipLocalStockDeduct: true })
            }
            onLocalStockDeduct={handleLocalStockDeduct}
            onCustomerSaved={(savedCust) => {
              customersLoadedRef.current = true;
              setCustomers((prev) => {
                const idx = prev.findIndex((c) => c.id === savedCust.id);
                if (idx >= 0) return prev.map((c, i) => (i === idx ? savedCust : c));
                return [savedCust, ...prev];
              });
              setContactsSyncTick((t) => t + 1);
            }}
            onContactsSynced={(syncedContacts) => {
              customersLoadedRef.current = true;
              setCustomers((prev) =>
                sameJson(prev, syncedContacts) ? prev : syncedContacts
              );
            }}
          onOpenInContacts={(cid) => {
            navigateDashboardRoute(
              { tab: 'contactos', contactId: cid || null },
              'push'
            );
          }}
          onSaveFieldsConfig={async (nextFields: CajaOrderFieldsConfig) => {
            if (!resolveStorePermissions(settingsRef.current).canEditStoreSettings) {
              notifyAction('Tu rol Usuario no puede modificar la configuración de Caja.', 'error');
              return { success: false, error: 'Permisos insuficientes' };
            }
            const targetSlug = settings.username || getActiveSession()?.slug || '';
            const prevFields = {
              cajaAskName: settings.cajaAskName,
              cajaAskEmail: settings.cajaAskEmail,
              cajaAskNote: settings.cajaAskNote,
            };
            setSettings((prev) => ({
              ...prev,
              cajaAskName: nextFields.nombre,
              cajaAskEmail: nextFields.correo,
              cajaAskNote: nextFields.observacion,
            }));
            const res = await trackWrite(() => saveCajaFieldsToDB(targetSlug, nextFields));
            if (!res.success) {
              setSettings((prev) => ({
                ...prev,
                cajaAskName: prevFields.cajaAskName,
                cajaAskEmail: prevFields.cajaAskEmail,
                cajaAskNote: prevFields.cajaAskNote,
              }));
              notifyAction(res.error || 'No se pudo guardar la configuración de Caja', 'error');
            }
            return res;
          }}
          onOpenOrderInTerminados={(ord) => {
            navigateDashboardRoute(
              {
                tab: 'inicio',
                subtab: 'pedidos',
                ordersView: 'table',
                ordersTab: 'terminados',
                orderId: ord.id,
              },
              'push'
            );
          }}
          />
        </Suspense>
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
          onChatbotFilterChange={handleChatbotFilterChange}
          hideMobileBottomNav={
            activeTab === 'mi-web' ||
            (((activeTab === 'chatbot' && chatbotSubTab === 'inbox') ||
              activeTab === 'contactos') &&
              hideMobileBottomNav)
          }
          onOpenPlans={
            resolveStorePermissions(settings).canAccessPlans
              ? handleOpenUpgradePlanFromBanner
              : undefined
          }
          storeSlug={settings.username}
          storeName={settings.businessName}
          userEmail={settings.email}
          accountId={settings.id}
          accessRole={settings.currentUserAccessRole}
          lastSeenNewsAt={settings.lastSeenNewsAt}
          onNewsSeen={(seenAt) =>
            setSettings((prev) => ({ ...prev, lastSeenNewsAt: seenAt }))
          }
          balance={balance}
          pendingCount={pendingRechargesCount}
          pendingOrdersCount={pendingOrdersCount}
          pendingValidationCount={pendingValidationCount}
          notifyNewReceiptsEnabled={Boolean(settings.paymentConfig?.notifyNewReceipts)}
          onOpenValidationPayments={() => {
            navigateDashboardRoute(
              {
                tab: 'inicio',
                subtab: 'pedidos',
                ordersView: 'table',
                ordersTab: 'pagos-por-validar',
              },
              'push'
            );
          }}
          onOpenBalance={() => {
            if (resolveStorePermissions(settingsRef.current).canManageBilling) {
              setIsBalanceModalOpen(true);
            }
          }}
          onNavigateToAdmin={
            isUserAdmin
              ? () => {
                  const currentAdminState = {
                    tab: adminActiveTab,
                    storeId: adminStoreId,
                    storeSection: adminStoreSection,
                  };
                  const canonicalAdmin = adminPathFromState(currentAdminState);
                  window.history.pushState(null, '', canonicalAdmin);
                  setScreen('admin');
                  document.title = getAdminPageTitle(currentAdminState);
                }
              : undefined
          }
          onLogout={handleLogout}
          onOpenHelp={
            resolveStorePermissions(settings).canAccessHelpSupport
              ? () => setIsHelpModalOpen(true)
              : undefined
          }
          onOpenFeedback={() => setIsFeedbackModalOpen(true)}
          onSwitchBusiness={handleOpenBusinessesSelector}
          teamModules={teamModules}
          onUpdateTeamModules={handleUpdateTeamModules}
          banner={
            isStorePlanDeactivated ? (
              <div role="alert" className="mx-4 sm:mx-6 lg:mx-8 mt-3 rounded-2xl border border-[#e55663]/30 bg-white px-4 sm:px-5 py-3 shadow-2xs shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#e55663]/10 text-[#e55663] text-xs md:text-[0.6875rem] font-bold uppercase tracking-wide shrink-0">
                      Plan inactivo
                    </span>
                    <p className="text-sm leading-snug text-slate-700">
                      Tu cuenta ha sido desactivada debido a tu plan actual.{' '}
                      <strong className="font-semibold text-slate-900">
                        ¡Ya está disponible el nuevo{' '}
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs md:text-[0.6875rem] font-bold tracking-wider uppercase bg-[#86efac] text-slate-800 align-middle">
                          PLAN INICIAL
                        </span>
                        !
                      </strong>{' '}
                      Activalo en tu cuenta.
                    </p>
                  </div>
                  {resolveStorePermissions(settings).canManageBilling && (
                    <button
                      type="button"
                      onClick={handleOpenUpgradePlanFromBanner}
                      className="min-h-11 md:min-h-9 px-4 py-2 bg-[#e55663] hover:bg-[#d64552] active:scale-[0.98] text-white font-semibold text-sm md:text-[0.8125rem] rounded-xl shadow-2xs transition-all cursor-pointer select-none whitespace-nowrap shrink-0"
                    >
                      Mejorar Plan
                    </button>
                  )}
                </div>
              </div>
            ) : hasExceededProductLimit ? (
              <div role="alert" className="mx-3 sm:mx-6 lg:mx-8 mt-3 rounded-2xl border border-[#e55663]/30 bg-white px-4 sm:px-5 py-3 shadow-2xs shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#e55663]/10 text-[#e55663] text-xs md:text-[0.6875rem] font-bold uppercase tracking-wide shrink-0">
                      Límite excedido
                    </span>
                    <p className="text-sm leading-snug text-slate-700">
                      <strong className="font-semibold text-slate-900">¡La cantidad de productos cargados excede el límite de tu plan!</strong>{' '}
                      Seguirás visualizándolos en el administrador, pero no en tu tienda.
                    </p>
                  </div>
                  {resolveStorePermissions(settings).canManageBilling && (
                    <button
                      type="button"
                      onClick={handleOpenUpgradePlanFromBanner}
                      className="min-h-11 md:min-h-9 px-4 py-2 bg-[#e55663] hover:bg-[#d64552] active:scale-[0.98] text-white font-semibold text-sm md:text-[0.8125rem] rounded-xl shadow-2xs transition-all cursor-pointer select-none whitespace-nowrap shrink-0"
                    >
                      Mejorar mi plan
                    </button>
                  )}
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
                      : (activeTab === 'productos' && productsSubTab !== 'catalogo-visual') || activeTab === 'contactos'
                        ? 'flex-1 flex flex-col min-h-0 min-w-0 md:overflow-hidden pb-0 md:pb-2'
                        : activeTab === 'configuracion' && settingsSubTab === 'agente-flujos'
                          ? 'flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden pb-0'
                          : 'flex-1 pb-4 md:pb-6'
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
                autoOpenPlanModal={
                  resolveStorePermissions(settings).canAccessPlans ? autoOpenPlanModal : false
                }
                onClearAutoOpenPlanModal={() => setAutoOpenPlanModal(false)}
                onAddTransaction={handleAddTransaction}
                onDeductBalance={handleDeductBalance}
                onOpenBalanceModal={() => {
                  if (resolveStorePermissions(settingsRef.current).canManageBilling) {
                    setIsBalanceModalOpen(true);
                  }
                }}
                orders={orders}
                ordersReady={ordersReady}
                visits={visits}
                subTab={inicioSubTab}
                onSubTabChange={(nextSubTab) =>
                  navigateDashboardRoute({
                    ...getCurrentDashboardState(),
                    tab: 'inicio',
                    subtab: nextSubTab,
                  })
                }
                onOpenCaja={() => handleNavigateToTab('caja')}
                ordersView={ordersView}
                onOrdersViewChange={(view) =>
                  navigateDashboardRoute({
                    ...getCurrentDashboardState(),
                    tab: 'inicio',
                    subtab: 'pedidos',
                    ordersView: view,
                    orderId: null,
                    orderStage: null,
                    orderSection: null,
                  })
                }
                ordersInitialTab={ordersInitialTab}
                onOrdersTabChange={(tab) =>
                  navigateDashboardRoute({
                    ...getCurrentDashboardState(),
                    tab: 'inicio',
                    subtab: 'pedidos',
                    ordersView: 'table',
                    ordersTab: tab,
                    orderId: null,
                    orderStage: null,
                    orderSection: null,
                  })
                }
                ordersBoardTab={ordersBoardTab}
                onOrdersBoardTabChange={(bTab) =>
                  navigateDashboardRoute({
                    ...getCurrentDashboardState(),
                    tab: 'inicio',
                    subtab: 'pedidos',
                    ordersView: 'board',
                    ordersBoardTab: bTab,
                    orderId: null,
                    orderStage: null,
                    orderSection: null,
                  })
                }
                focusOrderId={focusOrderId}
                onClearFocusOrder={() => setFocusOrderId(null)}
                routeOrderId={orderId}
                routeOrderStage={orderStage}
                routeOrderSection={orderSection}
                onOrderRouteChange={(params, mode) =>
                  navigateDashboardRoute(
                    {
                      ...getCurrentDashboardState(),
                      tab: 'inicio',
                      subtab: 'pedidos',
                      ...params,
                    },
                    mode ?? 'push'
                  )
                }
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
                  const res = await trackWrite(
                    () =>
                      updateOrderStatusInBackend(orderId, {
                        ...payload,
                        actor: settings.businessName || settings.email || 'Admin',
                      }),
                    ['orders'],
                    { skipPostWriteRefetch: true }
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
                  const res = await trackWrite(
                    () =>
                      patchOrderInBackend(orderId, {
                        ...payload,
                        actor: settings.businessName || settings.email || 'Admin',
                      }),
                    ['orders'],
                    { skipPostWriteRefetch: true }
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
                  const res = await trackWrite(
                    () =>
                      bulkUpdateOrderStatusInBackend(orderIds, {
                        ...payload,
                        actor: settings.businessName || settings.email || 'Admin',
                      }),
                    ['orders'],
                    { skipPostWriteRefetch: true }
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
                  if (!resolveStorePermissions(settingsRef.current).canDeleteOrders) {
                    notifyAction('Tu rol Usuario no puede eliminar pedidos.', 'error');
                    return { success: false, error: 'Tu rol Usuario no puede eliminar pedidos.' };
                  }
                  const prevOrder = orders.find((o) => o.id === orderId);
                  if (prevOrder && getEffectiveWorkflowStage(prevOrder) === 'finalizado') {
                    notifyAction('Un pedido finalizado es de solo vista y no se puede eliminar.', 'error');
                    return { success: false, error: 'Un pedido finalizado es de solo vista y no se puede eliminar.' };
                  }
                  setOrders((prev) => prev.filter((o) => o.id !== orderId));
                  const res = await trackWrite(
                    () => deleteOrderFromSupabase(orderId, settings.username),
                    ['orders'],
                    { skipPostWriteRefetch: true }
                  );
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
                  const slug = settings.username;
                  const allowsCustomDomain =
                    Boolean(newSub?.planIsActive ?? true) &&
                    !newSub?.isCancelled &&
                    getCustomDomainPlanAllowance(
                      newSub?.planConfigName || newSub?.planName || newSub?.planConfigId
                    ).limit > 0;
                  if (!allowsCustomDomain && slug) {
                    const currentDomains = loadWorkspaceConfig(slug).business.domains;
                    if (Array.isArray(currentDomains.customDomains) && currentDomains.customDomains.length > 0) {
                      setStoreDomainsLocally(slug, {
                        ...currentDomains,
                        canonicalRedirect: false,
                        customDomains: [],
                      });
                    }
                    setSettings((prev) =>
                      Array.isArray(prev.domains)
                        ? {
                            ...prev,
                            domains: prev.domains.filter((d) => d.tipo !== 'personalizado'),
                          }
                        : prev
                    );
                  }
                  if (slug) {
                    const sections: StoreSectionKey[] = resolveStorePermissions(settingsRef.current).canManageBilling
                      ? ['core', 'settings', 'balance', 'catalog']
                      : ['core', 'settings', 'catalog'];
                    void fetchStoreSections(slug, sections)
                      .then((partial) => {
                        if (!partial) return;
                        applyPartialSectionsPayload(partial);
                      })
                      .catch(() => {});
                    void syncStoreDomainsToWorkspace(slug).catch(() => {});
                  }
                }}
                onOnlinePaymentGenerated={(orderId, payment: OrderOnlinePaymentSummary) => {
                  setOrders((prev) =>
                    prev.map((o) => {
                      if (o.id !== orderId) return o;
                      const prevList = Array.isArray(o.onlinePayments) ? o.onlinePayments : [];
                      const nextList = [
                        payment,
                        ...prevList.filter(
                          (p) => p.id !== payment.id && p.mpOrderId !== payment.mpOrderId
                        ),
                      ];
                      return { ...o, onlinePayments: nextList };
                    })
                  );
                }}
              />
            )}
            <Suspense
              fallback={
                activeTab === 'chatbot' && chatbotSubTab === 'inbox' ? (
                  <ChatbotSplitSkeleton />
                ) : activeTab === 'productos' && productsSubTab !== 'catalogo-visual' ? (
                  <ProductsTableSkeleton />
                ) : activeTab === 'contactos' ? (
                  <ContactsTableSkeleton />
                ) : activeTab === 'configuracion' ? (
                  <SettingsFormSkeleton />
                ) : (
                  <TabContentSkeleton />
                )
              }
            >
              {activeTab === 'productos' && productsSubTab === 'catalogo-visual' && (
                <CatalogoVisualView
                  products={products}
                  categories={categories}
                  settings={settings}
                  routeSection={catalogCategory}
                  onSectionChange={(sec) =>
                    navigateDashboardRoute({
                      tab: 'productos',
                      subtab: 'catalogo-visual',
                      catalogCategory: sec,
                    })
                  }
                  onBackToProducts={() => handleNavigateToTab('productos', 'mis-productos')}
                  onOpenMiWeb={
                    resolveStorePermissions(settings).canAccessMiWeb
                      ? () => handleNavigateToTab('mi-web')
                      : () => {}
                  }
                />
              )}
              {activeTab === 'productos' && productsSubTab !== 'catalogo-visual' && (
                <ProductsView
                  products={products}
                  catalogReady={catalogReady}
                  categories={categories}
                  categoriesFull={settings.categoriesFull}
                  brandsFull={settings.brandsFull}
                  subscription={subscription}
                  storeSlug={settings.username || getActiveSession()?.slug || ''}
                  accessRole={settings.currentUserAccessRole}
                  moduleMayoristas={Boolean(settings.moduleMayoristas)}
                  currency={settings.currency || 'PEN'}
                  onOpenPlanModal={
                    resolveStorePermissions(settings).canManageBilling
                      ? () => {
                          setAutoOpenPlanModal(true);
                          handleNavigateToTab('inicio', 'general');
                        }
                      : undefined
                  }
                  onAddProduct={handleAddProduct}
                  onUpdateProduct={handleUpdateProduct}
                  onDeleteProduct={handleDeleteProduct}
                  onDeleteProducts={handleDeleteProducts}
                  onUpdateProducts={handleUpdateProducts}
                  onUpdateCategory={handleUpdateCategory}
                  onCreateCategory={handleCreateCategory}
                  onDeleteCategory={handleDeleteCategory}
                  onRenameCategory={handleRenameCategory}
                  onAddCategory={handleAddCategory}
                  onCreateBrand={handleCreateBrand}
                  onUpdateBrand={handleUpdateBrand}
                  onDeleteBrand={handleDeleteBrand}
                  onSaveCatalogOrder={handleSaveCatalogOrder}
                  routeProductAction={productAction}
                  routeProductId={productId}
                  routeVariantSection={productVariantSection}
                  onVariantSectionChange={(sec) =>
                    navigateDashboardRoute({
                      tab: 'productos',
                      subtab: 'mis-productos',
                      productAction: 'variants',
                      productId,
                      productVariantSection: sec,
                    })
                  }
                  routeCategoryFilter={
                    productsSubTab === 'mis-productos' && !productAction ? catalogCategory : undefined
                  }
                  onCategoryFilterChange={(cat) =>
                    navigateDashboardRoute({
                      tab: 'productos',
                      subtab: 'mis-productos',
                      productAction: null,
                      productId: null,
                      productVariantSection: null,
                      catalogCategory: cat,
                    })
                  }
                  onRouteProductChange={(act, pId, mode, opts) =>
                    navigateDashboardRoute(
                      {
                        tab: 'productos',
                        subtab: 'mis-productos',
                        productAction: act,
                        productId: pId ?? null,
                        productVariantSection:
                          act === 'variants' && pId === productId ? productVariantSection : null,
                        catalogCategory: act ? null : catalogCategory,
                      },
                      mode ?? 'push',
                      opts
                    )
                  }
                />
              )}
              {resolveStorePermissions(settings).canAccessReports && activeTab === 'reportes' && (
                <ReportsView
                  orders={orders}
                  visits={visits}
                  products={products}
                  categories={categories}
                  storeSlug={settings.username}
                  currency={settings.currency}
                  activeSection={reportsSection}
                  onSectionChange={(sec) =>
                    navigateDashboardRoute({
                      tab: 'reportes',
                      reportsSection: sec,
                    })
                  }
                />
              )}
              {resolveStorePermissions(settings).isManagerOrOwner && activeTab === 'configuracion' && (
                <SettingsView
                  settings={settings}
                  currentUserEmail={userAccountEmail}
                  onUpdateSettings={handleUpdateSettings}
                  onSyncModulesState={(patch) => {
                    setSettings((prev) => ({ ...prev, ...patch }));
                  }}
                  onNavigateToProducts={() => handleNavigateToTab('productos', 'mis-productos')}
                  defaultSubTab={settingsSubTab}
                  onActiveSubTabChange={(sub) => {
                    if (sub === 'cuenta-api-keys') {
                      navigateDashboardRoute({
                        tab: 'configuracion',
                        subtab: 'cuenta-api-keys',
                        businessConfigTab: 'api_keys',
                        flowNodeId: null,
                      });
                    } else if (sub === 'cuenta') {
                      navigateDashboardRoute({
                        tab: 'configuracion',
                        subtab: 'cuenta',
                        businessConfigTab: businessConfigTab === 'api_keys' ? 'cuenta' : businessConfigTab,
                        flowNodeId: null,
                      });
                    } else {
                      navigateDashboardRoute({
                        tab: 'configuracion',
                        subtab: sub,
                        flowNodeId: sub === 'agente-flujos' ? flowNodeId : null,
                      });
                    }
                  }}
                  businessConfigTab={businessConfigTab}
                  onBusinessConfigTabChange={(bcTab) =>
                    navigateDashboardRoute({
                      tab: 'configuracion',
                      subtab: bcTab === 'api_keys' ? 'cuenta-api-keys' : 'cuenta',
                      businessConfigTab: bcTab,
                      flowNodeId: null,
                    })
                  }
                  routeFlowNodeId={flowNodeId}
                  onFlowNodeChange={(nodeId) =>
                    navigateDashboardRoute({
                      tab: 'configuracion',
                      subtab: 'agente-flujos',
                      flowNodeId: nodeId,
                    })
                  }
                  products={products}
                  sellerActive={teamModules.sellerActive}
                  onToggleSellerActive={(next) => void handleUpdateTeamModules({ sellerActive: next })}
                  onLogout={handleLogout}
                  onOpenWhatsAppChannel={() => handleNavigateToTab('chatbot', 'canal-whatsapp')}
                  orders={orders}
                  onOnlinePaymentGenerated={(orderId, payment: OrderOnlinePaymentSummary) => {
                    setOrders((prev) =>
                      prev.map((o) => {
                        if (o.id !== orderId) return o;
                        const prevList = Array.isArray(o.onlinePayments) ? o.onlinePayments : [];
                        const nextList = [
                          payment,
                          ...prevList.filter(
                            (p) => p.id !== payment.id && p.mpOrderId !== payment.mpOrderId
                          ),
                        ];
                        return { ...o, onlinePayments: nextList };
                      })
                    );
                  }}
                  onMercadoPagoStatusSync={(patch) => {
                    setSettings((prev) => {
                      const baseCfg = prev.paymentConfig || {
                        onlinePaymentEnabled: false,
                        mercadoPagoConnected: false,
                        mercadoPagoAccountLabel: '',
                        mercadoPagoConnectedAt: null,
                        manualMethods: [],
                        qrAttachmentEnabled: false,
                        qrImages: [],
                        notifyNewReceipts: false,
                        notifyBuyerRejection: true,
                      };
                      return {
                        ...prev,
                        paymentConfig: {
                          ...baseCfg,
                          mercadoPagoConnected: patch.mercadoPagoConnected,
                          mercadoPagoAccountLabel: patch.mercadoPagoAccountLabel,
                          mercadoPagoConnectedAt: patch.mercadoPagoConnectedAt,
                          onlinePaymentEnabled:
                            patch.onlinePaymentEnabled !== undefined
                              ? patch.onlinePaymentEnabled
                              : patch.mercadoPagoConnected
                                ? baseCfg.onlinePaymentEnabled
                                : false,
                        },
                      };
                    });
                    sectionLoadedAtRef.current.payment = Date.now();
                  }}
                />
              )}
              {resolveStorePermissions(settings).canAccessPromotions && activeTab === 'promocionar' && (
                <PromoteView
                  settings={settings}
                  subTab={promoteSubTab}
                  onSubTabChange={(sub) =>
                    navigateDashboardRoute({ tab: 'promocionar', subtab: sub })
                  }
                />
              )}
              {resolveStorePermissions(settings).canAccessPromotions && activeTab === 'promociones' && (
                <PromotionsView
                  settings={settings}
                  products={products}
                  categories={categories}
                  statusTab={promoFilter}
                  onStatusTabChange={(st) =>
                    navigateDashboardRoute({
                      tab: 'promociones',
                      promoFilter: st,
                      promoAction: null,
                      promoId: null,
                    })
                  }
                  routeAction={promoAction}
                  routePromoId={promoId}
                  onRouteActionChange={(act, pId) =>
                    navigateDashboardRoute({
                      tab: 'promociones',
                      promoFilter,
                      promoAction: act,
                      promoId: pId ?? null,
                    })
                  }
                />
              )}
              {activeTab === 'contactos' && (
                <ContactsView
                  settings={settings}
                  balance={balance}
                  externalSyncTick={contactsSyncTick}
                  onContactsSynced={(syncedContacts) => {
                    customersLoadedRef.current = true;
                    setCustomers((prev) =>
                      sameJson(prev, syncedContacts) ? prev : syncedContacts
                    );
                  }}
                  selectedContactId={contactId}
                  onSelectedContactChange={(cid) =>
                    navigateDashboardRoute({
                      tab: 'contactos',
                      contactSegmentId,
                      contactId: cid,
                      contactTab: cid ? contactTab : null,
                    })
                  }
                  selectedSegmentId={contactSegmentId}
                  onSelectedSegmentChange={(segId, opts) =>
                    navigateDashboardRoute({
                      tab: 'contactos',
                      contactSegmentId: segId,
                      contactId: opts?.clearContact ? null : contactId,
                      contactTab: opts?.clearContact ? null : contactTab,
                    })
                  }
                  selectedContactTab={contactTab}
                  onSelectedContactTabChange={(cTab) =>
                    navigateDashboardRoute({
                      tab: 'contactos',
                      contactSegmentId,
                      contactId,
                      contactTab: cTab,
                    })
                  }
                  onMobileDetailOpenChange={setHideMobileBottomNav}
                  onOpenConversation={(phoneOrId) => {
                    setTargetChatPhone(phoneOrId);
                    handleNavigateToTab('chatbot', 'inbox');
                  }}
                  onOpenWhatsAppChannel={
                    resolveStorePermissions(settings).canAccessWhatsappChannel
                      ? () => {
                          handleNavigateToTab('chatbot', 'canal-whatsapp');
                        }
                      : undefined
                  }
                  onOpenOrderFromContact={(ord) => {
                    const stage = (ord.workflowStage || '').toLowerCase();
                    const targetTab: OrderTableTab =
                      stage === 'entregado' ||
                      stage === 'finalizado' ||
                      stage === 'cancelado' ||
                      stage === 'rechazado'
                        ? 'terminados'
                        : stage === 'en_preparacion' ||
                            stage === 'listo_para_envio' ||
                            stage === 'enviado'
                          ? 'en-curso'
                          : 'por-confirmar';
                    navigateDashboardRoute({
                      tab: 'inicio',
                      subtab: 'pedidos',
                      ordersView: 'table',
                      ordersTab: targetTab,
                      orderId: ord.id,
                    });
                  }}
                />
              )}
              {resolveStorePermissions(settings).canAccessPlans && activeTab === 'planes' && (
                <PlansView
                  settings={settings}
                  subscription={subscription}
                  products={products}
                  userBalance={balance}
                  showComparison={plansCompare}
                  onShowComparisonChange={(open) =>
                    navigateDashboardRoute({ tab: 'planes', plansCompare: open })
                  }
                  onAddTransaction={handleAddTransaction}
                  onDeductBalance={handleDeductBalance}
                  onOpenBalanceModal={() => setIsBalanceModalOpen(true)}
                  onOpenHelp={() => setIsHelpModalOpen(true)}
                  onUpdateSubscription={(newSub) => {
                    setSubscription(newSub);
                    const slug = settings.username;
                    const allowsCustomDomain =
                      Boolean(newSub?.planIsActive ?? true) &&
                      !newSub?.isCancelled &&
                      getCustomDomainPlanAllowance(
                        newSub?.planConfigName || newSub?.planName || newSub?.planConfigId
                      ).limit > 0;
                    if (!allowsCustomDomain && slug) {
                      const currentDomains = loadWorkspaceConfig(slug).business.domains;
                      if (Array.isArray(currentDomains.customDomains) && currentDomains.customDomains.length > 0) {
                        setStoreDomainsLocally(slug, {
                          ...currentDomains,
                          canonicalRedirect: false,
                          customDomains: [],
                        });
                      }
                      setSettings((prev) =>
                        Array.isArray(prev.domains)
                          ? {
                              ...prev,
                              domains: prev.domains.filter((d) => d.tipo !== 'personalizado'),
                            }
                          : prev
                      );
                    }
                    if (slug) {
                      void fetchStoreSections(slug, ['core', 'settings', 'balance', 'catalog'])
                        .then((partial) => {
                          if (!partial) return;
                          applyPartialSectionsPayload(partial);
                        })
                        .catch(() => {});
                      void syncStoreDomainsToWorkspace(slug).catch(() => {});
                    }
                  }}
                />
              )}
              {activeTab === 'chatbot' && (
                <ChatbotView
                  settings={settings}
                  products={products}
                  orders={orders}
                  customers={customers}
                  sellerActive={teamModules.sellerActive}
                  onCreateOrder={handleCreateOrder}
                  viewMode={
                    resolveStorePermissions(settings).canAccessWhatsappChannel
                      ? chatbotSubTab
                      : 'inbox'
                  }
                  onViewModeChange={(mode) =>
                    navigateDashboardRoute({
                      tab: 'chatbot',
                      subtab: mode,
                      ...(mode === 'inbox' ? { chatbotFilter } : {}),
                      conversationId: null,
                      conversationPanel: null,
                      channelSection: null,
                    })
                  }
                  inboxFilter={chatbotFilter}
                  onInboxFilterChange={handleChatbotFilterChange}
                  onMobileThreadOpenChange={setHideMobileBottomNav}
                  onOrderCreated={() => void syncStoreSections(['orders', 'contacts'])}
                  onNavigateToProducts={() => handleNavigateToTab('productos')}
                  onNavigateToAgentSection={
                    resolveStorePermissions(settings).canConfigureSellerAgent
                      ? (subTab) => handleNavigateToTab('configuracion', subTab)
                      : undefined
                  }
                  initialConversationPhone={targetChatPhone}
                  onConsumeInitialConversationPhone={() => setTargetChatPhone(null)}
                  routeConversationId={conversationId}
                  routeConversationPanel={conversationPanel}
                  onRouteConversationChange={(convId, panel, mode) =>
                    navigateDashboardRoute(
                      {
                        tab: 'chatbot',
                        subtab: 'inbox',
                        chatbotFilter,
                        conversationId: convId,
                        conversationPanel: convId ? panel ?? null : null,
                      },
                      mode ?? 'push'
                    )
                  }
                  channelSection={channelSection}
                  onChannelSectionChange={(sec, mode) =>
                    navigateDashboardRoute(
                      {
                        tab: 'chatbot',
                        subtab: 'canal-whatsapp',
                        channelSection: sec,
                      },
                      mode ?? 'push'
                    )
                  }
                />
              )}
              {resolveStorePermissions(settings).canAccessIntegrations && activeTab === 'integraciones' && (
                <IntegrationsView
                  settings={settings}
                  category={integrationsCategory}
                  integrationId={integrationId}
                  integrationSection={integrationSection}
                  onCategoryChange={(cat) =>
                    navigateDashboardRoute({
                      tab: 'integraciones',
                      integrationsCategory: cat,
                      integrationId: null,
                      integrationSection: null,
                    })
                  }
                  onIntegrationRouteChange={(next) =>
                    navigateDashboardRoute({
                      tab: 'integraciones',
                      integrationsCategory: next.category ?? integrationsCategory,
                      integrationId:
                        next.integrationId !== undefined ? next.integrationId : integrationId,
                      integrationSection:
                        next.integrationSection !== undefined
                          ? next.integrationSection
                          : integrationSection,
                    })
                  }
                  onNavigateToTab={(t, st) => handleNavigateToTab(t, st)}
                  onOpenHelp={() => setIsHelpModalOpen(true)}
                />
              )}
              {resolveStorePermissions(settings).canAccessMiWeb && activeTab === 'mi-web' && (
                <MiWebView
                  settings={settings}
                  activeRail={miWebRail}
                  drill={miWebDrill}
                  onRouteChange={(rail, drill) =>
                    navigateDashboardRoute({ tab: 'mi-web', miWebRail: rail, miWebDrill: drill })
                  }
                  onUpdateSettings={(nextSettings) => {
                    const prevUsername = settingsRef.current.username;
                    if (
                      nextSettings.username &&
                      prevUsername &&
                      nextSettings.username.toLowerCase().trim() !== prevUsername.toLowerCase().trim()
                    ) {
                      applyStoreUsernameChange(
                        prevUsername,
                        nextSettings.username,
                        nextSettings.id || settingsRef.current.id
                      );
                    }
                    setSettings(nextSettings);
                    if (nextSettings.categoriesFull) {
                      setCategories(nextSettings.categoriesFull.map((c) => c.name));
                    }
                  }}
                  onSaveStoreSlug={async (nextSlug) => {
                    const res = await handleUpdateSettings({ username: nextSlug });
                    return {
                      success: res.success,
                      error: res.error,
                      newUsername: res.newUsername,
                    };
                  }}
                  onSavePaymentConfig={async (nextPaymentConfig) => {
                    const res = await handleUpdateSettings({ paymentConfig: nextPaymentConfig });
                    return Boolean(res?.success);
                  }}
                  onBackToHome={() => handleNavigateToTab('inicio')}
                  onNavigateToSettings={(subTab) => handleNavigateToTab('configuracion', subTab)}
                  onNavigateToPlans={() => handleNavigateToTab('planes')}
                  subscriptionPlanKey={
                    isFreePlan || isStorePlanDeactivated
                      ? 'gratuito'
                      : subscription?.planKey ||
                        subscription?.planConfigId ||
                        subscription?.planName ||
                        'gratuito'
                  }
                  onOpenHelp={() => setIsHelpModalOpen(true)}
                />
              )}
              {activeTab === 'tutoriales' && (
                <TutorialesView
                  selectedTutorialId={tutorialId}
                  onSelectTutorial={(id) =>
                    navigateDashboardRoute({ tab: 'tutoriales', tutorialId: id }, 'push')
                  }
                />
              )}
              {activeTab === 'blog' && (
                <BlogView
                  selectedSlug={blogSlug}
                  onSelectSlug={(slug) =>
                    navigateDashboardRoute({ tab: 'blog', blogSlug: slug }, 'push')
                  }
                />
              )}
            </Suspense>
          </main>
        </DashboardLayout>
      )}

      <Suspense fallback={<AuthScreenSkeleton />}>
        {screen === 'invite' && (
          <InviteView
            loading={inviteLoading}
            error={inviteError}
            alreadyAccepted={inviteAlreadyAccepted}
            preview={invitePreview}
            currentUserEmail={userAccountEmail || getActiveSession()?.email || null}
            isAuthenticated={Boolean(userAccountEmail || getActiveSession()?.email)}
            isAccepting={isAcceptingInvite}
            onAccept={() => {
              void tryAcceptPendingInviteAndEnter(inviteToken);
            }}
            onReject={() => {
              void handleRejectInviteFromView();
            }}
            onCreateAccount={() => {
              const activeToken = inviteToken || getPendingInviteToken();
              if (activeToken) setPendingInviteToken(activeToken);
              handleNavigateToSignup();
            }}
            onSignIn={() => {
              const activeToken = inviteToken || getPendingInviteToken();
              if (activeToken) setPendingInviteToken(activeToken);
              void handleNavigateToLogin();
            }}
            onSwitchAccount={() => {
              void handleInviteSwitchAccount();
            }}
            onGoHome={() => {
              clearPendingInviteToken();
              setInviteToken(null);
              setInvitePreview(null);
              if (userAccountEmail || getActiveSession()?.email) {
                handleOpenBusinessesSelector();
              } else {
                void handleNavigateToLogin();
              }
            }}
          />
        )}

        {screen === 'signup' && (
          <SignupView
            onSuccess={handleUserSignupSuccess}
            onGoogleSuccess={handleLoginSuccess}
            onNavigateToLogin={handleNavigateToLogin}
            initialEmail={invitePreview?.invitedEmail || ''}
            invitePreview={invitePreview}
          />
        )}

        {screen === 'capture-phone' && (
          <CapturePhoneView
            initialPhone={getActiveSession()?.phone || ''}
            initialCountryCode={getActiveSession()?.phoneCountryCode || '+51'}
            onSuccess={() => {
              const sess = getActiveSession();
              if (sess?.hasCompletedOnboarding) {
                window.history.pushState(null, '', '/crear-negocio');
                setScreen('create-organization');
                document.title = 'Sobre tu negocio · Lidini';
              } else {
                window.history.pushState(null, '', buildWelcomeFormPath(1));
                setScreen('welcome-form');
                document.title = 'Configuración (1/6) · Lidini';
              }
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onLogout={handleLogout}
          />
        )}

        {screen === 'welcome-form' && (
          <WelcomeSurveyView
            initialStep={getWelcomeFormStepFromLocation()}
            onCompleted={() => {
              setIsCreatingAdditionalBusiness(false);
              window.history.pushState(null, '', '/crear-negocio');
              setScreen('create-organization');
              document.title = 'Sobre tu negocio · Lidini';
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {(screen === 'create-organization' || screen === 'create-store') && (
          <CreateOrganizationView
            accountEmail={oauthPendingEmail || userAccountEmail || getActiveSession()?.email || settings.email}
            isCreatingAdditionalBusiness={isCreatingAdditionalBusiness}
            canGoBackToBusinesses={userBusinesses.length > 0 || isUserAdmin}
            hasOwnedBusiness={
              userBusinesses.some(
                (b) => b.accessType === 'owner' || b.accessRole === 'Propietario'
              ) || Boolean(storeCreationQuota && storeCreationQuota.ownedStoreCount > 0)
            }
            storeCreationQuota={storeCreationQuota}
            onSuccess={handleCreateStoreSuccess}
            onBackToBusinesses={() => {
              setIsCreatingAdditionalBusiness(false);
              setOauthPendingEmail(null);
              window.history.pushState(null, '', '/negocios');
              setScreen('businesses');
              document.title = 'Selecciona una cuenta · Lidini';
            }}
          />
        )}

        {screen === 'businesses' && (
          <BusinessesView
            businesses={userBusinesses}
            userEmail={userAccountEmail || getActiveSession()?.email || settings.email}
            isAdmin={isUserAdmin}
            isLoading={isRefreshingBusinesses}
            loadError={businessesLoadError}
            storeCreationQuota={storeCreationQuota}
            onSelectBusiness={handleSelectBusiness}
            onRespondInvitation={handleRespondInvitation}
            onCreateBusiness={handleCreateBusinessFromSelector}
            onRetryLoad={refreshBusinessesList}
            onOpenAdmin={
              isUserAdmin
                ? () => {
                    const currentAdminState = {
                      tab: adminActiveTab,
                      storeId: adminStoreId,
                      storeSection: adminStoreSection,
                    };
                    const canonicalAdmin = adminPathFromState(currentAdminState);
                    window.history.pushState(null, '', canonicalAdmin);
                    setScreen('admin');
                    document.title = getAdminPageTitle(currentAdminState);
                  }
                : undefined
            }
            onLogout={handleLogout}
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

        {screen === 'oauth-authorize' && <CustomerOAuthAuthorizeView />}

        {screen === 'mcp-oauth-authorize' && (
          <McpOAuthAuthorizeView
            onNavigateToLogin={(nextFullUrl) => {
              window.history.pushState(null, '', buildLoginWithNextUrl(nextFullUrl));
              setScreen('login');
              document.title = 'Iniciar sesión · Lidini';
            }}
          />
        )}

        {screen === 'login' && (
          <LoginView
            onSuccess={handleLoginSuccess}
            onAdminSuccess={handleAdminLoginSuccess}
            onNavigateToSignup={handleNavigateToSignup}
            initialEmail={invitePreview?.invitedEmail || ''}
            invitePreview={invitePreview}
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
      </Suspense>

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
            <span className="flex-1 text-sm md:text-[0.8125rem] font-medium leading-snug text-white">
              {authNotice.text}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => setAuthNotice(null)}
              aria-label="Cerrar aviso"
              className="-mr-1 rounded-lg text-white/60 hover:text-white hover:bg-white/10 shrink-0"
            >
              <IoCloseOutline className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}

      {screen === 'admin' && (
        <Suspense fallback={<AdminShellSkeleton />}>
          <AdminPortalView
            activeTab={adminActiveTab}
            selectedStoreId={adminStoreId}
            selectedStoreSection={adminStoreSection}
            onTabChange={(nextAdminTab) => {
              const nextAdminState = {
                tab: nextAdminTab,
                storeId: nextAdminTab === 'tiendas' ? adminStoreId : null,
                storeSection: nextAdminTab === 'tiendas' ? adminStoreSection : null,
              };
              const canonicalAdmin = adminPathFromState(nextAdminState);
              setAdminActiveTab(nextAdminTab);
              if (nextAdminTab !== 'tiendas') {
                setAdminStoreId(null);
                setAdminStoreSection(null);
              }
              currentCanonicalUrlRef.current = canonicalAdmin;
              if (normPath(window.location.pathname) !== canonicalAdmin) {
                window.history.pushState(null, '', canonicalAdmin);
              }
              document.title = getAdminPageTitle(nextAdminState);
            }}
            onStoreRouteChange={(nextStoreId, nextStoreSection) => {
              const nextAdminState = {
                tab: 'tiendas' as AdminTabId,
                storeId: nextStoreId,
                storeSection: nextStoreId ? nextStoreSection ?? null : null,
              };
              const canonicalAdmin = adminPathFromState(nextAdminState);
              setAdminActiveTab('tiendas');
              setAdminStoreId(nextStoreId);
              setAdminStoreSection(nextStoreId ? nextStoreSection ?? null : null);
              currentCanonicalUrlRef.current = canonicalAdmin;
              if (normPath(window.location.pathname) !== canonicalAdmin) {
                window.history.pushState(null, '', canonicalAdmin);
              }
              document.title = getAdminPageTitle(nextAdminState);
            }}
            onNavigateToCatalog={handleNavigateToCatalog}
            onNavigateToLogin={() => {
              const currentAdminPath = adminPathFromState({
                tab: adminActiveTab,
                storeId: adminStoreId,
                storeSection: adminStoreSection,
              });
              const loginUrl = buildLoginWithNextUrl(currentAdminPath);
              window.history.pushState(null, '', loginUrl);
              setScreen('login');
              document.title = 'Iniciar sesión · Lidini';
            }}
            onLogout={handleLogout}
          />
        </Suspense>
      )}

      {!isSystemSuspended && isBalanceModalOpen && (
        <Suspense fallback={null}>
          <BalanceModal
            isOpen={isBalanceModalOpen}
            onClose={() => setIsBalanceModalOpen(false)}
            balance={balance}
            transactions={transactions}
            onAddTransaction={handleAddTransaction}
            onAddBalance={handleAddBalance}
          />
        </Suspense>
      )}

      {/* Help Modal */}
      <Dialog open={isHelpModalOpen} onOpenChange={setIsHelpModalOpen}>
        <DialogContent className="md:max-w-sm rounded-2xl p-4 text-xs gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center text-xl font-bold">
            💬
          </div>
          <DialogHeader>
            <DialogTitle className="text-base md:text-[0.9375rem] font-bold text-slate-900">
              Centro de Ayuda LIDINI
            </DialogTitle>
            <DialogDescription className="text-sm md:text-xs text-slate-600">
              ¿Necesitas soporte técnico o tienes dudas con tu tienda? Estamos listos para ayudarte vía WhatsApp oficial.
            </DialogDescription>
          </DialogHeader>
          {supportWhatsapp.replace(/\D/g, '') ? (
            <a
              href={`https://wa.me/${supportWhatsapp.replace(/\D/g, '')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-11 md:min-h-9 p-2.5 bg-emerald-50/70 hover:bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-900 text-sm md:text-xs font-medium flex items-center justify-between transition-colors"
            >
              <span>WhatsApp de Soporte</span>
              <span className="font-bold">{supportWhatsapp}</span>
            </a>
          ) : supportConfigLoaded ? (
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-600 text-sm md:text-xs">
              Aún no se ha configurado un número de WhatsApp de soporte en la plataforma.
            </div>
          ) : (
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3">
              <Skeleton className="w-32 h-3.5 rounded" />
              <Skeleton className="w-20 h-3.5 rounded" />
            </div>
          )}
          <DialogFooter className="pt-1">
            <Button
              type="button"
              size="sm"
              onClick={() => setIsHelpModalOpen(false)}
              className="px-4 py-1.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-lg text-sm md:text-xs"
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Global Feedback Modal ("Comparte tu sugerencia") */}
      <Dialog open={isFeedbackModalOpen} onOpenChange={setIsFeedbackModalOpen}>
        <DialogContent className="md:max-w-[30rem] rounded-2xl p-4 sm:p-5 gap-2.5">
          <DialogHeader className="pr-6">
            <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
              Comparte tu sugerencia
            </DialogTitle>
            <DialogDescription className="text-sm md:text-[0.8125rem] text-slate-500 leading-snug">
              ¡Ayúdanos a mejorar LIDINI! Leemos cada mensaje para seguir mejorando.
            </DialogDescription>
          </DialogHeader>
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
            <Label htmlFor="global-feedback-textarea" className="block text-sm md:text-[0.78125rem] font-semibold text-slate-800 mb-1.5">
              Tu sugerencia
            </Label>
            <Textarea
              id="global-feedback-textarea"
              value={globalFeedbackText}
              onChange={(e) => setGlobalFeedbackText(e.target.value)}
              placeholder="Cuéntanos qué te gustaría mejorar o qué te gustaría ver..."
              rows={4}
              className="p-3 text-base md:text-sm bg-white rounded-xl border-2 border-[#164e43]/35 focus-visible:border-[#164e43] focus-visible:ring-[#10b981]/20 resize-y text-slate-900 placeholder:text-slate-400"
              required
            />
            <DialogFooter className="gap-2 mt-3.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsFeedbackModalOpen(false)}
                className="px-3.5 py-1.5 text-sm md:text-[0.8125rem] font-semibold text-slate-700 border-slate-200 rounded-xl"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={globalFeedbackSent || !globalFeedbackText.trim()}
                className="px-4 py-1.5 text-sm md:text-[0.8125rem] font-semibold text-white bg-[#164e43] hover:bg-[#123e35] rounded-xl"
              >
                {globalFeedbackSent ? '¡Enviado!' : 'Enviar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {screen === 'dashboard' &&
        !isSystemSuspended &&
        !isImmersiveWorkspace &&
        resolveStorePermissions(settings).canAccessSeller && (
        <Suspense fallback={null}>
          <TestSellerMayaWidget
            settings={settings}
            products={products}
            sellerActive={teamModules.sellerActive}
            onToggleSellerActive={(next) => void handleUpdateTeamModules({ sellerActive: next })}
            hideMobileLauncher={activeTab === 'configuracion' && settingsSubTab === 'agente-flujos'}
            onPublishSettings={async () => {
              await handleUpdateSettings({ lastPublishedAt: new Date().toISOString() });
            }}
            onNavigate={(tab, subTab) => handleNavigateToTab(tab, subTab)}
          />
        </Suspense>
      )}

      <ActionToastHost />
      <OfflineIndicator />
      <AppUpdateBanner />
    </div>
  );
}
