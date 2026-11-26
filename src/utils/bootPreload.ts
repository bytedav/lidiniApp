import { stateFromPath } from '../routing/dashboardRoutes';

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

export function preloadActiveRouteChunk(pathname: string): void {
  try {
    const st = stateFromPath(pathname);
    if (!st) return;
    const loader = st.tab === 'productos' && st.subtab === 'catalogo-visual'
      ? () => import('../views/ExtraChannelsAndCatalogView')
      : TAB_LOADERS[st.tab];
    if (loader) void loader().catch(() => {});
  } catch {}
}
