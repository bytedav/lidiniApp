import type React from 'react';
import type {
  ConfiguracionSubTab,
  MainTab,
  OrderWorkflowStage,
  TeamModulesConfig,
} from '../types';
import type { OrderBoardTab, OrderTableTab } from '../views/orders/orderHelpers';
import type { BusinessConfigTabId } from '../views/settings/BusinessConfigView';
import type { StoreAccessRole } from '../utils/rolePermissions';
import {
  buildPatternPath,
  PatternRouter,
  type RouteDefinition,
} from './routeMatcher';

export const DASHBOARD_BASE = '/dashboard';
export const ADMIN_BASE = '/admin';

export type ProductsSubTab = 'mis-productos' | 'catalogo-visual';
export type ChatbotSubTab = 'inbox' | 'canal-whatsapp';
export type ChatbotInboxFilter = 'all' | 'unattended' | 'sales';
export type ReportsSection = string;
export type PromotionsStatusTab = 'todas' | 'activas' | 'programadas' | 'pausadas';
export type OrderRouteSection = 'resumen' | 'pago' | 'envio' | 'editar';
export type ConversationRoutePanel = 'pedido' | 'contacto';
export type ContactRouteTab = 'perfil' | 'pedidos' | 'notas' | 'actividad';
export type IntegrationRouteSection = 'detalles' | 'configurar';
export type AdminStoreSection = 'resumen' | 'historial' | 'miembros' | 'modulos' | 'suscripcion';
export type IntegrationsCategorySlug =
  | 'todas'
  | 'ecommerce'
  | 'erp'
  | 'pagos'
  | 'marketing'
  | 'canal'
  | 'ia';
export type MiWebRail = 'diseno' | 'portada' | 'ajustes';
export type MiWebDrill =
  | 'diseno-color'
  | 'diseno-estilo'
  | 'portada-cabecera'
  | 'portada-comunicado'
  | 'aj-enlace'
  | 'aj-entregas'
  | 'aj-pago'
  | 'aj-canales'
  | 'aj-horarios';

export type AdminTabId =
  | 'resumen'
  | 'tiendas'
  | 'recargas'
  | 'chatbot'
  | 'planes'
  | 'novedades'
  | 'anuncios'
  | 'blog'
  | 'tutoriales'
  | 'feedbacks'
  | 'auditoria'
  | 'configuracion';

export interface AdminRouteState {
  tab: AdminTabId;
  storeId?: string | null;
  storeSection?: AdminStoreSection | null;
}

export interface DashboardRouteState {
  tab: MainTab;
  subtab?: string;
  chatbotFilter?: ChatbotInboxFilter;
  conversationId?: string | null;
  conversationPanel?: ConversationRoutePanel | null;
  channelSection?: string | null;
  ordersView?: 'table' | 'board';
  ordersTab?: OrderTableTab;
  ordersBoardTab?: OrderBoardTab;
  orderId?: string | null;
  orderStage?: OrderWorkflowStage | null;
  orderSection?: OrderRouteSection | null;
  businessConfigTab?: BusinessConfigTabId;
  reportsSection?: ReportsSection;
  promoFilter?: PromotionsStatusTab;
  promoAction?: 'new' | 'edit' | null;
  promoId?: string | null;
  productAction?: 'new' | 'edit' | 'variants' | null;
  productId?: string | null;
  productVariantSection?: string | null;
  catalogCategory?: string | null;
  contactId?: string | null;
  contactSegmentId?: string | null;
  contactTab?: ContactRouteTab | null;
  flowNodeId?: string | null;
  miWebRail?: MiWebRail;
  miWebDrill?: MiWebDrill | null;
  integrationsCategory?: IntegrationsCategorySlug;
  integrationId?: string | null;
  integrationSection?: IntegrationRouteSection | null;
  plansCompare?: boolean;
  tutorialId?: string | null;
  blogSlug?: string | null;
}

export interface RouteBreadcrumb {
  label: string;
  path: string;
  state: DashboardRouteState;
}

export type PublicAppRoute =
  | { kind: 'track'; orderId: string | null }
  | { kind: 'invite'; token: string | null }
  | { kind: 'welcome-form'; step: number };

const VALID_MAIN_TABS = new Set<MainTab>([
  'inicio',
  'caja',
  'productos',
  'promociones',
  'contactos',
  'mi-web',
  'planes',
  'reportes',
  'configuracion',
  'promocionar',
  'chatbot',
  'integraciones',
  'tutoriales',
  'blog',
]);

const VALID_ORDERS_TABLE_TABS = new Set<OrderTableTab>([
  'por-confirmar',
  'pagos-por-validar',
  'en-curso',
  'terminados',
]);

const VALID_ORDERS_BOARD_TABS = new Set<OrderBoardTab>([
  'por-confirmar',
  'en-curso',
  'completados',
  'cancelados',
]);

const VALID_ORDER_SECTIONS = new Set<OrderRouteSection>([
  'resumen',
  'pago',
  'envio',
  'editar',
]);

const ORDER_STAGE_TO_SLUG: Record<OrderWorkflowStage, string> = {
  en_validacion: 'en-validacion',
  en_preparacion: 'en-preparacion',
  listo_para_envio: 'listo-para-envio',
  enviado: 'enviado',
  entregado: 'entregado',
  finalizado: 'finalizado',
  rechazado: 'rechazado',
  cancelado: 'cancelado',
};

const SLUG_TO_ORDER_STAGE: Record<string, OrderWorkflowStage> = {
  'en-validacion': 'en_validacion',
  en_validacion: 'en_validacion',
  'en-preparacion': 'en_preparacion',
  en_preparacion: 'en_preparacion',
  'listo-para-envio': 'listo_para_envio',
  listo_para_envio: 'listo_para_envio',
  enviado: 'enviado',
  entregado: 'entregado',
  finalizado: 'finalizado',
  rechazado: 'rechazado',
  cancelado: 'cancelado',
};

export const ORDER_STAGE_LABELS: Record<OrderWorkflowStage, string> = {
  en_validacion: 'En validación',
  en_preparacion: 'En preparación',
  listo_para_envio: 'Listo para envío',
  enviado: 'Enviado',
  entregado: 'Entregado',
  finalizado: 'Finalizado',
  rechazado: 'Rechazado',
  cancelado: 'Cancelado',
};

export function orderStageToSlug(stage: OrderWorkflowStage): string {
  return ORDER_STAGE_TO_SLUG[stage] || stage.replace(/_/g, '-');
}

export function slugToOrderStage(raw: string | null | undefined): OrderWorkflowStage | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase();
  return SLUG_TO_ORDER_STAGE[key] ?? null;
}

const VALID_CONVERSATION_PANELS = new Set<ConversationRoutePanel>(['pedido', 'contacto']);
const VALID_CONTACT_TABS = new Set<ContactRouteTab>(['perfil', 'pedidos', 'notas', 'actividad']);
const VALID_INTEGRATION_SECTIONS = new Set<IntegrationRouteSection>(['detalles', 'configurar']);
const VALID_ADMIN_STORE_SECTIONS = new Set<AdminStoreSection>([
  'resumen',
  'historial',
  'miembros',
  'modulos',
  'suscripcion',
]);

const CHATBOT_FILTER_SLUG_TO_FILTER: Record<string, ChatbotInboxFilter> = {
  todas: 'all',
  'no-atendidas': 'unattended',
  ventas: 'sales',
};

const CHATBOT_FILTER_TO_SLUG: Record<ChatbotInboxFilter, string> = {
  all: 'todas',
  unattended: 'no-atendidas',
  sales: 'ventas',
};

const PRODUCT_RESERVED_SLUGS = new Set([
  'mis-productos',
  'catalogo-visual',
  'categoria',
  'nuevo',
  'nueva',
  'editar',
]);

const PROMO_RESERVED_SLUGS = new Set([
  'todas',
  'activas',
  'programadas',
  'pausadas',
  'nueva',
  'editar',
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
]);

const CHANNEL_SLUG_TO_SUBTAB: Record<string, ChatbotSubTab> = {
  whatsapp: 'canal-whatsapp',
};

const CHANNEL_SUBTAB_TO_SLUG: Record<string, string> = {
  'canal-whatsapp': 'whatsapp',
};

const SELLER_SLUG_TO_SUBTAB: Record<string, ConfiguracionSubTab> = {
  'tu-negocio': 'informacion-general',
  envios: 'envios-plazos',
  'metodos-pago': 'metodos-pago',
  recordatorios: 'vendedor-recordatorios',
  'preguntas-frecuentes': 'vendedor-faq',
};

const SELLER_SUBTAB_TO_SLUG: Record<string, string> = {
  'vendedor-resumen': '',
  'informacion-general': 'tu-negocio',
  'envios-plazos': 'envios',
  'metodos-pago': 'metodos-pago',
  'vendedor-recordatorios': 'recordatorios',
  'vendedor-faq': 'preguntas-frecuentes',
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
  'diseno-color': ['diseno', 'color'],
  'diseno-estilo': ['diseno', 'estilo'],
  'portada-cabecera': ['portada', 'cabecera'],
  'portada-comunicado': ['portada', 'comunicado'],
  'aj-enlace': ['ajustes', 'enlace'],
  'aj-entregas': ['ajustes', 'entregas'],
  'aj-pago': ['ajustes', 'pago'],
  'aj-canales': ['ajustes', 'canales'],
  'aj-horarios': ['ajustes', 'horarios'],
};

const MI_WEB_SEGMENTS_TO_DRILL: Record<string, MiWebDrill> = {
  'diseno/color': 'diseno-color',
  'diseno/estilo': 'diseno-estilo',
  'portada/cabecera': 'portada-cabecera',
  'portada/comunicado': 'portada-comunicado',
  'ajustes/enlace': 'aj-enlace',
  'ajustes/entregas': 'aj-entregas',
  'ajustes/pago': 'aj-pago',
  'ajustes/canales': 'aj-canales',
  'ajustes/horarios': 'aj-horarios',
};

export const INTEGRATIONS_CAT_LABEL_TO_SLUG: Record<string, IntegrationsCategorySlug> = {
  Todas: 'todas',
  'E-commerce': 'ecommerce',
  ERP: 'erp',
  Pagos: 'pagos',
  Marketing: 'marketing',
  Canal: 'canal',
  IA: 'ia',
};

export const INTEGRATIONS_SLUG_TO_CAT_LABEL: Record<
  IntegrationsCategorySlug,
  'Todas' | 'E-commerce' | 'ERP' | 'Pagos' | 'Marketing' | 'Canal' | 'IA'
> = {
  todas: 'Todas',
  ecommerce: 'E-commerce',
  erp: 'ERP',
  pagos: 'Pagos',
  marketing: 'Marketing',
  canal: 'Canal',
  ia: 'IA',
};

const VALID_INTEGRATIONS_SLUGS = new Set<IntegrationsCategorySlug>([
  'todas',
  'ecommerce',
  'erp',
  'pagos',
  'marketing',
  'canal',
  'ia',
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
  'anuncios',
  'blog',
  'tutoriales',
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
  anuncios: 'Anuncios',
  blog: 'Blog',
  tutoriales: 'Tutoriales',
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
    },
  },
  integraciones: {
    title: 'Integraciones',
  },
  tutoriales: {
    title: 'Tutoriales',
  },
  blog: {
    title: 'Blog',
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

function normalizeOrderTableTab(raw: string | undefined): OrderTableTab | null {
  if (!raw) return null;
  const lower = raw.toLowerCase();
  return VALID_ORDERS_TABLE_TABS.has(lower as OrderTableTab)
    ? (lower as OrderTableTab)
    : null;
}

function normalizeOrderBoardTab(raw: string | undefined): OrderBoardTab | null {
  if (!raw) return null;
  const lower = raw.toLowerCase();
  return VALID_ORDERS_BOARD_TABS.has(lower as OrderBoardTab)
    ? (lower as OrderBoardTab)
    : null;
}

function normalizeOrderSection(raw: string | undefined): OrderRouteSection | null {
  if (!raw) return null;
  const lower = raw.toLowerCase();
  return VALID_ORDER_SECTIONS.has(lower as OrderRouteSection)
    ? (lower as OrderRouteSection)
    : null;
}

function isOrderReservedSlug(raw: string): boolean {
  const lower = raw.toLowerCase();
  return lower === 'tablero' || VALID_ORDERS_TABLE_TABS.has(lower as OrderTableTab);
}

// ============================================================================
// DECLARATIVE ROUTE TREE (Priority-scored PatternRouter)
// ============================================================================

const DASHBOARD_ROUTES: RouteDefinition<DashboardRouteState>[] = [
  // --- Inicio ---
  {
    id: 'dashboard.root',
    pattern: '/dashboard',
    parse: () => getFallbackDashboardState(),
  },
  {
    id: 'inicio.root',
    pattern: '/dashboard/inicio',
    parse: () => ({ tab: 'inicio', subtab: 'general' }),
  },
  {
    id: 'inicio.general',
    pattern: '/dashboard/inicio/general',
    parse: () => ({ tab: 'inicio', subtab: 'general' }),
  },
  // Legacy alias: /dashboard/inicio/pedidos/*
  {
    id: 'inicio.pedidos.legacy',
    pattern: '/dashboard/inicio/pedidos',
    parse: () => ({
      tab: 'inicio',
      subtab: 'pedidos',
      ordersView: 'table',
      ordersTab: 'por-confirmar',
    }),
  },
  {
    id: 'inicio.pedidos.legacy.tab',
    pattern: '/dashboard/inicio/pedidos/:ordersTab',
    parse: (p) => {
      const t = normalizeOrderTableTab(p.ordersTab);
      if (!t) return null;
      return { tab: 'inicio', subtab: 'pedidos', ordersView: 'table', ordersTab: t };
    },
  },
  {
    id: 'inicio.pedidos.legacy.tab.order',
    pattern: '/dashboard/inicio/pedidos/:ordersTab/:orderId',
    parse: (p) => {
      const t = normalizeOrderTableTab(p.ordersTab);
      if (!t) return null;
      return {
        tab: 'inicio',
        subtab: 'pedidos',
        ordersView: 'table',
        ordersTab: t,
        orderId: p.orderId,
      };
    },
  },

  // --- Pedidos (Tabla, Tablero y Recursos Anidados) ---
  {
    id: 'pedidos.root',
    pattern: '/dashboard/pedidos',
    parse: () => ({
      tab: 'inicio',
      subtab: 'pedidos',
      ordersView: 'table',
      ordersTab: 'por-confirmar',
    }),
  },
  {
    id: 'pedidos.board.root',
    pattern: '/dashboard/pedidos/tablero',
    parse: () => ({
      tab: 'inicio',
      subtab: 'pedidos',
      ordersView: 'board',
      ordersBoardTab: 'por-confirmar',
    }),
  },
  {
    id: 'pedidos.board.tab',
    pattern: '/dashboard/pedidos/tablero/:boardTab',
    parse: (p) => {
      const bTab = normalizeOrderBoardTab(p.boardTab);
      if (!bTab) return null;
      return {
        tab: 'inicio',
        subtab: 'pedidos',
        ordersView: 'board',
        ordersBoardTab: bTab,
      };
    },
  },
  {
    id: 'pedidos.board.tab.order',
    pattern: '/dashboard/pedidos/tablero/:boardTab/:orderId',
    parse: (p) => {
      const bTab = normalizeOrderBoardTab(p.boardTab);
      if (!bTab) return null;
      return {
        tab: 'inicio',
        subtab: 'pedidos',
        ordersView: 'board',
        ordersBoardTab: bTab,
        orderId: p.orderId,
      };
    },
  },
  {
    id: 'pedidos.board.tab.order.stage',
    pattern: '/dashboard/pedidos/tablero/:boardTab/:orderId/estado/:stage',
    parse: (p) => {
      const bTab = normalizeOrderBoardTab(p.boardTab);
      const stage = slugToOrderStage(p.stage);
      if (!bTab || !stage) return null;
      return {
        tab: 'inicio',
        subtab: 'pedidos',
        ordersView: 'board',
        ordersBoardTab: bTab,
        orderId: p.orderId,
        orderStage: stage,
      };
    },
  },
  {
    id: 'pedidos.board.tab.order.section',
    pattern: '/dashboard/pedidos/tablero/:boardTab/:orderId/:section',
    parse: (p) => {
      const bTab = normalizeOrderBoardTab(p.boardTab);
      const sec = normalizeOrderSection(p.section);
      if (!bTab || !sec) return null;
      return {
        tab: 'inicio',
        subtab: 'pedidos',
        ordersView: 'board',
        ordersBoardTab: bTab,
        orderId: p.orderId,
        orderSection: sec,
      };
    },
  },
  {
    id: 'pedidos.table.tab',
    pattern: '/dashboard/pedidos/:ordersTab',
    priority: 1,
    parse: (p) => {
      const tTab = normalizeOrderTableTab(p.ordersTab);
      if (!tTab) return null;
      return {
        tab: 'inicio',
        subtab: 'pedidos',
        ordersView: 'table',
        ordersTab: tTab,
      };
    },
  },
  {
    id: 'pedidos.table.tab.order',
    pattern: '/dashboard/pedidos/:ordersTab/:orderId',
    priority: 1,
    parse: (p) => {
      const tTab = normalizeOrderTableTab(p.ordersTab);
      if (!tTab) return null;
      return {
        tab: 'inicio',
        subtab: 'pedidos',
        ordersView: 'table',
        ordersTab: tTab,
        orderId: p.orderId,
      };
    },
  },
  {
    id: 'pedidos.table.tab.order.stage',
    pattern: '/dashboard/pedidos/:ordersTab/:orderId/estado/:stage',
    priority: 1,
    parse: (p) => {
      const tTab = normalizeOrderTableTab(p.ordersTab);
      const stage = slugToOrderStage(p.stage);
      if (!tTab || !stage) return null;
      return {
        tab: 'inicio',
        subtab: 'pedidos',
        ordersView: 'table',
        ordersTab: tTab,
        orderId: p.orderId,
        orderStage: stage,
      };
    },
  },
  {
    id: 'pedidos.table.tab.order.section',
    pattern: '/dashboard/pedidos/:ordersTab/:orderId/:section',
    priority: 1,
    parse: (p) => {
      const tTab = normalizeOrderTableTab(p.ordersTab);
      const sec = normalizeOrderSection(p.section);
      if (!tTab || !sec) return null;
      return {
        tab: 'inicio',
        subtab: 'pedidos',
        ordersView: 'table',
        ordersTab: tTab,
        orderId: p.orderId,
        orderSection: sec,
      };
    },
  },
  {
    id: 'pedidos.order.direct',
    pattern: '/dashboard/pedidos/:orderId',
    parse: (p) => {
      if (isOrderReservedSlug(p.orderId)) return null;
      return {
        tab: 'inicio',
        subtab: 'pedidos',
        ordersView: 'table',
        ordersTab: 'por-confirmar',
        orderId: p.orderId,
      };
    },
  },
  {
    id: 'pedidos.order.direct.stage',
    pattern: '/dashboard/pedidos/:orderId/estado/:stage',
    parse: (p) => {
      if (isOrderReservedSlug(p.orderId)) return null;
      const stage = slugToOrderStage(p.stage);
      if (!stage) return null;
      return {
        tab: 'inicio',
        subtab: 'pedidos',
        ordersView: 'table',
        ordersTab: 'por-confirmar',
        orderId: p.orderId,
        orderStage: stage,
      };
    },
  },
  {
    id: 'pedidos.order.direct.section',
    pattern: '/dashboard/pedidos/:orderId/:section',
    parse: (p) => {
      if (isOrderReservedSlug(p.orderId)) return null;
      const sec = normalizeOrderSection(p.section);
      if (!sec) return null;
      return {
        tab: 'inicio',
        subtab: 'pedidos',
        ordersView: 'table',
        ordersTab: 'por-confirmar',
        orderId: p.orderId,
        orderSection: sec,
      };
    },
  },

  // --- Caja POS ---
  {
    id: 'caja.root',
    pattern: '/dashboard/caja',
    parse: () => ({ tab: 'caja' }),
  },

  // --- Productos ---
  {
    id: 'productos.root',
    pattern: '/dashboard/productos',
    parse: () => ({
      tab: 'productos',
      subtab: 'mis-productos',
      productAction: null,
      productId: null,
    }),
  },
  {
    id: 'productos.list',
    pattern: '/dashboard/productos/mis-productos',
    parse: () => ({
      tab: 'productos',
      subtab: 'mis-productos',
      productAction: null,
      productId: null,
    }),
  },
  {
    id: 'productos.category',
    pattern: '/dashboard/productos/categoria/:category',
    parse: (p) => {
      const cat = p.category.trim();
      if (!cat) return null;
      return {
        tab: 'productos',
        subtab: 'mis-productos',
        productAction: null,
        productId: null,
        catalogCategory: cat,
      };
    },
  },
  {
    id: 'productos.catalogo',
    pattern: '/dashboard/productos/catalogo-visual',
    parse: () => ({
      tab: 'productos',
      subtab: 'catalogo-visual',
      productAction: null,
      productId: null,
    }),
  },
  {
    id: 'productos.catalogo.category',
    pattern: '/dashboard/productos/catalogo-visual/:category',
    parse: (p) => ({
      tab: 'productos',
      subtab: 'catalogo-visual',
      productAction: null,
      productId: null,
      catalogCategory: p.category.toLowerCase() === 'pdf' ? null : p.category,
    }),
  },
  {
    id: 'productos.new',
    pattern: '/dashboard/productos/nuevo',
    parse: () => ({
      tab: 'productos',
      subtab: 'mis-productos',
      productAction: 'new',
      productId: null,
    }),
  },
  {
    id: 'productos.new.alias',
    pattern: '/dashboard/productos/nueva',
    parse: () => ({
      tab: 'productos',
      subtab: 'mis-productos',
      productAction: 'new',
      productId: null,
    }),
  },
  {
    id: 'productos.edit.legacy',
    pattern: '/dashboard/productos/editar/:productId',
    parse: (p) => ({
      tab: 'productos',
      subtab: 'mis-productos',
      productAction: 'edit',
      productId: p.productId,
    }),
  },
  {
    id: 'productos.edit.explicit',
    pattern: '/dashboard/productos/:productId/editar',
    parse: (p) => {
      if (PRODUCT_RESERVED_SLUGS.has(p.productId.toLowerCase())) return null;
      return {
        tab: 'productos',
        subtab: 'mis-productos',
        productAction: 'edit',
        productId: p.productId,
      };
    },
  },
  {
    id: 'productos.variants',
    pattern: '/dashboard/productos/:productId/variantes',
    parse: (p) => {
      if (PRODUCT_RESERVED_SLUGS.has(p.productId.toLowerCase())) return null;
      return {
        tab: 'productos',
        subtab: 'mis-productos',
        productAction: 'variants',
        productId: p.productId,
      };
    },
  },
  {
    id: 'productos.variants.section',
    pattern: '/dashboard/productos/:productId/variantes/:variantSection',
    parse: (p) => {
      if (PRODUCT_RESERVED_SLUGS.has(p.productId.toLowerCase())) return null;
      return {
        tab: 'productos',
        subtab: 'mis-productos',
        productAction: 'variants',
        productId: p.productId,
        productVariantSection: p.variantSection,
      };
    },
  },
  {
    id: 'productos.edit',
    pattern: '/dashboard/productos/:productId',
    parse: (p) => {
      if (PRODUCT_RESERVED_SLUGS.has(p.productId.toLowerCase())) return null;
      return {
        tab: 'productos',
        subtab: 'mis-productos',
        productAction: 'edit',
        productId: p.productId,
      };
    },
  },

  // --- Conversaciones & Canales ---
  {
    id: 'conversaciones.root',
    pattern: '/dashboard/conversaciones',
    parse: () => ({ tab: 'chatbot', subtab: 'inbox', chatbotFilter: 'all' }),
  },
  {
    id: 'conversaciones.filter',
    pattern: '/dashboard/conversaciones/:filter',
    priority: 1,
    parse: (p) => {
      const f = CHATBOT_FILTER_SLUG_TO_FILTER[p.filter.toLowerCase()];
      if (!f) return null;
      return { tab: 'chatbot', subtab: 'inbox', chatbotFilter: f };
    },
  },
  {
    id: 'conversaciones.filter.conv',
    pattern: '/dashboard/conversaciones/:filter/:conversationId',
    priority: 1,
    parse: (p) => {
      const f = CHATBOT_FILTER_SLUG_TO_FILTER[p.filter.toLowerCase()];
      if (!f) return null;
      return {
        tab: 'chatbot',
        subtab: 'inbox',
        chatbotFilter: f,
        conversationId: p.conversationId,
      };
    },
  },
  {
    id: 'conversaciones.filter.conv.panel',
    pattern: '/dashboard/conversaciones/:filter/:conversationId/:panel',
    priority: 1,
    parse: (p) => {
      const f = CHATBOT_FILTER_SLUG_TO_FILTER[p.filter.toLowerCase()];
      const panel = p.panel.toLowerCase() as ConversationRoutePanel;
      if (!f || !VALID_CONVERSATION_PANELS.has(panel)) return null;
      return {
        tab: 'chatbot',
        subtab: 'inbox',
        chatbotFilter: f,
        conversationId: p.conversationId,
        conversationPanel: panel,
      };
    },
  },
  {
    id: 'conversaciones.conv',
    pattern: '/dashboard/conversaciones/:conversationId',
    parse: (p) => {
      if (CHATBOT_FILTER_SLUG_TO_FILTER[p.conversationId.toLowerCase()]) return null;
      return {
        tab: 'chatbot',
        subtab: 'inbox',
        chatbotFilter: 'all',
        conversationId: p.conversationId,
      };
    },
  },
  {
    id: 'conversaciones.conv.panel',
    pattern: '/dashboard/conversaciones/:conversationId/:panel',
    parse: (p) => {
      if (CHATBOT_FILTER_SLUG_TO_FILTER[p.conversationId.toLowerCase()]) return null;
      const panel = p.panel.toLowerCase() as ConversationRoutePanel;
      if (!VALID_CONVERSATION_PANELS.has(panel)) return null;
      return {
        tab: 'chatbot',
        subtab: 'inbox',
        chatbotFilter: 'all',
        conversationId: p.conversationId,
        conversationPanel: panel,
      };
    },
  },
  {
    id: 'canales.root',
    pattern: '/dashboard/canales',
    parse: () => ({ tab: 'chatbot', subtab: 'canal-whatsapp' }),
  },
  {
    id: 'canales.channel',
    pattern: '/dashboard/canales/:channel',
    parse: (p) => {
      const mapped = CHANNEL_SLUG_TO_SUBTAB[p.channel.toLowerCase()];
      return mapped ? { tab: 'chatbot', subtab: mapped } : null;
    },
  },
  {
    id: 'canales.channel.section',
    pattern: '/dashboard/canales/:channel/:section',
    parse: (p) => {
      const mapped = CHANNEL_SLUG_TO_SUBTAB[p.channel.toLowerCase()];
      return mapped
        ? { tab: 'chatbot', subtab: mapped, channelSection: p.section }
        : null;
    },
  },
  // Legacy alias: /dashboard/chatbot/*
  {
    id: 'chatbot.legacy.root',
    pattern: '/dashboard/chatbot',
    parse: () => ({ tab: 'chatbot', subtab: 'inbox', chatbotFilter: 'all' }),
  },
  {
    id: 'chatbot.legacy.sub',
    pattern: '/dashboard/chatbot/:sub',
    parse: (p) => {
      const lower = p.sub.toLowerCase();
      if (lower === 'inbox') return { tab: 'chatbot', subtab: 'inbox', chatbotFilter: 'all' };
      if (lower.startsWith('canal-') && CHANNEL_SUBTAB_TO_SLUG[lower]) {
        return { tab: 'chatbot', subtab: lower };
      }
      return null;
    },
  },

  // --- Vendedor & Agente AI ---
  {
    id: 'vendedor.root',
    pattern: '/dashboard/vendedor',
    parse: () => ({ tab: 'configuracion', subtab: 'vendedor-resumen' }),
  },
  {
    id: 'vendedor.agente.root',
    pattern: '/dashboard/vendedor/agente',
    parse: () => ({ tab: 'configuracion', subtab: 'agente-personalidad' }),
  },
  {
    id: 'vendedor.agente.flujos.node',
    pattern: '/dashboard/vendedor/agente/flujos/:flowNodeId',
    parse: (p) => ({
      tab: 'configuracion',
      subtab: 'agente-flujos',
      flowNodeId: p.flowNodeId,
    }),
  },
  {
    id: 'vendedor.agente.sub',
    pattern: '/dashboard/vendedor/agente/:agentSlug',
    parse: (p) => {
      const agentSubtab = AGENT_SLUG_TO_SUBTAB[p.agentSlug.toLowerCase()];
      return agentSubtab ? { tab: 'configuracion', subtab: agentSubtab } : null;
    },
  },
  {
    id: 'vendedor.sub',
    pattern: '/dashboard/vendedor/:sellerSlug',
    parse: (p) => {
      const sellerSubtab = SELLER_SLUG_TO_SUBTAB[p.sellerSlug.toLowerCase()];
      return sellerSubtab ? { tab: 'configuracion', subtab: sellerSubtab } : null;
    },
  },

  // --- Configuración ---
  {
    id: 'configuracion.root',
    pattern: '/dashboard/configuracion',
    parse: () => ({
      tab: 'configuracion',
      subtab: 'cuenta',
      businessConfigTab: 'cuenta',
    }),
  },
  {
    id: 'configuracion.sub',
    pattern: '/dashboard/configuracion/:section',
    parse: (p) => {
      const lower = p.section.toLowerCase();
      if (lower === 'cuenta') {
        return { tab: 'configuracion', subtab: 'cuenta', businessConfigTab: 'cuenta' };
      }
      if (lower === 'cuenta-api-keys' || lower === 'api-keys') {
        return { tab: 'configuracion', subtab: 'cuenta-api-keys', businessConfigTab: 'api_keys' };
      }
      const bcTab = BUSINESS_CONFIG_SLUG_TO_TAB[lower];
      if (bcTab) {
        return { tab: 'configuracion', subtab: 'cuenta', businessConfigTab: bcTab };
      }
      if (VALID_CONFIGURACION_SUBTABS.has(lower as ConfiguracionSubTab)) {
        return { tab: 'configuracion', subtab: lower };
      }
      return null;
    },
  },

  // --- Mi Web ---
  {
    id: 'miweb.root',
    pattern: '/dashboard/mi-web',
    parse: () => ({ tab: 'mi-web', miWebRail: 'diseno', miWebDrill: null }),
  },
  {
    id: 'miweb.rail',
    pattern: '/dashboard/mi-web/:rail',
    parse: (p) => {
      const lower = p.rail.toLowerCase();
      if (lower === 'diseno' || lower === 'portada' || lower === 'ajustes') {
        return { tab: 'mi-web', miWebRail: lower as MiWebRail, miWebDrill: null };
      }
      if (lower === 'secciones') {
        return { tab: 'mi-web', miWebRail: 'diseno', miWebDrill: null };
      }
      return null;
    },
  },
  {
    id: 'miweb.drill',
    pattern: '/dashboard/mi-web/:rail/:drill',
    parse: (p) => {
      const r = p.rail.toLowerCase();
      const d = p.drill.toLowerCase();
      const drill = MI_WEB_SEGMENTS_TO_DRILL[`${r}/${d}`];
      if (!drill) {
        if (r === 'diseno' || r === 'secciones') {
          return { tab: 'mi-web', miWebRail: 'diseno', miWebDrill: null };
        }
        return null;
      }
      return { tab: 'mi-web', miWebRail: r as MiWebRail, miWebDrill: drill };
    },
  },

  // --- Promociones ---
  {
    id: 'promociones.root',
    pattern: '/dashboard/promociones',
    parse: () => ({ tab: 'promociones', promoFilter: 'todas', promoAction: null, promoId: null }),
  },
  {
    id: 'promociones.new',
    pattern: '/dashboard/promociones/nueva',
    parse: () => ({ tab: 'promociones', promoFilter: 'todas', promoAction: 'new', promoId: null }),
  },
  {
    id: 'promociones.edit.legacy',
    pattern: '/dashboard/promociones/editar/:promoId',
    parse: (p) => ({
      tab: 'promociones',
      promoFilter: 'todas',
      promoAction: 'edit',
      promoId: p.promoId,
    }),
  },
  {
    id: 'promociones.filter',
    pattern: '/dashboard/promociones/:promoFilter',
    priority: 1,
    parse: (p) => {
      const f = p.promoFilter.toLowerCase() as PromotionsStatusTab;
      if (!VALID_PROMO_FILTERS.has(f)) return null;
      return { tab: 'promociones', promoFilter: f, promoAction: null, promoId: null };
    },
  },
  {
    id: 'promociones.filter.new',
    pattern: '/dashboard/promociones/:promoFilter/nueva',
    priority: 1,
    parse: (p) => {
      const f = p.promoFilter.toLowerCase() as PromotionsStatusTab;
      if (!VALID_PROMO_FILTERS.has(f)) return null;
      return { tab: 'promociones', promoFilter: f, promoAction: 'new', promoId: null };
    },
  },
  {
    id: 'promociones.filter.edit',
    pattern: '/dashboard/promociones/:promoFilter/:promoId',
    priority: 1,
    parse: (p) => {
      const f = p.promoFilter.toLowerCase() as PromotionsStatusTab;
      if (!VALID_PROMO_FILTERS.has(f)) return null;
      return {
        tab: 'promociones',
        promoFilter: f,
        promoAction: 'edit',
        promoId: p.promoId,
      };
    },
  },
  {
    id: 'promociones.edit.explicit',
    pattern: '/dashboard/promociones/:promoId/editar',
    parse: (p) => {
      if (PROMO_RESERVED_SLUGS.has(p.promoId.toLowerCase())) return null;
      return {
        tab: 'promociones',
        promoFilter: 'todas',
        promoAction: 'edit',
        promoId: p.promoId,
      };
    },
  },
  {
    id: 'promociones.edit.direct',
    pattern: '/dashboard/promociones/:promoId',
    parse: (p) => {
      if (PROMO_RESERVED_SLUGS.has(p.promoId.toLowerCase())) return null;
      return {
        tab: 'promociones',
        promoFilter: 'todas',
        promoAction: 'edit',
        promoId: p.promoId,
      };
    },
  },

  // --- Contactos (CRM) ---
  {
    id: 'contactos.root',
    pattern: '/dashboard/contactos',
    parse: () => ({ tab: 'contactos', contactId: null }),
  },
  {
    id: 'contactos.segment',
    pattern: '/dashboard/contactos/segmento/:segmentId',
    parse: (p) => ({
      tab: 'contactos',
      contactSegmentId: p.segmentId,
      contactId: null,
    }),
  },
  {
    id: 'contactos.segment.contact',
    pattern: '/dashboard/contactos/segmento/:segmentId/:contactId',
    parse: (p) => ({
      tab: 'contactos',
      contactSegmentId: p.segmentId,
      contactId: p.contactId,
    }),
  },
  {
    id: 'contactos.segment.contact.tab',
    pattern: '/dashboard/contactos/segmento/:segmentId/:contactId/:contactTab',
    parse: (p) => {
      const tab = p.contactTab.toLowerCase() as ContactRouteTab;
      if (!VALID_CONTACT_TABS.has(tab)) return null;
      return {
        tab: 'contactos',
        contactSegmentId: p.segmentId,
        contactId: p.contactId,
        contactTab: tab,
      };
    },
  },
  {
    id: 'contactos.detail',
    pattern: '/dashboard/contactos/:contactId',
    parse: (p) => {
      if (p.contactId.toLowerCase() === 'segmento') return null;
      return { tab: 'contactos', contactId: p.contactId };
    },
  },
  {
    id: 'contactos.detail.tab',
    pattern: '/dashboard/contactos/:contactId/:contactTab',
    parse: (p) => {
      if (p.contactId.toLowerCase() === 'segmento') return null;
      const tab = p.contactTab.toLowerCase() as ContactRouteTab;
      if (!VALID_CONTACT_TABS.has(tab)) return null;
      return { tab: 'contactos', contactId: p.contactId, contactTab: tab };
    },
  },

  // --- Métricas / Reportes ---
  {
    id: 'metricas.root',
    pattern: '/dashboard/metricas',
    parse: () => ({ tab: 'reportes', reportsSection: 'principales' }),
  },
  {
    id: 'metricas.section',
    pattern: '/dashboard/metricas/:section',
    parse: (p) => {
      const raw = p.section.trim();
      if (!raw) return null;
      const lower = raw.toLowerCase();
      if (lower === 'principales' || lower === 'principal') {
        return { tab: 'reportes', reportsSection: 'principales' };
      }
      return { tab: 'reportes', reportsSection: raw };
    },
  },
  {
    id: 'reportes.legacy',
    pattern: '/dashboard/reportes',
    parse: () => ({ tab: 'reportes', reportsSection: 'principales' }),
  },
  {
    id: 'reportes.legacy.section',
    pattern: '/dashboard/reportes/:section',
    parse: (p) => {
      const raw = p.section.trim();
      if (!raw) return { tab: 'reportes', reportsSection: 'principales' };
      const lower = raw.toLowerCase();
      if (lower === 'principales' || lower === 'principal') {
        return { tab: 'reportes', reportsSection: 'principales' };
      }
      return { tab: 'reportes', reportsSection: raw };
    },
  },

  // --- Integraciones ---
  {
    id: 'integraciones.root',
    pattern: '/dashboard/integraciones',
    parse: () => ({ tab: 'integraciones', integrationsCategory: 'todas' }),
  },
  {
    id: 'integraciones.category',
    pattern: '/dashboard/integraciones/:category',
    priority: 1,
    parse: (p) => {
      const c = p.category.toLowerCase() as IntegrationsCategorySlug;
      return VALID_INTEGRATIONS_SLUGS.has(c)
        ? { tab: 'integraciones', integrationsCategory: c }
        : null;
    },
  },
  {
    id: 'integraciones.category.item',
    pattern: '/dashboard/integraciones/:category/:integrationId',
    priority: 1,
    parse: (p) => {
      const c = p.category.toLowerCase() as IntegrationsCategorySlug;
      if (!VALID_INTEGRATIONS_SLUGS.has(c)) return null;
      const itemLower = p.integrationId.toLowerCase();
      if (VALID_INTEGRATION_SECTIONS.has(itemLower as IntegrationRouteSection)) return null;
      return {
        tab: 'integraciones',
        integrationsCategory: c,
        integrationId: p.integrationId,
        integrationSection: null,
      };
    },
  },
  {
    id: 'integraciones.category.item.section',
    pattern: '/dashboard/integraciones/:category/:integrationId/:section',
    priority: 1,
    parse: (p) => {
      const c = p.category.toLowerCase() as IntegrationsCategorySlug;
      const sec = p.section.toLowerCase() as IntegrationRouteSection;
      if (!VALID_INTEGRATIONS_SLUGS.has(c) || !VALID_INTEGRATION_SECTIONS.has(sec)) return null;
      return {
        tab: 'integraciones',
        integrationsCategory: c,
        integrationId: p.integrationId,
        integrationSection: sec,
      };
    },
  },
  {
    id: 'integraciones.item.section',
    pattern: '/dashboard/integraciones/:integrationId/:section',
    parse: (p) => {
      const firstLower = p.integrationId.toLowerCase();
      if (VALID_INTEGRATIONS_SLUGS.has(firstLower as IntegrationsCategorySlug)) return null;
      const sec = p.section.toLowerCase() as IntegrationRouteSection;
      if (!VALID_INTEGRATION_SECTIONS.has(sec)) return null;
      return {
        tab: 'integraciones',
        integrationsCategory: 'todas',
        integrationId: p.integrationId,
        integrationSection: sec,
      };
    },
  },
  {
    id: 'integraciones.item',
    pattern: '/dashboard/integraciones/:integrationId',
    parse: (p) => {
      const firstLower = p.integrationId.toLowerCase();
      if (VALID_INTEGRATIONS_SLUGS.has(firstLower as IntegrationsCategorySlug)) return null;
      return {
        tab: 'integraciones',
        integrationsCategory: 'todas',
        integrationId: p.integrationId,
        integrationSection: null,
      };
    },
  },

  // --- Promocionar ---
  {
    id: 'promocionar.root',
    pattern: '/dashboard/promocionar',
    parse: () => ({ tab: 'promocionar', subtab: 'compartir' }),
  },
  {
    id: 'promocionar.sub',
    pattern: '/dashboard/promocionar/:sub',
    parse: (p) => {
      const s = p.sub.toLowerCase();
      if (s === 'compartir' || s === 'disenos-impresos') {
        return { tab: 'promocionar', subtab: s };
      }
      return null;
    },
  },

  // --- Planes ---
  {
    id: 'planes.root',
    pattern: '/dashboard/planes',
    parse: () => ({ tab: 'planes', plansCompare: false }),
  },
  {
    id: 'planes.compare',
    pattern: '/dashboard/planes/comparar',
    parse: () => ({ tab: 'planes', plansCompare: true }),
  },

  // --- Tutoriales ---
  {
    id: 'tutoriales.root',
    pattern: '/dashboard/tutoriales',
    parse: () => ({ tab: 'tutoriales', tutorialId: null }),
  },
  {
    id: 'tutoriales.item',
    pattern: '/dashboard/tutoriales/:tutorialId',
    parse: (p) => ({ tab: 'tutoriales', tutorialId: p.tutorialId || null }),
  },

  // --- Blog ---
  {
    id: 'blog.root',
    pattern: '/dashboard/blog',
    parse: () => ({ tab: 'blog', blogSlug: null }),
  },
  {
    id: 'blog.post',
    pattern: '/dashboard/blog/:slug',
    parse: (p) => ({ tab: 'blog', blogSlug: p.slug || null }),
  },
];

const dashboardPatternRouter = new PatternRouter<DashboardRouteState>(DASHBOARD_ROUTES);

const ADMIN_ROUTES: RouteDefinition<AdminRouteState>[] = [
  {
    id: 'admin.root',
    pattern: '/admin',
    parse: () => ({ tab: 'resumen', storeId: null, storeSection: null }),
  },
  {
    id: 'admin.tiendas.store',
    pattern: '/admin/tiendas/:storeId',
    parse: (p) => ({ tab: 'tiendas', storeId: p.storeId, storeSection: null }),
  },
  {
    id: 'admin.tiendas.store.section',
    pattern: '/admin/tiendas/:storeId/:section',
    parse: (p) => {
      const sec = p.section.toLowerCase() as AdminStoreSection;
      if (!VALID_ADMIN_STORE_SECTIONS.has(sec)) return null;
      return { tab: 'tiendas', storeId: p.storeId, storeSection: sec };
    },
  },
  {
    id: 'admin.tab',
    pattern: '/admin/:tab',
    parse: (p) => {
      const tab = p.tab.toLowerCase() as AdminTabId;
      if (!VALID_ADMIN_TABS.has(tab)) return null;
      return { tab, storeId: null, storeSection: null };
    },
  },
];

const adminPatternRouter = new PatternRouter<AdminRouteState>(ADMIN_ROUTES);

export function pathFromState(state: DashboardRouteState): string {
  const safeTab: MainTab = VALID_MAIN_TABS.has(state.tab) ? state.tab : 'inicio';

  switch (safeTab) {
    case 'inicio': {
      if (state.subtab === 'pedidos') {
        const orderId = state.orderId?.trim() || null;
        const stageSlug = state.orderStage ? orderStageToSlug(state.orderStage) : null;
        const sec =
          state.orderSection && state.orderSection !== 'resumen' && VALID_ORDER_SECTIONS.has(state.orderSection)
            ? state.orderSection
            : null;

        if (state.ordersView === 'board') {
          const bTab =
            state.ordersBoardTab && VALID_ORDERS_BOARD_TABS.has(state.ordersBoardTab)
              ? state.ordersBoardTab
              : 'por-confirmar';

          if (orderId) {
            if (stageSlug) {
              return buildPatternPath('/dashboard/pedidos/tablero/:boardTab/:orderId/estado/:stage', {
                boardTab: bTab,
                orderId,
                stage: stageSlug,
              });
            }
            if (sec) {
              return buildPatternPath('/dashboard/pedidos/tablero/:boardTab/:orderId/:section', {
                boardTab: bTab,
                orderId,
                section: sec,
              });
            }
            return buildPatternPath('/dashboard/pedidos/tablero/:boardTab/:orderId', {
              boardTab: bTab,
              orderId,
            });
          }

          if (bTab !== 'por-confirmar') {
            return `${DASHBOARD_BASE}/pedidos/tablero/${bTab}`;
          }
          return `${DASHBOARD_BASE}/pedidos/tablero`;
        }

        const tTab =
          state.ordersTab && VALID_ORDERS_TABLE_TABS.has(state.ordersTab)
            ? state.ordersTab
            : 'por-confirmar';

        if (orderId) {
          if (tTab !== 'por-confirmar') {
            if (stageSlug) {
              return buildPatternPath('/dashboard/pedidos/:ordersTab/:orderId/estado/:stage', {
                ordersTab: tTab,
                orderId,
                stage: stageSlug,
              });
            }
            if (sec) {
              return buildPatternPath('/dashboard/pedidos/:ordersTab/:orderId/:section', {
                ordersTab: tTab,
                orderId,
                section: sec,
              });
            }
            return buildPatternPath('/dashboard/pedidos/:ordersTab/:orderId', {
              ordersTab: tTab,
              orderId,
            });
          }

          if (stageSlug) {
            return buildPatternPath('/dashboard/pedidos/:orderId/estado/:stage', {
              orderId,
              stage: stageSlug,
            });
          }
          if (sec) {
            return buildPatternPath('/dashboard/pedidos/:orderId/:section', {
              orderId,
              section: sec,
            });
          }
          return buildPatternPath('/dashboard/pedidos/:orderId', { orderId });
        }

        if (tTab !== 'por-confirmar') {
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
        const visualCat = state.catalogCategory?.trim();
        if (visualCat && visualCat.toLowerCase() !== 'pdf') {
          return buildPatternPath('/dashboard/productos/catalogo-visual/:category', {
            category: visualCat,
          });
        }
        return `${DASHBOARD_BASE}/productos/catalogo-visual`;
      }
      if (state.productAction === 'new') {
        return `${DASHBOARD_BASE}/productos/nuevo`;
      }
      if (state.productAction === 'variants' && state.productId) {
        if (state.productVariantSection?.trim()) {
          return buildPatternPath('/dashboard/productos/:productId/variantes/:variantSection', {
            productId: state.productId,
            variantSection: state.productVariantSection.trim(),
          });
        }
        return buildPatternPath('/dashboard/productos/:productId/variantes', {
          productId: state.productId,
        });
      }
      if (state.productAction === 'edit' && state.productId) {
        return buildPatternPath('/dashboard/productos/:productId', {
          productId: state.productId,
        });
      }
      const listCat = state.catalogCategory?.trim();
      if (listCat && !['categorías', 'categorias', 'todas'].includes(listCat.toLowerCase())) {
        return buildPatternPath('/dashboard/productos/categoria/:category', {
          category: listCat,
        });
      }
      return `${DASHBOARD_BASE}/productos`;
    }

    case 'chatbot': {
      if (state.subtab && state.subtab !== 'inbox') {
        const channelSlug = CHANNEL_SUBTAB_TO_SLUG[state.subtab];
        if (channelSlug) {
          if (state.channelSection?.trim()) {
            return buildPatternPath('/dashboard/canales/:channel/:section', {
              channel: channelSlug,
              section: state.channelSection.trim(),
            });
          }
          return `${DASHBOARD_BASE}/canales/${channelSlug}`;
        }
      }

      const convId = state.conversationId?.trim() || null;
      const panel =
        state.conversationPanel && VALID_CONVERSATION_PANELS.has(state.conversationPanel)
          ? state.conversationPanel
          : null;
      const filter = state.chatbotFilter || 'all';
      const filterSlug = CHATBOT_FILTER_TO_SLUG[filter] || 'todas';

      if (convId) {
        if (filter !== 'all') {
          if (panel) {
            return buildPatternPath('/dashboard/conversaciones/:filter/:conversationId/:panel', {
              filter: filterSlug,
              conversationId: convId,
              panel,
            });
          }
          return buildPatternPath('/dashboard/conversaciones/:filter/:conversationId', {
            filter: filterSlug,
            conversationId: convId,
          });
        }
        if (panel) {
          return buildPatternPath('/dashboard/conversaciones/:conversationId/:panel', {
            conversationId: convId,
            panel,
          });
        }
        return buildPatternPath('/dashboard/conversaciones/:conversationId', {
          conversationId: convId,
        });
      }

      if (filter === 'unattended') {
        return `${DASHBOARD_BASE}/conversaciones/no-atendidas`;
      }
      if (filter === 'sales') {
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
      if (sub === 'agente-flujos' && state.flowNodeId?.trim()) {
        return buildPatternPath('/dashboard/vendedor/agente/flujos/:flowNodeId', {
          flowNodeId: state.flowNodeId.trim(),
        });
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
      const hasFilter =
        state.promoFilter &&
        state.promoFilter !== 'todas' &&
        VALID_PROMO_FILTERS.has(state.promoFilter);

      if (state.promoAction === 'new') {
        return hasFilter
          ? `${DASHBOARD_BASE}/promociones/${state.promoFilter}/nueva`
          : `${DASHBOARD_BASE}/promociones/nueva`;
      }
      if (state.promoAction === 'edit' && state.promoId) {
        if (hasFilter) {
          return buildPatternPath('/dashboard/promociones/:promoFilter/:promoId', {
            promoFilter: state.promoFilter!,
            promoId: state.promoId,
          });
        }
        return buildPatternPath('/dashboard/promociones/editar/:promoId', {
          promoId: state.promoId,
        });
      }
      if (hasFilter) {
        return `${DASHBOARD_BASE}/promociones/${state.promoFilter}`;
      }
      return `${DASHBOARD_BASE}/promociones`;
    }

    case 'contactos': {
      const seg = state.contactSegmentId?.trim();
      const hasSegment = Boolean(seg && seg.toLowerCase() !== 'todos');
      const cid = state.contactId?.trim() || null;
      const cTab =
        state.contactTab && state.contactTab !== 'perfil' && VALID_CONTACT_TABS.has(state.contactTab)
          ? state.contactTab
          : null;

      if (hasSegment && cid) {
        if (cTab) {
          return buildPatternPath('/dashboard/contactos/segmento/:segmentId/:contactId/:contactTab', {
            segmentId: seg!,
            contactId: cid,
            contactTab: cTab,
          });
        }
        return buildPatternPath('/dashboard/contactos/segmento/:segmentId/:contactId', {
          segmentId: seg!,
          contactId: cid,
        });
      }
      if (hasSegment) {
        return buildPatternPath('/dashboard/contactos/segmento/:segmentId', {
          segmentId: seg!,
        });
      }
      if (cid) {
        if (cTab) {
          return buildPatternPath('/dashboard/contactos/:contactId/:contactTab', {
            contactId: cid,
            contactTab: cTab,
          });
        }
        return buildPatternPath('/dashboard/contactos/:contactId', {
          contactId: cid,
        });
      }
      return `${DASHBOARD_BASE}/contactos`;
    }

    case 'reportes': {
      const sec = state.reportsSection?.trim();
      const secLower = sec?.toLowerCase();
      if (sec && secLower !== 'principales' && secLower !== 'principal') {
        return buildPatternPath('/dashboard/metricas/:section', { section: sec });
      }
      return `${DASHBOARD_BASE}/metricas`;
    }

    case 'integraciones': {
      const cat =
        state.integrationsCategory && VALID_INTEGRATIONS_SLUGS.has(state.integrationsCategory)
          ? state.integrationsCategory
          : 'todas';
      const intId = state.integrationId?.trim() || null;
      const sec =
        state.integrationSection && VALID_INTEGRATION_SECTIONS.has(state.integrationSection)
          ? state.integrationSection
          : null;

      if (intId) {
        if (cat !== 'todas') {
          if (sec) {
            return buildPatternPath('/dashboard/integraciones/:category/:integrationId/:section', {
              category: cat,
              integrationId: intId,
              section: sec,
            });
          }
          return buildPatternPath('/dashboard/integraciones/:category/:integrationId', {
            category: cat,
            integrationId: intId,
          });
        }
        if (sec) {
          return buildPatternPath('/dashboard/integraciones/:integrationId/:section', {
            integrationId: intId,
            section: sec,
          });
        }
        return buildPatternPath('/dashboard/integraciones/:integrationId', {
          integrationId: intId,
        });
      }

      if (cat !== 'todas') {
        return `${DASHBOARD_BASE}/integraciones/${cat}`;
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

    case 'tutoriales': {
      if (state.tutorialId?.trim()) {
        return buildPatternPath('/dashboard/tutoriales/:tutorialId', {
          tutorialId: state.tutorialId.trim(),
        });
      }
      return `${DASHBOARD_BASE}/tutoriales`;
    }

    case 'blog': {
      if (state.blogSlug?.trim()) {
        return buildPatternPath('/dashboard/blog/:slug', {
          slug: state.blogSlug.trim(),
        });
      }
      return `${DASHBOARD_BASE}/blog`;
    }

    default:
      return `${DASHBOARD_BASE}/inicio`;
  }
}

export const DEFAULT_DASHBOARD_PATH = pathFromState(getFallbackDashboardState());

export function stateFromPath(pathname: string): DashboardRouteState | null {
  const normRaw = normalizePathname(pathname);
  const norm = normRaw.toLowerCase();
  if (norm !== DASHBOARD_BASE && !norm.startsWith(`${DASHBOARD_BASE}/`)) {
    return null;
  }
  const directMatch = dashboardPatternRouter.match(normRaw);
  if (directMatch) return directMatch.state;

  // Legacy prefix aliases inherit all deep nested subpaths automatically
  if (norm.startsWith('/dashboard/inicio/pedidos/')) {
    const rewritten = `/dashboard/pedidos/${normRaw.slice('/dashboard/inicio/pedidos/'.length)}`;
    const aliasMatch = dashboardPatternRouter.match(rewritten);
    if (aliasMatch) return aliasMatch.state;
  }
  if (norm.startsWith('/dashboard/chatbot/')) {
    const rest = normRaw.slice('/dashboard/chatbot/'.length);
    const rewritten = rest.toLowerCase().startsWith('canal-whatsapp')
      ? `/dashboard/canales/whatsapp${rest.slice('canal-whatsapp'.length)}`
      : `/dashboard/conversaciones/${rest}`;
    const aliasMatch = dashboardPatternRouter.match(rewritten);
    if (aliasMatch) return aliasMatch.state;
  }

  return null;
}

export function adminPathFromState(state: AdminRouteState): string {
  const safeTab = VALID_ADMIN_TABS.has(state.tab) ? state.tab : 'resumen';
  if (safeTab === 'resumen') return ADMIN_BASE;
  if (safeTab === 'tiendas' && state.storeId?.trim()) {
    if (
      state.storeSection &&
      state.storeSection !== 'resumen' &&
      VALID_ADMIN_STORE_SECTIONS.has(state.storeSection)
    ) {
      return buildPatternPath('/admin/tiendas/:storeId/:section', {
        storeId: state.storeId.trim(),
        section: state.storeSection,
      });
    }
    return buildPatternPath('/admin/tiendas/:storeId', {
      storeId: state.storeId.trim(),
    });
  }
  return `${ADMIN_BASE}/${safeTab}`;
}

export function adminStateFromPath(pathname: string): { state: AdminRouteState; valid: boolean } {
  const normRaw = normalizePathname(pathname);
  const norm = normRaw.toLowerCase();
  if (norm !== ADMIN_BASE && !norm.startsWith(`${ADMIN_BASE}/`)) {
    return { state: { tab: 'resumen', storeId: null, storeSection: null }, valid: false };
  }
  const match = adminPatternRouter.match(normRaw);
  if (!match) {
    return { state: { tab: 'resumen', storeId: null, storeSection: null }, valid: false };
  }
  return { state: match.state, valid: true };
}

export function adminPathFromTab(tab: string): string {
  const safeTab = VALID_ADMIN_TABS.has(tab as AdminTabId) ? (tab as AdminTabId) : 'resumen';
  return adminPathFromState({ tab: safeTab });
}

export function adminTabFromPath(pathname: string): { tab: AdminTabId; valid: boolean } {
  const parsed = adminStateFromPath(pathname);
  return { tab: parsed.state.tab, valid: parsed.valid };
}

export function getAdminPageTitle(tabOrState: AdminTabId | AdminRouteState): string {
  if (typeof tabOrState === 'string') {
    const label = ADMIN_TAB_TITLES[tabOrState] || 'Admin';
    return `${label} · Admin Lidini`;
  }
  const baseLabel = ADMIN_TAB_TITLES[tabOrState.tab] || 'Admin';
  if (tabOrState.tab === 'tiendas' && tabOrState.storeId) {
    return `Empresa ${tabOrState.storeId} · ${baseLabel} · Admin Lidini`;
  }
  return `${baseLabel} · Admin Lidini`;
}

export function parsePublicAppRoute(pathname: string, search: string = ''): PublicAppRoute | null {
  const normRaw = normalizePathname(pathname);
  const segs = normRaw.split('/').filter(Boolean);
  const first = (segs[0] || '').toLowerCase();
  const params = new URLSearchParams(search);

  if (first === 'track') {
    const pathId = segs[1] ? (() => { try { return decodeURIComponent(segs[1]); } catch { return segs[1]; } })() : null;
    const queryId = params.get('id') || params.get('track');
    const resolved = (pathId || queryId || '').trim() || null;
    return { kind: 'track', orderId: resolved };
  }

  const queryTrack = params.get('id') || params.get('track');
  if (normRaw === '/' && queryTrack?.trim()) {
    return { kind: 'track', orderId: queryTrack.trim() };
  }

  if (first === 'invitacion' || first === 'invite') {
    const pathToken = segs[1] ? (() => { try { return decodeURIComponent(segs[1]); } catch { return segs[1]; } })() : null;
    const queryToken = params.get('token');
    const resolved = (pathToken || queryToken || '').trim() || null;
    return { kind: 'invite', token: resolved };
  }

  if (first === 'welcome-form') {
    const rawStep = Number(segs[1] ?? params.get('step'));
    const step = Number.isFinite(rawStep) && rawStep >= 1 && rawStep <= 6 ? Math.floor(rawStep) : 1;
    return { kind: 'welcome-form', step };
  }

  return null;
}

export function buildWelcomeFormPath(step: number): string {
  const safeStep = Number.isFinite(step) ? Math.min(6, Math.max(1, Math.floor(step))) : 1;
  return `/welcome-form/${safeStep}`;
}

export function isTabAllowedByTeamModules(
  tab: MainTab,
  teamModules: TeamModulesConfig
): boolean {
  if (tab === 'mi-web' && teamModules.showMiWebModule === false) {
    return false;
  }
  return true;
}

export function isDashboardStateAllowedForRole(
  state: DashboardRouteState,
  accessRole?: StoreAccessRole | null
): boolean {
  if (accessRole !== 'Usuario') return true;
  switch (state.tab) {
    case 'inicio':
      return !state.subtab || state.subtab === 'general' || state.subtab === 'pedidos';
    case 'caja':
      return true;
    case 'productos':
      return (
        (!state.subtab ||
          state.subtab === 'mis-productos' ||
          state.subtab === 'catalogo-visual') &&
        state.productAction !== 'new'
      );
    case 'chatbot':
      return !state.subtab || state.subtab === 'inbox';
    case 'contactos':
      return true;
    case 'tutoriales':
      return true;
    case 'blog':
      return true;
    default:
      return false;
  }
}

export function isDashboardStateAllowed(
  state: DashboardRouteState,
  teamModules: TeamModulesConfig,
  accessRole?: StoreAccessRole | null
): boolean {
  if (!isTabAllowedByTeamModules(state.tab, teamModules)) {
    return false;
  }
  if (!isDashboardStateAllowedForRole(state, accessRole)) {
    return false;
  }
  return true;
}

export function resolveAccessibleDashboardState(
  state: DashboardRouteState | null,
  teamModules: TeamModulesConfig,
  accessRole?: StoreAccessRole | null
): { state: DashboardRouteState; redirected: boolean } {
  if (!state) {
    return { state: getFallbackDashboardState(), redirected: true };
  }
  if (!isDashboardStateAllowed(state, teamModules, accessRole)) {
    return { state: getFallbackDashboardState(), redirected: true };
  }
  return { state, redirected: false };
}

export function getDashboardBreadcrumbs(state: DashboardRouteState): RouteBreadcrumb[] {
  const crumbs: RouteBreadcrumb[] = [];

  if (state.tab === 'inicio' && state.subtab === 'pedidos') {
    crumbs.push({
      label: 'Pedidos',
      path: pathFromState({ tab: 'inicio', subtab: 'pedidos', ordersView: 'table', ordersTab: 'por-confirmar' }),
      state: { tab: 'inicio', subtab: 'pedidos', ordersView: 'table', ordersTab: 'por-confirmar' },
    });
    if (state.ordersView === 'board') {
      const bTab = state.ordersBoardTab || 'por-confirmar';
      crumbs.push({
        label: 'Tablero',
        path: pathFromState({ tab: 'inicio', subtab: 'pedidos', ordersView: 'board', ordersBoardTab: bTab }),
        state: { tab: 'inicio', subtab: 'pedidos', ordersView: 'board', ordersBoardTab: bTab },
      });
    } else if (state.ordersTab && state.ordersTab !== 'por-confirmar') {
      const tLabels: Record<OrderTableTab, string> = {
        'por-confirmar': 'Por confirmar',
        'pagos-por-validar': 'Pagos por validar',
        'en-curso': 'En curso',
        terminados: 'Terminados',
      };
      crumbs.push({
        label: tLabels[state.ordersTab],
        path: pathFromState({ tab: 'inicio', subtab: 'pedidos', ordersView: 'table', ordersTab: state.ordersTab }),
        state: { tab: 'inicio', subtab: 'pedidos', ordersView: 'table', ordersTab: state.ordersTab },
      });
    }
    if (state.orderId) {
      const orderState: DashboardRouteState = {
        ...state,
        orderStage: null,
        orderSection: null,
      };
      crumbs.push({
        label: `Pedido #${state.orderId}`,
        path: pathFromState(orderState),
        state: orderState,
      });
      if (state.orderStage) {
        crumbs.push({
          label: `Estado: ${ORDER_STAGE_LABELS[state.orderStage] || state.orderStage}`,
          path: pathFromState(state),
          state,
        });
      }
    }
    return crumbs;
  }

  if (state.tab === 'productos') {
    crumbs.push({
      label: 'Productos',
      path: pathFromState({ tab: 'productos', subtab: 'mis-productos' }),
      state: { tab: 'productos', subtab: 'mis-productos' },
    });
    if (state.subtab === 'catalogo-visual') {
      crumbs.push({
        label: 'Catálogo visual',
        path: pathFromState({ tab: 'productos', subtab: 'catalogo-visual' }),
        state: { tab: 'productos', subtab: 'catalogo-visual' },
      });
      if (state.catalogCategory && state.catalogCategory.toLowerCase() !== 'pdf') {
        crumbs.push({
          label: state.catalogCategory,
          path: pathFromState(state),
          state,
        });
      }
    } else if (state.productAction === 'variants' && state.productId) {
      const variantsRoot: DashboardRouteState = {
        tab: 'productos',
        subtab: 'mis-productos',
        productAction: 'variants',
        productId: state.productId,
      };
      crumbs.push({
        label: 'Variantes',
        path: pathFromState(variantsRoot),
        state: variantsRoot,
      });
      if (state.productVariantSection) {
        crumbs.push({
          label:
            state.productVariantSection === 'combinaciones'
              ? 'Combinaciones'
              : state.productVariantSection,
          path: pathFromState(state),
          state,
        });
      }
    } else if (state.productAction === 'new') {
      crumbs.push({ label: 'Nuevo producto', path: pathFromState(state), state });
    } else if (state.productAction === 'edit' && state.productId) {
      crumbs.push({ label: 'Editar producto', path: pathFromState(state), state });
    } else if (state.catalogCategory) {
      crumbs.push({
        label: state.catalogCategory,
        path: pathFromState(state),
        state,
      });
    }
    return crumbs;
  }

  if (state.tab === 'contactos') {
    crumbs.push({
      label: 'Contactos',
      path: pathFromState({ tab: 'contactos' }),
      state: { tab: 'contactos' },
    });
    if (state.contactSegmentId && state.contactSegmentId.toLowerCase() !== 'todos') {
      const segState: DashboardRouteState = {
        tab: 'contactos',
        contactSegmentId: state.contactSegmentId,
      };
      crumbs.push({
        label: `Segmento`,
        path: pathFromState(segState),
        state: segState,
      });
    }
    if (state.contactId) {
      const contactRoot: DashboardRouteState = {
        ...state,
        contactTab: null,
      };
      crumbs.push({
        label: 'Contacto',
        path: pathFromState(contactRoot),
        state: contactRoot,
      });
      if (state.contactTab && state.contactTab !== 'perfil') {
        const tabLabels: Record<ContactRouteTab, string> = {
          perfil: 'Perfil',
          pedidos: 'Pedidos',
          actividad: 'Actividad',
          notas: 'Notas',
        };
        crumbs.push({
          label: tabLabels[state.contactTab] || state.contactTab,
          path: pathFromState(state),
          state,
        });
      }
    }
    return crumbs;
  }

  if (state.tab === 'chatbot') {
    if (state.subtab === 'canal-whatsapp') {
      const waRoot: DashboardRouteState = { tab: 'chatbot', subtab: 'canal-whatsapp' };
      crumbs.push({ label: 'WhatsApp', path: pathFromState(waRoot), state: waRoot });
      if (state.channelSection) {
        crumbs.push({ label: state.channelSection, path: pathFromState(state), state });
      }
      return crumbs;
    }
    crumbs.push({
      label: 'Conversaciones',
      path: pathFromState({ tab: 'chatbot', subtab: 'inbox', chatbotFilter: 'all' }),
      state: { tab: 'chatbot', subtab: 'inbox', chatbotFilter: 'all' },
    });
    if (state.conversationId) {
      crumbs.push({
        label: `Chat ${state.conversationId}`,
        path: pathFromState(state),
        state,
      });
    }
    return crumbs;
  }

  if (state.tab === 'integraciones') {
    crumbs.push({
      label: 'Integraciones',
      path: pathFromState({ tab: 'integraciones', integrationsCategory: 'todas' }),
      state: { tab: 'integraciones', integrationsCategory: 'todas' },
    });
    if (state.integrationsCategory && state.integrationsCategory !== 'todas') {
      const catState: DashboardRouteState = {
        tab: 'integraciones',
        integrationsCategory: state.integrationsCategory,
      };
      crumbs.push({
        label: INTEGRATIONS_SLUG_TO_CAT_LABEL[state.integrationsCategory] || state.integrationsCategory,
        path: pathFromState(catState),
        state: catState,
      });
    }
    if (state.integrationId) {
      crumbs.push({
        label: state.integrationId,
        path: pathFromState(state),
        state,
      });
    }
    return crumbs;
  }

  if (state.tab === 'tutoriales') {
    crumbs.push({
      label: 'Tutoriales',
      path: pathFromState({ tab: 'tutoriales' }),
      state: { tab: 'tutoriales' },
    });
    if (state.tutorialId) {
      crumbs.push({
        label: 'Video tutorial',
        path: pathFromState(state),
        state,
      });
    }
    return crumbs;
  }

  if (state.tab === 'blog') {
    crumbs.push({
      label: 'Blog',
      path: pathFromState({ tab: 'blog' }),
      state: { tab: 'blog' },
    });
    if (state.blogSlug) {
      crumbs.push({
        label: 'Artículo',
        path: pathFromState(state),
        state,
      });
    }
    return crumbs;
  }

  const meta = DASHBOARD_ROUTE_TABLE[state.tab];
  if (meta) {
    crumbs.push({
      label: (state.subtab && meta.subtabTitles?.[state.subtab]) || meta.title,
      path: pathFromState(state),
      state,
    });
  }
  return crumbs;
}

export function getDashboardPageTitle(state: DashboardRouteState): string {
  if (state.tab === 'inicio' && state.subtab === 'pedidos') {
    if (state.orderId) {
      const stagePart = state.orderStage ? `${ORDER_STAGE_LABELS[state.orderStage]} · ` : '';
      return `${stagePart}Pedido · Pedidos · Lidini`;
    }
    if (state.ordersView === 'board') {
      return 'Tablero de pedidos · Lidini';
    }
    return 'Pedidos · Lidini';
  }
  if (state.tab === 'chatbot' && (!state.subtab || state.subtab === 'inbox')) {
    if (state.conversationId) {
      if (state.chatbotFilter === 'unattended') return 'Chat · No atendidas · Conversaciones · Lidini';
      if (state.chatbotFilter === 'sales') return 'Chat · Ventas · Conversaciones · Lidini';
      return 'Chat · Conversaciones · Lidini';
    }
    if (state.chatbotFilter === 'unattended') return 'No atendidas · Conversaciones · Lidini';
    if (state.chatbotFilter === 'sales') return 'Ventas · Conversaciones · Lidini';
    return 'Conversaciones · Lidini';
  }
  if (state.tab === 'productos') {
    if (state.productAction === 'new') return 'Nuevo producto · Lidini';
    if (state.productAction === 'variants') return 'Variantes · Producto · Lidini';
    if (state.productAction === 'edit') return 'Editar producto · Lidini';
    if (state.subtab === 'catalogo-visual') return 'Catálogo visual · Lidini';
    if (state.catalogCategory) return `${state.catalogCategory} · Productos · Lidini`;
    return 'Productos · Lidini';
  }
  if (state.tab === 'promociones') {
    if (state.promoAction === 'new') return 'Nueva promoción · Lidini';
    if (state.promoAction === 'edit') return 'Editar promoción · Lidini';
    return 'Promociones · Lidini';
  }
  if (state.tab === 'contactos') {
    if (state.contactId) {
      const tabPart =
        state.contactTab === 'pedidos'
          ? 'Pedidos · '
          : state.contactTab === 'actividad' || state.contactTab === 'notas'
          ? 'Actividad · '
          : '';
      return `${tabPart}Contacto · Contactos · Lidini`;
    }
    if (state.contactSegmentId && state.contactSegmentId.toLowerCase() !== 'todos') {
      return 'Segmento · Contactos · Lidini';
    }
    return 'Contactos · Lidini';
  }
  if (state.tab === 'reportes') {
    return 'Métricas · Lidini';
  }
  if (state.tab === 'planes') {
    return state.plansCompare ? 'Comparar planes · Lidini' : 'Planes y precios · Lidini';
  }
  if (state.tab === 'tutoriales') {
    return 'Tutoriales · Lidini';
  }
  if (state.tab === 'blog') {
    return 'Blog · Lidini';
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
  state: AdminRouteState;
  path: string;
  fullUrl: string;
} | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const rawNext = params.get('next');
  if (!rawNext) return null;
  const trimmed = rawNext.trim();
  if (trimmed === 'admin') {
    const st: AdminRouteState = { tab: 'resumen', storeId: null, storeSection: null };
    return { tab: 'resumen', state: st, path: ADMIN_BASE, fullUrl: ADMIN_BASE };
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
    const { state } = adminStateFromPath(parsedUrl.pathname);
    const canonicalPath = adminPathFromState(state);
    return {
      tab: state.tab,
      state,
      path: canonicalPath,
      fullUrl: `${canonicalPath}${parsedUrl.search || ''}`,
    };
  } catch {
    return null;
  }
}

export const MCP_OAUTH_AUTHORIZE_PATH = '/mcp/oauth/authorize';

export function extractSafeMcpOAuthNext(search: string): {
  path: string;
  search: string;
  fullUrl: string;
} | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const rawNext = params.get('next');
  if (!rawNext) return null;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith(MCP_OAUTH_AUTHORIZE_PATH) || trimmed.startsWith('//')) {
    return null;
  }
  if (
    trimmed.length > MCP_OAUTH_AUTHORIZE_PATH.length &&
    trimmed[MCP_OAUTH_AUTHORIZE_PATH.length] !== '/' &&
    trimmed[MCP_OAUTH_AUTHORIZE_PATH.length] !== '?'
  ) {
    return null;
  }
  try {
    const parsedUrl = new URL(trimmed, 'https://lidini.local');
    if (parsedUrl.origin !== 'https://lidini.local') return null;
    const nextSearch = parsedUrl.search || '';
    return {
      path: MCP_OAUTH_AUTHORIZE_PATH,
      search: nextSearch,
      fullUrl: `${MCP_OAUTH_AUTHORIZE_PATH}${nextSearch}`,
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
