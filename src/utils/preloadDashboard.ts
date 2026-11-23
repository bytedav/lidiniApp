// Precarga en segundo plano (cuando el navegador está libre) de los módulos y datos de las vistas
// principales del panel. Así, la primera visita a cada pestaña no muestra esqueleto de carga.

type IdleFn = (cb: () => void) => void;

const runWhenIdle: IdleFn = (cb) => {
  const w = window as Window & {
    requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof w.requestIdleCallback === 'function') {
    w.requestIdleCallback(cb, { timeout: 4000 });
  } else {
    window.setTimeout(cb, 1500);
  }
};

const preloadedSlugs = new Set<string>();

export function preloadDashboardViews(storeSlug: string, storeId: string): void {
  if (typeof window === 'undefined' || !storeSlug || preloadedSlugs.has(storeSlug)) return;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return; // respetar el modo "ahorro de datos"
  preloadedSlugs.add(storeSlug);

  // 1) Módulos (JS) de las vistas: mismas rutas que usa React.lazy en App.tsx.
  runWhenIdle(() => {
    void Promise.allSettled([
      import('../views/ProductsView'),
      import('../views/SettingsView'),
      import('../views/ReportsView'),
      import('../views/CajaView'),
      import('../views/MiWebView'),
      import('../views/PlansView'),
      import('../views/PromoteView'),
      import('../views/IntegrationsView'),
      import('../views/ExtraChannelsAndCatalogView'),
    ]);
  });

  // 2) Módulos de Chatbot/Contactos/Promociones primero; datos pesados escalonados tras el arranque inicial.
  runWhenIdle(() => {
    window.setTimeout(() => {
      void import('../views/ChatbotView')
        .then((m) => m.prefetchChatbotInbox(storeSlug, storeId))
        .catch(() => {});
    }, 2200);
    window.setTimeout(() => {
      void import('../views/ContactsView')
        .then((m) => m.prefetchContactsData(storeSlug))
        .catch(() => {});
      void import('../views/PromotionsView')
        .then((m) => m.prefetchPromotionsData(storeSlug))
        .catch(() => {});
    }, 3800);
  });
}
