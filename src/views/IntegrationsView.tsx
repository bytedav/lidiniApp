import React, { useEffect, useMemo, useState } from 'react';
import {
  IoCheckmarkCircleOutline,
  IoFlashOutline,
  IoGlobeOutline,
  IoLinkOutline,
  IoLogoInstagram,
  IoLogoWhatsapp,
  IoMegaphoneOutline,
  IoSearchOutline,
  IoStorefrontOutline,
} from '../components/Icons';
import { notifyAction } from '../components/ActionToast';
import { Badge } from '../components/ui/badge';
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
import { loadWorkspaceConfig, saveWorkspaceConfigSection } from '../services/workspaceConfigService';
import {
  INTEGRATIONS_CAT_LABEL_TO_SLUG,
  INTEGRATIONS_SLUG_TO_CAT_LABEL,
  IntegrationsCategorySlug,
  isPlainLeftClick,
  pathFromState,
} from '../routing/dashboardRoutes';
import { resolveStorePermissions } from '../utils/rolePermissions';

type IntegrationCategory =
  | 'Todas'
  | 'E-commerce'
  | 'Pagos'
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
  comingSoon?: boolean;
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
      'Atención automatizada 24/7 con tu asistente IA directamente en tu número.',
      'Envío de catálogo, precios, stock y cobros dentro del chat.',
      'Sincronización de conversaciones y pedidos en tiempo real.',
    ],
    routeTarget: { tab: 'chatbot', subTab: 'canal-whatsapp' },
    iconBg: 'bg-emerald-50 text-emerald-600',
    icon: <IoLogoWhatsapp className="w-6 h-6" />,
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
];

const HERO_SLIDES = [
  {
    title: 'Potencia tu operación',
    subtitle: 'Conecta tus herramientas favoritas para aumentar la funcionalidad y la eficiencia',
  },
  {
    title: 'Automatiza tu canal principal',
    subtitle: 'Centraliza WhatsApp y tu catálogo web en una sola bandeja.',
  },
  {
    title: 'Sincroniza tu inventario',
    subtitle: 'Mantén tus productos, variantes y envíos actualizados sin cargas manuales.',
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
  const {
    canEditStoreSettings,
    canManageShippingPaymentsOAuth,
  } = resolveStorePermissions(settings);
  const [wsBundle, setWsBundle] = useState(() => loadWorkspaceConfig(settings.username));
  const [heroSlide, setHeroSlide] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const mapControlledCategory = (slug?: IntegrationsCategorySlug): IntegrationCategory => {
    const label = slug ? INTEGRATIONS_SLUG_TO_CAT_LABEL[slug] : 'Todas';
    if (!label || label === 'ERP') return 'Todas';
    return label as IntegrationCategory;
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
      if (section === 'workspaceHydration' || section === 'serverHydration') {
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

  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestName, setSuggestName] = useState('');
  const [suggestNote, setSuggestNote] = useState('');
  const [suggestSubmitting, setSuggestSubmitting] = useState(false);

  const [detailItem, setDetailItem] = useState<IntegrationCatalogItem | null>(null);
  const [connectModalItem, setConnectModalItem] = useState<IntegrationCatalogItem | null>(null);
  const [connectFieldValue, setConnectFieldValue] = useState('');

  const categories: IntegrationCategory[] = [
    'Todas',
    'E-commerce',
    'Pagos',
    'Marketing',
    'Canal',
  ];

  const isConnected = (id: string) => {
    if (id === 'mercadopago') return Boolean(settings.paymentConfig?.mercadoPagoConnected);
    return wsBundle.integrations.connectedIds.includes(id);
  };

  const toggleConnection = (id: string, connect: boolean, externalLabel?: string) => {
    if (!canEditStoreSettings) {
      notifyAction('Solo el propietario o administrador puede modificar integraciones', 'error');
      return;
    }
    const nextIds = connect
      ? Array.from(new Set([...wsBundle.integrations.connectedIds, id]))
      : wsBundle.integrations.connectedIds.filter((x) => x !== id);
    const prevDetails = wsBundle.integrations.details || {};
    const nextDetails = { ...prevDetails };
    if (connect) {
      const cleanLabel = externalLabel?.trim();
      nextDetails[id] = {
        ...prevDetails[id],
        ...(cleanLabel ? { externalLabel: cleanLabel } : {}),
        connectedAt: prevDetails[id]?.connectedAt || new Date().toISOString(),
      };
    } else {
      delete nextDetails[id];
    }
    const nextIntegrations = {
      ...wsBundle.integrations,
      connectedIds: nextIds,
      details: nextDetails,
    };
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

  const canModifyItem = (item: IntegrationCatalogItem) => {
    if (item.id === 'mercadopago') return canManageShippingPaymentsOAuth;
    if (item.id === 'whatsapp') return true; // WhatsApp route has read-only channel view + conversations link
    return canEditStoreSettings;
  };

  const handleActionClick = (item: IntegrationCatalogItem) => {
    if (item.comingSoon) {
      notifyAction(`"${item.name}" estará disponible pronto`, 'pronto');
      return;
    }
    if (!canModifyItem(item)) {
      notifyAction('Solo el propietario o administrador puede configurar esta integración', 'error');
      return;
    }
    if (item.routeTarget) {
      onNavigateToTab(item.routeTarget.tab, item.routeTarget.subTab);
      return;
    }
    setConnectFieldValue(wsBundle.integrations.details?.[item.id]?.externalLabel || '');
    setConnectModalItem(item);
  };

  return (
    <div className="w-full max-w-[92.5rem] mx-auto px-3 sm:px-4 pt-1.5 pb-8 space-y-3">
      {/* Hero Banner */}
      <Card className="rounded-xl bg-white border-slate-200/90 p-3.5 sm:p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-3.5 shadow-none">
        <div className="space-y-2.5 max-w-lg">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[1.375rem] md:text-xl font-bold tracking-tight text-slate-900 leading-[1.25]">
                {HERO_SLIDES[heroSlide].title}
              </h1>
              {!canEditStoreSettings && (
                <Badge variant="secondary" appearance="light" size="sm">
                  Solo lectura · Rol Usuario
                </Badge>
              )}
            </div>
            <p className="hidden md:block text-[0.875rem] md:text-[0.8125rem] text-slate-500 leading-snug">
              {HERO_SLIDES[heroSlide].subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              onClick={() => setSuggestOpen(true)}
              className="px-4 py-2 h-11 md:h-[2.125rem] rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold shadow-xs"
            >
              Sugiere nuevas integraciones
            </Button>

            <Button
              type="button"
              variant="link"
              onClick={() => {
                if (onOpenHelp) onOpenHelp();
                else notifyAction('Escríbenos desde el Centro de ayuda', 'info');
              }}
              className="px-1 text-sm md:text-[0.8125rem] font-semibold text-slate-800 hover:text-[#164e43]"
            >
              <span>¿Necesitas ayuda? Habla con nosotros</span>
              <span>→</span>
            </Button>
          </div>

          {/* Slide indicators */}
          <div className="flex items-center gap-2 pt-2">
            {HERO_SLIDES.map((_, idx) => (
              <Button
                key={idx}
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Slide ${idx + 1}`}
                onClick={() => setHeroSlide(idx)}
                className={`relative h-1.5 p-0 rounded-full after:content-[''] after:absolute after:-inset-3 md:after:hidden ${
                  heroSlide === idx ? 'w-5 bg-[#164e43] hover:bg-[#164e43]' : 'w-1.5 bg-slate-300 hover:bg-slate-400'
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
            <IoFlashOutline className="w-7 h-7 text-[#164e43]" />
          </div>
          <div className="w-16 h-16 rounded-2xl bg-white shadow-sm border border-slate-200/80 flex items-center justify-center -rotate-2">
            <IoStorefrontOutline className="w-7 h-7 text-emerald-700" />
          </div>
        </div>
      </Card>

      {/* Search + Category Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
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
          <TabsList className="h-11 md:h-9 p-1 bg-slate-200/70 rounded-xl inline-flex">
            {categories.map((cat) => {
              const catSlug = INTEGRATIONS_CAT_LABEL_TO_SLUG[cat] || 'todas';
              return (
                <TabsTrigger
                  key={cat}
                  value={cat}
                  asChild
                  className="px-3 h-9 md:h-7 rounded-lg text-sm md:text-[0.78125rem] font-semibold whitespace-nowrap data-[state=active]:bg-white data-[state=active]:text-[#164e43]"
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

      {/* Integrations Stacked Cards */}
      <div className="space-y-2">
        {filteredItems.map((item) => {
          const connected = isConnected(item.id);
          const isWhatsappAttention = item.id === 'whatsapp' && !settings.isWhatsappVerified;

          return (
            <Card
              key={item.id}
              className="rounded-xl border-slate-200/85 p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:border-slate-300 transition-colors shadow-none"
            >
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-slate-100 ${item.iconBg}`}
                >
                  {item.icon}
                </div>

                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="text-[0.9375rem] md:text-[0.875rem] font-bold text-slate-900">{item.name}</h2>

                    {item.comingSoon ? (
                      <Badge variant="primary" appearance="light" size="xs" className="rounded-full">
                        Pronto
                      </Badge>
                    ) : isWhatsappAttention ? (
                      <Badge variant="warning" appearance="light" size="xs" className="rounded-full">
                        Requiere atención
                      </Badge>
                    ) : connected ? (
                      <Badge variant="success" appearance="light" size="xs" className="rounded-full">
                        Conectado
                      </Badge>
                    ) : (
                      <Badge variant="secondary" appearance="light" size="xs" className="rounded-full">
                        Sin conectar
                      </Badge>
                    )}

                    <Badge variant="primary" appearance="light" size="xs" className="rounded-full">
                      {item.category}
                    </Badge>
                  </div>

                  <p className="hidden md:block text-[0.8125rem] md:text-[0.78125rem] text-slate-500 leading-snug">{item.description}</p>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pt-0.5 sm:pt-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setDetailItem(item)}
                  className="h-10 md:h-8 text-sm md:text-[0.78125rem] font-semibold text-slate-700 hover:text-[#164e43]"
                >
                  Detalles
                </Button>
                {canModifyItem(item) ? (
                  <Button
                    type="button"
                    variant={item.comingSoon ? 'outline' : 'default'}
                    size="sm"
                    onClick={() => handleActionClick(item)}
                    className={
                      item.comingSoon
                        ? 'px-4 h-10 md:h-8 rounded-full border-dashed border-slate-200 bg-slate-50 text-slate-500 text-sm md:text-[0.78125rem] font-semibold min-w-[6.5rem]'
                        : 'px-4 h-10 md:h-8 rounded-full bg-slate-900 hover:bg-[#164e43] text-white text-sm md:text-[0.78125rem] font-semibold min-w-[6.5rem]'
                    }
                  >
                    {connected && item.actionLabel === 'Conectar' ? 'Administrar' : item.actionLabel}
                  </Button>
                ) : (
                  <Badge variant="secondary" appearance="light" size="sm" className="rounded-full">
                    Solo Admin
                  </Badge>
                )}
              </div>
            </Card>
          );
        })}

        {filteredItems.length === 0 && (
          <Empty className="rounded-xl border border-slate-200 bg-white p-6">
            <EmptyHeader>
              <EmptyTitle className="text-[0.84375rem] font-normal text-slate-500">
                No encontramos integraciones con ese criterio.
              </EmptyTitle>
            </EmptyHeader>
          </Empty>
        )}
      </div>

      {/* Modal: Detalles de integración */}
      <Dialog open={Boolean(detailItem)} onOpenChange={(open) => !open && setDetailItem(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl p-4 sm:p-5 gap-3">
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
                    <DialogDescription className="text-xs md:text-[0.71875rem] font-semibold text-[#164e43]">
                      {detailItem.category}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <p className="text-sm md:text-[0.8125rem] text-slate-600">{detailItem.description}</p>

              <ul className="space-y-1.5 bg-slate-50 rounded-xl p-3 border border-slate-100">
                {detailItem.details.map((d, i) => (
                  <li key={i} className="flex items-start gap-2 text-[0.8125rem] md:text-[0.78125rem] text-slate-700">
                    <IoCheckmarkCircleOutline className="w-4 h-4 text-[#164e43] shrink-0 mt-0.5" />
                    <span>{d}</span>
                  </li>
                ))}
              </ul>

              <DialogFooter className="gap-2 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setDetailItem(null)}
                  className="rounded-xl text-sm md:text-[0.78125rem]"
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
                    className="rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem]"
                  >
                    {detailItem.actionLabel}
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal: Conectar Integración */}
      <Dialog
        open={Boolean(connectModalItem)}
        onOpenChange={(open) => !open && setConnectModalItem(null)}
      >
        <DialogContent className="sm:max-w-md rounded-2xl p-4 sm:p-5 gap-3">
          {connectModalItem && (
            <>
              <DialogHeader>
                <DialogTitle className="text-base font-bold text-slate-900">
                  Conectar {connectModalItem.name}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Configura el dominio o identificador de tienda para {connectModalItem.name}.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-2.5">
                <Label className="text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-800">
                  Dominio o identificador de tienda ({connectModalItem.name})
                </Label>
                <Input
                  type="text"
                  value={connectFieldValue}
                  disabled={!canEditStoreSettings}
                  onChange={(e) => setConnectFieldValue(e.target.value)}
                  placeholder={`Ej: mi-tienda.${connectModalItem.id}.com`}
                  className="rounded-xl text-base md:text-[0.8125rem]"
                />
                {canEditStoreSettings && (
                  <DialogFooter className="gap-2 pt-1.5">
                    {isConnected(connectModalItem.id) && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          toggleConnection(connectModalItem.id, false);
                          setConnectModalItem(null);
                          notifyAction(`${connectModalItem.name} desconectado`, 'info');
                        }}
                        className="rounded-xl border-rose-200 text-rose-700 hover:bg-rose-50 text-sm md:text-[0.78125rem]"
                      >
                        Desconectar
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        const cleanVal = connectFieldValue.trim();
                        if (!cleanVal) {
                          notifyAction(`Ingresa el dominio o identificador de ${connectModalItem.name}`, 'error');
                          return;
                        }
                        toggleConnection(connectModalItem.id, true, cleanVal);
                        setConnectModalItem(null);
                        notifyAction(`${connectModalItem.name} conectado correctamente`, 'success');
                      }}
                      className="rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem]"
                    >
                      Guardar conexión
                    </Button>
                  </DialogFooter>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal: Sugiere nuevas integraciones */}
      <Dialog open={suggestOpen} onOpenChange={setSuggestOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-4 sm:p-5 gap-3">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[1.0625rem] font-bold text-slate-900">
              <IoMegaphoneOutline className="w-5 h-5 text-[#164e43]" />
              <span>Sugiere una integración</span>
            </DialogTitle>
            <DialogDescription className="sr-only">
              Envíanos el nombre y uso deseado de una nueva integración para LIDINI.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Nombre de la herramienta o plataforma
              </Label>
              <Input
                type="text"
                value={suggestName}
                onChange={(e) => setSuggestName(e.target.value)}
                placeholder="Ej: Alegra, Tiendanube, Izipay..."
                className="rounded-xl text-base md:text-[0.8125rem]"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                ¿Cómo te gustaría usarla en LIDINI?
              </Label>
              <Textarea
                rows={3}
                value={suggestNote}
                onChange={(e) => setSuggestNote(e.target.value)}
                placeholder="Cuéntanos brevemente tu flujo ideal..."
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
              className="rounded-xl text-sm md:text-[0.78125rem]"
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
                    notifyAction('No se pudo enviar la sugerencia. Inténtalo de nuevo.', 'error');
                    return;
                  }
                  setSuggestOpen(false);
                  setSuggestName('');
                  setSuggestNote('');
                  notifyAction('Sugerencia enviada al equipo de LIDINI', 'success');
                } finally {
                  setSuggestSubmitting(false);
                }
              }}
              className="rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem]"
            >
              {suggestSubmitting ? 'Enviando...' : 'Enviar sugerencia'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
