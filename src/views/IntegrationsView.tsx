import React, { useEffect, useMemo, useState } from 'react';
import {
  IoCheckmarkCircleOutline,
  IoChevronDownOutline,
  IoCopyOutline,
  IoDownloadOutline,
  IoKeyOutline,
  IoLogoTiktok,
  IoLogoWhatsapp,
  IoMegaphoneOutline,
  IoOpenOutline,
  IoSearchOutline,
  IoShieldCheckmarkOutline,
  IoStorefrontOutline,
} from '../components/Icons';
import { notifyAction } from '../components/ActionToast';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Empty, EmptyHeader, EmptyTitle } from '../components/ui/empty';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs';
import { Textarea } from '../components/ui/textarea';
import { StoreSettings } from '../types';
import { submitFeedbackToSupabase } from '../services/storeService';
import { loadWorkspaceConfig } from '../services/workspaceConfigService';
import {
  INTEGRATIONS_CAT_LABEL_TO_SLUG,
  INTEGRATIONS_SLUG_TO_CAT_LABEL,
  IntegrationsCategorySlug,
  isPlainLeftClick,
  pathFromState,
} from '../routing/dashboardRoutes';
import { resolveStorePermissions } from '../utils/rolePermissions';
import { getClientPlatformUrls } from '../lib/hostGroup';

type IntegrationCategory =
  | 'Todas'
  | 'E-commerce'
  | 'ERP'
  | 'Pagos'
  | 'Envíos'
  | 'Marketing'
  | 'Canal';

interface IntegrationCatalogItem {
  id: string;
  name: string;
  category: Exclude<IntegrationCategory, 'Todas'>;
  description: string;
  actionLabel: string;
  details: string[];
  routeTarget?: { tab: string; subTab?: string };
  modalTarget?: 'storefront' | 'claude' | 'chatgpt';
  statusHint?: string;
  iconBg: string;
  icon: React.ReactNode;
}

interface UpcomingIntegrationItem {
  id: string;
  name: string;
  countryFlag?: string;
  category: Exclude<IntegrationCategory, 'Todas'>;
  description: string;
  iconBg: string;
  icon: React.ReactNode;
}

const ClaudeBrandIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 2.5v19M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M6.7 4.2l10.6 15.6M17.3 4.2 6.7 19.8M2.5 12h19"
      stroke="#d97757"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
  </svg>
);

const ChatGptBrandIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" stroke="#0f172a" strokeWidth="1.6" strokeDasharray="3.2 2.2" />
    <path
      d="M12 5.2a3.3 3.3 0 0 1 2.86 1.65l2.75 1.59a3.3 3.3 0 0 1 1.2 4.51l-1.59 2.75a3.3 3.3 0 0 1-4.51 1.2l-2.75-1.59a3.3 3.3 0 0 1-1.2-4.51l1.59-2.75A3.3 3.3 0 0 1 12 5.2Z"
      stroke="#0f172a"
      strokeWidth="1.5"
    />
  </svg>
);

const MercadoPagoBrandIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <ellipse cx="12" cy="12" rx="9.5" ry="6.5" stroke="#0284c7" strokeWidth="1.8" />
    <path
      d="M7.5 12.2c1.4-1.2 3.1-1.2 4.5 0 1.4 1.2 3.1 1.2 4.5 0"
      stroke="#0284c7"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

const MetaBrandIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M18.18 8c4.4 0 4.4 8 0 8-4.4 0-6.18-8-12.36-8-4.4 0-4.4 8 0 8 6.18 0 7.96-8 12.36-8Z"
      stroke="#0284c7"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const MercadoLibreBrandIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <ellipse cx="12" cy="12" rx="9.2" ry="6.8" fill="#fef08a" stroke="#ca8a04" strokeWidth="1.6" />
    <path
      d="M7.5 12h9M10 9.8l2 2.2 2-2.2"
      stroke="#854d0e"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const INTEGRATION_ITEMS: IntegrationCatalogItem[] = [
  {
    id: 'whatsapp',
    name: 'WhatsApp Business',
    category: 'Canal',
    description: 'Conecta tu número y empieza a vender por WhatsApp.',
    actionLabel: 'Revisar',
    details: [
      'Atención automatizada 24/7 con tu vendedor IA en tu número.',
      'Envío de catálogo, precios, variantes y stock en tiempo real.',
      'Sincronización directa de conversaciones y pedidos.',
    ],
    routeTarget: { tab: 'chatbot', subTab: 'canal-whatsapp' },
    iconBg: 'bg-emerald-50 text-emerald-600',
    icon: <IoLogoWhatsapp className="w-6 h-6" />,
  },
  {
    id: 'storefront',
    name: 'Storefront Headless',
    category: 'E-commerce',
    description: 'Conecta tu web externa (Next.js, React, Vite) al catálogo y checkout.',
    actionLabel: 'Configurar',
    details: [
      'Disponible en Plan Premium con llaves pk_live_ y CORS en Configuración → Claves API.',
      'OAuth PKCE con Google y contraseña para tus compradores.',
      'Guía SKILL.md, mini-SDK TypeScript y totales calculados en servidor.',
    ],
    modalTarget: 'storefront',
    iconBg: 'bg-[#ecfdf5] text-[#164e43]',
    icon: <IoStorefrontOutline className="w-6 h-6" />,
  },
  {
    id: 'claude',
    name: 'Claude',
    category: 'Canal',
    description: 'Consulta pedidos, stock y clientes conversando con Claude.',
    actionLabel: 'Abrir',
    statusHint: 'MCP · OAuth 2.1',
    details: [
      'Conector MCP remoto autenticado con OAuth 2.1.',
      'Consulta catálogo, pedidos y contratos de tu tienda sin copiar llaves.',
      'Compatible con Cursor y Claude Code vía token CLI en Claves API (Plan Premium).',
    ],
    modalTarget: 'claude',
    iconBg: 'bg-orange-50 text-[#d97757]',
    icon: <ClaudeBrandIcon className="w-6 h-6" />,
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    category: 'Canal',
    description: 'Consulta tu negocio y catálogo desde ChatGPT vía MCP.',
    actionLabel: 'Abrir',
    statusHint: 'MCP · OAuth 2.1',
    details: [
      'Conector MCP remoto con autorización OAuth 2.1 por tienda.',
      'Acceso controlado de lectura a catálogo, métricas y contratos API.',
      'Requiere plan ChatGPT con soporte para conectores MCP personalizados.',
    ],
    modalTarget: 'chatgpt',
    iconBg: 'bg-slate-100 text-slate-900',
    icon: <ChatGptBrandIcon className="w-6 h-6" />,
  },
  {
    id: 'mercadopago',
    name: 'Mercado Pago',
    category: 'Pagos',
    description: 'Acepta pagos con tarjeta y billeteras con confirmación automática.',
    actionLabel: 'Configurar',
    details: [
      'Links de pago automáticos dentro del checkout web y WhatsApp.',
      'Confirmación inmediata de pedidos al aprobarse el cobro.',
    ],
    routeTarget: { tab: 'configuracion', subTab: 'metodos-pago' },
    iconBg: 'bg-sky-50 text-sky-600',
    icon: <MercadoPagoBrandIcon className="w-6 h-6" />,
  },
];

const UPCOMING_ITEMS: UpcomingIntegrationItem[] = [
  {
    id: 'olva_courier',
    name: 'Olva Courier',
    countryFlag: '🇵🇪',
    category: 'Envíos',
    description: 'Registra envíos automáticos con Olva Courier.',
    iconBg: 'bg-violet-50 text-violet-700',
    icon: <span className="text-base font-bold leading-none">O</span>,
  },
  {
    id: 'tiktok_shop',
    name: 'TikTok Shop',
    category: 'E-commerce',
    description: 'Recibe y gestiona pedidos de TikTok Shop.',
    iconBg: 'bg-slate-900 text-white',
    icon: <IoLogoTiktok className="w-5 h-5" />,
  },
  {
    id: 'mercadolibre',
    name: 'Mercado Libre',
    category: 'E-commerce',
    description: 'Sincroniza publicaciones y pedidos de Mercado Libre.',
    iconBg: 'bg-amber-50 text-amber-700',
    icon: <MercadoLibreBrandIcon className="w-6 h-6" />,
  },
  {
    id: 'meta_ads',
    name: 'Meta Ads',
    category: 'Marketing',
    description: 'Mide retorno por anuncio y ventas por campaña.',
    iconBg: 'bg-sky-50 text-sky-600',
    icon: <MetaBrandIcon className="w-6 h-6" />,
  },
];

interface HeroSlide {
  id: string;
  kicker: string;
  title: string;
  bullets: string[];
  ctaLabel: string;
  integrationId?: string;
  ringColor: string;
  icon: React.ReactNode;
}

const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'storefront',
    kicker: 'E-COMMERCE',
    title: 'Storefront Headless',
    bullets: [
      'Catálogo, checkout y promociones en tiempo real',
      'OAuth PKCE, Google y contraseña integrados',
      'Claves pk_live_ y CORS en Configuración (Plan Premium)',
    ],
    ctaLabel: 'Configurar storefront',
    integrationId: 'storefront',
    ringColor: 'border-emerald-500/20',
    icon: <IoStorefrontOutline className="w-8 h-8 text-[#164e43]" />,
  },
  {
    id: 'claude',
    kicker: 'CANAL · MCP',
    title: 'Claude y ChatGPT',
    bullets: [
      'Consulta catálogo, pedidos y contratos API',
      'Autorización segura vía OAuth 2.1 por tienda',
      'Conecta en segundos con tu URL MCP remota',
    ],
    ctaLabel: 'Conectar Claude',
    integrationId: 'claude',
    ringColor: 'border-orange-500/20',
    icon: <ClaudeBrandIcon className="w-8 h-8" />,
  },
  {
    id: 'whatsapp',
    kicker: 'CANAL',
    title: 'WhatsApp Business',
    bullets: [
      'Vendedor IA activo 24/7 en tu número',
      'Envío automático de productos, precios y stock',
      'Pedidos y cobros centralizados en tu bandeja',
    ],
    ctaLabel: 'Revisar canal',
    integrationId: 'whatsapp',
    ringColor: 'border-emerald-500/20',
    icon: <IoLogoWhatsapp className="w-8 h-8 text-emerald-600" />,
  },
  {
    id: 'mercadopago',
    kicker: 'PAGOS',
    title: 'Mercado Pago',
    bullets: [
      'Links de pago con tarjeta y billeteras digitales',
      'Validación automática al aprobarse el pago',
      'Conciliación directa con tus pedidos y caja',
    ],
    ctaLabel: 'Configurar pagos',
    integrationId: 'mercadopago',
    ringColor: 'border-sky-500/20',
    icon: <MercadoPagoBrandIcon className="w-8 h-8" />,
  },
  {
    id: 'suggest',
    kicker: 'ECOSISTEMA',
    title: 'Sugiere una integración',
    bullets: [
      'Conectores de envío, ERP y canales en camino',
      'Priorizamos integraciones pedidas por tiendas',
      'Cuéntanos qué herramienta usa tu operación',
    ],
    ctaLabel: 'Sugerir integración',
    ringColor: 'border-[#164e43]/20',
    icon: <IoMegaphoneOutline className="w-8 h-8 text-[#164e43]" />,
  },
];

interface IntegrationsViewProps {
  settings: StoreSettings;
  isPremiumPlan?: boolean;
  onNavigateToTab: (tab: any, subtab?: string) => void;
  onOpenHelp?: () => void;
  category?: IntegrationsCategorySlug;
  onCategoryChange?: (slug: IntegrationsCategorySlug) => void;
}

export const IntegrationsView: React.FC<IntegrationsViewProps> = ({
  settings,
  isPremiumPlan = false,
  onNavigateToTab,
  onOpenHelp,
  category: controlledCategory,
  onCategoryChange,
}) => {
  const {
    canEditStoreSettings,
    canManageShippingPaymentsOAuth,
  } = resolveStorePermissions(settings);

  const [wsBundle, setWsBundle] = useState(() => loadWorkspaceConfig(settings.username));
  const [heroSlide, setHeroSlide] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const mapControlledCategory = (slug?: IntegrationsCategorySlug): IntegrationCategory => {
    const label = slug ? INTEGRATIONS_SLUG_TO_CAT_LABEL[slug] : 'Todas';
    return (label || 'Todas') as IntegrationCategory;
  };

  const [internalActiveCat, setInternalActiveCat] = useState<IntegrationCategory>(
    mapControlledCategory(controlledCategory)
  );
  const activeCat: IntegrationCategory = controlledCategory
    ? mapControlledCategory(controlledCategory)
    : internalActiveCat;

  const setActiveCat = (cat: IntegrationCategory) => {
    setInternalActiveCat(cat);
    const slug = INTEGRATIONS_CAT_LABEL_TO_SLUG[cat] || 'todas';
    onCategoryChange?.(slug);
  };

  useEffect(() => {
    setWsBundle(loadWorkspaceConfig(settings.username));
    const onWsChanged = (e: Event) => {
      const section = (e as CustomEvent)?.detail?.section;
      if (
        section === 'business' ||
        section === 'workspaceHydration' ||
        section === 'serverHydration'
      ) {
        setWsBundle(loadWorkspaceConfig(settings.username));
      }
    };
    window.addEventListener('lidini:workspace-cfg-changed', onWsChanged);
    return () => window.removeEventListener('lidini:workspace-cfg-changed', onWsChanged);
  }, [settings.username]);

  useEffect(() => {
    if (controlledCategory) {
      setInternalActiveCat(mapControlledCategory(controlledCategory));
    }
  }, [controlledCategory]);

  useEffect(() => {
    if (heroPaused) return;
    const id = window.setInterval(() => {
      setHeroSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 6500);
    return () => window.clearInterval(id);
  }, [heroPaused]);

  const waitlistStorageKey = `lidini_waitlist_${(settings.username || 'default').toLowerCase()}`;
  const [joinedWaitlistIds, setJoinedWaitlistIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(waitlistStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  });
  const [joiningWaitlistId, setJoiningWaitlistId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(waitlistStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setJoinedWaitlistIds(Array.isArray(parsed) ? parsed.map(String) : []);
    } catch {
      setJoinedWaitlistIds([]);
    }
  }, [waitlistStorageKey]);

  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestName, setSuggestName] = useState('');
  const [suggestNote, setSuggestNote] = useState('');
  const [suggestSubmitting, setSuggestSubmitting] = useState(false);

  const [detailItem, setDetailItem] = useState<IntegrationCatalogItem | null>(null);
  const [activeConfigModal, setActiveConfigModal] = useState<
    'storefront' | 'claude' | 'chatgpt' | null
  >(null);
  const [mcpCliOpen, setMcpCliOpen] = useState(false);

  const categories: IntegrationCategory[] = [
    'Todas',
    'E-commerce',
    'ERP',
    'Pagos',
    'Envíos',
    'Marketing',
    'Canal',
  ];

  const allApiKeys = wsBundle.business.apiKeys || [];
  const publishableKeys = useMemo(
    () =>
      allApiKeys.filter(
        (ak) => ak.keyType === 'publishable' || String(ak.prefix || '').startsWith('pk_live_')
      ),
    [allApiKeys]
  );

  const handleJoinWaitlist = async (item: UpcomingIntegrationItem) => {
    if (joinedWaitlistIds.includes(item.id) || joiningWaitlistId) return;
    setJoiningWaitlistId(item.id);
    try {
      const ok = await submitFeedbackToSupabase(
        settings.username,
        `[Lista de espera integración] ${item.name} (${item.category})`
      );
      if (!ok) {
        notifyAction('No se pudo registrar tu solicitud. Intenta de nuevo.', 'error');
        return;
      }
      const next = [...joinedWaitlistIds, item.id];
      setJoinedWaitlistIds(next);
      try {
        window.localStorage.setItem(waitlistStorageKey, JSON.stringify(next));
      } catch {}
      notifyAction(`Te uniste a la lista de espera de ${item.name}`, 'success');
    } finally {
      setJoiningWaitlistId(null);
    }
  };

  const getItemStatus = (item: IntegrationCatalogItem): {
    label: string;
    tone: 'emerald' | 'amber' | 'neutral';
  } => {
    if (item.id === 'whatsapp') {
      return settings.isWhatsappVerified
        ? { label: 'Conectado', tone: 'emerald' }
        : { label: 'Requiere atención', tone: 'amber' };
    }
    if (item.id === 'mercadopago') {
      return settings.paymentConfig?.mercadoPagoConnected
        ? { label: 'Conectado', tone: 'emerald' }
        : { label: 'Sin conectar', tone: 'neutral' };
    }
    if (item.id === 'storefront') {
      if (!isPremiumPlan) {
        return { label: 'Plan Premium', tone: 'amber' };
      }
      const activeCount = publishableKeys.filter((ak) => ak.active).length;
      return activeCount > 0
        ? {
            label: `${activeCount} ${activeCount === 1 ? 'llave activa' : 'llaves activas'}`,
            tone: 'emerald',
          }
        : { label: 'Sin llaves', tone: 'neutral' };
    }
    if (item.statusHint) {
      return { label: item.statusHint, tone: 'emerald' };
    }
    return wsBundle.integrations.connectedIds.includes(item.id)
      ? { label: 'Conectado', tone: 'emerald' }
      : { label: 'Sin conectar', tone: 'neutral' };
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return INTEGRATION_ITEMS.filter((item) => {
      if (activeCat !== 'Todas' && item.category !== activeCat) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, activeCat]);

  const filteredUpcoming = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return UPCOMING_ITEMS.filter((item) => {
      if (activeCat !== 'Todas' && item.category !== activeCat) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, activeCat]);

  const canModifyItem = (item: IntegrationCatalogItem) => {
    if (item.id === 'mercadopago') return canManageShippingPaymentsOAuth;
    if (item.id === 'whatsapp') return true;
    return canEditStoreSettings;
  };

  const handleActionClick = (item: IntegrationCatalogItem) => {
    if (!canModifyItem(item)) {
      notifyAction('Solo el propietario o administrador puede configurar esta integración', 'error');
      return;
    }
    if (item.modalTarget) {
      setMcpCliOpen(false);
      setActiveConfigModal(item.modalTarget);
      return;
    }
    if (item.routeTarget) {
      onNavigateToTab(item.routeTarget.tab, item.routeTarget.subTab);
    }
  };

  const activeSlide = HERO_SLIDES[heroSlide];
  const slideTargetItem = activeSlide.integrationId
    ? INTEGRATION_ITEMS.find((i) => i.id === activeSlide.integrationId) || null
    : null;
  const platformUrls = getClientPlatformUrls();
  const originUrl = (
    platformUrls.apiUrl ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://api.lidini.com')
  ).replace(/\/+$/, '');
  const isPreviewHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname.endsWith('.run.app'));
  const mcpServerUrl = isPreviewHost ? `${originUrl}/api/mcp` : `${originUrl}/mcp`;

  return (
    <div className="w-full max-w-[92.5rem] mx-auto px-3 sm:px-4 pt-1.5 pb-10 space-y-4">
      {/* Hero Banner Carousel */}
      <div className="relative overflow-hidden rounded-2xl border border-emerald-900/10 bg-gradient-to-br from-[#f3faf7] via-white to-[#e6f4ee] px-5 py-5 sm:px-7 sm:py-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-3.5 max-w-xl min-w-0">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[0.6875rem] font-semibold uppercase tracking-wider text-[#164e43]">
                {activeSlide.kicker}
              </span>
              {!canEditStoreSettings && (
                <span className="text-[0.6875rem] font-medium text-slate-500">
                  · Solo lectura
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 leading-tight">
              {activeSlide.title}
            </h1>
          </div>

          <ul className="space-y-1.5">
            {activeSlide.bullets.map((bullet, idx) => (
              <li key={idx} className="flex items-center gap-2 text-xs sm:text-[0.8125rem] text-slate-700">
                <IoCheckmarkCircleOutline className="w-4 h-4 text-[#164e43] shrink-0" />
                <span>{bullet}</span>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center gap-3 pt-0.5">
            <Button
              type="button"
              onClick={() => {
                if (slideTargetItem) {
                  handleActionClick(slideTargetItem);
                } else {
                  setSuggestOpen(true);
                }
              }}
              className="h-10 md:h-9 px-4 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.8125rem] font-semibold whitespace-nowrap shrink-0"
            >
              <span>{activeSlide.ctaLabel}</span>
              <span aria-hidden="true">→</span>
            </Button>

            {slideTargetItem ? (
              <button
                type="button"
                onClick={() => setDetailItem(slideTargetItem)}
                className="text-sm md:text-[0.8125rem] font-semibold text-slate-700 hover:text-[#164e43] px-1 py-1 whitespace-nowrap"
              >
                Detalles
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (onOpenHelp) onOpenHelp();
                  else notifyAction('Escríbenos desde el Centro de ayuda', 'info');
                }}
                className="text-sm md:text-[0.8125rem] font-semibold text-slate-700 hover:text-[#164e43] px-1 py-1 whitespace-nowrap"
              >
                ¿Necesitas ayuda?
              </button>
            )}
          </div>

          {/* Carousel Controls */}
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setHeroPaused((p) => !p)}
              aria-label={heroPaused ? 'Reanudar carrusel' : 'Pausar carrusel'}
              className="w-6 h-6 rounded-full flex items-center justify-center text-slate-500 hover:text-[#164e43] hover:bg-white/70 transition-colors"
            >
              {heroPaused ? (
                <span className="text-[0.625rem] font-bold leading-none">▶</span>
              ) : (
                <span className="flex items-center gap-0.5" aria-hidden="true">
                  <span className="w-[2px] h-2.5 bg-current rounded-full" />
                  <span className="w-[2px] h-2.5 bg-current rounded-full" />
                </span>
              )}
            </button>
            {HERO_SLIDES.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Slide ${idx + 1}: ${s.title}`}
                onClick={() => setHeroSlide(idx)}
                className={`h-1.5 rounded-full transition-all ${
                  heroSlide === idx
                    ? 'w-5 bg-[#164e43]'
                    : 'w-1.5 bg-slate-300 hover:bg-slate-400'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Right Concentric Showcase */}
        <div className="hidden md:flex items-center justify-center pr-4 shrink-0">
          <div className={`w-40 h-40 rounded-full border ${activeSlide.ringColor} flex items-center justify-center`}>
            <div className={`w-28 h-28 rounded-full border ${activeSlide.ringColor} flex items-center justify-center`}>
              <div className="w-16 h-16 rounded-2xl bg-white shadow-sm border border-slate-200/70 flex items-center justify-center">
                {activeSlide.icon}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Search + Category Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar integración..."
            className="h-11 md:h-9 pl-9 pr-4 rounded-xl bg-white border-slate-200 text-base md:text-[0.8125rem]"
          />
        </div>

        <Tabs
          value={activeCat}
          onValueChange={(val) => setActiveCat(val as IntegrationCategory)}
          className="overflow-x-auto max-w-full"
        >
          <TabsList className="h-11 md:h-9 p-1 bg-slate-100 border border-slate-200/70 rounded-full inline-flex gap-0.5">
            {categories.map((cat) => {
              const catSlug = INTEGRATIONS_CAT_LABEL_TO_SLUG[cat] || 'todas';
              return (
                <TabsTrigger
                  key={cat}
                  value={cat}
                  asChild
                  className="px-3.5 h-9 md:h-7 rounded-full text-sm md:text-[0.78125rem] font-medium whitespace-nowrap shrink-0 text-slate-600 data-[state=active]:bg-[#164e43] data-[state=active]:text-white data-[state=active]:shadow-none"
                >
                  <a
                    href={pathFromState({ tab: 'integraciones', integrationsCategory: catSlug })}
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      setActiveCat(cat);
                    }}
                  >
                    {cat}
                  </a>
                </TabsTrigger>
              );
            })}
          </TabsList>
        </Tabs>
      </div>

      {/* Active Integrations Stacked List */}
      {filteredItems.length > 0 && (
        <div className="space-y-2.5">
          {filteredItems.map((item) => {
            const status = getItemStatus(item);
            const dotClass =
              status.tone === 'emerald'
                ? 'bg-emerald-500'
                : status.tone === 'amber'
                  ? 'bg-amber-500'
                  : 'bg-slate-300';
            const statusTextClass =
              status.tone === 'emerald'
                ? 'text-[#164e43]'
                : status.tone === 'amber'
                  ? 'text-amber-700'
                  : 'text-slate-500';

            return (
              <Card
                key={item.id}
                className="rounded-xl border-slate-200/85 bg-white px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-slate-300 transition-colors shadow-none"
              >
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-slate-100 ${item.iconBg}`}
                  >
                    {item.icon}
                  </div>

                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[0.9375rem] md:text-[0.875rem] font-semibold text-slate-900">
                        {item.name}
                      </h2>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-slate-500">{item.category}</span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${statusTextClass}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
                        <span>{status.label}</span>
                      </span>
                    </div>
                    <p className="text-[0.8125rem] md:text-[0.78125rem] text-slate-500 leading-snug">
                      {item.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setDetailItem(item)}
                    className="h-9 md:h-8 px-3 text-sm md:text-[0.78125rem] font-medium text-slate-600 hover:text-[#164e43] whitespace-nowrap shrink-0"
                  >
                    Detalles
                  </Button>
                  {canModifyItem(item) ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleActionClick(item)}
                      className="h-9 md:h-8 px-4 rounded-lg bg-slate-900 hover:bg-[#164e43] text-white text-sm md:text-[0.78125rem] font-semibold min-w-[6.25rem] whitespace-nowrap shrink-0"
                    >
                      {item.actionLabel}
                    </Button>
                  ) : (
                    <span className="text-xs font-medium text-slate-400 px-2">Solo Admin</span>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Empty state if neither active nor upcoming match */}
      {filteredItems.length === 0 && filteredUpcoming.length === 0 && (
        <Empty className="rounded-xl border border-slate-200 bg-white py-8">
          <EmptyHeader>
            <EmptyTitle className="text-sm font-normal text-slate-500">
              No encontramos integraciones en esta categoría.
            </EmptyTitle>
          </EmptyHeader>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSuggestOpen(true)}
            className="mt-2 rounded-lg text-xs"
          >
            Sugerir integración
          </Button>
        </Empty>
      )}

      {/* "Lo que viene" Grid */}
      {filteredUpcoming.length > 0 && (
        <section className="pt-2 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">Lo que viene</h2>
            <button
              type="button"
              onClick={() => setSuggestOpen(true)}
              className="text-xs font-semibold text-[#164e43] hover:underline whitespace-nowrap"
            >
              Sugerir otra →
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredUpcoming.map((up) => {
              const joined = joinedWaitlistIds.includes(up.id);
              const busy = joiningWaitlistId === up.id;
              return (
                <Card
                  key={up.id}
                  className="rounded-xl border-slate-200/85 bg-white p-4 flex flex-col justify-between gap-3.5 shadow-none"
                >
                  <div className="space-y-2.5">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center border border-slate-100 ${up.iconBg}`}
                    >
                      {up.icon}
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <h3 className="text-[0.9375rem] font-semibold text-slate-900">
                          {up.name}
                        </h3>
                        {up.countryFlag && (
                          <span className="text-sm" aria-hidden="true">
                            {up.countryFlag}
                          </span>
                        )}
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-xs text-slate-500">{up.category}</span>
                      </div>
                      <p className="text-[0.8125rem] md:text-[0.78125rem] text-slate-500 leading-snug">
                        {up.description}
                      </p>
                    </div>
                  </div>

                  <div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={joined || busy}
                      variant={joined ? 'outline' : 'default'}
                      onClick={() => void handleJoinWaitlist(up)}
                      className={
                        joined
                          ? 'h-9 px-4 rounded-lg border-emerald-200 bg-emerald-50 text-[#164e43] text-xs font-semibold whitespace-nowrap'
                          : 'h-9 px-4 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold whitespace-nowrap'
                      }
                    >
                      {joined
                        ? 'En lista de espera ✓'
                        : busy
                          ? 'Registrando...'
                          : 'Unirme a la lista de espera'}
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {/* Modal: Detalles */}
      <Dialog open={Boolean(detailItem)} onOpenChange={(open) => !open && setDetailItem(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl p-5 gap-3.5">
          {detailItem && (
            <>
              <DialogHeader className="space-y-0">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${detailItem.iconBg}`}>
                    {detailItem.icon}
                  </div>
                  <div>
                    <DialogTitle className="text-base font-bold text-slate-900">
                      {detailItem.name}
                    </DialogTitle>
                    <DialogDescription className="text-xs font-medium text-[#164e43]">
                      {detailItem.category}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <p className="text-sm text-slate-600">{detailItem.description}</p>

              <ul className="space-y-2 rounded-xl bg-slate-50 border border-slate-200/70 p-3.5">
                {detailItem.details.map((d, i) => (
                  <li key={i} className="flex items-start gap-2 text-[0.8125rem] text-slate-700">
                    <IoCheckmarkCircleOutline className="w-4 h-4 text-[#164e43] shrink-0 mt-0.5" />
                    <span>{d}</span>
                  </li>
                ))}
              </ul>

              <DialogFooter className="gap-2 pt-1 flex-wrap">
                {detailItem.id === 'storefront' && isPremiumPlan && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        try {
                          const activePub = publishableKeys.find(
                            (k) => k.active && k.publicKey
                          );
                          const pk = activePub?.publicKey || '';
                          const qs = new URLSearchParams({
                            store: settings.username || '',
                            ...(pk ? { pk } : {}),
                          });
                          const r = await fetch(`/api/storefront/skill.md?${qs.toString()}`);
                          if (!r.ok) throw new Error();
                          const md = await r.text();
                          await navigator.clipboard?.writeText(md);
                          notifyAction('SKILL.md copiada al portapapeles', 'success');
                        } catch {
                          notifyAction('No se pudo copiar SKILL.md', 'error');
                        }
                      }}
                      className="rounded-lg text-xs"
                    >
                      <IoCopyOutline className="w-3.5 h-3.5" />
                      <span>Copiar SKILL.md</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        try {
                          const activePub = publishableKeys.find(
                            (k) => k.active && k.publicKey
                          );
                          const pk = activePub?.publicKey || '';
                          const qs = new URLSearchParams({
                            store: settings.username || '',
                            ...(pk ? { pk } : {}),
                          });
                          const r = await fetch(`/api/storefront/skill.md?${qs.toString()}`);
                          if (!r.ok) throw new Error();
                          const md = await r.text();
                          const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `LIDINI_STOREFRONT_SKILL_${settings.username || 'tienda'}.md`;
                          document.body.appendChild(a);
                          a.click();
                          a.remove();
                          URL.revokeObjectURL(url);
                          notifyAction('SKILL.md descargada', 'success');
                        } catch {
                          notifyAction('No se pudo descargar SKILL.md', 'error');
                        }
                      }}
                      className="rounded-lg text-xs"
                    >
                      <IoDownloadOutline className="w-3.5 h-3.5" />
                      <span>Descargar SKILL.md</span>
                    </Button>
                  </>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setDetailItem(null)}
                  className="rounded-lg text-xs"
                >
                  Cerrar
                </Button>
                {canModifyItem(detailItem) && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      const target = detailItem;
                      setDetailItem(null);
                      handleActionClick(target);
                    }}
                    className="rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs"
                  >
                    {detailItem.actionLabel}
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal: Sugerir integración */}
      <Dialog open={suggestOpen} onOpenChange={setSuggestOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-5 gap-3.5">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-slate-900">
              <IoMegaphoneOutline className="w-5 h-5 text-[#164e43]" />
              <span>Sugiere una integración</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Cuéntanos qué plataforma o ERP te gustaría conectar con Lidini.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Herramienta o plataforma</Label>
              <Input
                type="text"
                value={suggestName}
                onChange={(e) => setSuggestName(e.target.value)}
                placeholder="Ej: Alegra, Tiendanube, Izipay..."
                className="rounded-xl text-base md:text-[0.8125rem]"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Uso esperado</Label>
              <Textarea
                rows={3}
                value={suggestNote}
                onChange={(e) => setSuggestNote(e.target.value)}
                placeholder="Describe brevemente qué necesitas sincronizar..."
                className="rounded-xl text-base md:text-[0.8125rem] resize-none"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setSuggestOpen(false)}
              className="rounded-lg text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={suggestSubmitting}
              onClick={async () => {
                if (!suggestName.trim()) {
                  notifyAction('Indica el nombre de la integración', 'error');
                  return;
                }
                setSuggestSubmitting(true);
                try {
                  const msg = `[Sugerencia integración] ${suggestName.trim()}${
                    suggestNote.trim() ? `: ${suggestNote.trim()}` : ''
                  }`;
                  const ok = await submitFeedbackToSupabase(settings.username, msg);
                  if (!ok) {
                    notifyAction('No se pudo enviar la sugerencia.', 'error');
                    return;
                  }
                  setSuggestOpen(false);
                  setSuggestName('');
                  setSuggestNote('');
                  notifyAction('Sugerencia enviada al equipo de Lidini', 'success');
                } finally {
                  setSuggestSubmitting(false);
                }
              }}
              className="rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs"
            >
              {suggestSubmitting ? 'Enviando...' : 'Enviar sugerencia'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Storefront Headless (Plan Premium + enlace a Configuración → Claves API + SKILL.md) */}
      <Dialog
        open={activeConfigModal === 'storefront'}
        onOpenChange={(open) => {
          if (!open) {
            setActiveConfigModal(null);
          }
        }}
      >
        <DialogContent className="w-[calc(100%-1.5rem)] max-w-xl rounded-2xl p-5 gap-4 max-h-[90vh] overflow-y-auto">
          <DialogHeader className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                <IoStorefrontOutline className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-slate-900">
                  Storefront Headless
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  Conecta tu web externa con claves pk_live_, orígenes CORS y contrato SKILL.md.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {!isPremiumPlan ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <IoShieldCheckmarkOutline className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900">
                    Disponible en Plan Premium
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Storefront Headless y todas las integraciones con clave API (pk_live_, sk_live_ y orígenes CORS) están habilitadas exclusivamente para tiendas en el Plan Premium.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setActiveConfigModal(null);
                  onNavigateToTab('planes');
                }}
                className="h-9 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Ver Plan Premium
              </Button>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                <div className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-slate-900">
                      Claves públicas (pk_live_) y orígenes CORS
                    </p>
                    <p className="text-[0.75rem] text-slate-500">
                      Administra todas tus claves API desde Configuración → Claves API.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setActiveConfigModal(null);
                      onNavigateToTab('configuracion', 'cuenta-api-keys');
                    }}
                    className="h-8 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <IoKeyOutline className="w-3.5 h-3.5" />
                    <span>Gestionar en Claves API</span>
                  </Button>
                </div>

                {publishableKeys.length === 0 ? (
                  <div className="p-3.5 text-xs text-slate-500">
                    Aún no tienes claves <code className="font-mono text-slate-700">pk_live_</code> configuradas. Crea una en Configuración → Claves API para comenzar.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {publishableKeys.map((k) => {
                      const originsCount = Array.isArray(k.allowedOrigins) ? k.allowedOrigins.length : 0;
                      return (
                        <div key={k.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {k.name}
                            </p>
                            <p className="text-[0.71875rem] font-mono text-slate-500 truncate">
                              {k.prefix}••••••••
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-[0.71875rem] font-medium text-slate-700 tabular-nums">
                              {originsCount} {originsCount === 1 ? 'origen CORS' : 'orígenes CORS'}
                            </p>
                            <p className={`text-[0.6875rem] font-medium ${k.active ? 'text-[#164e43]' : 'text-slate-400'}`}>
                              {k.active ? 'Activa' : 'Inactiva'}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {(() => {
                const activePub = publishableKeys.find((k) => k.active && k.publicKey);
                const samplePk = activePub?.publicKey || 'pk_live_tu_llave_publica';
                const snippet = `fetch('${originUrl}/api/storefront/v1/products', {\n  headers: { 'x-lidini-key': '${samplePk}' }\n});`;
                return (
                  <div className="space-y-2.5">
                    <div className="rounded-xl bg-slate-900 text-emerald-300 p-3 text-[0.71875rem] font-mono whitespace-pre-wrap break-all">
                      {snippet}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={async () => {
                          try {
                            const qs = new URLSearchParams({
                              store: settings.username || '',
                              ...(samplePk.startsWith('pk_live_') ? { pk: samplePk } : {}),
                            });
                            const r = await fetch(`/api/storefront/skill.md?${qs.toString()}`);
                            if (!r.ok) throw new Error();
                            const md = await r.text();
                            await navigator.clipboard?.writeText(md);
                            notifyAction('SKILL.md copiada al portapapeles', 'success');
                          } catch {
                            notifyAction('No se pudo copiar SKILL.md', 'error');
                          }
                        }}
                        className="rounded-lg text-xs whitespace-nowrap"
                      >
                        <IoCopyOutline className="w-3.5 h-3.5" />
                        <span>Copiar SKILL.md</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={async () => {
                          try {
                            const qs = new URLSearchParams({
                              store: settings.username || '',
                              ...(samplePk.startsWith('pk_live_') ? { pk: samplePk } : {}),
                            });
                            const r = await fetch(`/api/storefront/skill.md?${qs.toString()}`);
                            if (!r.ok) throw new Error();
                            const md = await r.text();
                            const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `LIDINI_STOREFRONT_SKILL_${settings.username || 'tienda'}.md`;
                            document.body.appendChild(a);
                            a.click();
                            a.remove();
                            URL.revokeObjectURL(url);
                            notifyAction('SKILL.md descargada', 'success');
                          } catch {
                            notifyAction('No se pudo descargar SKILL.md', 'error');
                          }
                        }}
                        className="rounded-lg text-xs whitespace-nowrap"
                      >
                        <IoDownloadOutline className="w-3.5 h-3.5" />
                        <span>Descargar SKILL.md</span>
                      </Button>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          <DialogFooter className="pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setActiveConfigModal(null)}
              className="rounded-lg text-xs"
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Conectar Claude (MCP OAuth 2.1 + opcional CLI) */}
      <Dialog
        open={activeConfigModal === 'claude'}
        onOpenChange={(open) => {
          if (!open) {
            setActiveConfigModal(null);
          }
        }}
      >
        <DialogContent className="w-[calc(100%-1.5rem)] max-w-lg rounded-2xl p-5 gap-4 max-h-[90vh] overflow-y-auto">
          <DialogHeader className="space-y-1.5 text-left">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Conecta Lidini con Claude
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-[0.8125rem] text-slate-600 leading-relaxed">
              Autoriza tu tienda vía OAuth 2.1 para consultar catálogo, pedidos y contratos API conversando con Claude.
            </DialogDescription>
          </DialogHeader>

          <ol className="space-y-3 text-xs sm:text-[0.8125rem] text-slate-700">
            <li className="flex items-start gap-3">
              <span className="w-5 h-5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[0.6875rem] font-bold flex items-center justify-center shrink-0 mt-0.5">
                1
              </span>
              <span>
                En Claude abre <strong>Personalizar → Conectores</strong> y elige <strong>Agregar conector personalizado</strong>.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-5 h-5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[0.6875rem] font-bold flex items-center justify-center shrink-0 mt-0.5">
                2
              </span>
              <span>
                En Nombre escribe <strong>Lidini</strong> y pega la URL del servidor MCP remoto.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-5 h-5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[0.6875rem] font-bold flex items-center justify-center shrink-0 mt-0.5">
                3
              </span>
              <span>
                Haz clic en <strong>Conectar</strong> e inicia sesión con tu cuenta de Lidini para autorizar tu tienda.
              </span>
            </li>
          </ol>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <span className="block text-[0.6875rem] font-medium text-slate-500">
              URL del servidor MCP remoto
            </span>
            <div className="flex items-center justify-between gap-2 rounded-lg bg-white border border-slate-200 px-3 py-2">
              <code className="text-xs font-mono text-slate-900 truncate flex-1 min-w-0">
                {mcpServerUrl}
              </code>
              <Button
                type="button"
                variant="outline"
                size="icon-xs"
                onClick={() => {
                  navigator.clipboard?.writeText(mcpServerUrl);
                  notifyAction('URL MCP copiada', 'success');
                }}
                title="Copiar URL MCP"
              >
                <IoCopyOutline className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>

          {/* Opcional CLI / Cursor */}
          <div className="border-t border-slate-100 pt-2">
            <button
              type="button"
              onClick={() => setMcpCliOpen((v) => !v)}
              className="flex items-center justify-between w-full text-left text-xs font-semibold text-slate-600 hover:text-slate-900 py-1"
            >
              <span>Uso con Cursor o Claude Code (CLI)</span>
              <IoChevronDownOutline
                className={`w-4 h-4 transition-transform ${mcpCliOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {mcpCliOpen && (
              <div className="pt-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <p className="text-[0.75rem] text-slate-600 leading-snug">
                    {isPremiumPlan
                      ? 'Para clientes CLI locales sin OAuth 2.1, crea y gestiona tokens sk_live_ en Configuración → Claves API.'
                      : 'Los tokens Bearer sk_live_ para clientes CLI locales están disponibles en el Plan Premium dentro de Configuración → Claves API.'}
                  </p>
                  <Button
                    type="button"
                    size="xs"
                    onClick={() => {
                      setActiveConfigModal(null);
                      onNavigateToTab(
                        isPremiumPlan ? 'configuracion' : 'planes',
                        isPremiumPlan ? 'cuenta-api-keys' : undefined
                      );
                    }}
                    className="h-8 px-3 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <IoKeyOutline className="w-3.5 h-3.5" />
                    <span>{isPremiumPlan ? 'Ir a Claves API' : 'Ver Plan Premium'}</span>
                  </Button>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setActiveConfigModal(null)}
              className="rounded-lg text-xs"
            >
              Cerrar
            </Button>
            <Button
              asChild
              size="sm"
              className="rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold"
            >
              <a
                href="https://claude.ai/settings/connectors"
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>Abrir Claude</span>
                <IoOpenOutline className="w-3.5 h-3.5" />
              </a>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Conectar ChatGPT (MCP OAuth 2.1) */}
      <Dialog
        open={activeConfigModal === 'chatgpt'}
        onOpenChange={(open) => {
          if (!open) setActiveConfigModal(null);
        }}
      >
        <DialogContent className="w-[calc(100%-1.5rem)] max-w-lg rounded-2xl p-5 gap-4 max-h-[90vh] overflow-y-auto">
          <DialogHeader className="space-y-1.5 text-left">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Conecta Lidini con ChatGPT
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-[0.8125rem] text-slate-600 leading-relaxed">
              Necesitas ChatGPT Plus o superior. Conecta tu tienda vía MCP para consultar catálogo, stock y pedidos conversando.
            </DialogDescription>
          </DialogHeader>

          <ol className="space-y-3 text-xs sm:text-[0.8125rem] text-slate-700">
            <li className="flex items-start gap-3">
              <span className="w-5 h-5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[0.6875rem] font-bold flex items-center justify-center shrink-0 mt-0.5">
                1
              </span>
              <span>
                Abre ChatGPT y entra a <strong>Configuración → Conectores / Apps</strong>.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-5 h-5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[0.6875rem] font-bold flex items-center justify-center shrink-0 mt-0.5">
                2
              </span>
              <span>
                Elige <strong>Agregar servidor MCP personalizado</strong>, escribe <strong>Lidini</strong> como nombre y pega la URL del servidor MCP.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-5 h-5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[0.6875rem] font-bold flex items-center justify-center shrink-0 mt-0.5">
                3
              </span>
              <span>
                Inicia sesión con tu cuenta de Lidini y elige tu tienda para autorizar el conector.
              </span>
            </li>
          </ol>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <span className="block text-[0.6875rem] font-medium text-slate-500">
              URL del servidor MCP remoto
            </span>
            <div className="flex items-center justify-between gap-2 rounded-lg bg-white border border-slate-200 px-3 py-2">
              <code className="text-xs font-mono text-slate-900 truncate flex-1 min-w-0">
                {mcpServerUrl}
              </code>
              <Button
                type="button"
                variant="outline"
                size="icon-xs"
                onClick={() => {
                  navigator.clipboard?.writeText(mcpServerUrl);
                  notifyAction('URL MCP copiada', 'success');
                }}
                title="Copiar URL MCP"
              >
                <IoCopyOutline className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>

          <DialogFooter className="gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setActiveConfigModal(null)}
              className="rounded-lg text-xs"
            >
              Cerrar
            </Button>
            <Button
              asChild
              size="sm"
              className="rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold"
            >
              <a href="https://chatgpt.com" target="_blank" rel="noopener noreferrer">
                <span>Abrir ChatGPT</span>
                <IoOpenOutline className="w-3.5 h-3.5" />
              </a>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
