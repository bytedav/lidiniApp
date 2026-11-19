import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IoCheckmarkCircleOutline,
  IoCloseOutline,
  IoCopyOutline,
  IoCubeOutline,
  IoFlashOutline,
  IoGlobeOutline,
  IoLinkOutline,
  IoLogoInstagram,
  IoLogoTiktok,
  IoLogoWhatsapp,
  IoMegaphoneOutline,
  IoSearchOutline,
  IoSparklesOutline,
  IoStorefrontOutline,
  MenuMetaAdsIcon,
  MenuMessengerIcon,
} from '../components/Icons';
import { notifyAction } from '../components/ActionToast';
import { StoreSettings } from '../types';
import { loadWorkspaceConfig, saveWorkspaceConfigSection } from '../services/workspaceConfigService';
import {
  INTEGRATIONS_CAT_LABEL_TO_SLUG,
  INTEGRATIONS_SLUG_TO_CAT_LABEL,
  IntegrationsCategorySlug,
  isPlainLeftClick,
  pathFromState,
} from '../routing/dashboardRoutes';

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
  isMcp?: boolean;
  iconBg: string;
  icon: React.ReactNode;
}

const INTEGRATION_ITEMS: IntegrationCatalogItem[] = [
  {
    id: 'whatsapp',
    name: 'WhatsApp Business',
    category: 'Canal',
    description: 'Conecta tu número y empieza a vender por WhatsApp',
    actionLabel: 'Revisar',
    details: [
      'Atención automatizada 24/7 con Maya directamente en tu número.',
      'Envío de catálogo, precios, stock y cobros dentro del chat.',
      'Sincronización de conversaciones y pedidos en tiempo real.',
    ],
    routeTarget: { tab: 'chatbot', subTab: 'canal-whatsapp' },
    iconBg: 'bg-emerald-50 text-emerald-600',
    icon: <IoLogoWhatsapp className="w-6 h-6" />,
  },
  {
    id: 'instagram',
    name: 'Instagram',
    category: 'Canal',
    description: 'Tu vendedor IA responde todos tus mensajes de Instagram automáticamente.',
    actionLabel: 'Conectar',
    details: [
      'Responde mensajes directos y menciones en historias automáticamente.',
      'Cierra pedidos enviando variantes y métodos de pago desde tu catálogo.',
    ],
    routeTarget: { tab: 'chatbot', subTab: 'canal-instagram' },
    iconBg: 'bg-rose-50 text-rose-600',
    icon: <IoLogoInstagram className="w-6 h-6" />,
  },
  {
    id: 'claude_mcp',
    name: 'Claude (MCP)',
    category: 'ERP',
    description: 'Conecta tu negocio directamente con Claude Desktop o web mediante MCP.',
    actionLabel: 'Conectar',
    isMcp: true,
    details: [
      'Consulta inventario, resumen de pedidos y ventas diarias desde Claude.',
      'Autenticación segura mediante clave API privada de tu tienda.',
    ],
    iconBg: 'bg-amber-50 text-amber-700',
    icon: <IoSparklesOutline className="w-6 h-6" />,
  },
  {
    id: 'chatgpt_mcp',
    name: 'ChatGPT (MCP)',
    category: 'ERP',
    description: 'Accede a pedidos, clientes y reportes de tu tienda desde ChatGPT.',
    actionLabel: 'Conectar',
    isMcp: true,
    details: [
      'Conector oficial compatible con acciones MCP para leer métricas y pedidos.',
      'Permite generar reportes ejecutivos sin exportar hojas de cálculo.',
    ],
    iconBg: 'bg-emerald-50 text-[#164e43]',
    icon: <IoFlashOutline className="w-6 h-6" />,
  },
  {
    id: 'messenger',
    name: 'Messenger',
    category: 'Canal',
    description: 'Atiende a tus clientes desde tu página de Facebook sin salir de LIDINI.',
    actionLabel: 'Conectar',
    details: [
      'Centraliza las consultas de Messenger en la misma bandeja de conversaciones.',
      'Mantén respuestas coherentes con la personalidad de tu vendedor IA.',
    ],
    routeTarget: { tab: 'chatbot', subTab: 'canal-messenger' },
    iconBg: 'bg-sky-50 text-sky-600',
    icon: <MenuMessengerIcon className="w-6 h-6" />,
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    category: 'Canal',
    description: 'Convierte comentarios y mensajes de tus videos en pedidos listos.',
    actionLabel: 'Conectar',
    details: [
      'Responde preguntas frecuentes de precios y envíos al instante.',
      'Envía el link directo de checkout web o WhatsApp.',
    ],
    routeTarget: { tab: 'chatbot', subTab: 'canal-tiktok' },
    iconBg: 'bg-slate-100 text-slate-900',
    icon: <IoLogoTiktok className="w-6 h-6" />,
  },
  {
    id: 'shopify',
    name: 'Shopify',
    category: 'E-commerce',
    description: 'Sincroniza productos, precios e inventario con tu tienda Shopify.',
    actionLabel: 'Conectar',
    details: [
      'Importación automática de productos y actualización de stock bidireccional.',
      'Ideal para atender clientes de Shopify directamente por WhatsApp.',
    ],
    iconBg: 'bg-emerald-50 text-emerald-700',
    icon: <IoStorefrontOutline className="w-6 h-6" />,
  },
  {
    id: 'woocommerce',
    name: 'WooCommerce',
    category: 'E-commerce',
    description: 'Conecta tu catálogo WordPress para mantener precios y stock al día.',
    actionLabel: 'Conectar',
    details: [
      'Sincroniza categorías, variantes y disponibilidad de inventario.',
      'Notifica cambios de estado de pedidos automáticamente.',
    ],
    iconBg: 'bg-slate-100 text-slate-700',
    icon: <IoGlobeOutline className="w-6 h-6" />,
  },
  {
    id: 'mercadopago',
    name: 'Mercado Pago',
    category: 'Pagos',
    description: 'Acepta pagos con tarjeta, Yape y billeteras digitales en segundos.',
    actionLabel: 'Configurar',
    details: [
      'Genera links de pago automáticos dentro del flujo de venta.',
      'Confirmación automática de comprobantes al aprobarse la transacción.',
    ],
    routeTarget: { tab: 'configuracion', subTab: 'metodos-pago' },
    iconBg: 'bg-sky-50 text-sky-600',
    icon: <IoLinkOutline className="w-6 h-6" />,
  },
  {
    id: 'shalom',
    name: 'Shalom',
    category: 'Envíos',
    description: 'Genera guías y cotiza envíos nacionales con Shalom desde tus pedidos.',
    actionLabel: 'Configurar',
    details: [
      'Calcula tarifas de envío según agencia de origen y destino.',
      'Sincroniza códigos de seguimiento en la ficha de cada pedido.',
    ],
    routeTarget: { tab: 'configuracion', subTab: 'envios-plazos' },
    iconBg: 'bg-amber-50 text-amber-700',
    icon: <IoCubeOutline className="w-6 h-6" />,
  },
  {
    id: 'meta_pixel',
    name: 'Meta Pixel & Ads',
    category: 'Marketing',
    description: 'Mide el retorno real de tus anuncios de Facebook e Instagram.',
    actionLabel: 'Configurar',
    details: [
      'Atribuye conversaciones y compras cerradas a cada campaña publicitaria.',
      'Compatible con Pixel web y API de Conversiones (CAPI).',
    ],
    routeTarget: { tab: 'reportes' },
    iconBg: 'bg-emerald-50 text-[#164e43]',
    icon: <MenuMetaAdsIcon className="w-6 h-6" />,
  },
];

const HERO_SLIDES = [
  {
    title: 'Potencia tu operación',
    subtitle: 'Conecta tus herramientas favoritas para aumentar la funcionalidad y la eficiencia',
  },
  {
    title: 'Automatiza cada canal',
    subtitle: 'Centraliza WhatsApp, Instagram, Messenger y tu catálogo web en una sola bandeja.',
  },
  {
    title: 'Sincroniza tu inventario',
    subtitle: 'Mantén tus productos, variantes y envíos actualizados sin cargas manuales.',
  },
  {
    title: 'Conecta IA con tus datos',
    subtitle: 'Usa los conectores MCP de Claude y ChatGPT para consultar ventas en tiempo real.',
  },
  {
    title: 'Mide tu retorno real',
    subtitle: 'Enlaza Meta Ads para saber qué campañas generan mayores ventas cerradas.',
  },
];

interface IntegrationsViewProps {
  settings: StoreSettings;
  onNavigateToTab: (tab: any, subtab?: string) => void;
  onOpenHelp?: () => void;
  category?: IntegrationsCategorySlug;
  onCategoryChange?: (slug: IntegrationsCategorySlug) => void;
}

export const IntegrationsView: React.FC<IntegrationsViewProps> = ({
  settings,
  onNavigateToTab,
  onOpenHelp,
  category: controlledCategory,
  onCategoryChange,
}) => {
  const [wsBundle, setWsBundle] = useState(() => loadWorkspaceConfig(settings.username));
  const [heroSlide, setHeroSlide] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [internalActiveCat, setInternalActiveCat] = useState<IntegrationCategory>(
    controlledCategory ? INTEGRATIONS_SLUG_TO_CAT_LABEL[controlledCategory] || 'Todas' : 'Todas'
  );
  const activeCat: IntegrationCategory = controlledCategory
    ? INTEGRATIONS_SLUG_TO_CAT_LABEL[controlledCategory] || 'Todas'
    : internalActiveCat;
  const setActiveCat = (cat: IntegrationCategory) => {
    setInternalActiveCat(cat);
    const slug = INTEGRATIONS_CAT_LABEL_TO_SLUG[cat] || 'todas';
    onCategoryChange?.(slug);
  };
  useEffect(() => {
    if (controlledCategory) {
      setInternalActiveCat(INTEGRATIONS_SLUG_TO_CAT_LABEL[controlledCategory] || 'Todas');
    }
  }, [controlledCategory]);

  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestName, setSuggestName] = useState('');
  const [suggestNote, setSuggestNote] = useState('');

  const [detailItem, setDetailItem] = useState<IntegrationCatalogItem | null>(null);
  const [connectModalItem, setConnectModalItem] = useState<IntegrationCatalogItem | null>(null);
  const [connectFieldValue, setConnectFieldValue] = useState('');

  const categories: IntegrationCategory[] = [
    'Todas',
    'E-commerce',
    'ERP',
    'Pagos',
    'Envíos',
    'Marketing',
    'Canal',
  ];

  const isConnected = (id: string) => {
    if (id === 'shalom' && settings.shalomIntegration?.isConnected) return true;
    if (id === 'mercadopago' && settings.paymentConfig?.mercadoPagoConnected) return true;
    if (id === 'meta_pixel' && wsBundle.integrations.metaAds.connected) return true;
    if (id === 'instagram' && wsBundle.integrations.extraChannels.instagram.connected) return true;
    if (id === 'messenger' && wsBundle.integrations.extraChannels.messenger.connected) return true;
    if (id === 'tiktok' && wsBundle.integrations.extraChannels.tiktok.connected) return true;
    return wsBundle.integrations.connectedIds.includes(id);
  };

  const toggleConnection = (id: string, connect: boolean) => {
    const nextIds = connect
      ? Array.from(new Set([...wsBundle.integrations.connectedIds, id]))
      : wsBundle.integrations.connectedIds.filter((x) => x !== id);
    const nextIntegrations = { ...wsBundle.integrations, connectedIds: nextIds };
    setWsBundle((prev) => ({ ...prev, integrations: nextIntegrations }));
    saveWorkspaceConfigSection(settings.username, 'integrations', nextIntegrations);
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

  const handleActionClick = (item: IntegrationCatalogItem) => {
    if (item.routeTarget) {
      onNavigateToTab(item.routeTarget.tab, item.routeTarget.subTab);
      return;
    }
    setConnectFieldValue('');
    setConnectModalItem(item);
  };

  const mcpEndpoint = `https://api.lidini.com/mcp/${settings.username || 'mi-tienda'}`;

  return (
    <div className="w-full max-w-[1040px] mx-auto px-3.5 sm:px-6 pt-3 pb-14 space-y-5">
      {/* Hero Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-[#ecfdf5] via-white to-[#d1fae5]/45 border border-[#bbf7d0]/80 p-6 sm:p-9 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-4 max-w-lg">
          <div className="space-y-1.5">
            <h1 className="text-[24px] sm:text-[28px] font-bold tracking-tight text-slate-900">
              {HERO_SLIDES[heroSlide].title}
            </h1>
            <p className="text-[13.5px] sm:text-[14.5px] text-slate-600 leading-relaxed">
              {HERO_SLIDES[heroSlide].subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setSuggestOpen(true)}
              className="px-5 py-2.5 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer transition-colors shadow-xs"
            >
              Sugiere nuevas integraciones
            </button>

            <button
              type="button"
              onClick={() => {
                if (onOpenHelp) onOpenHelp();
                else notifyAction('Escríbenos desde el Centro de ayuda', 'info');
              }}
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-800 hover:text-[#164e43] cursor-pointer transition-colors"
            >
              <span>¿Necesitas ayuda? Habla con nosotros</span>
              <span>→</span>
            </button>
          </div>

          {/* Slide indicators */}
          <div className="flex items-center gap-1.5 pt-2">
            {HERO_SLIDES.map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Slide ${idx + 1}`}
                onClick={() => setHeroSlide(idx)}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  heroSlide === idx ? 'w-5 bg-[#164e43]' : 'w-1.5 bg-slate-300 hover:bg-slate-400'
                }`}
              />
            ))}
          </div>
        </div>

        {/* 2x2 Floating Tiles Cluster (desktop/tablet) */}
        <div className="hidden sm:grid grid-cols-2 gap-3 shrink-0 pr-2">
          <div className="w-16 h-16 rounded-2xl bg-white shadow-md border border-slate-100 flex items-center justify-center -rotate-3">
            <IoLogoWhatsapp className="w-8 h-8 text-emerald-600" />
          </div>
          <div className="w-16 h-16 rounded-2xl bg-white shadow-md border border-slate-100 flex items-center justify-center rotate-3">
            <IoLogoInstagram className="w-8 h-8 text-rose-500" />
          </div>
          <div className="w-16 h-16 rounded-2xl bg-white shadow-md border border-slate-100 flex items-center justify-center rotate-2">
            <MenuMetaAdsIcon className="w-8 h-8 text-[#164e43]" />
          </div>
          <div className="w-16 h-16 rounded-2xl bg-white shadow-md border border-slate-100 flex items-center justify-center -rotate-2">
            <IoStorefrontOutline className="w-7 h-7 text-emerald-700" />
          </div>
        </div>
      </div>

      {/* Search + Category Pills */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar integración..."
            className="w-full pl-9 pr-4 py-2 rounded-full bg-white border border-slate-200 focus:border-[#164e43] outline-none text-[13px]"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {categories.map((cat) => {
            const active = activeCat === cat;
            const catSlug = INTEGRATIONS_CAT_LABEL_TO_SLUG[cat] || 'todas';
            return (
              <a
                key={cat}
                href={pathFromState({ tab: 'integraciones', integrationsCategory: catSlug })}
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  setActiveCat(cat);
                }}
                className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#164e43] text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {cat}
              </a>
            );
          })}
        </div>
      </div>

      {/* Integrations Stacked Cards */}
      <div className="space-y-3">
        {filteredItems.map((item) => {
          const connected = isConnected(item.id);
          const isWhatsappAttention = item.id === 'whatsapp' && !settings.isWhatsappVerified;

          return (
            <div
              key={item.id}
              className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-slate-300 transition-colors"
            >
              <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border border-slate-100 ${item.iconBg}`}
                >
                  {item.icon}
                </div>

                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[15px] font-bold text-slate-900">{item.name}</h2>

                    {isWhatsappAttention ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-semibold">
                        Requiere atención
                      </span>
                    ) : connected ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#164e43] text-[11px] font-semibold">
                        Conectado
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[11px] font-semibold">
                        Sin conectar
                      </span>
                    )}

                    <span className="px-2.5 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11px] font-semibold">
                      {item.category}
                    </span>
                  </div>

                  <p className="text-[13px] text-slate-500 leading-snug">{item.description}</p>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-1 sm:pt-0">
                <button
                  type="button"
                  onClick={() => setDetailItem(item)}
                  className="text-[13px] font-semibold text-slate-700 hover:text-[#164e43] cursor-pointer px-2 py-1"
                >
                  Detalles
                </button>
                <button
                  type="button"
                  onClick={() => handleActionClick(item)}
                  className="px-5 py-2 rounded-full bg-slate-900 hover:bg-[#164e43] text-white text-[13px] font-semibold transition-colors cursor-pointer min-w-[118px] text-center"
                >
                  {connected && item.actionLabel === 'Conectar' ? 'Administrar' : item.actionLabel}
                </button>
              </div>
            </div>
          );
        })}

        {filteredItems.length === 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-[13.5px] text-slate-500">
            No encontramos integraciones con ese criterio.
          </div>
        )}
      </div>

      {/* Modal: Detalles de integración */}
      {detailItem &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className={`w-11 h-11 rounded-2xl flex items-center justify-center ${detailItem.iconBg}`}>
                    {detailItem.icon}
                  </div>
                  <div>
                    <h3 className="text-[17px] font-bold text-slate-900">{detailItem.name}</h3>
                    <span className="text-[11.5px] font-semibold text-[#164e43]">{detailItem.category}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailItem(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

              <p className="text-[13px] text-slate-600">{detailItem.description}</p>

              <ul className="space-y-2 bg-slate-50 rounded-2xl p-4 border border-slate-100">
                {detailItem.details.map((d, i) => (
                  <li key={i} className="flex items-start gap-2 text-[12.5px] text-slate-700">
                    <IoCheckmarkCircleOutline className="w-4 h-4 text-[#164e43] shrink-0 mt-0.5" />
                    <span>{d}</span>
                  </li>
                ))}
              </ul>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDetailItem(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-[12.5px] font-semibold cursor-pointer"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = detailItem;
                    setDetailItem(null);
                    handleActionClick(target);
                  }}
                  className="px-5 py-2 rounded-xl bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  {detailItem.actionLabel}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal: Conectar Integración / MCP */}
      {connectModalItem &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-[17px] font-bold text-slate-900">
                  Conectar {connectModalItem.name}
                </h3>
                <button
                  type="button"
                  onClick={() => setConnectModalItem(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

              {connectModalItem.isMcp ? (
                <div className="space-y-3">
                  <p className="text-[12.5px] text-slate-600 leading-relaxed">
                    Copia esta URL de servidor MCP en la configuración de {connectModalItem.name} junto con una clave API generada en Configuración &gt; Claves API.
                  </p>
                  <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <code className="flex-1 text-[12px] text-slate-800 truncate">{mcpEndpoint}</code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(mcpEndpoint);
                        notifyAction('Endpoint MCP copiado', 'success');
                      }}
                      className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:text-[#164e43] cursor-pointer"
                    >
                      <IoCopyOutline className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex justify-between items-center pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setConnectModalItem(null);
                        onNavigateToTab('configuracion', 'cuenta-api-keys');
                      }}
                      className="text-[12.5px] font-semibold text-[#164e43] hover:underline cursor-pointer"
                    >
                      Ir a Claves API →
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        toggleConnection(connectModalItem.id, true);
                        setConnectModalItem(null);
                        notifyAction(`${connectModalItem.name} marcado como conectado`, 'success');
                      }}
                      className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer"
                    >
                      Confirmar conexión
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <label className="block text-[12.5px] font-semibold text-slate-800">
                    Dominio o identificador de tienda ({connectModalItem.name})
                  </label>
                  <input
                    type="text"
                    value={connectFieldValue}
                    onChange={(e) => setConnectFieldValue(e.target.value)}
                    placeholder={`Ej: mi-tienda.${connectModalItem.id}.com`}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] outline-none text-[13px]"
                  />
                  <div className="flex justify-end gap-2 pt-2">
                    {isConnected(connectModalItem.id) && (
                      <button
                        type="button"
                        onClick={() => {
                          toggleConnection(connectModalItem.id, false);
                          setConnectModalItem(null);
                          notifyAction(`${connectModalItem.name} desconectado`, 'info');
                        }}
                        className="px-3.5 py-2 rounded-xl border border-rose-200 text-rose-700 text-[12.5px] font-semibold cursor-pointer"
                      >
                        Desconectar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        toggleConnection(connectModalItem.id, true);
                        setConnectModalItem(null);
                        notifyAction(`${connectModalItem.name} conectado correctamente`, 'success');
                      }}
                      className="px-5 py-2 rounded-xl bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer"
                    >
                      Guardar conexión
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Modal: Sugiere nuevas integraciones */}
      {suggestOpen &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <IoMegaphoneOutline className="w-5 h-5 text-[#164e43]" />
                  <h3 className="text-[17px] font-bold text-slate-900">Sugiere una integración</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSuggestOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                    Nombre de la herramienta o plataforma
                  </label>
                  <input
                    type="text"
                    value={suggestName}
                    onChange={(e) => setSuggestName(e.target.value)}
                    placeholder="Ej: Alegra, Tiendanube, Izipay..."
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] outline-none text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                    ¿Cómo te gustaría usarla en LIDINI?
                  </label>
                  <textarea
                    rows={3}
                    value={suggestNote}
                    onChange={(e) => setSuggestNote(e.target.value)}
                    placeholder="Cuéntanos brevemente tu flujo ideal..."
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] outline-none text-[13px] resize-none"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSuggestOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-[12.5px] font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!suggestName.trim()) {
                      notifyAction('Indica el nombre de la integración', 'error');
                      return;
                    }
                    setSuggestOpen(false);
                    setSuggestName('');
                    setSuggestNote('');
                    notifyAction('Sugerencia enviada al equipo de LIDINI', 'success');
                  }}
                  className="px-5 py-2 rounded-xl bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Enviar sugerencia
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
