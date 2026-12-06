import { isAdminPath, stateFromPath } from '../routing/dashboardRoutes';

const TAB_LOADERS: Record<string, () => Promise<unknown>> = {
  productos: () => import('../views/ProductsView'),
  promociones: () => import('../views/PromotionsView'),
  contactos: () => import('../views/ContactsView'),
  planes: () => import('../views/PlansView'),
  reportes: () => import('../views/ReportsView'),
  configuracion: () => import('../views/SettingsView'),
  promocionar: () => import('../views/PromoteView'),
  chatbot: () => import('../views/ChatbotView'),
  'mi-web': () => import('../views/MiWebView'),
  integraciones: () => import('../views/IntegrationsView'),
  caja: () => import('../views/CajaView'),
};

const SETTINGS_SUBTAB_LOADERS: Record<string, () => Promise<unknown>> = {
  'vendedor-resumen': () => import('../views/settings/SellerOverviewView'),
  'informacion-general': () => import('../views/settings/TuNegocioView'),
  'envios-plazos': () => import('../views/settings/EnviosYPlazosView'),
  'metodos-pago': () => import('../views/settings/MetodosDePagoView'),
  'agente-personalidad': () => import('../views/settings/SellerAgentSubViews'),
  'agente-mensajes': () => import('../views/settings/SellerAgentSubViews'),
  'agente-flujos': () => import('../views/settings/SellerAgentSubViews'),
  'vendedor-recordatorios': () => import('../views/settings/SellerRecordatoriosView'),
  'vendedor-faq': () => import('../views/settings/SellerFaqTemplatesView'),
  cuenta: () => import('../views/settings/BusinessConfigView'),
  'cuenta-api-keys': () => import('../views/settings/BusinessConfigView'),
};

export function preloadActiveRouteChunk(pathname: string): void {
  try {
    const clean = pathname.replace(/\/+$/, '').toLowerCase() || '/';
    if (clean === '/mcp/oauth/authorize' || clean.startsWith('/mcp/oauth/authorize/')) {
      void import('../views/McpOAuthAuthorizeView').catch(() => {});
      return;
    }
    if (clean === '/track' || clean.startsWith('/track/')) {
      void import('../views/OrderTrackingView').catch(() => {});
      return;
    }
    if (
      clean === '/invitacion' ||
      clean.startsWith('/invitacion/') ||
      clean === '/invite' ||
      clean.startsWith('/invite/')
    ) {
      void import('../views/InviteView').catch(() => {});
      return;
    }
    if (
      clean === '/negocios' ||
      clean.startsWith('/negocios/') ||
      clean === '/cuentas' ||
      clean === '/businesses'
    ) {
      void import('../views/BusinessesView').catch(() => {});
      return;
    }
    if (clean === '/welcome' || clean.startsWith('/welcome/')) {
      void import('../views/WelcomeView').catch(() => {});
      return;
    }
    if (clean === '/capture-phone' || clean.startsWith('/capture-phone/')) {
      void import('../views/onboarding/CapturePhoneView').catch(() => {});
      return;
    }
    if (clean === '/welcome-form' || clean.startsWith('/welcome-form/')) {
      void import('../views/onboarding/WelcomeSurveyView').catch(() => {});
      return;
    }
    if (
      clean === '/create-organization' ||
      clean.startsWith('/create-organization/') ||
      clean === '/crear-negocio' ||
      clean === '/crear-tienda'
    ) {
      void import('../views/onboarding/CreateOrganizationView').catch(() => {});
      return;
    }
    if (isAdminPath(pathname)) {
      void import('../views/admin/AdminPortalView').catch(() => {});
      return;
    }
    const st = stateFromPath(pathname);
    if (!st) return;

    if (st.tab === 'inicio' && st.subtab === 'pedidos') {
      void import('../views/orders/PedidosModule').catch(() => {});
      return;
    }

    const loader =
      st.tab === 'productos' && st.subtab === 'catalogo-visual'
        ? () => import('../views/ExtraChannelsAndCatalogView')
        : TAB_LOADERS[st.tab];
    if (loader) void loader().catch(() => {});

    if (st.tab === 'configuracion' && st.subtab) {
      const subLoader = SETTINGS_SUBTAB_LOADERS[st.subtab];
      if (subLoader) void subLoader().catch(() => {});
    }
  } catch {}
}

