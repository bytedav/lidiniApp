import React, { useEffect, useMemo, useState } from 'react';
import {
  IoAddOutline,
  IoCheckmarkCircleOutline,
  IoCloseOutline,
  IoCopyOutline,
  IoDownloadOutline,
  IoEyeOffOutline,
  IoEyeOutline,
  IoFlashOutline,
  IoGlobeOutline,
  IoKeyOutline,
  IoLinkOutline,
  IoLogoInstagram,
  IoLogoWhatsapp,
  IoMegaphoneOutline,
  IoOpenOutline,
  IoSearchOutline,
  IoShieldCheckmarkOutline,
  IoSparklesOutline,
  IoStorefrontOutline,
  IoTrashOutline,
} from '../components/Icons';
import { notifyAction } from '../components/ActionToast';
import { normalizePublicIntegrationOrigin } from '../../lib/publicOrigin';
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
import {
  connectIntegrationProvider,
  disconnectIntegrationProvider,
  fetchIntegrationCatalog,
  testIntegrationProvider,
  type BackendIntegrationCatalogItem,
  type BackendIntegrationConfigField,
} from '../services/integrationService';
import {
  BusinessApiKeyItem,
  BusinessWorkspaceConfig,
  loadWorkspaceConfig,
  saveWorkspaceConfigSection,
} from '../services/workspaceConfigService';
import {
  INTEGRATIONS_CAT_LABEL_TO_SLUG,
  INTEGRATIONS_SLUG_TO_CAT_LABEL,
  IntegrationsCategorySlug,
  type IntegrationRouteSection,
  isPlainLeftClick,
  pathFromState,
} from '../routing/dashboardRoutes';
import { resolveStorePermissions } from '../utils/rolePermissions';

type IntegrationCategory =
  | 'Todas'
  | 'Pagos'
  | 'Marketing'
  | 'Canal'
  | 'IA';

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
  authType?: BackendIntegrationCatalogItem['authType'];
  badgeLabel?: string;
  supportsDisconnect?: boolean;
  supportsTest?: boolean;
  configFields?: BackendIntegrationConfigField[];
  connectedFromServer?: boolean;
  externalLabel?: string | null;
  publicConfig?: Record<string, any> | null;
  planAllowed?: boolean;
  requiresPlan?: string | null;
}

function mapBackendCategoryToUi(
  cat: BackendIntegrationCatalogItem['category']
): Exclude<IntegrationCategory, 'Todas'> {
  if (cat === 'payments') return 'Pagos';
  if (cat === 'automation') return 'Marketing';
  if (cat === 'ai') return 'IA';
  return 'Canal';
}

function renderDynamicProviderIcon(iconKey: string): { iconBg: string; icon: React.ReactNode } {
  switch (iconKey) {
    case 'whatsapp':
      return { iconBg: 'bg-emerald-50 text-emerald-600', icon: <IoLogoWhatsapp className="w-6 h-6" /> };
    case 'mercadopago':
      return { iconBg: 'bg-sky-50 text-sky-600', icon: <IoLinkOutline className="w-6 h-6" /> };
    case 'storefront':
      return { iconBg: 'bg-[#ecfdf5] text-[#164e43]', icon: <IoStorefrontOutline className="w-6 h-6" /> };
    case 'mcp_ia':
      return { iconBg: 'bg-emerald-50 text-[#164e43]', icon: <IoSparklesOutline className="w-6 h-6" /> };
    case 'webhook':
      return { iconBg: 'bg-amber-50 text-amber-600', icon: <IoFlashOutline className="w-6 h-6" /> };
    default:
      return { iconBg: 'bg-slate-100 text-slate-700', icon: <IoGlobeOutline className="w-6 h-6" /> };
  }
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
    id: 'storefront',
    name: 'Storefront Headless',
    category: 'Canal',
    description:
      'Conecta tu tienda web externa (Next.js, React, Vite) al catálogo, checkout y clientes de Lidini.',
    actionLabel: 'Configurar',
    details: [
      'Llave pública pk_live_ con orígenes CORS permitidos y cálculo de totales en servidor.',
      'Guía oficial SKILL.md y endpoints /api/storefront/v1/*.',
      'Checkout, promociones y pedidos aislados por tienda.',
    ],
    iconBg: 'bg-[#ecfdf5] text-[#164e43]',
    icon: <IoStorefrontOutline className="w-6 h-6" />,
  },
  {
    id: 'mcp_ia',
    name: 'MCP (IA)',
    category: 'IA',
    description:
      'Conecta Claude.ai, Cursor o Claude Code directamente a tu tienda mediante el servidor MCP (/api/mcp).',
    actionLabel: 'Configurar',
    details: [
      'Compatible con OAuth 2.1 (PKCE + DCR) en Claude.ai sin copiar llaves manualmente.',
      'Soporte para llave secreta sk_live_ en Cursor, Claude Code y CLI.',
      'Herramientas para leer catálogo, contratos API, consultar/actualizar pedidos, ajustar stock o precios y ver métricas.',
    ],
    iconBg: 'bg-emerald-50 text-[#164e43]',
    icon: <IoSparklesOutline className="w-6 h-6" />,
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
  integrationId?: string | null;
  integrationSection?: IntegrationRouteSection | null;
  onIntegrationRouteChange?: (next: {
    category?: IntegrationsCategorySlug;
    integrationId?: string | null;
    integrationSection?: IntegrationRouteSection | null;
  }) => void;
}

export const IntegrationsView: React.FC<IntegrationsViewProps> = ({
  settings,
  onNavigateToTab,
  onOpenHelp,
  category: controlledCategory,
  onCategoryChange,
  integrationId: controlledIntegrationId,
  integrationSection: controlledIntegrationSection,
  onIntegrationRouteChange,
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
    if (!label || label === 'ERP' || label === 'E-commerce') return 'Todas';
    return label as IntegrationCategory;
  };
  const [internalActiveCat, setInternalActiveCat] = useState<IntegrationCategory>(
    mapControlledCategory(controlledCategory)
  );
  const activeCat: IntegrationCategory = controlledCategory
    ? mapControlledCategory(controlledCategory)
    : internalActiveCat;
  const activeCatSlug: IntegrationsCategorySlug =
    INTEGRATIONS_CAT_LABEL_TO_SLUG[activeCat] || 'todas';
  const setActiveCat = (cat: IntegrationCategory) => {
    setInternalActiveCat(cat);
    const slug = INTEGRATIONS_CAT_LABEL_TO_SLUG[cat] || 'todas';
    if (onIntegrationRouteChange) {
      onIntegrationRouteChange({ category: slug, integrationId: null, integrationSection: null });
    } else {
      onCategoryChange?.(slug);
    }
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

  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestName, setSuggestName] = useState('');
  const [suggestNote, setSuggestNote] = useState('');
  const [suggestSubmitting, setSuggestSubmitting] = useState(false);

  const [detailItem, setDetailItem] = useState<IntegrationCatalogItem | null>(null);
  const [activeConfigModal, setActiveConfigModal] = useState<'storefront' | 'mcp_ia' | null>(null);
  const [backendCatalog, setBackendCatalog] = useState<BackendIntegrationCatalogItem[]>([]);
  const [activeDynamicItem, setActiveDynamicItem] = useState<IntegrationCatalogItem | null>(null);
  const [dynamicFormValues, setDynamicFormValues] = useState<Record<string, any>>({});
  const [dynamicSaving, setDynamicSaving] = useState(false);
  const [dynamicTesting, setDynamicTesting] = useState(false);
  const [dynamicDisconnecting, setDynamicDisconnecting] = useState(false);
  const [dynamicFeedback, setDynamicFeedback] = useState<{
    status: 'idle' | 'ok' | 'error';
    message?: string;
  }>({ status: 'idle' });
  const [revealedKeyIds, setRevealedKeyIds] = useState<Record<string, boolean>>({});
  const [sessionPlaintextKeys, setSessionPlaintextKeys] = useState<Record<string, string>>({});
  const [originFormKeyId, setOriginFormKeyId] = useState<string | null>(null);
  const [originDraftByKeyId, setOriginDraftByKeyId] = useState<Record<string, string>>({});
  const [creatingKeyName, setCreatingKeyName] = useState('');
  const [showCreateKeyInput, setShowCreateKeyInput] = useState(false);
  const [storefrontSnippetTab, setStorefrontSnippetTab] = useState<'catalog' | 'env' | 'pkce' | 'checkout'>('catalog');
  const [storefrontTestResult, setStorefrontTestResult] = useState<{
    status: 'idle' | 'loading' | 'ok' | 'error';
    message?: string;
  }>({ status: 'idle' });
  const [mcpSnippetTab, setMcpSnippetTab] = useState<'mcp_json' | 'claude_cli'>('mcp_json');

  useEffect(() => {
    let cancelled = false;
    if (!settings.username) return;
    void fetchIntegrationCatalog(settings.username).then((res) => {
      if (!cancelled && Array.isArray(res.items) && res.items.length > 0) {
        setBackendCatalog(res.items);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [settings.username]);

  const reloadBackendCatalog = async () => {
    if (!settings.username) return;
    const res = await fetchIntegrationCatalog(settings.username);
    if (Array.isArray(res.items) && res.items.length > 0) {
      setBackendCatalog(res.items);
    }
  };

  const categories: IntegrationCategory[] = [
    'Todas',
    'Pagos',
    'Marketing',
    'Canal',
    'IA',
  ];

  const allApiKeys = wsBundle.business.apiKeys || [];
  const publishableKeys = useMemo(
    () =>
      allApiKeys.filter(
        (ak) => ak.keyType === 'publishable' || String(ak.prefix || '').startsWith('pk_live_')
      ),
    [allApiKeys]
  );
  const secretKeys = useMemo(
    () =>
      allApiKeys.filter(
        (ak) => ak.keyType !== 'publishable' && !String(ak.prefix || '').startsWith('pk_live_')
      ),
    [allApiKeys]
  );

  const updateBusinessApiKeys = (nextKeys: BusinessApiKeyItem[]) => {
    const merged: BusinessWorkspaceConfig = {
      ...wsBundle.business,
      apiKeys: nextKeys,
    };
    setWsBundle((prev) => ({ ...prev, business: merged }));
    saveWorkspaceConfigSection(settings.username, 'business', merged);
  };

  const normalizeClientOrigin = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.includes('*')) return null;
    try {
      const candidate = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : trimmed.startsWith('localhost') || trimmed.startsWith('127.0.0.1')
          ? `http://${trimmed}`
          : `https://${trimmed}`;
      const u = new URL(candidate);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      if (
        u.protocol === 'http:' &&
        !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname.toLowerCase())
      ) {
        return null;
      }
      return u.origin.toLowerCase();
    } catch {
      return null;
    }
  };

  const generateHexToken = (bytesLen = 18): string => {
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      const arr = new Uint8Array(bytesLen);
      window.crypto.getRandomValues(arr);
      return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
    }
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  };

  const handleQuickCreateKey = (keyType: 'publishable' | 'secret') => {
    if (!canEditStoreSettings) {
      notifyAction('Solo propietarios o administradores pueden crear claves API.', 'error');
      return;
    }
    const isPub = keyType === 'publishable';
    const name =
      creatingKeyName.trim() || (isPub ? 'Storefront Headless' : 'MCP IA (Cursor / CLI)');
    const rand = generateHexToken(18);
    const full = isPub ? `pk_live_${rand}` : `sk_live_${rand}`;
    const maskedPreview = `${full.slice(0, 10)}...${full.slice(-4)}`;
    const newId = `key-${Date.now()}`;
    const item: BusinessApiKeyItem = {
      id: newId,
      name,
      prefix: full.slice(0, 12),
      secretPreview: maskedPreview,
      rawKey: full,
      keyType: isPub ? 'publishable' : 'secret',
      publicKey: isPub ? full : null,
      allowedOrigins: isPub ? ['http://localhost:3000', 'http://localhost:5173'] : [],
      scope: isPub ? 'Storefront público' : 'Lectura y escritura',
      createdAt: new Date().toLocaleDateString('es-PE'),
      lastUsedAt: 'Sin uso aún',
      active: true,
    };
    setSessionPlaintextKeys((prev) => ({ ...prev, [newId]: full }));
    setRevealedKeyIds((prev) => ({ ...prev, [newId]: true }));
    updateBusinessApiKeys([item, ...allApiKeys]);
    setCreatingKeyName('');
    setShowCreateKeyInput(false);
    notifyAction(
      isPub
        ? 'Llave pública (pk_live_) creada para tu storefront.'
        : 'Llave secreta (sk_live_) creada. Cópiala ahora, no se volverá a mostrar completa.',
      'success'
    );
  };

  const handleAddOriginToKey = (keyId: string, rawOrigin: string) => {
    const normalized = normalizeClientOrigin(rawOrigin);
    if (!normalized) {
      notifyAction(
        'Ingresa un origen válido (ej: https://mitienda.com o http://localhost:3000).',
        'error'
      );
      return;
    }
    updateBusinessApiKeys(
      allApiKeys.map((k) => {
        if (k.id !== keyId) return k;
        const current = Array.isArray(k.allowedOrigins) ? k.allowedOrigins : [];
        if (current.includes(normalized)) return k;
        return { ...k, allowedOrigins: [...current, normalized] };
      })
    );
    setOriginDraftByKeyId((prev) => ({ ...prev, [keyId]: '' }));
    setOriginFormKeyId(null);
    notifyAction(`Origen ${normalized} autorizado`, 'success');
  };

  const handleRemoveOriginFromKey = (keyId: string, originToRemove: string) => {
    updateBusinessApiKeys(
      allApiKeys.map((k) =>
        k.id === keyId
          ? {
              ...k,
              allowedOrigins: (k.allowedOrigins || []).filter((o) => o !== originToRemove),
            }
          : k
      )
    );
    notifyAction('Origen eliminado', 'info');
  };

  const mergedCatalogItems = useMemo<IntegrationCatalogItem[]>(() => {
    const byKey = new Map<string, BackendIntegrationCatalogItem>();
    for (const remote of backendCatalog) {
      byKey.set(remote.key.toLowerCase(), remote);
    }

    const baseMerged = INTEGRATION_ITEMS.map((localItem) => {
      const remote = byKey.get(localItem.id.toLowerCase());
      if (!remote) return localItem;
      byKey.delete(localItem.id.toLowerCase());
      return {
        ...localItem,
        authType: remote.authType,
        badgeLabel: remote.badgeLabel,
        supportsDisconnect: remote.supportsDisconnect,
        supportsTest: remote.supportsTest,
        configFields: remote.configFields,
        connectedFromServer: remote.connected,
        externalLabel: remote.externalLabel,
        publicConfig: remote.publicConfig,
        planAllowed: remote.planAllowed,
        requiresPlan: remote.requiresPlan,
      };
    });

    const dynamicExtras: IntegrationCatalogItem[] = Array.from(byKey.values()).map((remote) => {
      const iconMeta = renderDynamicProviderIcon(remote.iconKey);
      return {
        id: remote.key,
        name: remote.name,
        category: mapBackendCategoryToUi(remote.category),
        description: remote.description,
        actionLabel: remote.connected ? 'Administrar' : 'Conectar',
        details: remote.details,
        iconBg: iconMeta.iconBg,
        icon: iconMeta.icon,
        authType: remote.authType,
        badgeLabel: remote.badgeLabel,
        supportsDisconnect: remote.supportsDisconnect,
        supportsTest: remote.supportsTest,
        configFields: remote.configFields,
        connectedFromServer: remote.connected,
        externalLabel: remote.externalLabel,
        publicConfig: remote.publicConfig,
        planAllowed: remote.planAllowed,
        requiresPlan: remote.requiresPlan,
      };
    });

    return [...baseMerged, ...dynamicExtras];
  }, [backendCatalog]);

  const isConnected = (id: string) => {
    const remote = backendCatalog.find((b) => b.key.toLowerCase() === id.toLowerCase());
    if (remote && (remote.key === 'webhook_automation' || (remote.configFields && remote.configFields.length > 0))) {
      return Boolean(remote.connected);
    }
    if (id === 'mercadopago') return Boolean(settings.paymentConfig?.mercadoPagoConnected || remote?.connected);
    if (id === 'storefront') return publishableKeys.some((ak) => ak.active);
    if (id === 'mcp_ia') return secretKeys.some((ak) => ak.active);
    return Boolean(remote?.connected || wsBundle.integrations.connectedIds.includes(id));
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mergedCatalogItems.filter((item) => {
      if (activeCat !== 'Todas' && item.category !== activeCat) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        String(item.badgeLabel || '').toLowerCase().includes(q)
      );
    });
  }, [mergedCatalogItems, searchQuery, activeCat]);

  const canModifyItem = (item: IntegrationCatalogItem) => {
    if (item.id === 'mercadopago') return canManageShippingPaymentsOAuth;
    if (item.id === 'whatsapp') return true; // WhatsApp route has read-only channel view + conversations link
    return canEditStoreSettings;
  };

  const openDynamicProviderModal = (item: IntegrationCatalogItem) => {
    const initialValues: Record<string, any> = {};
    for (const field of item.configFields || []) {
      const existingVal = item.publicConfig?.[field.key];
      if (existingVal !== undefined) {
        initialValues[field.key] = existingVal;
      } else if (field.secret) {
        initialValues[field.key] = '';
      } else if (field.defaultValue !== undefined) {
        initialValues[field.key] = field.defaultValue;
      } else if (field.type === 'multiselect') {
        initialValues[field.key] = [];
      } else if (field.type === 'boolean') {
        initialValues[field.key] = false;
      } else {
        initialValues[field.key] = '';
      }
    }
    setDynamicFormValues(initialValues);
    setDynamicFeedback({ status: 'idle' });
    setDetailItem(null);
    setActiveConfigModal(null);
    setActiveDynamicItem(item);
  };

  useEffect(() => {
    if (controlledIntegrationId === undefined) return;
    const rawId = controlledIntegrationId?.trim().toLowerCase() || '';
    if (!rawId) {
      setDetailItem(null);
      setActiveConfigModal(null);
      setActiveDynamicItem(null);
      return;
    }
    const normalizedId = rawId === 'mcp-ia' ? 'mcp_ia' : rawId;
    const found = mergedCatalogItems.find((it) => it.id.toLowerCase() === normalizedId) || null;
    if (!found) {
      setDetailItem(null);
      setActiveConfigModal(null);
      setActiveDynamicItem(null);
      return;
    }
    const wantsConfig =
      (controlledIntegrationSection === 'configurar' || !controlledIntegrationSection) &&
      (found.id === 'storefront' || found.id === 'mcp_ia') &&
      canModifyItem(found);
    if (wantsConfig && controlledIntegrationSection === 'configurar') {
      setDetailItem(null);
      setActiveDynamicItem(null);
      setActiveConfigModal(found.id as 'storefront' | 'mcp_ia');
    } else if (
      controlledIntegrationSection === 'configurar' &&
      found.configFields &&
      found.configFields.length > 0 &&
      canModifyItem(found)
    ) {
      openDynamicProviderModal(found);
    } else {
      setActiveConfigModal(null);
      setActiveDynamicItem(null);
      setDetailItem(found);
    }
  }, [controlledIntegrationId, controlledIntegrationSection, mergedCatalogItems, canEditStoreSettings, canManageShippingPaymentsOAuth]);

  const openIntegrationDetails = (item: IntegrationCatalogItem) => {
    setActiveConfigModal(null);
    setActiveDynamicItem(null);
    setDetailItem(item);
    onIntegrationRouteChange?.({
      category: activeCatSlug,
      integrationId: item.id,
      integrationSection: 'detalles',
    });
  };

  const closeIntegrationDialogs = () => {
    setDetailItem(null);
    setActiveConfigModal(null);
    setActiveDynamicItem(null);
    onIntegrationRouteChange?.({
      category: activeCatSlug,
      integrationId: null,
      integrationSection: null,
    });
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
    if (item.id === 'storefront' || item.id === 'mcp_ia') {
      setShowCreateKeyInput(false);
      setCreatingKeyName('');
      setOriginFormKeyId(null);
      setStorefrontSnippetTab('catalog');
      setStorefrontTestResult({ status: 'idle' });
      setMcpSnippetTab('mcp_json');
      setDetailItem(null);
      setActiveDynamicItem(null);
      setActiveConfigModal(item.id);
      onIntegrationRouteChange?.({
        category: activeCatSlug,
        integrationId: item.id,
        integrationSection: 'configurar',
      });
      return;
    }
    if (item.configFields && item.configFields.length > 0) {
      openDynamicProviderModal(item);
      onIntegrationRouteChange?.({
        category: activeCatSlug,
        integrationId: item.id,
        integrationSection: 'configurar',
      });
      return;
    }
    if (item.routeTarget) {
      onNavigateToTab(item.routeTarget.tab, item.routeTarget.subTab);
    }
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
                    ) : item.id === 'mcp_ia' ? (
                      <Badge variant="success" appearance="light" size="xs" className="rounded-full">
                        OAuth 2.1 listo
                      </Badge>
                    ) : (
                      <Badge variant="secondary" appearance="light" size="xs" className="rounded-full">
                        Sin conectar
                      </Badge>
                    )}

                    <Badge variant="primary" appearance="light" size="xs" className="rounded-full">
                      {item.category}
                    </Badge>
                    {item.badgeLabel && (
                      <Badge variant="secondary" appearance="light" size="xs" className="rounded-full">
                        {item.badgeLabel}
                      </Badge>
                    )}
                    {item.externalLabel && connected && (
                      <span className="text-[0.6875rem] font-medium text-slate-500 truncate max-w-[12rem]">
                        · {item.externalLabel}
                      </span>
                    )}
                  </div>

                  <p className="hidden md:block text-[0.8125rem] md:text-[0.78125rem] text-slate-500 leading-snug">{item.description}</p>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pt-0.5 sm:pt-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => openIntegrationDetails(item)}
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
      <Dialog open={Boolean(detailItem)} onOpenChange={(open) => !open && closeIntegrationDialogs()}>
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

              <DialogFooter className="gap-2 pt-1 flex-wrap">
                {detailItem.id === 'storefront' && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        try {
                          const activePub = publishableKeys.find(
                            (k) => k.active && (k.publicKey || sessionPlaintextKeys[k.id])
                          );
                          const pk =
                            (activePub && (activePub.publicKey || sessionPlaintextKeys[activePub.id])) ||
                            '';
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
                      className="rounded-xl text-sm md:text-[0.78125rem]"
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
                            (k) => k.active && (k.publicKey || sessionPlaintextKeys[k.id])
                          );
                          const pk =
                            (activePub && (activePub.publicKey || sessionPlaintextKeys[activePub.id])) ||
                            '';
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
                      className="rounded-xl text-sm md:text-[0.78125rem]"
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
                  onClick={closeIntegrationDialogs}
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

      {/* Modal: Configuración dinámica para integraciones extensibles (Webhooks, conectores, etc.) */}
      <Dialog
        open={Boolean(activeDynamicItem)}
        onOpenChange={(open) => !open && closeIntegrationDialogs()}
      >
        <DialogContent className="sm:max-w-lg rounded-2xl p-4 sm:p-5 gap-3.5 max-h-[90vh] overflow-y-auto">
          {activeDynamicItem && (
            <>
              <DialogHeader className="space-y-1">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${activeDynamicItem.iconBg}`}
                  >
                    {activeDynamicItem.icon}
                  </div>
                  <div className="min-w-0">
                    <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <span>{activeDynamicItem.name}</span>
                      {activeDynamicItem.badgeLabel && (
                        <Badge variant="secondary" appearance="light" size="xs" className="rounded-full">
                          {activeDynamicItem.badgeLabel}
                        </Badge>
                      )}
                    </DialogTitle>
                    <DialogDescription className="text-xs text-slate-500">
                      {activeDynamicItem.description}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="space-y-3">
                {(activeDynamicItem.configFields || []).map((field) => {
                  const val = dynamicFormValues[field.key];
                  if (field.type === 'multiselect' && Array.isArray(field.options)) {
                    const selected = Array.isArray(val) ? val.map(String) : [];
                    return (
                      <div key={field.key} className="space-y-1.5">
                        <Label className="text-xs font-semibold text-slate-700">
                          {field.label}
                        </Label>
                        <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                          {field.options.map((opt) => {
                            const checked = selected.includes(opt.value);
                            return (
                              <label
                                key={opt.value}
                                className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const next = e.target.checked
                                      ? Array.from(new Set([...selected, opt.value]))
                                      : selected.filter((x) => x !== opt.value);
                                    setDynamicFormValues((prev) => ({ ...prev, [field.key]: next }));
                                  }}
                                  className="rounded border-slate-300 text-[#164e43] focus:ring-[#164e43]"
                                />
                                <span>{opt.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }

                  if (field.type === 'boolean') {
                    return (
                      <label
                        key={field.key}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-semibold text-slate-800">{field.label}</div>
                          {field.description && (
                            <div className="text-[0.6875rem] text-slate-500">{field.description}</div>
                          )}
                        </div>
                        <input
                          type="checkbox"
                          checked={Boolean(val)}
                          onChange={(e) =>
                            setDynamicFormValues((prev) => ({
                              ...prev,
                              [field.key]: e.target.checked,
                            }))
                          }
                          className="h-4 w-4 rounded border-slate-300 text-[#164e43]"
                        />
                      </label>
                    );
                  }

                  const maskedSavedSecret =
                    field.secret && activeDynamicItem.publicConfig?.signingSecretMasked
                      ? String(activeDynamicItem.publicConfig.signingSecretMasked)
                      : '';

                  return (
                    <div key={field.key} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="text-xs font-semibold text-slate-700">
                          {field.label}
                        </Label>
                        {maskedSavedSecret && (
                          <span className="text-[0.6875rem] font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                            Guardado: {maskedSavedSecret}
                          </span>
                        )}
                      </div>
                      <Input
                        type={field.type === 'password' ? 'password' : field.type === 'url' ? 'url' : 'text'}
                        value={String(val ?? '')}
                        onChange={(e) =>
                          setDynamicFormValues((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                        placeholder={
                          maskedSavedSecret
                            ? 'Deja vacío para conservar el secreto actual'
                            : field.placeholder || ''
                        }
                        className="h-9 rounded-xl text-sm md:text-xs"
                      />
                      {field.description && (
                        <p className="text-[0.6875rem] text-slate-500">{field.description}</p>
                      )}
                    </div>
                  );
                })}

                {dynamicFeedback.status !== 'idle' && (
                  <div
                    className={`rounded-xl px-3 py-2 text-xs font-medium border ${
                      dynamicFeedback.status === 'ok'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {dynamicFeedback.message}
                  </div>
                )}
              </div>

              <DialogFooter className="flex flex-wrap items-center justify-between sm:justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  {activeDynamicItem.supportsDisconnect && isConnected(activeDynamicItem.id) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={dynamicDisconnecting || dynamicSaving}
                      onClick={async () => {
                        if (!settings.username) return;
                        setDynamicDisconnecting(true);
                        const res = await disconnectIntegrationProvider(
                          settings.username,
                          activeDynamicItem.id
                        );
                        setDynamicDisconnecting(false);
                        if (!res.success) {
                          notifyAction(res.error || 'No se pudo desconectar.', 'error');
                          return;
                        }
                        notifyAction(`${activeDynamicItem.name} desconectado`, 'info');
                        await reloadBackendCatalog();
                        closeIntegrationDialogs();
                      }}
                      className="rounded-xl text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                    >
                      {dynamicDisconnecting ? 'Desconectando...' : 'Desconectar'}
                    </Button>
                  )}

                  {activeDynamicItem.supportsTest && isConnected(activeDynamicItem.id) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={dynamicTesting || dynamicSaving}
                      onClick={async () => {
                        if (!settings.username) return;
                        setDynamicTesting(true);
                        setDynamicFeedback({ status: 'idle' });
                        const res = await testIntegrationProvider(
                          settings.username,
                          activeDynamicItem.id
                        );
                        setDynamicTesting(false);
                        setDynamicFeedback({
                          status: res.ok ? 'ok' : 'error',
                          message: res.message,
                        });
                      }}
                      className="rounded-xl text-xs"
                    >
                      {dynamicTesting ? 'Probando...' : 'Probar conexión'}
                    </Button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={closeIntegrationDialogs}
                    className="rounded-xl text-xs"
                  >
                    Cerrar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={dynamicSaving}
                    onClick={async () => {
                      if (!settings.username) return;
                      setDynamicSaving(true);
                      setDynamicFeedback({ status: 'idle' });
                      const payload: Record<string, any> = { ...dynamicFormValues };
                      if (!String(payload.signingSecret || '').trim()) {
                        delete payload.signingSecret;
                      }
                      const res = await connectIntegrationProvider(
                        settings.username,
                        activeDynamicItem.id,
                        payload
                      );
                      setDynamicSaving(false);
                      if (!res.success) {
                        setDynamicFeedback({
                          status: 'error',
                          message: res.error || 'No se pudo guardar.',
                        });
                        return;
                      }
                      notifyAction(`${activeDynamicItem.name} conectado y guardado`, 'success');
                      await reloadBackendCatalog();
                      setDynamicFeedback({
                        status: 'ok',
                        message: res.integration?.publicConfig?.signingSecretMasked
                          ? `Configuración guardada (firma ${res.integration.publicConfig.signingSecretMasked}).`
                          : 'Configuración guardada correctamente.',
                      });
                    }}
                    className="rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs"
                  >
                    {dynamicSaving ? 'Guardando...' : 'Guardar configuración'}
                  </Button>
                </div>
              </DialogFooter>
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

      {/* Modal: Configurar Storefront Headless (solo llaves pk_live_) */}
      <Dialog
        open={activeConfigModal === 'storefront'}
        onOpenChange={(open) => {
          if (!open) {
            closeIntegrationDialogs();
            setOriginFormKeyId(null);
            setShowCreateKeyInput(false);
          }
        }}
      >
        <DialogContent className="w-[calc(100%-1.5rem)] max-w-xl rounded-2xl p-4 sm:p-5 gap-3 max-h-[90vh] overflow-y-auto">
          <DialogHeader className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                  <IoStorefrontOutline className="w-5 h-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-slate-900">
                    Conectar Storefront Headless
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500">
                    Llaves públicas pk_live_ y orígenes CORS para tu web externa
                  </DialogDescription>
                </div>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-3">
            {/* Estado de WhatsApp de la tienda para envío de códigos OTP de 5 dígitos */}
            {settings.isWhatsappVerified ? (
              <div className="rounded-xl bg-[#ecfdf5] border border-[#bbf7d0] px-3 py-2 flex items-center gap-2 text-xs text-[#164e43]">
                <IoCheckmarkCircleOutline className="w-4 h-4 shrink-0" />
                <span>
                  WhatsApp conectado: los códigos OTP de 5 dígitos para registro y recuperación de compradores se enviarán desde tu número.
                </span>
              </div>
            ) : (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
                <div className="flex items-start sm:items-center gap-2">
                  <IoLogoWhatsapp className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
                  <span>
                    Tu WhatsApp aún no está conectado. Conéctalo para que tu tienda envíe los códigos de 5 dígitos al registrar o recuperar cuentas de compradores.
                  </span>
                </div>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    setActiveConfigModal(null);
                    onNavigateToTab('chatbot', 'canal-whatsapp');
                  }}
                  className="rounded-full bg-white border-amber-300 text-amber-900 hover:bg-amber-100 shrink-0 self-start sm:self-center"
                >
                  Conectar WhatsApp
                </Button>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700">
                Llaves públicas (pk_live_)
              </span>
              {!showCreateKeyInput ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setShowCreateKeyInput(true)}
                  className="h-8 rounded-full px-3 bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold"
                >
                  <IoAddOutline className="w-3.5 h-3.5" />
                  <span>Nueva llave pk_live_</span>
                </Button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <Input
                    type="text"
                    autoFocus
                    value={creatingKeyName}
                    onChange={(e) => setCreatingKeyName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleQuickCreateKey('publishable');
                      } else if (e.key === 'Escape') {
                        setShowCreateKeyInput(false);
                      }
                    }}
                    placeholder="Nombre (ej. Tienda Next.js)"
                    className="h-8 w-44 rounded-lg text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleQuickCreateKey('publishable')}
                    className="h-8 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs"
                  >
                    Crear
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowCreateKeyInput(false)}
                    className="h-8 rounded-lg text-xs text-slate-500"
                  >
                    Cancelar
                  </Button>
                </div>
              )}
            </div>

            {publishableKeys.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center space-y-2">
                <p className="text-xs text-slate-600">
                  Aún no tienes una llave pública <code>pk_live_</code> para conectar tu storefront.
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleQuickCreateKey('publishable')}
                  className="rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-xs"
                >
                  <IoKeyOutline className="w-3.5 h-3.5" />
                  <span>Generar pk_live_ ahora</span>
                </Button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {publishableKeys.map((k) => {
                  const revealed = Boolean(revealedKeyIds[k.id]);
                  const recoverable = sessionPlaintextKeys[k.id] || k.publicKey || '';
                  const origins = Array.isArray(k.allowedOrigins) ? k.allowedOrigins : [];
                  return (
                    <div
                      key={k.id}
                      className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <IoGlobeOutline className="w-3.5 h-3.5 text-[#164e43] shrink-0" />
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {k.name}
                            </span>
                            <Badge
                              variant="success"
                              size="xs"
                              className="rounded-full bg-[#ecfdf5] text-[#164e43]"
                            >
                              pk_live_
                            </Badge>
                          </div>
                          <p className="text-[0.71875rem] font-mono text-slate-600 break-all mt-0.5">
                            {revealed
                              ? recoverable || k.secretPreview
                              : `${k.prefix}••••••••••••••••`}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon-xs"
                            onClick={() =>
                              setRevealedKeyIds((prev) => ({ ...prev, [k.id]: !prev[k.id] }))
                            }
                            title={revealed ? 'Ocultar' : 'Mostrar'}
                          >
                            {revealed ? (
                              <IoEyeOffOutline className="w-3.5 h-3.5" />
                            ) : (
                              <IoEyeOutline className="w-3.5 h-3.5" />
                            )}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon-xs"
                            onClick={() => {
                              const toCopy = recoverable || k.secretPreview;
                              navigator.clipboard?.writeText(toCopy);
                              notifyAction(
                                recoverable ? 'Llave pk_live_ copiada' : 'Vista previa copiada',
                                'success'
                              );
                            }}
                            title="Copiar"
                          >
                            <IoCopyOutline className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon-xs"
                            onClick={() => {
                              updateBusinessApiKeys(allApiKeys.filter((x) => x.id !== k.id));
                              notifyAction('Llave revocada', 'info');
                            }}
                            className="text-slate-500 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200"
                            title="Revocar"
                          >
                            <IoTrashOutline className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>

                      <div className="rounded-lg bg-slate-50 border border-slate-200/75 p-2 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[0.6875rem] font-semibold text-slate-700">
                            Orígenes permitidos (CORS)
                          </span>
                          {originFormKeyId !== k.id && (
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              onClick={() => setOriginFormKeyId(k.id)}
                              className="h-6 rounded-md bg-white text-[0.6875rem] font-semibold"
                            >
                              <IoAddOutline className="w-3 h-3" />
                              <span>Agregar origen</span>
                            </Button>
                          )}
                        </div>

                        {origins.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {origins.map((orig) => (
                              <span
                                key={orig}
                                className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[0.6875rem] font-mono text-slate-700"
                              >
                                {orig}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveOriginFromKey(k.id, orig)}
                                  className="text-slate-400 hover:text-rose-600"
                                  aria-label={`Quitar ${orig}`}
                                >
                                  <IoCloseOutline className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[0.6875rem] text-amber-700">
                            Sin orígenes autorizados aún.
                          </p>
                        )}

                        {originFormKeyId === k.id && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <Input
                              type="text"
                              autoFocus
                              value={originDraftByKeyId[k.id] || ''}
                              onChange={(e) =>
                                setOriginDraftByKeyId((prev) => ({
                                  ...prev,
                                  [k.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddOriginToKey(k.id, originDraftByKeyId[k.id] || '');
                                } else if (e.key === 'Escape') {
                                  setOriginFormKeyId(null);
                                }
                              }}
                              placeholder="https://mitienda.com o http://localhost:3000"
                              className="h-7 flex-1 min-w-[11rem] rounded-md bg-white text-xs font-mono"
                            />
                            <Button
                              type="button"
                              size="xs"
                              onClick={() =>
                                handleAddOriginToKey(k.id, originDraftByKeyId[k.id] || '')
                              }
                              className="h-7 rounded-md bg-[#164e43] hover:bg-[#123e35] text-white text-[0.6875rem]"
                            >
                              Guardar
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => setOriginFormKeyId(null)}
                              className="h-7 rounded-md text-[0.6875rem] text-slate-500"
                            >
                              Cancelar
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {(() => {
              const activePub = publishableKeys.find(
                (k) => k.active && (k.publicKey || sessionPlaintextKeys[k.id])
              );
              const samplePk =
                (activePub && (activePub.publicKey || sessionPlaintextKeys[activePub.id])) ||
                'pk_live_tu_llave_publica';
              const hasRealPk = samplePk.startsWith('pk_live_') && samplePk !== 'pk_live_tu_llave_publica';
              const originUrl = normalizePublicIntegrationOrigin(
                typeof window !== 'undefined' ? window.location.origin : 'https://app.lidini.com'
              );
              const snippets: Record<'catalog' | 'env' | 'pkce' | 'checkout', string> = {
                catalog: `fetch('${originUrl}/api/storefront/v1/products', {\n  headers: { 'x-lidini-key': '${samplePk}' }\n});`,
                env: `VITE_LIDINI_API_URL=${originUrl}\nVITE_LIDINI_PUBLISHABLE_KEY=${samplePk}\n\nNEXT_PUBLIC_LIDINI_API_URL=${originUrl}\nNEXT_PUBLIC_LIDINI_PUBLISHABLE_KEY=${samplePk}`,
                pkce: `// Redirigir al usuario para iniciar sesión con WhatsApp\n${originUrl}/oauth/authorize?client_id=${samplePk}&redirect_uri=https://mitienda.com/auth/callback&response_type=code&code_challenge=<S256>&code_challenge_method=S256`,
                checkout: `fetch('${originUrl}/api/storefront/v1/checkout/preview', {\n  method: 'POST',\n  headers: {\n    'Content-Type': 'application/json',\n    'x-lidini-key': '${samplePk}'\n  },\n  body: JSON.stringify({\n    items: [{ productId: 'ID_PRODUCTO', quantity: 1 }],\n    deliveryMethod: 'Envío a domicilio',\n    couponCode: 'PROMO10'\n  })\n});`,
              };
              const activeSnippet = snippets[storefrontSnippetTab];
              return (
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 text-[0.6875rem] font-semibold">
                      {(
                        [
                          { id: 'catalog', label: 'Catálogo' },
                          { id: 'env', label: '.env' },
                          { id: 'pkce', label: 'PKCE' },
                          { id: 'checkout', label: 'Cotizar' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setStorefrontSnippetTab(tab.id)}
                          className={`px-2.5 py-1 rounded-md transition-colors ${
                            storefrontSnippetTab === tab.id
                              ? 'bg-white text-[#164e43] shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        navigator.clipboard?.writeText(activeSnippet);
                        notifyAction('Fragmento copiado', 'success');
                      }}
                      className="h-7 rounded-lg text-[0.6875rem] text-slate-600 hover:text-[#164e43]"
                    >
                      <IoCopyOutline className="w-3.5 h-3.5" />
                      <span>Copiar snippet</span>
                    </Button>
                  </div>

                  <div className="rounded-xl bg-slate-900 text-emerald-300 p-2.5 text-[0.6875rem] font-mono whitespace-pre-wrap break-all">
                    {activeSnippet}
                  </div>

                  {storefrontTestResult.status !== 'idle' && (
                    <div
                      className={`rounded-xl px-3 py-2 text-xs flex items-center gap-2 border ${
                        storefrontTestResult.status === 'ok'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : storefrontTestResult.status === 'error'
                            ? 'bg-rose-50 border-rose-200 text-rose-900'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      {storefrontTestResult.status === 'ok' && (
                        <IoCheckmarkCircleOutline className="w-4 h-4 shrink-0 text-emerald-600" />
                      )}
                      <span>{storefrontTestResult.message}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={storefrontTestResult.status === 'loading'}
                      onClick={async () => {
                        if (!hasRealPk) {
                          setStorefrontTestResult({
                            status: 'error',
                            message: 'Genera o activa primero una llave pk_live_ para probar la conexión.',
                          });
                          return;
                        }
                        setStorefrontTestResult({ status: 'loading', message: 'Probando conexión con /api/storefront/v1/store...' });
                        try {
                          const r = await fetch('/api/storefront/v1/store', {
                            headers: { 'x-lidini-key': samplePk },
                          });
                          const data = await r.json().catch(() => ({}));
                          if (!r.ok || !data?.success) {
                            throw new Error(data?.error || `Error HTTP ${r.status}`);
                          }
                          setStorefrontTestResult({
                            status: 'ok',
                            message: `Conexión exitosa con "${data.store?.businessName || settings.businessName}" (${data.store?.currency || settings.currency}).`,
                          });
                        } catch (err: any) {
                          setStorefrontTestResult({
                            status: 'error',
                            message: err?.message || 'No se pudo validar la llave pk_live_ (revisa orígenes CORS).',
                          });
                        }
                      }}
                      className="rounded-xl text-xs"
                    >
                      <IoFlashOutline className="w-3.5 h-3.5" />
                      <span>
                        {storefrontTestResult.status === 'loading' ? 'Probando...' : 'Probar conexión'}
                      </span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        try {
                          const qs = new URLSearchParams({
                            store: settings.username || '',
                            ...(hasRealPk ? { pk: samplePk } : {}),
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
                      className="rounded-xl text-xs"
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
                            ...(hasRealPk ? { pk: samplePk } : {}),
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
                      className="rounded-xl text-xs"
                    >
                      <IoDownloadOutline className="w-3.5 h-3.5" />
                      <span>Descargar SKILL.md</span>
                    </Button>
                  </div>
                </div>
              );
            })()}
          </div>

          <DialogFooter className="flex flex-wrap items-center justify-between sm:justify-between gap-2 pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setActiveConfigModal(null);
                onNavigateToTab('configuracion', 'cuenta-api-keys');
              }}
              className="text-xs text-slate-600 hover:text-[#164e43] px-1"
            >
              <span>Administrar todas en Claves API</span>
              <IoOpenOutline className="w-3.5 h-3.5" />
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setActiveConfigModal(null)}
              className="rounded-xl text-xs"
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Configurar MCP (IA) — URL OAuth 2.1 + solo llaves sk_live_ */}
      <Dialog
        open={activeConfigModal === 'mcp_ia'}
        onOpenChange={(open) => {
          if (!open) {
            closeIntegrationDialogs();
            setShowCreateKeyInput(false);
          }
        }}
      >
        <DialogContent className="w-[calc(100%-1.5rem)] max-w-xl rounded-2xl p-4 sm:p-5 gap-3 max-h-[90vh] overflow-y-auto">
          <DialogHeader className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#164e43] flex items-center justify-center shrink-0">
                <IoSparklesOutline className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-slate-900">
                  Conectar MCP (IA)
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  Conector remoto para Claude.ai (OAuth 2.1) y llaves sk_live_ para CLI o IDE
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-3">
            {/* Bloque 1: URL MCP / Claude.ai OAuth 2.1 */}
            {(() => {
              const originUrl = normalizePublicIntegrationOrigin(
                typeof window !== 'undefined' ? window.location.origin : 'https://app.lidini.com'
              );
              const mcpUrl = `${originUrl}/api/mcp`;
              return (
                <div className="rounded-xl bg-[#ecfdf5] border border-[#bbf7d0] p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#164e43]">
                      URL del servidor MCP (OAuth 2.1 · Claude.ai)
                    </span>
                    <Badge variant="success" size="xs" className="rounded-full bg-white text-[#164e43]">
                      Recomendado
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-white border border-[#bbf7d0] px-2.5 py-1.5">
                    <code className="text-xs font-mono text-slate-800 truncate flex-1 min-w-0">
                      {mcpUrl}
                    </code>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => {
                        navigator.clipboard?.writeText(mcpUrl);
                        notifyAction('URL MCP copiada', 'success');
                      }}
                      title="Copiar URL MCP"
                    >
                      <IoCopyOutline className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                  <p className="text-[0.6875rem] text-[#164e43]/85">
                    En Claude.ai agrega esta URL como conector personalizado; autorizará tu tienda con OAuth 2.1 sin usar llaves manuales.
                  </p>
                </div>
              );
            })()}

            {/* Bloque 2: Llaves secretas sk_live_ para Cursor / Claude Code */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-xs font-bold text-slate-700">
                Llaves secretas (sk_live_) para Cursor / CLI
              </span>
              {!showCreateKeyInput ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setShowCreateKeyInput(true)}
                  className="h-8 rounded-full px-3 bg-slate-900 hover:bg-[#164e43] text-white text-xs font-semibold"
                >
                  <IoAddOutline className="w-3.5 h-3.5" />
                  <span>Nueva llave sk_live_</span>
                </Button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <Input
                    type="text"
                    autoFocus
                    value={creatingKeyName}
                    onChange={(e) => setCreatingKeyName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleQuickCreateKey('secret');
                      } else if (e.key === 'Escape') {
                        setShowCreateKeyInput(false);
                      }
                    }}
                    placeholder="Nombre (ej. Cursor local)"
                    className="h-8 w-44 rounded-lg text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleQuickCreateKey('secret')}
                    className="h-8 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs"
                  >
                    Crear
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowCreateKeyInput(false)}
                    className="h-8 rounded-lg text-xs text-slate-500"
                  >
                    Cancelar
                  </Button>
                </div>
              )}
            </div>

            {secretKeys.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3.5 text-center space-y-2">
                <p className="text-xs text-slate-600">
                  Si usas Cursor, Claude Code o scripts sin OAuth, crea una llave secreta <code>sk_live_</code>.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleQuickCreateKey('secret')}
                  className="rounded-full text-xs"
                >
                  <IoKeyOutline className="w-3.5 h-3.5" />
                  <span>Generar sk_live_</span>
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                {secretKeys.map((k) => {
                  const revealed = Boolean(revealedKeyIds[k.id]);
                  const recoverable = sessionPlaintextKeys[k.id] || '';
                  return (
                    <div
                      key={k.id}
                      className="rounded-xl border border-slate-200 bg-white p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <IoShieldCheckmarkOutline className="w-3.5 h-3.5 text-slate-700 shrink-0" />
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {k.name}
                          </span>
                          <Badge variant="secondary" size="xs" className="rounded-full">
                            sk_live_
                          </Badge>
                        </div>
                        <p className="text-[0.71875rem] font-mono text-slate-600 break-all mt-0.5">
                          {revealed && recoverable
                            ? recoverable
                            : revealed
                              ? k.secretPreview
                              : `${k.prefix}••••••••••••••••`}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-xs"
                          onClick={() =>
                            setRevealedKeyIds((prev) => ({ ...prev, [k.id]: !prev[k.id] }))
                          }
                          title={revealed ? 'Ocultar' : 'Mostrar'}
                        >
                          {revealed ? (
                            <IoEyeOffOutline className="w-3.5 h-3.5" />
                          ) : (
                            <IoEyeOutline className="w-3.5 h-3.5" />
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-xs"
                          onClick={() => {
                            const toCopy = recoverable || k.secretPreview;
                            navigator.clipboard?.writeText(toCopy);
                            notifyAction(
                              recoverable
                                ? 'Llave secreta sk_live_ copiada'
                                : 'Vista previa copiada (las llaves secretas completas solo se muestran al crearlas)',
                              recoverable ? 'success' : 'info'
                            );
                          }}
                          title="Copiar"
                        >
                          <IoCopyOutline className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-xs"
                          onClick={() => {
                            updateBusinessApiKeys(allApiKeys.filter((x) => x.id !== k.id));
                            notifyAction('Llave revocada', 'info');
                          }}
                          className="text-slate-500 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200"
                          title="Revocar"
                        >
                          <IoTrashOutline className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Bloque 3: Snippets listos para Cursor / Claude Code */}
            {(() => {
              const originUrl = normalizePublicIntegrationOrigin(
                typeof window !== 'undefined' ? window.location.origin : 'https://app.lidini.com'
              );
              const mcpUrl = `${originUrl}/api/mcp`;
              const activeSk = secretKeys.find((k) => k.active && sessionPlaintextKeys[k.id]);
              const skPlaceholder = activeSk
                ? sessionPlaintextKeys[activeSk.id]
                : '<TU_LLAVE_SK_LIVE>';
              const snippets: Record<'mcp_json' | 'claude_cli', string> = {
                mcp_json: JSON.stringify(
                  {
                    mcpServers: {
                      lidini: {
                        type: 'http',
                        url: mcpUrl,
                        headers: {
                          Authorization: `Bearer ${skPlaceholder}`,
                        },
                      },
                    },
                  },
                  null,
                  2
                ),
                claude_cli: `claude mcp add --transport http lidini "${mcpUrl}" --header "Authorization: Bearer ${skPlaceholder}"`,
              };
              const activeCode = snippets[mcpSnippetTab];
              return (
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 text-[0.6875rem] font-semibold">
                      <button
                        type="button"
                        onClick={() => setMcpSnippetTab('mcp_json')}
                        className={`px-2.5 py-1 rounded-md transition-colors ${
                          mcpSnippetTab === 'mcp_json'
                            ? 'bg-white text-[#164e43] shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Cursor / .mcp.json
                      </button>
                      <button
                        type="button"
                        onClick={() => setMcpSnippetTab('claude_cli')}
                        className={`px-2.5 py-1 rounded-md transition-colors ${
                          mcpSnippetTab === 'claude_cli'
                            ? 'bg-white text-[#164e43] shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Claude Code CLI
                      </button>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        navigator.clipboard?.writeText(activeCode);
                        notifyAction('Configuración MCP copiada', 'success');
                      }}
                      className="h-7 rounded-lg text-[0.6875rem] text-slate-600 hover:text-[#164e43]"
                    >
                      <IoCopyOutline className="w-3.5 h-3.5" />
                      <span>Copiar configuración</span>
                    </Button>
                  </div>
                  <div className="rounded-xl bg-slate-900 text-emerald-300 p-2.5 text-[0.6875rem] font-mono whitespace-pre-wrap break-all">
                    {activeCode}
                  </div>
                </div>
              );
            })()}
          </div>

          <DialogFooter className="flex flex-wrap items-center justify-between sm:justify-between gap-2 pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setActiveConfigModal(null);
                onNavigateToTab('configuracion', 'cuenta-api-keys');
              }}
              className="text-xs text-slate-600 hover:text-[#164e43] px-1"
            >
              <span>Administrar todas en Claves API</span>
              <IoOpenOutline className="w-3.5 h-3.5" />
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setActiveConfigModal(null)}
              className="rounded-xl text-xs"
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
