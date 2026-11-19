import type React from 'react';
import type {
  ConfiguracionSubTab,
  InicioSubTab,
  MainTab,
  PromocionarSubTab,
  TeamModulesConfig,
} from '../types';
import type { ExtraChannelKey } from '../views/ExtraChannelsAndCatalogView';
import type { OrderBoardTab, OrderTableTab } from '../views/orders/orderHelpers';
import type { BusinessConfigTabId } from '../views/settings/BusinessConfigView';

export const DASHBOARD_BASE = '/dashboard';
export const ADMIN_BASE = '/admin';

export type ProductsSubTab = 'mis-productos' | 'catalogo-visual';
export type ChatbotSubTab = 'inbox' | 'canal-whatsapp' | ExtraChannelKey;
export type ChatbotInboxFilter = 'all' | 'unattended' | 'sales';
export type ReportsSection = 'principales' | 'meta_ads';
export type CampaignsSubTab = 'campanas' | 'plantillas';
export type PromotionsStatusTab = 'todas' | 'activas' | 'programadas' | 'pausadas';
export type IntegrationsCategorySlug =
  | 'todas'
  | 'ecommerce'
  | 'erp'
  | 'pagos'
  | 'envios'
  | 'marketing'
  | 'canal';
export type MiWebRail = 'diseno' | 'portada' | 'secciones' | 'ajustes';
export type MiWebDrill =
  | 'diseno-estilo'
  | 'diseno-colores'
  | 'diseno-letra'
  | 'diseno-logo'
  | 'sec-categorias'
  | 'sec-nosotros'
  | 'sec-revendedor'
  | 'sec-como-comprar'
  | 'sec-contacto'
  | 'aj-enlace'
  | 'aj-entregas'
  | 'aj-pago'
  | 'aj-canales'
  | 'aj-dominio'
  | 'aj-cambios'
  | 'aj-textos';

export type AdminTabId =
  | 'resumen'
  | 'tiendas'
  | 'recargas'
  | 'chatbot'
  | 'planes'
  | 'novedades'
  | 'feedbacks'
  | 'auditoria'
  | 'configuracion';

export interface DashboardRouteState {
  tab: MainTab;
  subtab?: string;
  chatbotFilter?: ChatbotInboxFilter;
  ordersView?: 'table' | 'board';
  ordersTab?: OrderTableTab;
  ordersBoardTab?: OrderBoardTab;
  businessConfigTab?: BusinessConfigTabId;
  reportsSection?: ReportsSection;
  campaignsTab?: CampaignsSubTab;
  campaignsAction?: 'new-campaign' | 'new-template' | null;
  promoFilter?: PromotionsStatusTab;
  promoAction?: 'new' | 'edit' | null;
  promoId?: string | null;
  contactId?: string | null;
  miWebRail?: MiWebRail;
  miWebDrill?: MiWebDrill | null;
  integrationsCategory?: IntegrationsCategorySlug;
  plansCompare?: boolean;
}

const VALID_MAIN_TABS = new Set<MainTab>([
  'inicio',
  'caja',
  'productos',
  'promociones',
  'contactos',
  'comentarios',
  'campanas',
  'mi-web',
  'planes',
  'reportes',
  'configuracion',
  'promocionar',
  'chatbot',
  'integraciones',
]);

const VALID_ORDERS_TABLE_TABS = new Set<OrderTableTab>([
  'por-confirmar',
  'en-curso',
  'terminados',
]);

const VALID_ORDERS_BOARD_TABS = new Set<OrderBoardTab>([
  'por-confirmar',
  'en-curso',
  'completados',
  'cancelados',
]);

const VALID_PRODUCTS_SUBTABS = new Set<ProductsSubTab>([
  'mis-productos',
  'catalogo-visual',
]);

const VALID_PROMOCIONAR_SUBTABS = new Set<PromocionarSubTab>([
  'compartir',
  'disenos-impresos',
]);

const VALID_CONFIGURACION_SUBTABS = new Set<ConfiguracionSubTab>([
  'vendedor-resumen',
  'informacion-general',
  'envios-plazos',
  'cuenta',
  'cuenta-api-keys',
  'metodos-pago',
  'agente-personalidad',
  'agente-mensajes',
  'agente-flujos',
  'vendedor-recordatorios',
  'vendedor-faq',
  'vendedor-plantillas',
]);

const CHANNEL_SLUG_TO_SUBTAB: Record<string, ChatbotSubTab> = {
  whatsapp: 'canal-whatsapp',
  instagram: 'canal-instagram',
  messenger: 'canal-messenger',
  tiktok: 'canal-tiktok',
  telegram: 'canal-telegram',
  'chat-web': 'canal-chatweb',
  'meta-ads': 'canal-metaads',
};

const CHANNEL_SUBTAB_TO_SLUG: Record<string, string> = {
  'canal-whatsapp': 'whatsapp',
  'canal-instagram': 'instagram',
  'canal-messenger': 'messenger',
  'canal-tiktok': 'tiktok',
  'canal-telegram': 'telegram',
  'canal-chatweb': 'chat-web',
  'canal-metaads': 'meta-ads',
};

const SELLER_SLUG_TO_SUBTAB: Record<string, ConfiguracionSubTab> = {
  'tu-negocio': 'informacion-general',
  envios: 'envios-plazos',
  'metodos-pago': 'metodos-pago',
  recordatorios: 'vendedor-recordatorios',
  'preguntas-frecuentes': 'vendedor-faq',
  plantillas: 'vendedor-plantillas',
};

const SELLER_SUBTAB_TO_SLUG: Record<string, string> = {
  'vendedor-resumen': '',
  'informacion-general': 'tu-negocio',
  'envios-plazos': 'envios',
  'metodos-pago': 'metodos-pago',
  'vendedor-recordatorios': 'recordatorios',
  'vendedor-faq': 'preguntas-frecuentes',
  'vendedor-plantillas': 'plantillas',
};

const AGENT_SLUG_TO_SUBTAB: Record<string, ConfiguracionSubTab> = {
  personalidad: 'agente-personalidad',
  mensajes: 'agente-mensajes',
  flujos: 'agente-flujos',
};

const AGENT_SUBTAB_TO_SLUG: Record<string, string> = {
  'agente-personalidad': 'personalidad',
  'agente-mensajes': 'mensajes',
  'agente-flujos': 'flujos',
};

const BUSINESS_CONFIG_SLUG_TO_TAB: Record<string, BusinessConfigTabId> = {
  miembros: 'miembros',
  modulos: 'modulos',
  maya: 'maya',
  notificaciones: 'notificaciones',
  'metodos-pago': 'metodos_pago',
  'api-keys': 'api_keys',
};

const BUSINESS_CONFIG_TAB_TO_SLUG: Record<BusinessConfigTabId, string> = {
  cuenta: '',
  miembros: 'miembros',
  modulos: 'modulos',
  maya: 'maya',
  notificaciones: 'notificaciones',
  metodos_pago: 'metodos-pago',
  api_keys: 'api-keys',
};

const MI_WEB_DRILL_TO_SEGMENTS: Record<MiWebDrill, [MiWebRail, string]> = {
  'diseno-estilo': ['diseno', 'estilo'],
  'diseno-colores': ['diseno', 'colores'],
  'diseno-letra': ['diseno', 'letra'],
  'diseno-logo': ['diseno', 'logo'],
  'sec-categorias': ['secciones', 'categorias'],
  'sec-nosotros': ['secciones', 'nosotros'],
  'sec-revendedor': ['secciones', 'revendedor'],
  'sec-como-comprar': ['secciones', 'como-comprar'],
  'sec-contacto': ['secciones', 'contacto'],
  'aj-enlace': ['ajustes', 'enlace'],
  'aj-entregas': ['ajustes', 'entregas'],
  'aj-pago': ['ajustes', 'pago'],
  'aj-canales': ['ajustes', 'canales'],
  'aj-dominio': ['ajustes', 'dominio'],
  'aj-cambios': ['ajustes', 'cambios'],
  'aj-textos': ['ajustes', 'textos'],
};

const MI_WEB_SEGMENTS_TO_DRILL: Record<string, MiWebDrill> = {
  'diseno/estilo': 'diseno-estilo',
  'diseno/colores': 'diseno-colores',
  'diseno/letra': 'diseno-letra',
  'diseno/logo': 'diseno-logo',
  'secciones/categorias': 'sec-categorias',
  'secciones/nosotros': 'sec-nosotros',
  'secciones/revendedor': 'sec-revendedor',
  'secciones/como-comprar': 'sec-como-comprar',
  'secciones/contacto': 'sec-contacto',
  'ajustes/enlace': 'aj-enlace',
  'ajustes/entregas': 'aj-entregas',
  'ajustes/pago': 'aj-pago',
  'ajustes/canales': 'aj-canales',
  'ajustes/dominio': 'aj-dominio',
  'ajustes/cambios': 'aj-cambios',
  'ajustes/textos': 'aj-textos',
};

export const INTEGRATIONS_CAT_LABEL_TO_SLUG: Record<string, IntegrationsCategorySlug> = {
  Todas: 'todas',
  'E-commerce': 'ecommerce',
  ERP: 'erp',
  Pagos: 'pagos',
  Envíos: 'envios',
  Marketing: 'marketing',
  Canal: 'canal',
};

export const INTEGRATIONS_SLUG_TO_CAT_LABEL: Record<
  IntegrationsCategorySlug,
  'Todas' | 'E-commerce' | 'ERP' | 'Pagos' | 'Envíos' | 'Marketing' | 'Canal'
> = {
  todas: 'Todas',
  ecommerce: 'E-commerce',
  erp: 'ERP',
  pagos: 'Pagos',
  envios: 'Envíos',
  marketing: 'Marketing',
  canal: 'Canal',
};

const VALID_INTEGRATIONS_SLUGS = new Set<IntegrationsCategorySlug>([
  'todas',
  'ecommerce',
  'erp',
  'pagos',
  'envios',
  'marketing',
  'canal',
]);

const VALID_PROMO_FILTERS = new Set<PromotionsStatusTab>([
  'todas',
  'activas',
  'programadas',
  'pausadas',
]);

const VALID_ADMIN_TABS = new Set<AdminTabId>([
  'resumen',
  'tiendas',
  'recargas',
  'chatbot',
  'planes',
  'novedades',
  'feedbacks',
  'auditoria',
  'configuracion',
]);

const ADMIN_TAB_TITLES: Record<AdminTabId, string> = {
  resumen: 'Resumen',
  tiendas: 'Empresas',
  recargas: 'Recargas',
  chatbot: 'Chatbot WA',
  planes: 'Tarifas y Planes',
  novedades: 'Novedades',
  feedbacks: 'Feedbacks',
  auditoria: 'Auditoría',
  configuracion: 'Configuración',
};

interface TabRouteMeta {
  title: string;
  subtabTitles?: Record<string, string>;
}

export const DASHBOARD_ROUTE_TABLE: Record<MainTab, TabRouteMeta> = {
  inicio: {
    title: 'Inicio',
    subtabTitles: {
      general: 'Inicio',
      pedidos: 'Pedidos',
    },
  },
  caja: {
    title: 'Caja',
  },
  productos: {
    title: 'Productos',
    subtabTitles: {
      'mis-productos': 'Productos',
      'catalogo-visual': 'Catálogo visual',
    },
  },
  promociones: {
    title: 'Promociones',
  },
  contactos: {
    title: 'Contactos',
  },
  comentarios: {
    title: 'Comentarios',
  },
  campanas: {
    title: 'Campañas',
  },
  'mi-web': {
    title: 'Mi web',
  },
  planes: {
    title: 'Planes y precios',
  },
  reportes: {
    title: 'Métricas',
  },
  configuracion: {
    title: 'Configuración',
    subtabTitles: {
      'vendedor-resumen': 'Vendedor',
      'informacion-general': 'Tu negocio · Vendedor',
      'envios-plazos': 'Envíos y plazos · Vendedor',
      cuenta: 'Configuración',
      'cuenta-api-keys': 'Claves API · Configuración',
      'metodos-pago': 'Métodos de pago · Vendedor',
      'agente-personalidad': 'Personalidad · Agente AI',
      'agente-mensajes': 'Mensajes · Agente AI',
      'agente-flujos': 'Flujos y Reglas · Agente AI',
      'vendedor-recordatorios': 'Recordatorios · Vendedor',
      'vendedor-faq': 'Preguntas frecuentes · Vendedor',
      'vendedor-plantillas': 'Plantillas · Vendedor',
    },
  },
  promocionar: {
    title: 'Promocionar',
    subtabTitles: {
      compartir: 'Promocionar',
      'disenos-impresos': 'Diseños impresos · Promocionar',
    },
  },
  chatbot: {
    title: 'Conversaciones',
    subtabTitles: {
      inbox: 'Conversaciones',
      'canal-whatsapp': 'WhatsApp · Canales',
      'canal-instagram': 'Instagram · Canales',
      'canal-messenger': 'Messenger · Canales',
      'canal-tiktok': 'TikTok · Canales',
      'canal-telegram': 'Telegram · Canales',
      'canal-chatweb': 'Chat web · Canales',
      'canal-metaads': 'Meta Ads · Canales',
    },
  },
  integraciones: {
    title: 'Integraciones',
  },
};

export const getFallbackDashboardState = (): DashboardRouteState => ({
  tab: 'inicio',
  subtab: 'general',
});

export const normalizePathname = (pathname: string): string =>
  pathname.replace(/\/+$/, '') || '/';

export const isDashboardPath = (pathname: string): boolean => {
  const norm = normalizePathname(pathname).toLowerCase();
  return norm === DASHBOARD_BASE || norm.startsWith(`${DASHBOARD_BASE}/`);
};

export const isAdminPath = (pathname: string): boolean => {
  const norm = normalizePathname(pathname).toLowerCase();
  return norm === ADMIN_BASE || norm.startsWith(`${ADMIN_BASE}/`);
};

export function pathFromState(state: DashboardRouteState): string {
  const safeTab: MainTab = VALID_MAIN_TABS.has(state.tab) ? state.tab : 'inicio';

  switch (safeTab) {
    case 'inicio': {
      if (state.subtab === 'pedidos') {
        if (state.ordersView === 'board') {
          const bTab = state.ordersBoardTab || 'por-confirmar';
          if (bTab !== 'por-confirmar' && VALID_ORDERS_BOARD_TABS.has(bTab)) {
            return `${DASHBOARD_BASE}/pedidos/tablero/${bTab}`;
          }
          return `${DASHBOARD_BASE}/pedidos/tablero`;
        }
        const tTab = state.ordersTab || 'por-confirmar';
        if (tTab !== 'por-confirmar' && VALID_ORDERS_TABLE_TABS.has(tTab)) {
          return `${DASHBOARD_BASE}/pedidos/${tTab}`;
        }
        return `${DASHBOARD_BASE}/pedidos`;
      }
      return `${DASHBOARD_BASE}/inicio`;
    }

    case 'caja':
      return `${DASHBOARD_BASE}/caja`;

    case 'productos': {
      if (state.subtab === 'catalogo-visual') {
        return `${DASHBOARD_BASE}/productos/catalogo-visual`;
      }
      return `${DASHBOARD_BASE}/productos`;
    }

    case 'chatbot': {
      if (state.subtab && state.subtab !== 'inbox') {
        const channelSlug = CHANNEL_SUBTAB_TO_SLUG[state.subtab];
        if (channelSlug) {
          return `${DASHBOARD_BASE}/canales/${channelSlug}`;
        }
      }
      if (state.chatbotFilter === 'unattended') {
        return `${DASHBOARD_BASE}/conversaciones/no-atendidas`;
      }
      if (state.chatbotFilter === 'sales') {
        return `${DASHBOARD_BASE}/conversaciones/ventas`;
      }
      return `${DASHBOARD_BASE}/conversaciones`;
    }

    case 'configuracion': {
      const sub = (state.subtab || 'cuenta') as ConfiguracionSubTab;
      if (sub === 'cuenta' || sub === 'cuenta-api-keys') {
        if (sub === 'cuenta-api-keys' || state.businessConfigTab === 'api_keys') {
          return `${DASHBOARD_BASE}/configuracion/api-keys`;
        }
        const bcSlug = state.businessConfigTab
          ? BUSINESS_CONFIG_TAB_TO_SLUG[state.businessConfigTab]
          : '';
        return bcSlug
          ? `${DASHBOARD_BASE}/configuracion/${bcSlug}`
          : `${DASHBOARD_BASE}/configuracion`;
      }
      if (sub === 'vendedor-resumen') {
        return `${DASHBOARD_BASE}/vendedor`;
      }
      const agentSlug = AGENT_SUBTAB_TO_SLUG[sub];
      if (agentSlug) {
        return `${DASHBOARD_BASE}/vendedor/agente/${agentSlug}`;
      }
      const sellerSlug = SELLER_SUBTAB_TO_SLUG[sub];
      if (sellerSlug) {
        return `${DASHBOARD_BASE}/vendedor/${sellerSlug}`;
      }
      return `${DASHBOARD_BASE}/vendedor/tu-negocio`;
    }

    case 'comentarios':
      return `${DASHBOARD_BASE}/comentarios`;

    case 'campanas': {
      if (state.campaignsTab === 'plantillas') {
        return state.campaignsAction === 'new-template'
          ? `${DASHBOARD_BASE}/campanas/plantillas/nueva`
          : `${DASHBOARD_BASE}/campanas/plantillas`;
      }
      if (state.campaignsAction === 'new-campaign') {
        return `${DASHBOARD_BASE}/campanas/nueva`;
      }
      return `${DASHBOARD_BASE}/campanas`;
    }

    case 'mi-web': {
      if (state.miWebDrill && MI_WEB_DRILL_TO_SEGMENTS[state.miWebDrill]) {
        const [rail, drillSeg] = MI_WEB_DRILL_TO_SEGMENTS[state.miWebDrill];
        return `${DASHBOARD_BASE}/mi-web/${rail}/${drillSeg}`;
      }
      if (state.miWebRail && state.miWebRail !== 'diseno') {
        return `${DASHBOARD_BASE}/mi-web/${state.miWebRail}`;
      }
      return `${DASHBOARD_BASE}/mi-web`;
    }

    case 'promociones': {
      if (state.promoAction === 'new') {
        return `${DASHBOARD_BASE}/promociones/nueva`;
      }
      if (state.promoAction === 'edit' && state.promoId) {
        return `${DASHBOARD_BASE}/promociones/editar/${encodeURIComponent(state.promoId)}`;
      }
      if (
        state.promoFilter &&
        state.promoFilter !== 'todas' &&
        VALID_PROMO_FILTERS.has(state.promoFilter)
      ) {
        return `${DASHBOARD_BASE}/promociones/${state.promoFilter}`;
      }
      return `${DASHBOARD_BASE}/promociones`;
    }

    case 'contactos': {
      if (state.contactId) {
        return `${DASHBOARD_BASE}/contactos/${encodeURIComponent(state.contactId)}`;
      }
      return `${DASHBOARD_BASE}/contactos`;
    }

    case 'reportes': {
      if (state.reportsSection === 'meta_ads') {
        return `${DASHBOARD_BASE}/metricas/meta-ads`;
      }
      return `${DASHBOARD_BASE}/metricas`;
    }

    case 'integraciones': {
      if (
        state.integrationsCategory &&
        state.integrationsCategory !== 'todas' &&
        VALID_INTEGRATIONS_SLUGS.has(state.integrationsCategory)
      ) {
        return `${DASHBOARD_BASE}/integraciones/${state.integrationsCategory}`;
      }
      return `${DASHBOARD_BASE}/integraciones`;
    }

    case 'promocionar': {
      if (state.subtab === 'disenos-impresos') {
        return `${DASHBOARD_BASE}/promocionar/disenos-impresos`;
      }
      return `${DASHBOARD_BASE}/promocionar`;
    }

    case 'planes': {
      if (state.plansCompare) {
        return `${DASHBOARD_BASE}/planes/comparar`;
      }
      return `${DASHBOARD_BASE}/planes`;
    }

    default:
      return `${DASHBOARD_BASE}/inicio`;
  }
}

export const DEFAULT_DASHBOARD_PATH = pathFromState(getFallbackDashboardState());

export function stateFromPath(pathname: string): DashboardRouteState | null {
  const normRaw = normalizePathname(pathname);
  const norm = normRaw.toLowerCase();
  if (norm === DASHBOARD_BASE) {
    return getFallbackDashboardState();
  }
  if (!norm.startsWith(`${DASHBOARD_BASE}/`)) {
    return null;
  }

  const rawRest = normRaw.slice(DASHBOARD_BASE.length + 1);
  const rawSegments = rawRest.split('/').filter(Boolean);
  const segments = rawSegments.map((s) => s.toLowerCase());
  if (segments.length === 0) {
    return getFallbackDashboardState();
  }

  const [seg0, seg1, seg2, ...overflow] = segments;
  if (overflow.length > 0) {
    return null;
  }

  switch (seg0) {
    case 'inicio': {
      if (!seg1 || seg1 === 'general') {
        if (seg2) return null;
        return { tab: 'inicio', subtab: 'general' };
      }
      // Alias de compatibilidad: /dashboard/inicio/pedidos/*
      if (seg1 === 'pedidos') {
        if (!seg2 || seg2 === 'por-confirmar') {
          return { tab: 'inicio', subtab: 'pedidos', ordersView: 'table', ordersTab: 'por-confirmar' };
        }
        if (VALID_ORDERS_TABLE_TABS.has(seg2 as OrderTableTab)) {
          return { tab: 'inicio', subtab: 'pedidos', ordersView: 'table', ordersTab: seg2 as OrderTableTab };
        }
      }
      return null;
    }

    case 'pedidos': {
      if (!seg1 || seg1 === 'por-confirmar') {
        if (seg2) return null;
        return {
          tab: 'inicio',
          subtab: 'pedidos',
          ordersView: 'table',
          ordersTab: 'por-confirmar',
        };
      }
      if (VALID_ORDERS_TABLE_TABS.has(seg1 as OrderTableTab)) {
        if (seg2) return null;
        return {
          tab: 'inicio',
          subtab: 'pedidos',
          ordersView: 'table',
          ordersTab: seg1 as OrderTableTab,
        };
      }
      if (seg1 === 'tablero') {
        if (!seg2 || seg2 === 'por-confirmar') {
          return {
            tab: 'inicio',
            subtab: 'pedidos',
            ordersView: 'board',
            ordersBoardTab: 'por-confirmar',
          };
        }
        if (VALID_ORDERS_BOARD_TABS.has(seg2 as OrderBoardTab)) {
          return {
            tab: 'inicio',
            subtab: 'pedidos',
            ordersView: 'board',
            ordersBoardTab: seg2 as OrderBoardTab,
          };
        }
      }
      return null;
    }

    case 'caja': {
      if (seg1 || seg2) return null;
      return { tab: 'caja' };
    }

    case 'productos': {
      if (seg2) return null;
      if (!seg1 || seg1 === 'mis-productos') {
        return { tab: 'productos', subtab: 'mis-productos' };
      }
      if (VALID_PRODUCTS_SUBTABS.has(seg1 as ProductsSubTab)) {
        return { tab: 'productos', subtab: seg1 };
      }
      return null;
    }

    case 'conversaciones': {
      if (seg2) return null;
      if (!seg1 || seg1 === 'todas') {
        return { tab: 'chatbot', subtab: 'inbox', chatbotFilter: 'all' };
      }
      if (seg1 === 'no-atendidas') {
        return { tab: 'chatbot', subtab: 'inbox', chatbotFilter: 'unattended' };
      }
      if (seg1 === 'ventas') {
        return { tab: 'chatbot', subtab: 'inbox', chatbotFilter: 'sales' };
      }
      return null;
    }

    case 'canales': {
      if (seg2) return null;
      if (!seg1) {
        return { tab: 'chatbot', subtab: 'canal-whatsapp' };
      }
      const mapped = CHANNEL_SLUG_TO_SUBTAB[seg1];
      if (mapped) {
        return { tab: 'chatbot', subtab: mapped };
      }
      return null;
    }

    // Alias de compatibilidad: /dashboard/chatbot/*
    case 'chatbot': {
      if (seg2) return null;
      if (!seg1 || seg1 === 'inbox') {
        return { tab: 'chatbot', subtab: 'inbox', chatbotFilter: 'all' };
      }
      if (seg1.startsWith('canal-') && CHANNEL_SUBTAB_TO_SLUG[seg1]) {
        return { tab: 'chatbot', subtab: seg1 };
      }
      return null;
    }

    case 'vendedor': {
      if (!seg1) {
        if (seg2) return null;
        return { tab: 'configuracion', subtab: 'vendedor-resumen' };
      }
      if (seg1 === 'agente') {
        if (!seg2) {
          return { tab: 'configuracion', subtab: 'agente-personalidad' };
        }
        const agentSubtab = AGENT_SLUG_TO_SUBTAB[seg2];
        return agentSubtab ? { tab: 'configuracion', subtab: agentSubtab } : null;
      }
      if (seg2) return null;
      const sellerSubtab = SELLER_SLUG_TO_SUBTAB[seg1];
      return sellerSubtab ? { tab: 'configuracion', subtab: sellerSubtab } : null;
    }

    case 'configuracion': {
      if (seg2) return null;
      if (!seg1 || seg1 === 'cuenta') {
        return {
          tab: 'configuracion',
          subtab: 'cuenta',
          businessConfigTab: 'cuenta',
        };
      }
      if (seg1 === 'cuenta-api-keys' || seg1 === 'api-keys') {
        return {
          tab: 'configuracion',
          subtab: 'cuenta-api-keys',
          businessConfigTab: 'api_keys',
        };
      }
      const bcTab = BUSINESS_CONFIG_SLUG_TO_TAB[seg1];
      if (bcTab) {
        return {
          tab: 'configuracion',
          subtab: 'cuenta',
          businessConfigTab: bcTab,
        };
      }
      // Alias de compatibilidad para rutas anteriores /dashboard/configuracion/<ConfiguracionSubTab>
      if (VALID_CONFIGURACION_SUBTABS.has(seg1 as ConfiguracionSubTab)) {
        return { tab: 'configuracion', subtab: seg1 };
      }
      return null;
    }

    case 'comentarios': {
      if (seg1 || seg2) return null;
      return { tab: 'comentarios' };
    }

    case 'campanas': {
      if (!seg1) {
        return { tab: 'campanas', campaignsTab: 'campanas', campaignsAction: null };
      }
      if (seg1 === 'nueva' && !seg2) {
        return { tab: 'campanas', campaignsTab: 'campanas', campaignsAction: 'new-campaign' };
      }
      if (seg1 === 'plantillas') {
        if (!seg2) {
          return { tab: 'campanas', campaignsTab: 'plantillas', campaignsAction: null };
        }
        if (seg2 === 'nueva') {
          return { tab: 'campanas', campaignsTab: 'plantillas', campaignsAction: 'new-template' };
        }
      }
      return null;
    }

    case 'mi-web': {
      if (!seg1) {
        return { tab: 'mi-web', miWebRail: 'diseno', miWebDrill: null };
      }
      if (!seg2) {
        if (
          seg1 === 'diseno' ||
          seg1 === 'portada' ||
          seg1 === 'secciones' ||
          seg1 === 'ajustes'
        ) {
          return { tab: 'mi-web', miWebRail: seg1 as MiWebRail, miWebDrill: null };
        }
        return null;
      }
      const drill = MI_WEB_SEGMENTS_TO_DRILL[`${seg1}/${seg2}`];
      if (!drill) return null;
      return { tab: 'mi-web', miWebRail: seg1 as MiWebRail, miWebDrill: drill };
    }

    case 'promociones': {
      if (!seg1 || seg1 === 'todas') {
        if (seg2) return null;
        return { tab: 'promociones', promoFilter: 'todas', promoAction: null, promoId: null };
      }
      if (seg1 === 'nueva' && !seg2) {
        return { tab: 'promociones', promoFilter: 'todas', promoAction: 'new', promoId: null };
      }
      if (seg1 === 'editar' && seg2) {
        let decodedId = rawSegments[2];
        try {
          decodedId = decodeURIComponent(rawSegments[2]);
        } catch {}
        return {
          tab: 'promociones',
          promoFilter: 'todas',
          promoAction: 'edit',
          promoId: decodedId,
        };
      }
      if (!seg2 && VALID_PROMO_FILTERS.has(seg1 as PromotionsStatusTab)) {
        return {
          tab: 'promociones',
          promoFilter: seg1 as PromotionsStatusTab,
          promoAction: null,
          promoId: null,
        };
      }
      return null;
    }

    case 'contactos': {
      if (seg2) return null;
      if (!seg1) {
        return { tab: 'contactos', contactId: null };
      }
      let decodedContactId = rawSegments[1];
      try {
        decodedContactId = decodeURIComponent(rawSegments[1]);
      } catch {}
      return { tab: 'contactos', contactId: decodedContactId };
    }

    case 'metricas': {
      if (seg2) return null;
      if (!seg1 || seg1 === 'principales') {
        return { tab: 'reportes', reportsSection: 'principales' };
      }
      if (seg1 === 'meta-ads') {
        return { tab: 'reportes', reportsSection: 'meta_ads' };
      }
      return null;
    }

    // Alias de compatibilidad: /dashboard/reportes/*
    case 'reportes': {
      if (seg2) return null;
      return { tab: 'reportes', reportsSection: 'principales' };
    }

    case 'integraciones': {
      if (seg2) return null;
      if (!seg1 || seg1 === 'todas') {
        return { tab: 'integraciones', integrationsCategory: 'todas' };
      }
      if (VALID_INTEGRATIONS_SLUGS.has(seg1 as IntegrationsCategorySlug)) {
        return {
          tab: 'integraciones',
          integrationsCategory: seg1 as IntegrationsCategorySlug,
        };
      }
      return null;
    }

    case 'promocionar': {
      if (seg2) return null;
      if (!seg1 || seg1 === 'compartir') {
        return { tab: 'promocionar', subtab: 'compartir' };
      }
      if (VALID_PROMOCIONAR_SUBTABS.has(seg1 as PromocionarSubTab)) {
        return { tab: 'promocionar', subtab: seg1 };
      }
      return null;
    }

    case 'planes': {
      if (seg2) return null;
      if (!seg1) {
        return { tab: 'planes', plansCompare: false };
      }
      if (seg1 === 'comparar') {
        return { tab: 'planes', plansCompare: true };
      }
      return null;
    }

    default:
      return null;
  }
}

export function adminPathFromTab(tab: string): string {
  const safeTab = VALID_ADMIN_TABS.has(tab as AdminTabId) ? (tab as AdminTabId) : 'resumen';
  if (safeTab === 'resumen') return ADMIN_BASE;
  return `${ADMIN_BASE}/${safeTab}`;
}

export function adminTabFromPath(pathname: string): { tab: AdminTabId; valid: boolean } {
  const norm = normalizePathname(pathname).toLowerCase();
  if (norm === ADMIN_BASE) {
    return { tab: 'resumen', valid: true };
  }
  if (!norm.startsWith(`${ADMIN_BASE}/`)) {
    return { tab: 'resumen', valid: false };
  }
  const rest = norm.slice(ADMIN_BASE.length + 1);
  const segments = rest.split('/').filter(Boolean);
  if (segments.length !== 1) {
    return { tab: 'resumen', valid: false };
  }
  const rawTab = segments[0] as AdminTabId;
  if (!VALID_ADMIN_TABS.has(rawTab)) {
    return { tab: 'resumen', valid: false };
  }
  return { tab: rawTab, valid: true };
}

export function getAdminPageTitle(tab: AdminTabId): string {
  const label = ADMIN_TAB_TITLES[tab] || 'Admin';
  return `${label} · Admin Lidini`;
}

export function isTabAllowedByTeamModules(
  tab: MainTab,
  teamModules: TeamModulesConfig
): boolean {
  if (tab === 'comentarios' && teamModules.showCommentsModule === false) {
    return false;
  }
  if (tab === 'campanas' && teamModules.showCampaignsModule === false) {
    return false;
  }
  if (tab === 'mi-web' && teamModules.showMiWebModule === false) {
    return false;
  }
  return true;
}

export function resolveAccessibleDashboardState(
  state: DashboardRouteState | null,
  teamModules: TeamModulesConfig
): { state: DashboardRouteState; redirected: boolean } {
  if (!state) {
    return { state: getFallbackDashboardState(), redirected: true };
  }
  if (!isTabAllowedByTeamModules(state.tab, teamModules)) {
    return { state: getFallbackDashboardState(), redirected: true };
  }
  return { state, redirected: false };
}

export function getDashboardPageTitle(state: DashboardRouteState): string {
  if (state.tab === 'inicio' && state.subtab === 'pedidos') {
    if (state.ordersView === 'board') {
      return 'Tablero de pedidos · Lidini';
    }
    return 'Pedidos · Lidini';
  }
  if (state.tab === 'chatbot' && (!state.subtab || state.subtab === 'inbox')) {
    if (state.chatbotFilter === 'unattended') return 'No atendidas · Conversaciones · Lidini';
    if (state.chatbotFilter === 'sales') return 'Ventas · Conversaciones · Lidini';
    return 'Conversaciones · Lidini';
  }
  if (state.tab === 'campanas') {
    if (state.campaignsAction === 'new-campaign') return 'Nueva campaña · Lidini';
    if (state.campaignsAction === 'new-template') return 'Nueva plantilla · Lidini';
    if (state.campaignsTab === 'plantillas') return 'Plantillas · Campañas · Lidini';
    return 'Campañas · Lidini';
  }
  if (state.tab === 'promociones') {
    if (state.promoAction === 'new') return 'Nueva promoción · Lidini';
    if (state.promoAction === 'edit') return 'Editar promoción · Lidini';
    return 'Promociones · Lidini';
  }
  if (state.tab === 'reportes') {
    return state.reportsSection === 'meta_ads'
      ? 'Meta Ads · Métricas · Lidini'
      : 'Métricas · Lidini';
  }
  if (state.tab === 'planes') {
    return state.plansCompare ? 'Comparar planes · Lidini' : 'Planes y precios · Lidini';
  }
  if (state.tab === 'configuracion' && (state.subtab === 'cuenta' || state.subtab === 'cuenta-api-keys')) {
    const bcTab = state.subtab === 'cuenta-api-keys' ? 'api_keys' : state.businessConfigTab || 'cuenta';
    const bcTitleMap: Record<BusinessConfigTabId, string> = {
      cuenta: 'Configuración',
      miembros: 'Miembros · Configuración',
      modulos: 'Módulos · Configuración',
      maya: 'Maya AI · Configuración',
      notificaciones: 'Notificaciones · Configuración',
      metodos_pago: 'Métodos de pago · Configuración',
      api_keys: 'Claves API · Configuración',
    };
    return `${bcTitleMap[bcTab] || 'Configuración'} · Lidini`;
  }

  const meta = DASHBOARD_ROUTE_TABLE[state.tab];
  if (!meta) return 'Inicio · Lidini';
  const sectionLabel =
    (state.subtab && meta.subtabTitles?.[state.subtab]) || meta.title;
  return `${sectionLabel} · Lidini`;
}

export function buildLoginWithNextUrl(targetFullPath: string): string {
  return `/login?next=${encodeURIComponent(targetFullPath)}`;
}

export function extractSafeDashboardNext(search: string): {
  state: DashboardRouteState;
  path: string;
  search: string;
  fullUrl: string;
} | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const rawNext = params.get('next');
  if (!rawNext) return null;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith(DASHBOARD_BASE) || trimmed.startsWith('//')) {
    return null;
  }
  if (
    trimmed.length > DASHBOARD_BASE.length &&
    trimmed[DASHBOARD_BASE.length] !== '/' &&
    trimmed[DASHBOARD_BASE.length] !== '?'
  ) {
    return null;
  }
  try {
    const parsedUrl = new URL(trimmed, 'https://lidini.local');
    if (parsedUrl.origin !== 'https://lidini.local') return null;
    const parsedState = stateFromPath(parsedUrl.pathname);
    if (!parsedState) {
      return {
        state: getFallbackDashboardState(),
        path: DEFAULT_DASHBOARD_PATH,
        search: '',
        fullUrl: DEFAULT_DASHBOARD_PATH,
      };
    }
    const canonicalPath = pathFromState(parsedState);
    const nextSearch = parsedUrl.search || '';
    return {
      state: parsedState,
      path: canonicalPath,
      search: nextSearch,
      fullUrl: `${canonicalPath}${nextSearch}`,
    };
  } catch {
    return null;
  }
}

export function extractSafeAdminNext(search: string): {
  tab: AdminTabId;
  path: string;
  fullUrl: string;
} | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const rawNext = params.get('next');
  if (!rawNext) return null;
  const trimmed = rawNext.trim();
  if (trimmed === 'admin') {
    return { tab: 'resumen', path: ADMIN_BASE, fullUrl: ADMIN_BASE };
  }
  if (!trimmed.startsWith(ADMIN_BASE) || trimmed.startsWith('//')) {
    return null;
  }
  if (
    trimmed.length > ADMIN_BASE.length &&
    trimmed[ADMIN_BASE.length] !== '/' &&
    trimmed[ADMIN_BASE.length] !== '?'
  ) {
    return null;
  }
  try {
    const parsedUrl = new URL(trimmed, 'https://lidini.local');
    if (parsedUrl.origin !== 'https://lidini.local') return null;
    const { tab } = adminTabFromPath(parsedUrl.pathname);
    const canonicalPath = adminPathFromTab(tab);
    return {
      tab,
      path: canonicalPath,
      fullUrl: `${canonicalPath}${parsedUrl.search || ''}`,
    };
  } catch {
    return null;
  }
}

export function isPlainLeftClick(e: React.MouseEvent): boolean {
  return (
    e.button === 0 &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.shiftKey &&
    !e.altKey
  );
}
