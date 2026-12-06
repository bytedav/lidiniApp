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
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
    deviceMemory?: number;
  };
  if (nav.connection?.saveData) return; // respetar el modo "ahorro de datos"
  const effType = nav.connection?.effectiveType;
  if (effType === 'slow-2g' || effType === '2g' || effType === '3g') return;
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2) return;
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

  // 2) Conversaciones y Promociones cuando el hilo principal esté libre (sin saturar boot con /api/contacts completo).
  runWhenIdle(() => {
    window.setTimeout(() => {
      void import('../views/ChatbotView')
        .then((m) => m.prefetchChatbotInbox(storeSlug, storeId))
        .catch(() => {});
    }, 600);

    window.setTimeout(() => {
      void import('../views/PromotionsView')
        .then((m) => m.prefetchPromotionsData(storeSlug))
        .catch(() => {});
    }, 1500);
  });
}
