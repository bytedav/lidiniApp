import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ConfiguracionSubTab,
  GroupingMode,
  LayoutBlock,
  MiWebConfig,
  MiWebLiveDbContext,
  MiWebProductSort,
  MiWebStorefrontFields,
  MiWebTemplate,
  Product,
  StoreCategoryItem,
  StoreSettings,
} from '../types';
import {
  applyTemplateToConfig,
  countMiWebPendingChanges,
  createDefaultBlocks,
  createDefaultMiWebConfig,
  DEFAULT_STOREFRONT_FIELDS,
} from './miweb/miWebUtils';
import { colorPalette } from '../mockData';
import { TemplateDeckModal } from './miweb/TemplateDeckModal';
import {
  fetchMiWebLiveContextApi,
  generateMiWebAiFillApi,
  publishMiWebApi,
} from '../services/miWebService';
import { uploadImageToR2 } from '../services/r2Service';
import { notifyAction } from '../components/ActionToast';
import {
  IoCheckmarkOutline,
  IoChevronBackOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoColorPaletteOutline,
  IoCopyOutline,
  IoImageOutline,
  IoLockClosedOutline,
  IoLogoWhatsapp,
  IoOpenOutline,
  IoPhonePortraitOutline,
  IoRefreshOutline,
  IoSettingsOutline,
  IoSparklesOutline,
} from '../components/Icons';

import {
  isPlainLeftClick,
  MiWebDrill,
  MiWebRail,
  pathFromState,
} from '../routing/dashboardRoutes';

type RailTab = MiWebRail;

type InspectorDrill = MiWebDrill | null;

interface ChangeLogEntry {
  id: string;
  timeLabel: string;
  fieldKey: string;
  label: string;
  oldValueLabel: string;
  newValueLabel: string;
  revert: () => void;
}

interface MiWebViewProps {
  settings: StoreSettings;
  products: Product[];
  categories: string[];
  onUpdateSettings: (newSettings: StoreSettings) => void | Promise<boolean | void>;
  onBackToHome: () => void;
  onNavigateToSettings: (subTab: ConfiguracionSubTab) => void;
  onOpenHelp?: () => void;
  activeRail?: MiWebRail;
  drill?: MiWebDrill | null;
  onRouteChange?: (rail: MiWebRail, drill: MiWebDrill | null) => void;
}

const DesktopLaptopIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="3" y="4" width="18" height="12" rx="2" />
    <path d="M2 20h20" />
  </svg>
);

const EmeraldSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label?: string;
}> = ({ checked, onChange, disabled, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={(e) => {
      e.stopPropagation();
      if (!disabled) onChange(!checked);
    }}
    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
      checked ? 'bg-[#164e43]' : 'bg-slate-200'
    }`}
  >
    <span
      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
        checked ? 'translate-x-5.5' : 'translate-x-0.5'
      }`}
    />
  </button>
);

const PRODUCT_SORT_OPTIONS: Array<{ id: MiWebProductSort; label: string }> = [
  { id: 'relevancia', label: 'Relevancia' },
  { id: 'mas_recientes', label: 'Más recientes' },
  { id: 'mas_vendidos', label: 'Más vendidos' },
  { id: 'manual', label: 'Ordenar a mano' },
  { id: 'menor_precio', label: 'Menor precio' },
  { id: 'mayor_precio', label: 'Mayor precio' },
  { id: 'nombre', label: 'Por nombre (A-Z)' },
];

function formatTimeNow(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `hoy ${hh}:${mm}`;
}

export const MiWebView: React.FC<MiWebViewProps> = ({
  settings,
  products,
  categories,
  onUpdateSettings,
  onBackToHome,
  onNavigateToSettings,
  activeRail: controlledRail,
  drill: controlledDrill,
  onRouteChange,
}) => {
  const [draft, setDraft] = useState<MiWebConfig>(() => createDefaultMiWebConfig(settings));
  const [draftSlug, setDraftSlug] = useState<string>(settings.username || '');
  const [draftBusinessName, setDraftBusinessName] = useState<string>(settings.businessName || '');
  const [draftWhatsapp, setDraftWhatsapp] = useState<string>(settings.whatsappNumber || '');
  const [draftCountry, setDraftCountry] = useState<string>(settings.country || 'Perú');
  const [draftInstagram, setDraftInstagram] = useState<string>(settings.instagramUser || '');
  const [draftTiktok, setDraftTiktok] = useState<string>(settings.tiktokUser || '');
  const [draftIsDisabled, setDraftIsDisabled] = useState<boolean>(Boolean(settings.isDisabled));
  const [draftDisabledReason, setDraftDisabledReason] = useState<string>(
    settings.disabledReason || ''
  );

  const resolvedCategoriesFull = useMemo<StoreCategoryItem[]>(() => {
    if (settings.categoriesFull && settings.categoriesFull.length > 0) {
      return settings.categoriesFull;
    }
    return categories.map((name, idx) => ({
      id: `cat-${idx}-${name}`,
      name,
      sortOrder: idx,
      isVisible: true,
      imageUrl: null,
    }));
  }, [settings.categoriesFull, categories]);

  // Sync if active store changes
  const storeIdRef = useRef<string | undefined>(settings.id);
  useEffect(() => {
    if (storeIdRef.current !== settings.id) {
      storeIdRef.current = settings.id;
      setDraft(createDefaultMiWebConfig(settings));
      setDraftSlug(settings.username || '');
      setDraftBusinessName(settings.businessName || '');
      setDraftWhatsapp(settings.whatsappNumber || '');
      setDraftCountry(settings.country || 'Perú');
      setDraftInstagram(settings.instagramUser || '');
      setDraftTiktok(settings.tiktokUser || '');
      setDraftIsDisabled(Boolean(settings.isDisabled));
      setDraftDisabledReason(settings.disabledReason || '');
      setChangeHistory([]);
    }
  }, [settings.id]);

  // Navigation & Editor states
  const [viewport, setViewport] = useState<'mobile' | 'desktop'>('desktop');
  const [internalRail, setInternalRail] = useState<RailTab>(controlledRail ?? 'diseno');
  const [mobileSheetOpen, setMobileSheetOpen] = useState<boolean>(false);
  const [internalDrill, setInternalDrill] = useState<InspectorDrill>(controlledDrill ?? null);

  const activeRail: RailTab = controlledRail ?? internalRail;
  const drill: InspectorDrill =
    controlledDrill !== undefined ? controlledDrill : internalDrill;

  const railForDrill = (d: InspectorDrill, fallback: RailTab): RailTab => {
    if (!d) return fallback;
    if (d.startsWith('diseno-')) return 'diseno';
    if (d.startsWith('aj-')) return 'ajustes';
    return fallback;
  };

  const setDrill = (nextDrill: InspectorDrill) => {
    const nextRail = railForDrill(nextDrill, activeRail);
    setInternalRail(nextRail);
    setInternalDrill(nextDrill);
    onRouteChange?.(nextRail, nextDrill);
  };

  useEffect(() => {
    if (controlledRail) setInternalRail(controlledRail);
  }, [controlledRail]);

  useEffect(() => {
    if (controlledDrill !== undefined) setInternalDrill(controlledDrill);
  }, [controlledDrill]);

  // Sub-panel local editing states
  const [slugInput, setSlugInput] = useState<string>(settings.username || '');
  const [newChannelType, setNewChannelType] = useState<'instagram' | 'tiktok' | 'whatsapp'>('instagram');
  const [newChannelHandle, setNewChannelHandle] = useState<string>('');

  // Change history for "Lo que cambió"
  const [changeHistory, setChangeHistory] = useState<ChangeLogEntry[]>([]);

  // Modals & advanced editor access
  const [templateDeckOpen, setTemplateDeckOpen] = useState<boolean>(false);
  const [liveDbContext, setLiveDbContext] = useState<MiWebLiveDbContext | null>(null);
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [isAiFilling, setIsAiFilling] = useState<boolean>(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [previewRefreshKey, setPreviewRefreshKey] = useState<number>(0);
  const [isPreviewLoading, setIsPreviewLoading] = useState<boolean>(true);

  // Keep external updates in sync (e.g. changes from TuNegocioView or LiveSync) when no local edits are pending
  useEffect(() => {
    if (storeIdRef.current !== settings.id || isPublishing) return;
    if (changeHistory.length === 0) {
      setDraftSlug(settings.username || '');
      setDraftBusinessName(settings.businessName || '');
      setDraftWhatsapp(settings.whatsappNumber || '');
      setDraftCountry(settings.country || 'Perú');
      setDraftInstagram(settings.instagramUser || '');
      setDraftTiktok(settings.tiktokUser || '');
      setDraftIsDisabled(Boolean(settings.isDisabled));
      setDraftDisabledReason(settings.disabledReason || '');
    }
  }, [
    settings.username,
    settings.businessName,
    settings.whatsappNumber,
    settings.country,
    settings.instagramUser,
    settings.tiktokUser,
    settings.isDisabled,
    settings.disabledReason,
    changeHistory.length,
    isPublishing,
  ]);

  const coverFileInputRef = useRef<HTMLInputElement | null>(null);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);

  const recordChange = useCallback(
    (
      fieldKey: string,
      label: string,
      oldValueLabel: string,
      newValueLabel: string,
      revert: () => void
    ) => {
      if (oldValueLabel === newValueLabel) return;
      const entry: ChangeLogEntry = {
        id: `chg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timeLabel: formatTimeNow(),
        fieldKey,
        label,
        oldValueLabel,
        newValueLabel,
        revert,
      };
      setChangeHistory((prev) => [entry, ...prev].slice(0, 40));
    },
    []
  );

  const refreshLiveDbContext = useCallback(async () => {
    const slug = settings.username;
    if (!slug) return;
    try {
      const res = await fetchMiWebLiveContextApi(slug);
      if (res.success && res.context) {
        setLiveDbContext(res.context);
      }
    } catch {
      // ignore transient telemetry error
    }
  }, [settings.username]);

  useEffect(() => {
    refreshLiveDbContext();
  }, [refreshLiveDbContext]);

  const activeBlocks = useMemo(
    () => (draft.blocks && draft.blocks.length > 0 ? draft.blocks : createDefaultBlocks(settings)),
    [draft.blocks, settings]
  );

  const currentStorefrontFields: MiWebStorefrontFields = useMemo(
    () => ({
      ...DEFAULT_STOREFRONT_FIELDS,
      ...(draft.storefrontFields || {}),
    }),
    [draft.storefrontFields]
  );

  const handleApplyTemplate = (tpl: MiWebTemplate) => {
    const prevSnapshot = draft;
    setDraft((prev) => applyTemplateToConfig(prev, tpl));
    recordChange('template', 'Tema', prevSnapshot.activeTemplateId || 'Actual', tpl.name, () => {
      setDraft(prevSnapshot);
    });
    notifyAction(`Plantilla "${tpl.name}" aplicada`);
  };

  const handleSaveCustomTemplate = (customName?: string, customDesc?: string) => {
    const cleanName = (customName ?? '').trim();
    if (!cleanName) {
      notifyAction('Escribe un nombre para tu plantilla', 'error');
      return;
    }
    const resolvedDesc = (customDesc ?? '').trim();
    const enabledCount = activeBlocks.filter((b) => b.enabled).length;
    const newTpl: MiWebTemplate = {
      id: `tpl-custom-${Date.now()}`,
      name: cleanName,
      category: 'Personalizada',
      description:
        resolvedDesc ||
        `${enabledCount} bloques · ${
          draft.display.layoutBlock === 'vertical' ? 'Vertical' : 'Horizontal'
        }`,
      accentColor: draft.design.primaryColor,
      surfaceTone: draft.design.colorMode === 'oscuro' ? 'dark' : 'light',
      isBuiltIn: false,
      createdAt: new Date().toISOString(),
      configSnapshot: {
        blocks: JSON.parse(JSON.stringify(activeBlocks)),
        design: { ...draft.design },
        display: { ...draft.display },
        storefrontFields: { ...currentStorefrontFields },
      },
    };
    setDraft((prev) => ({
      ...prev,
      activeTemplateId: newTpl.id,
      savedTemplates: [newTpl, ...(prev.savedTemplates || [])],
    }));
    notifyAction(`Plantilla "${cleanName}" guardada`);
  };

  const handleDeleteCustomTemplate = (templateId: string) => {
    setDraft((prev) => ({
      ...prev,
      savedTemplates: (prev.savedTemplates || []).filter((t) => t.id !== templateId),
    }));
    notifyAction('Plantilla eliminada');
  };

  const pendingChangesCount = useMemo(() => {
    const baseDiff = countMiWebPendingChanges(
      draft,
      settings.webBuilderPublished,
      {
        username: draftSlug,
        businessName: draftBusinessName,
        whatsappNumber: draftWhatsapp,
      },
      {
        username: settings.username,
        businessName: settings.businessName,
        whatsappNumber: settings.whatsappNumber,
      }
    );
    const extraDirty =
      draftInstagram !== (settings.instagramUser || '') ||
      draftTiktok !== (settings.tiktokUser || '') ||
      draftCountry !== (settings.country || 'Perú') ||
      draftIsDisabled !== Boolean(settings.isDisabled);
    return baseDiff + (extraDirty ? 1 : 0);
  }, [
    draft,
    settings,
    draftSlug,
    draftBusinessName,
    draftWhatsapp,
    draftInstagram,
    draftTiktok,
    draftCountry,
    draftIsDisabled,
  ]);

  const activeSlug = (draftSlug || settings.username || 'tienda').trim().toLowerCase();
  const displayDomainUrl = `lidini.com/${activeSlug}`;
  const fullPublicUrl = `https://lidini.com/${encodeURIComponent(activeSlug)}`;
  const publishedSlug = (settings.username || activeSlug).trim().toLowerCase();
  const publishedDomainUrl = `lidini.com/${publishedSlug}`;
  const livePreviewUrl = `https://lidini.com/${encodeURIComponent(publishedSlug)}`;

  useEffect(() => {
    setIsPreviewLoading(true);
  }, [livePreviewUrl, previewRefreshKey, viewport]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(fullPublicUrl);
      notifyAction('Enlace de tu tienda copiado');
    } catch {
      notifyAction('Copia este enlace: ' + fullPublicUrl);
    }
  };

  const handleShareWhatsapp = () => {
    const storeTitle = draftBusinessName || settings.businessName || 'mi tienda';
    const text = `Te comparto la tienda online de ${storeTitle}: ${fullPublicUrl}`;
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleUploadAsset = async (
    file: File,
    uploadId: string,
    oldUrl: string | undefined,
    applyUrl: (url: string) => void
  ) => {
    setUploadingKey(uploadId);
    try {
      const res = await uploadImageToR2(file, 'design', oldUrl);
      if (res.success && res.url) {
        applyUrl(res.url);
        notifyAction('Imagen actualizada. Pulsa Publicar para aplicarla en tu web.');
      } else {
        notifyAction(res.error || 'No se pudo subir la imagen.', 'error');
      }
    } catch {
      notifyAction('Error al subir imagen.', 'error');
    } finally {
      setUploadingKey(null);
    }
  };

  const handleAiFill = async () => {
    const targetSlug = settings.username || draftSlug;
    if (!targetSlug) return;
    setIsAiFilling(true);
    try {
      const res = await generateMiWebAiFillApi(targetSlug);
      if (!res.success || !res.generated) {
        notifyAction(res.error || 'No se pudo rellenar con IA.', 'error');
        return;
      }
      const g = res.generated;
      setDraft((prev) => ({
        ...prev,
        sections: {
          ...prev.sections,
          announcement: {
            ...prev.sections.announcement,
            visible: true,
            text: g.announcementText,
          },
          catalog: {
            ...prev.sections.catalog,
            title: g.catalogTitle,
          },
        },
      }));
      notifyAction('Textos generados con IA. Revisa y pulsa Publicar.');
    } finally {
      setIsAiFilling(false);
    }
  };

  const handlePublish = async () => {
    const targetSlug = settings.username;
    if (!targetSlug) return;
    setIsPublishing(true);
    try {
      const res = await publishMiWebApi({
        storeSlug: targetSlug,
        config: draft,
        storePatch: {
          username: draftSlug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, ''),
          businessName: draftBusinessName.trim() || settings.businessName,
          whatsappNumber: draftWhatsapp.trim(),
          country: draftCountry,
          instagramUser: draftInstagram.trim(),
          tiktokUser: draftTiktok.trim(),
          primaryColor: draft.design.primaryColor,
          isDarkMode: draft.design.colorMode === 'oscuro',
          hideDecimals: draft.design.hideDecimals,
          highlightMessage: draft.sections.announcement.visible
            ? draft.sections.announcement.text.trim()
            : '',
          groupingMode:
            draft.display.groupingMode ||
            (draft.display.groupBySubcategory ? 'colapsada' : 'fluida'),
          layoutBlock:
            draft.display.layoutBlock ||
            (draft.display.cardSize === 'grande' ? 'vertical' : 'horizontal'),
          logoUrl: draft.design.logoUrl,
          bannerUrl: draft.design.bannerUrl,
          mobileBannerUrl: draft.design.mobileBannerUrl || '',
          minOrderDelivery: draft.checkout.minShippingOrderEnabled
            ? draft.checkout.minShippingAmount ?? 0
            : null,
          isDisabled: draftIsDisabled,
          disabledReason: draftDisabledReason.trim() || null,
        },
      });

      if (!res.success) {
        notifyAction(res.error || 'No se pudo publicar tu web.', 'error');
        return;
      }

      const publishedConfig = res.webBuilderPublished || draft;
      const resolvedPublishedGrouping: GroupingMode =
        draft.display.groupingMode ||
        (draft.display.groupBySubcategory ? 'colapsada' : 'fluida');
      const resolvedPublishedBlock: LayoutBlock =
        draft.display.layoutBlock ||
        (draft.display.cardSize === 'grande' ? 'vertical' : 'horizontal');

      const nextSettings: StoreSettings = {
        ...settings,
        username: res.newUsername || settings.username,
        businessName: draftBusinessName.trim() || settings.businessName,
        whatsappNumber: draftWhatsapp.trim(),
        country: draftCountry,
        instagramUser: draftInstagram.trim(),
        tiktokUser: draftTiktok.trim(),
        primaryColor: draft.design.primaryColor,
        isDarkMode: draft.design.colorMode === 'oscuro',
        hideDecimals: draft.design.hideDecimals,
        highlightMessage: draft.sections.announcement.visible
          ? draft.sections.announcement.text.trim()
          : '',
        groupingMode: resolvedPublishedGrouping,
        layoutBlock: resolvedPublishedBlock,
        logoUrl: draft.design.logoUrl,
        bannerUrl: draft.design.bannerUrl,
        mobileBannerUrl: draft.design.mobileBannerUrl || '',
        minOrder: {
          ...settings.minOrder,
          delivery: draft.checkout.minShippingOrderEnabled
            ? draft.checkout.minShippingAmount ?? 0
            : undefined,
        },
        isDisabled: draftIsDisabled,
        disabledReason: draftDisabledReason.trim() || undefined,
        lastPublishedAt: res.lastPublishedAt || new Date().toISOString(),
        webBuilderDraft: res.webBuilderDraft || draft,
        webBuilderPublished: publishedConfig,
      };
      await onUpdateSettings(nextSettings);
      if (res.newUsername) {
        setDraftSlug(res.newUsername);
        setSlugInput(res.newUsername);
      }
      setChangeHistory([]);
      setPreviewRefreshKey((k) => k + 1);
      notifyAction('Tu tienda se publicó en línea correctamente.');
    } catch {
      notifyAction('Ocurrió un error al publicar tu web.', 'error');
    } finally {
      setIsPublishing(false);
    }
  };

  // Helper labels for root summary rows
  const currentGroupingMode: 'fluida' | 'colapsada' =
    draft.display.groupingMode || (draft.display.groupBySubcategory ? 'colapsada' : 'fluida');
  const currentLayoutBlock: 'vertical' | 'horizontal' =
    draft.display.layoutBlock || (draft.display.cardSize === 'grande' ? 'vertical' : 'horizontal');

  const paymentSummary = useMemo(() => {
    const parts: string[] = [];
    if (draft.checkout.enabled) parts.push('Compra en la tienda');
    if (draft.checkout.coordinatePayment) parts.push('Coordinar con la tienda');
    if (settings.paymentConfig?.onlinePaymentEnabled) parts.push('Mercado Pago');
    return parts.length > 0 ? parts.join(' · ') : 'Sin configurar';
  }, [draft.checkout.enabled, draft.checkout.coordinatePayment, settings.paymentConfig?.onlinePaymentEnabled]);

  const activeChannelsSummary = useMemo(() => {
    const parts: string[] = [];
    if (draft.channels.whatsapp) parts.push('WhatsApp');
    if (draft.channels.instagram && draftInstagram) parts.push('Instagram');
    if (draft.channels.tiktok && draftTiktok) parts.push('TikTok');
    return parts.length > 0 ? parts.join(' · ') : 'Ninguno activo';
  }, [draft.channels, draftInstagram, draftTiktok]);

  const applyBrandColorHex = (hex: string, labelName?: string) => {
    const clean = hex.trim().startsWith('#') ? hex.trim() : `#${hex.trim()}`;
    if (!/^#[0-9a-fA-F]{6}$/.test(clean)) return;
    const prevColor = draft.design.primaryColor;
    const oldLabel =
      colorPalette.find((c) => c.hex.toLowerCase() === (prevColor || '').toLowerCase())?.name ||
      prevColor ||
      '#164e43';

    setDraft((prev) => ({
      ...prev,
      design: {
        ...prev.design,
        primaryColor: clean,
      },
    }));
    recordChange(
      'color',
      'Color principal',
      oldLabel,
      labelName || clean.toUpperCase(),
      () => {
        setDraft((prev) => ({
          ...prev,
          design: {
            ...prev.design,
            primaryColor: prevColor,
          },
        }));
      }
    );
  };

  const setGroupingMode = (nextMode: 'fluida' | 'colapsada') => {
    const prevMode = currentGroupingMode;
    const prevGroupBySubcategory = draft.display.groupBySubcategory;
    if (prevMode === nextMode) return;
    setDraft((prev) => ({
      ...prev,
      display: {
        ...prev.display,
        groupingMode: nextMode,
        groupBySubcategory: nextMode === 'colapsada',
      },
    }));
    recordChange(
      'groupingMode',
      'Agrupación',
      prevMode === 'colapsada' ? 'Colapsada' : 'Fluida',
      nextMode === 'colapsada' ? 'Colapsada' : 'Fluida',
      () => {
        setDraft((prev) => ({
          ...prev,
          display: {
            ...prev.display,
            groupingMode: prevMode,
            groupBySubcategory: prevGroupBySubcategory,
          },
        }));
      }
    );
  };

  const setLayoutBlock = (nextBlock: 'vertical' | 'horizontal') => {
    const prevBlock = currentLayoutBlock;
    const prevCardSize = draft.display.cardSize;
    const prevDesktopCols = draft.storefrontFields?.desktopColumns;
    const nextCardSize = nextBlock === 'vertical' ? 'grande' : 'estandar';
    if (prevBlock === nextBlock && prevCardSize === nextCardSize) return;
    const nextDesktopCols = nextBlock === 'vertical' ? 4 : 2;
    setDraft((prev) => ({
      ...prev,
      display: {
        ...prev.display,
        layoutBlock: nextBlock,
        cardSize: nextCardSize,
      },
      storefrontFields: {
        ...DEFAULT_STOREFRONT_FIELDS,
        ...(prev.storefrontFields || {}),
        desktopColumns: nextDesktopCols,
      },
    }));
    recordChange(
      'layoutBlock',
      'Bloque',
      prevBlock === 'vertical' ? 'Vertical' : 'Horizontal',
      nextBlock === 'vertical' ? 'Vertical' : 'Horizontal',
      () => {
        setDraft((prev) => ({
          ...prev,
          display: {
            ...prev.display,
            layoutBlock: prevBlock,
            cardSize: prevCardSize,
          },
          storefrontFields: {
            ...DEFAULT_STOREFRONT_FIELDS,
            ...(prev.storefrontFields || {}),
            desktopColumns: prevDesktopCols ?? (prevBlock === 'vertical' ? 4 : 2),
          },
        }));
      }
    );
  };

  const handleRailSwitch = (tab: RailTab) => {
    setInternalRail(tab);
    setInternalDrill(null);
    onRouteChange?.(tab, null);
  };

  const renderBackHeader = (title: string, subtitle?: string) => (
    <div className="px-5 pt-5 pb-3 border-b border-slate-100">
      <button
        type="button"
        onClick={() => setDrill(null)}
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-600 hover:text-[#164e43] transition-colors cursor-pointer mb-3"
      >
        <IoChevronBackOutline className="w-4 h-4" />
        <span>Volver</span>
      </button>
      <h2 className="text-[18px] font-bold text-slate-900 tracking-tight">{title}</h2>
      {subtitle && <p className="text-[13px] text-slate-500 mt-1 leading-snug">{subtitle}</p>}
    </div>
  );

  /* =========================================================================
     INSPECTOR PANEL CONTENT (Desktop right rail & Mobile bottom sheet)
     ========================================================================= */
  const renderInspectorContent = (tab: RailTab) => {
    // -----------------------------------------------------------------------
    // 1. DISEÑO DRILL-INS
    // -----------------------------------------------------------------------
    if (drill === 'diseno-color') {
      return (
        <div>
          {renderBackHeader('Color principal')}
          <div className="p-5">
            <label className="block font-bold text-[13px] text-slate-900 mb-3">
              Color principal <span className="text-emerald-600 font-bold">*</span>
            </label>
            <div className="flex items-center gap-2.5 flex-wrap">
              {colorPalette.map((col) => {
                const isSelected =
                  (draft.design.primaryColor || '').toLowerCase() === col.hex.toLowerCase();
                return (
                  <button
                    key={col.hex}
                    type="button"
                    onClick={() => applyBrandColorHex(col.hex, col.name)}
                    style={{ backgroundColor: col.hex }}
                    className={`w-9 h-9 rounded-full transition-all cursor-pointer relative ${
                      isSelected
                        ? 'ring-4 ring-[#06b6d4]/40 scale-105 border-2 border-white shadow-sm'
                        : 'hover:scale-105 border border-black/10'
                    }`}
                    title={col.name}
                  />
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    if (drill === 'diseno-estilo') {
      return (
        <div>
          {renderBackHeader('Estilo')}
          <div className="p-5 space-y-5">
            {/* Agrupación */}
            <div>
              <p className="text-[13.5px] font-bold text-slate-900 mb-2.5">
                Agrupación <span className="text-[#164e43]">*</span>
              </p>
              <div className="grid grid-cols-2 gap-3">
                {/* Fluida */}
                <button
                  type="button"
                  onClick={() => setGroupingMode('fluida')}
                  className={`rounded-2xl p-3 flex flex-col items-center text-center transition-all cursor-pointer ${
                    currentGroupingMode === 'fluida'
                      ? 'border-2 border-[#164e43] bg-[#ecfdf5]/30 shadow-2xs'
                      : 'border border-slate-200/80 bg-slate-50/80 hover:border-slate-300'
                  }`}
                >
                  <div className="w-full space-y-1.5">
                    <div className="h-2 w-full rounded-full bg-slate-400/75" />
                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="h-9 rounded-md bg-slate-400/70" />
                      <div className="h-9 rounded-md bg-slate-400/70" />
                    </div>
                  </div>
                  <span
                    className={`mt-2.5 text-[13px] font-semibold ${
                      currentGroupingMode === 'fluida' ? 'text-[#164e43]' : 'text-slate-900'
                    }`}
                  >
                    Fluida
                  </span>
                  <span
                    className={`mt-2 w-5 h-5 rounded-full flex items-center justify-center bg-white transition-colors ${
                      currentGroupingMode === 'fluida'
                        ? 'border-2 border-[#164e43]'
                        : 'border-2 border-slate-300'
                    }`}
                  >
                    {currentGroupingMode === 'fluida' && (
                      <span className="w-2.5 h-2.5 rounded-full bg-[#164e43]" />
                    )}
                  </span>
                </button>

                {/* Colapsada */}
                <button
                  type="button"
                  onClick={() => setGroupingMode('colapsada')}
                  className={`rounded-2xl p-3 flex flex-col items-center text-center transition-all cursor-pointer ${
                    currentGroupingMode === 'colapsada'
                      ? 'border-2 border-[#164e43] bg-[#ecfdf5]/30 shadow-2xs'
                      : 'border border-slate-200/80 bg-slate-50/80 hover:border-slate-300'
                  }`}
                >
                  <div className="w-full space-y-1.5">
                    {[0, 1, 2].map((row) => (
                      <div
                        key={row}
                        className="h-3.5 w-full rounded bg-slate-400/75 px-1.5 flex items-center justify-between"
                      >
                        <span className="h-1 w-1/2 rounded-full bg-white/90" />
                        <span className="w-0 h-0 border-l-[3px] border-l-transparent border-r-[3px] border-r-transparent border-t-[4px] border-t-slate-800/75" />
                      </div>
                    ))}
                  </div>
                  <span
                    className={`mt-2.5 text-[13px] font-semibold ${
                      currentGroupingMode === 'colapsada' ? 'text-[#164e43]' : 'text-slate-900'
                    }`}
                  >
                    Colapsada
                  </span>
                  <span
                    className={`mt-2 w-5 h-5 rounded-full flex items-center justify-center bg-white transition-colors ${
                      currentGroupingMode === 'colapsada'
                        ? 'border-2 border-[#164e43]'
                        : 'border-2 border-slate-300'
                    }`}
                  >
                    {currentGroupingMode === 'colapsada' && (
                      <span className="w-2.5 h-2.5 rounded-full bg-[#164e43]" />
                    )}
                  </span>
                </button>
              </div>
              <p className="text-[12px] text-slate-500 leading-relaxed mt-2.5">
                La agrupación fluída muestra todas las categorías con sus productos, una debajo de otra. La colapsada sólo enseña la lista de categorías y es ideal si tienes más de 50 productos.
              </p>
            </div>

            {/* Bloque */}
            <div className="pt-4 border-t border-slate-100">
              <p className="text-[13.5px] font-bold text-slate-900 mb-2.5">
                Bloque <span className="text-[#164e43]">*</span>
              </p>
              <div className="grid grid-cols-2 gap-3">
                {/* Vertical */}
                <button
                  type="button"
                  onClick={() => setLayoutBlock('vertical')}
                  className={`rounded-2xl p-3 flex flex-col items-center text-center transition-all cursor-pointer ${
                    currentLayoutBlock === 'vertical'
                      ? 'border-2 border-[#164e43] bg-[#ecfdf5]/30 shadow-2xs'
                      : 'border border-slate-200/80 bg-slate-50/80 hover:border-slate-300'
                  }`}
                >
                  <div className="w-full grid grid-cols-3 gap-1.5">
                    {[0, 1, 2].map((col) => (
                      <div
                        key={col}
                        className="rounded bg-slate-400/65 p-1 flex flex-col justify-between h-11"
                      >
                        <div className="w-full flex-1 rounded-xs bg-slate-300/60" />
                        <div className="h-2.5 w-full rounded-xs bg-slate-500/35 mt-1" />
                      </div>
                    ))}
                  </div>
                  <span
                    className={`mt-2.5 text-[13px] font-semibold ${
                      currentLayoutBlock === 'vertical' ? 'text-[#164e43]' : 'text-slate-900'
                    }`}
                  >
                    Vertical
                  </span>
                  <span
                    className={`mt-2 w-5 h-5 rounded-full flex items-center justify-center bg-white transition-colors ${
                      currentLayoutBlock === 'vertical'
                        ? 'border-2 border-[#164e43]'
                        : 'border-2 border-slate-300'
                    }`}
                  >
                    {currentLayoutBlock === 'vertical' && (
                      <span className="w-2.5 h-2.5 rounded-full bg-[#164e43]" />
                    )}
                  </span>
                </button>

                {/* Horizontal */}
                <button
                  type="button"
                  onClick={() => setLayoutBlock('horizontal')}
                  className={`rounded-2xl p-3 flex flex-col items-center text-center transition-all cursor-pointer ${
                    currentLayoutBlock === 'horizontal'
                      ? 'border-2 border-[#164e43] bg-[#ecfdf5]/30 shadow-2xs'
                      : 'border border-slate-200/80 bg-slate-50/80 hover:border-slate-300'
                  }`}
                >
                  <div className="w-full space-y-1.5 py-0.5">
                    {[0, 1].map((row) => (
                      <div
                        key={row}
                        className="h-5 w-full rounded bg-slate-400/70 p-1 flex items-center gap-1.5"
                      >
                        <span className="w-3 h-3 rounded-xs bg-slate-500/45 shrink-0" />
                        <span className="h-1.5 w-3/5 rounded-full bg-slate-500/20" />
                      </div>
                    ))}
                  </div>
                  <span
                    className={`mt-2.5 text-[13px] font-semibold ${
                      currentLayoutBlock === 'horizontal' ? 'text-[#164e43]' : 'text-slate-900'
                    }`}
                  >
                    Horizontal
                  </span>
                  <span
                    className={`mt-2 w-5 h-5 rounded-full flex items-center justify-center bg-white transition-colors ${
                      currentLayoutBlock === 'horizontal'
                        ? 'border-2 border-[#164e43]'
                        : 'border-2 border-slate-300'
                    }`}
                  >
                    {currentLayoutBlock === 'horizontal' && (
                      <span className="w-2.5 h-2.5 rounded-full bg-[#164e43]" />
                    )}
                  </span>
                </button>
              </div>
              <p className="text-[12px] text-slate-500 leading-relaxed mt-2.5">
                El diseño vertical está pensado para rubros donde la imagen es central; el horizontal para rubros con muchos productos o donde la descripción es importante.
              </p>
            </div>
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // 3. AJUSTES DRILL-INS
    // -----------------------------------------------------------------------
    if (drill === 'aj-enlace') {
      return (
        <div>
          {renderBackHeader('Enlace de tu tienda')}
          <div className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="block text-[13px] font-bold text-slate-900">
                Enlace de tu tienda
              </label>
              <div className="flex items-center rounded-2xl border-2 border-[#164e43] px-3.5 py-2.5 bg-white text-[14px]">
                <span className="text-slate-400 select-none shrink-0">lidini.com/</span>
                <input
                  type="text"
                  value={slugInput}
                  onChange={(e) =>
                    setSlugInput(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))
                  }
                  className="flex-1 min-w-0 font-semibold text-slate-900 outline-none bg-transparent"
                  placeholder="mitienda"
                />
              </div>
              <p className="text-[12.5px] text-slate-500 leading-snug pt-1">
                Quien ya tiene el enlace actual dejará de abrir la tienda con él.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const clean = slugInput.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
                if (!clean) {
                  notifyAction('Escribe un enlace válido', 'error');
                  return;
                }
                const prevSlug = draftSlug;
                setDraftSlug(clean);
                recordChange('slug', 'Enlace de tienda', prevSlug, clean, () => {
                  setDraftSlug(prevSlug);
                  setSlugInput(prevSlug);
                });
                setDrill(null);
                notifyAction('Enlace actualizado. Pulsa Publicar para aplicarlo.');
              }}
              className="w-full py-3 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold shadow-sm transition-colors cursor-pointer"
            >
              Cambiar el enlace
            </button>
          </div>
        </div>
      );
    }

    if (drill === 'aj-entregas') {
      const activeZones = (settings.shippingZones || []).filter((z) => z.isActive);
      return (
        <div>
          {renderBackHeader('Entregas', 'Opciones de envío, dirección de retiro y pedido mínimo.')}
          <div className="p-5 space-y-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[14px] font-semibold text-slate-900">
                    Pedido mínimo para envío
                  </p>
                  <p className="text-[12.5px] text-slate-500">
                    Exige un monto mínimo cuando eligen envío a domicilio.
                  </p>
                </div>
                <EmeraldSwitch
                  checked={draft.checkout.minShippingOrderEnabled}
                  onChange={(v) =>
                    setDraft((prev) => ({
                      ...prev,
                      checkout: { ...prev.checkout, minShippingOrderEnabled: v },
                    }))
                  }
                  label="Pedido mínimo para envío"
                />
              </div>
              {draft.checkout.minShippingOrderEnabled && (
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={draft.checkout.minShippingAmount ?? ''}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      checkout: {
                        ...prev.checkout,
                        minShippingAmount:
                          e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                      },
                    }))
                  }
                  placeholder="Monto mínimo (ej. 50)"
                  className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-[13.5px] text-slate-800 outline-none focus:border-[#164e43]"
                />
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <p className="text-[13px] font-bold text-slate-900">
                Zonas activas ({activeZones.length})
              </p>
              {activeZones.length > 0 ? (
                <div className="space-y-1.5">
                  {activeZones.map((z) => (
                    <div
                      key={z.id}
                      className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between text-[13px]"
                    >
                      <span className="font-semibold text-slate-800">{z.name}</span>
                      <span className="text-[12px] text-slate-500">
                        {z.deliveryTypes?.length || 0} modalidad(es)
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[12.5px] text-slate-500">
                  Aún no tienes zonas de envío configuradas.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => onNavigateToSettings('envios-plazos')}
              className="w-full py-3 rounded-full border border-slate-200 bg-white hover:bg-[#ecfdf5] hover:border-[#164e43]/40 text-[13.5px] font-semibold text-slate-800 hover:text-[#164e43] transition-colors cursor-pointer"
            >
              Configurar envíos y plazos
            </button>
          </div>
        </div>
      );
    }

    if (drill === 'aj-pago') {
      return (
        <div>
          {renderBackHeader(
            'Pago',
            'Con la compra en la tienda, la clienta cierra el pedido sin salir de ella.'
          )}
          <div className="divide-y divide-slate-100">
            <div className="px-5 py-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-[14.5px] font-semibold text-slate-900">Compra en la tienda</p>
                <p className="text-[12.5px] text-slate-500 mt-0.5">
                  la clienta cierra el pedido en la propia tienda
                </p>
              </div>
              <EmeraldSwitch
                checked={draft.checkout.enabled}
                onChange={(v) => {
                  const old = draft.checkout.enabled;
                  setDraft((prev) => ({
                    ...prev,
                    checkout: { ...prev.checkout, enabled: v },
                  }));
                  recordChange(
                    'checkoutEnabled',
                    'Compra en la tienda',
                    old ? 'Sí' : 'No',
                    v ? 'Sí' : 'No',
                    () =>
                      setDraft((prev) => ({
                        ...prev,
                        checkout: { ...prev.checkout, enabled: old },
                      }))
                  );
                }}
                label="Compra en la tienda"
              />
            </div>

            <div className="px-5 py-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-[14.5px] font-semibold text-slate-900">
                  Coordinar con la tienda
                </p>
                <p className="text-[12.5px] text-slate-500 mt-0.5">
                  Tú coordinas el pago y la entrega después
                </p>
              </div>
              <EmeraldSwitch
                checked={draft.checkout.coordinatePayment}
                onChange={(v) => {
                  const old = draft.checkout.coordinatePayment;
                  setDraft((prev) => ({
                    ...prev,
                    checkout: { ...prev.checkout, coordinatePayment: v },
                  }));
                  recordChange(
                    'coordinatePayment',
                    'Coordinar con la tienda',
                    old ? 'Sí' : 'No',
                    v ? 'Sí' : 'No',
                    () =>
                      setDraft((prev) => ({
                        ...prev,
                        checkout: { ...prev.checkout, coordinatePayment: old },
                      }))
                  );
                }}
                label="Coordinar con la tienda"
              />
            </div>

            <div className="px-5 py-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-[14.5px] font-semibold text-slate-900">Mercado Pago</p>
                <p className="text-[12.5px] text-slate-500 mt-0.5">
                  La clienta paga al momento, con Mercado Pago
                </p>
              </div>
              <EmeraldSwitch
                checked={Boolean(settings.paymentConfig?.onlinePaymentEnabled && settings.paymentConfig?.mercadoPagoConnected)}
                onChange={() => onNavigateToSettings('metodos-pago')}
                label="Mercado Pago"
              />
            </div>
          </div>

          <div className="p-5">
            <button
              type="button"
              onClick={() => onNavigateToSettings('metodos-pago')}
              className="w-full py-3 rounded-full border border-slate-200 bg-white hover:bg-[#ecfdf5] hover:border-[#164e43]/40 text-[13.5px] font-semibold text-slate-900 hover:text-[#164e43] shadow-2xs transition-colors cursor-pointer"
            >
              Conectar Mercado Pago
            </button>
          </div>
        </div>
      );
    }

    if (drill === 'aj-canales') {
      const channelList: Array<{
        id: 'whatsapp' | 'instagram' | 'tiktok';
        label: string;
        value: string;
        isPrincipal?: boolean;
        onRemove: () => void;
      }> = [];

      if (draft.channels.whatsapp) {
        channelList.push({
          id: 'whatsapp',
          label: 'WhatsApp',
          value: draftWhatsapp || settings.whatsappNumber || 'Sin número configurado',
          isPrincipal: true,
          onRemove: () =>
            setDraft((prev) => ({ ...prev, channels: { ...prev.channels, whatsapp: false } })),
        });
      }
      if (draft.channels.instagram && draftInstagram) {
        channelList.push({
          id: 'instagram',
          label: 'Instagram',
          value: `@${draftInstagram.replace(/^@/, '')}`,
          onRemove: () => {
            setDraftInstagram('');
            setDraft((prev) => ({ ...prev, channels: { ...prev.channels, instagram: false } }));
          },
        });
      }
      if (draft.channels.tiktok && draftTiktok) {
        channelList.push({
          id: 'tiktok',
          label: 'TikTok',
          value: `@${draftTiktok.replace(/^@/, '')}`,
          onRemove: () => {
            setDraftTiktok('');
            setDraft((prev) => ({ ...prev, channels: { ...prev.channels, tiktok: false } }));
          },
        });
      }

      return (
        <div>
          {renderBackHeader('Canales', 'El principal recibe los pedidos; los otros van al pie.')}
          <div className="divide-y divide-slate-100">
            {channelList.map((ch) => (
              <div key={ch.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-slate-900 flex items-center gap-2">
                    <span>{ch.label}</span>
                    {ch.isPrincipal && (
                      <span className="text-[12px] font-normal text-slate-400">principal</span>
                    )}
                  </p>
                  <p className="text-[13px] text-slate-500 truncate mt-0.5">{ch.value}</p>
                </div>
                <button
                  type="button"
                  onClick={ch.onRemove}
                  className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                  aria-label={`Quitar ${ch.label}`}
                >
                  <IoCloseOutline className="w-4.5 h-4.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="p-5 border-t border-slate-100 space-y-3">
            <p className="text-[13.5px] font-bold text-slate-900">Agregar un canal</p>
            <div className="flex items-center gap-2">
              <select
                value={newChannelType}
                onChange={(e) => setNewChannelType(e.target.value as any)}
                className="px-3 py-2.5 rounded-2xl border border-slate-200 bg-white text-[13px] font-medium text-slate-800 outline-none focus:border-[#164e43]"
              >
                <option value="instagram">Instagram</option>
                <option value="tiktok">TikTok</option>
                <option value="whatsapp">WhatsApp</option>
              </select>
              <input
                type="text"
                value={newChannelHandle}
                onChange={(e) => setNewChannelHandle(e.target.value)}
                placeholder="Número o @usuario"
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl border border-slate-200 text-[13px] text-slate-800 outline-none focus:border-[#164e43]"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const val = newChannelHandle.trim();
                if (newChannelType === 'instagram') {
                  setDraftInstagram(val.replace(/^@/, ''));
                  setDraft((prev) => ({
                    ...prev,
                    channels: { ...prev.channels, instagram: true },
                  }));
                } else if (newChannelType === 'tiktok') {
                  setDraftTiktok(val.replace(/^@/, ''));
                  setDraft((prev) => ({
                    ...prev,
                    channels: { ...prev.channels, tiktok: true },
                  }));
                } else if (newChannelType === 'whatsapp') {
                  if (val) setDraftWhatsapp(val);
                  setDraft((prev) => ({
                    ...prev,
                    channels: { ...prev.channels, whatsapp: true },
                  }));
                }
                setNewChannelHandle('');
                notifyAction('Canal agregado. Pulsa Publicar para guardarlo.');
              }}
              className="w-full py-2.5 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold transition-colors cursor-pointer"
            >
              Agregar
            </button>
          </div>
        </div>
      );
    }

    if (drill === 'aj-dominio') {
      return (
        <div>
          {renderBackHeader('Dominio propio', 'Conecta tu propia dirección en internet.')}
          <div className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="block text-[13px] font-bold text-slate-900">Dominio</label>
              <input
                type="text"
                value={draft.customDomain}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, customDomain: e.target.value }))
                }
                placeholder="www.tutienda.com"
                className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-[13.5px] text-slate-800 outline-none focus:border-[#164e43]"
              />
              <p className="text-[12px] text-slate-500">
                Apunta un registro CNAME hacia <span className="font-mono">lidini.com</span> desde tu proveedor DNS.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setDrill(null);
                notifyAction('Dominio guardado en el borrador');
              }}
              className="w-full py-3 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold cursor-pointer"
            >
              Guardar
            </button>
          </div>
        </div>
      );
    }

    if (drill === 'aj-cambios') {
      return (
        <div>
          {renderBackHeader('Lo que cambió', 'Cada cambio vuelve solo, sin tocar los otros.')}
          {changeHistory.length === 0 ? (
            <div className="p-5">
              <p className="text-[13.5px] text-slate-500">
                Todavía no hay cambios pendientes en esta sesión.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {changeHistory.map((item, idx) => {
                const isSuperseded = changeHistory
                  .slice(0, idx)
                  .some((newer) => newer.fieldKey === item.fieldKey);
                return (
                  <div
                    key={item.id}
                    className="px-5 py-4 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-[12.5px] text-slate-400">{item.timeLabel}</p>
                      <p className="text-[13.5px] text-slate-900 leading-snug">
                        <span className="text-slate-600">{item.label}: </span>
                        <span className="line-through text-slate-400">{item.oldValueLabel}</span>
                        <span className="mx-1.5 text-slate-400">→</span>
                        <span className="font-semibold text-slate-900">{item.newValueLabel}</span>
                      </p>
                      <p className="text-[13px] text-slate-600">
                        Cómo queda: <strong className="font-semibold text-slate-900">Tu tienda con el cambio</strong>
                      </p>
                      {isSuperseded && (
                        <p className="text-[12px] text-slate-400">cambió de nuevo después</p>
                      )}
                    </div>
                    {!isSuperseded && (
                      <button
                        type="button"
                        onClick={() => {
                          item.revert();
                          setChangeHistory((prev) => prev.filter((c) => c.id !== item.id));
                          notifyAction(`Se revirtió: ${item.label}`);
                        }}
                        className="text-[13.5px] font-semibold text-[#164e43] underline underline-offset-4 hover:text-[#123e35] shrink-0 cursor-pointer"
                      >
                        Volver
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    if (drill === 'aj-textos') {
      return (
        <div>
          {renderBackHeader('Textos guardados', 'Aviso superior, orden de catálogo y herramientas de edición.')}
          <div className="p-5 space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[13.5px] font-bold text-slate-900">
                  Barra de aviso superior
                </label>
                <EmeraldSwitch
                  checked={draft.sections.announcement.visible}
                  onChange={(v) =>
                    setDraft((prev) => ({
                      ...prev,
                      sections: {
                        ...prev.sections,
                        announcement: { ...prev.sections.announcement, visible: v },
                      },
                    }))
                  }
                  label="Mostrar aviso superior"
                />
              </div>
              <input
                type="text"
                value={draft.sections.announcement.text}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    sections: {
                      ...prev.sections,
                      announcement: { ...prev.sections.announcement, text: e.target.value },
                    },
                  }))
                }
                placeholder="Ej: Envíos gratis desde S/ 120"
                className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-[13px] text-slate-800 outline-none focus:border-[#164e43]"
              />
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-100">
              <label className="block text-[13.5px] font-bold text-slate-900">
                Orden del catálogo
              </label>
              <select
                value={draft.display.productSort}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    display: {
                      ...prev.display,
                      productSort: e.target.value as MiWebProductSort,
                    },
                  }))
                }
                className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-white text-[13px] text-slate-800 outline-none focus:border-[#164e43]"
              >
                {PRODUCT_SORT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
              <div>
                <p className="text-[13.5px] font-bold text-slate-900">Ocultar decimales</p>
                <p className="text-[12px] text-slate-500">
                  Muestra S/ 45 en lugar de S/ 45.00
                </p>
              </div>
              <EmeraldSwitch
                checked={draft.design.hideDecimals}
                onChange={(v) =>
                  setDraft((prev) => ({
                    ...prev,
                    design: { ...prev.design, hideDecimals: v },
                  }))
                }
                label="Ocultar decimales"
              />
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[13.5px] font-bold text-slate-900">Pausar tienda web</p>
                  <p className="text-[12px] text-slate-500">
                    Oculta temporalmente el catálogo público.
                  </p>
                </div>
                <EmeraldSwitch
                  checked={draftIsDisabled}
                  onChange={(v) => setDraftIsDisabled(v)}
                  label="Pausar tienda web"
                />
              </div>
              {draftIsDisabled && (
                <input
                  type="text"
                  value={draftDisabledReason}
                  onChange={(e) => setDraftDisabledReason(e.target.value)}
                  placeholder="Mensaje para tus clientas mientras vuelve"
                  className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-[13px] text-slate-800 outline-none focus:border-[#164e43]"
                />
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <button
                type="button"
                disabled={isAiFilling}
                onClick={handleAiFill}
                className="w-full py-2.5 rounded-full bg-[#ecfdf5] border border-[#164e43]/25 text-[#164e43] hover:bg-[#d1fae5] text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <IoSparklesOutline className="w-4 h-4" />
                <span>{isAiFilling ? 'Generando textos...' : 'Completar textos con IA'}</span>
              </button>
              <button
                type="button"
                onClick={() => setTemplateDeckOpen(true)}
                className="w-full py-2.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-700 cursor-pointer"
              >
                Explorar temas prearmados
              </button>
            </div>
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // ROOT TAB 1: DISEÑO
    // -----------------------------------------------------------------------
    if (tab === 'diseno') {
      const currentColorLabel =
        colorPalette.find(
          (c) => c.hex.toLowerCase() === (draft.design.primaryColor || '').toLowerCase()
        )?.name ||
        draft.design.primaryColor ||
        '#164e43';

      return (
        <div>
          <div className="px-5 pt-5 pb-3 border-b border-slate-100">
            <h2 className="text-[18px] font-bold text-slate-900 tracking-tight">Diseño</h2>
          </div>

          <div className="divide-y divide-slate-100">
            <button
              type="button"
              onClick={() => setDrill('diseno-estilo')}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
            >
              <div>
                <p className="text-[15px] font-semibold text-slate-900">Estilo</p>
                <p className="text-[13px] text-slate-500 mt-0.5">
                  {currentGroupingMode === 'colapsada' ? 'Colapsada' : 'Fluida'} ·{' '}
                  {currentLayoutBlock === 'vertical' ? 'Vertical' : 'Horizontal'}
                </p>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setDrill('diseno-color')}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
            >
              <div>
                <p className="text-[15px] font-semibold text-slate-900">Color principal</p>
                <p className="text-[13px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                  <span
                    className="inline-block w-2.5 h-2.5 rounded-full border border-black/10 shrink-0"
                    style={{ backgroundColor: draft.design.primaryColor || '#164e43' }}
                  />
                  <span>{currentColorLabel}</span>
                </p>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // ROOT TAB 2: PORTADA
    // -----------------------------------------------------------------------
    if (tab === 'portada') {
      const headerBannerUrl = draft.design.bannerUrl || draft.design.mobileBannerUrl || '';
      const headerLogoUrl = draft.design.logoUrl || '';

      return (
        <div>
          <div className="px-5 pt-5 pb-3 border-b border-slate-100">
            <h2 className="text-[18px] font-bold text-slate-900 tracking-tight">Portada</h2>
          </div>

          <div className="p-5">
            <div>
              <label className="block font-bold text-[13px] text-slate-900 mb-3">
                Logo e imagen de cabecera
              </label>

              <div className="relative mb-11">
                {headerBannerUrl ? (
                  <div className="w-full h-36 rounded-xl overflow-hidden relative border border-slate-200 bg-slate-50">
                    <img
                      src={headerBannerUrl}
                      alt="Portada"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const prevDesk = draft.design.bannerUrl;
                        const prevMob = draft.design.mobileBannerUrl;
                        setDraft((prev) => ({
                          ...prev,
                          design: {
                            ...prev.design,
                            bannerUrl: '',
                            mobileBannerUrl: '',
                          },
                        }));
                        recordChange('coverBanner', 'Portada', 'Con imagen', 'Sin imagen', () => {
                          setDraft((prev) => ({
                            ...prev,
                            design: {
                              ...prev.design,
                              bannerUrl: prevDesk,
                              mobileBannerUrl: prevMob,
                            },
                          }));
                        });
                      }}
                      className="absolute top-2 right-2 px-2.5 py-1 bg-black/60 text-white rounded text-xs hover:bg-black cursor-pointer font-medium"
                    >
                      Quitar portada
                    </button>
                  </div>
                ) : (
                  <div
                    onClick={() => uploadingKey !== 'cover' && coverFileInputRef.current?.click()}
                    className="w-full h-36 bg-[#edf2f7] border border-dashed border-slate-400 rounded-xl flex flex-col items-center justify-center text-slate-600 cursor-pointer hover:bg-slate-200/80 transition-colors"
                  >
                    {uploadingKey === 'cover' ? (
                      <div className="w-5 h-5 border-2 border-slate-400 border-t-[#164e43] rounded-full animate-spin" />
                    ) : (
                      <>
                        <span className="text-2xl font-light mb-0.5 text-slate-800">+</span>
                        <span className="text-xs font-normal text-slate-800">Subir imagen</span>
                        <span className="text-[11px] text-slate-500 mt-0.5 font-normal">1120 x 224</span>
                      </>
                    )}
                  </div>
                )}

                {/* Overlapping circular logo uploader */}
                <div className="absolute -bottom-7 left-5">
                  {headerLogoUrl ? (
                    <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-white shadow-md relative bg-white">
                      <img src={headerLogoUrl} alt="Logo" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => {
                          const prevUrl = headerLogoUrl;
                          setDraft((prev) => ({
                            ...prev,
                            design: { ...prev.design, logoUrl: '' },
                          }));
                          recordChange('logo', 'Logo', 'Con logo', 'Sin logo', () => {
                            setDraft((prev) => ({
                              ...prev,
                              design: { ...prev.design, logoUrl: prevUrl },
                            }));
                          });
                        }}
                        className="absolute inset-0 bg-black/55 text-white text-[11px] font-bold flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity cursor-pointer"
                      >
                        Quitar
                      </button>
                    </div>
                  ) : (
                    <div
                      onClick={() => uploadingKey !== 'logo' && logoFileInputRef.current?.click()}
                      className="w-16 h-16 rounded-full bg-white border border-dashed border-slate-400 shadow-sm flex flex-col items-center justify-center text-slate-700 cursor-pointer hover:bg-slate-50"
                    >
                      {uploadingKey === 'logo' ? (
                        <div className="w-4 h-4 border-2 border-slate-400 border-t-[#164e43] rounded-full animate-spin" />
                      ) : (
                        <>
                          <span className="text-sm font-light text-slate-800">+</span>
                          <span className="text-[10px] text-slate-800 text-center leading-tight">
                            Subir logo
                            <br />
                            600 x 600
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // ROOT TAB 4: AJUSTES
    // -----------------------------------------------------------------------
    return (
      <div>
        <div className="px-5 pt-5 pb-3 border-b border-slate-100">
          <h2 className="text-[18px] font-bold text-slate-900 tracking-tight">Ajustes</h2>
          <p className="text-[13px] text-slate-500 mt-1.5 leading-snug">
            Estos cambios valen al instante, en la tienda y en WhatsApp.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          <button
            type="button"
            onClick={() => {
              setSlugInput(draftSlug);
              setDrill('aj-enlace');
            }}
            className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-slate-900">Enlace de tu tienda</p>
              <p className="text-[13px] text-slate-500 truncate mt-0.5">{displayDomainUrl}</p>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setDrill('aj-entregas')}
            className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-slate-900">Entregas</p>
              <p className="text-[13px] text-slate-500 truncate mt-0.5">
                opciones, dirección y pedido mínimo
              </p>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setDrill('aj-pago')}
            className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-slate-900">Pago</p>
              <p className="text-[13px] text-slate-500 truncate mt-0.5">{paymentSummary}</p>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setDrill('aj-canales')}
            className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-slate-900">Canales</p>
              <p className="text-[13px] text-slate-500 truncate mt-0.5">{activeChannelsSummary}</p>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <div className="px-5 py-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-slate-900">
                Tienda en el marketplace
              </p>
              <p className="text-[13px] text-slate-500 mt-0.5 leading-snug">
                aparece para quien compra de varias tiendas
              </p>
            </div>
            <EmeraldSwitch
              checked={draft.marketplaceEnabled}
              onChange={(v) => {
                const oldVal = draft.marketplaceEnabled;
                setDraft((prev) => ({ ...prev, marketplaceEnabled: v }));
                recordChange(
                  'marketplaceEnabled',
                  'Tienda en el marketplace',
                  oldVal ? 'Sí' : 'No',
                  v ? 'Sí' : 'No',
                  () => setDraft((prev) => ({ ...prev, marketplaceEnabled: oldVal }))
                );
              }}
              label="Tienda en el marketplace"
            />
          </div>

          <button
            type="button"
            onClick={() => setDrill('aj-dominio')}
            className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-slate-900">Dominio propio</p>
              <p className="text-[13px] text-slate-500 truncate mt-0.5">
                {draft.customDomain || 'tu dirección en internet'}
              </p>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setDrill('aj-cambios')}
            className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-slate-900">Lo que cambió</p>
              <p className="text-[13px] text-slate-500 truncate mt-0.5">
                {changeHistory.length > 0
                  ? `${changeHistory.length} cambio(s) en esta sesión`
                  : 'cada cambio vuelve solo'}
              </p>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setDrill('aj-textos')}
            className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-slate-900">Textos guardados</p>
              <p className="text-[13px] text-slate-500 truncate mt-0.5">
                aviso, orden, IA y temas
              </p>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      </div>
    );
  };

  const railItems: Array<{ id: RailTab; label: string; Icon: React.FC<{ className?: string }> }> = [
    { id: 'diseno', label: 'Diseño', Icon: IoColorPaletteOutline },
    { id: 'portada', label: 'Portada', Icon: IoImageOutline },
    { id: 'ajustes', label: 'Ajustes', Icon: IoSettingsOutline },
  ];

  const activeRailLabel = railItems.find((r) => r.id === activeRail)?.label || 'Diseño';

  const publishButtonLabel =
    pendingChangesCount === 1
      ? 'Publicar 1 cambio'
      : `Publicar ${pendingChangesCount} cambios`;

  return (
    <div className="flex flex-col h-[100dvh] w-full bg-white text-slate-900 overflow-hidden">
      <input
        ref={coverFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            const prevDesk = draft.design.bannerUrl;
            handleUploadAsset(file, 'cover', prevDesk, (url) => {
              setDraft((prev) => ({
                ...prev,
                design: {
                  ...prev.design,
                  bannerUrl: url,
                },
              }));
              recordChange('coverBanner', 'Portada', prevDesk ? 'Anterior' : 'Sin imagen', 'Nueva portada', () => {
                setDraft((prev) => ({
                  ...prev,
                  design: {
                    ...prev.design,
                    bannerUrl: prevDesk,
                  },
                }));
              });
            });
          }
          e.target.value = '';
        }}
      />
      <input
        ref={logoFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            const prevUrl = draft.design.logoUrl;
            handleUploadAsset(file, 'logo', prevUrl, (url) => {
              setDraft((prev) => ({ ...prev, design: { ...prev.design, logoUrl: url } }));
              recordChange('logo', 'Logo', prevUrl ? 'Anterior' : 'Sin logo', 'Nuevo logo', () => {
                setDraft((prev) => ({ ...prev, design: { ...prev.design, logoUrl: prevUrl } }));
              });
            });
          }
          e.target.value = '';
        }}
      />
      {/* ===================================================================
          DESKTOP STUDIO (>= md)
          =================================================================== */}
      <header className="hidden md:flex items-center justify-between gap-4 px-5 h-16 bg-white border-b border-slate-200/80 shrink-0">
        {/* Left: Back arrow + Title */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToHome}
            aria-label="Volver al inicio"
            className="w-9 h-9 rounded-full border border-slate-200 bg-white hover:bg-slate-50 shadow-2xs flex items-center justify-center text-slate-700 cursor-pointer shrink-0 transition-colors"
          >
            <IoChevronBackOutline className="w-4 h-4" />
          </button>
          <h1 className="text-[16px] font-bold text-slate-900 tracking-tight whitespace-nowrap">
            Tu tienda
          </h1>
        </div>

        {/* Right Cluster: URL + WhatsApp share + Copy + Ver tienda + Online / Publish */}
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-[13.5px] font-semibold text-slate-800 truncate max-w-[220px] hidden lg:inline">
            {displayDomainUrl}
          </span>

          <button
            type="button"
            onClick={handleShareWhatsapp}
            className="px-3.5 py-2 rounded-full border border-slate-200/90 bg-white hover:bg-[#ecfdf5] hover:border-[#164e43]/30 shadow-2xs text-[13px] font-semibold text-slate-800 hover:text-[#164e43] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <IoLogoWhatsapp className="w-4 h-4 text-[#164e43]" />
            <span>Enviar por WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={handleCopyUrl}
            className="px-3.5 py-2 rounded-full border border-slate-200/90 bg-white hover:bg-slate-50 shadow-2xs text-[13px] font-semibold text-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <IoCopyOutline className="w-4 h-4 text-slate-600" />
            <span>Copiar enlace</span>
          </button>

          <a
            href={fullPublicUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2 rounded-full border border-slate-200/90 bg-white hover:bg-slate-50 shadow-2xs text-[13px] font-semibold text-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <span>Ver tienda</span>
            <IoOpenOutline className="w-3.5 h-3.5 text-slate-600" />
          </a>

          {pendingChangesCount === 0 ? (
            <span className="px-3 py-1.5 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#164e43] whitespace-nowrap shrink-0">
              <IoCheckmarkOutline className="w-4 h-4" />
              <span>En línea</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={handlePublish}
              disabled={isPublishing}
              className="px-4 py-2 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white shadow-sm text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors disabled:opacity-60"
            >
              {isPublishing ? 'Publicando...' : publishButtonLabel}
            </button>
          )}
        </div>
      </header>

      <div className="hidden md:flex flex-1 min-h-0 overflow-hidden">
        {/* Left Vertical Icon Rail */}
        <aside className="w-[88px] bg-white border-r border-slate-100 py-4 px-2.5 flex flex-col items-center gap-2 shrink-0">
          {railItems.map(({ id, label, Icon }) => {
            const isAct = activeRail === id;
            return (
              <a
                key={id}
                href={pathFromState({ tab: 'mi-web', miWebRail: id, miWebDrill: null })}
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  handleRailSwitch(id);
                }}
                className={`w-full py-3 px-1.5 rounded-2xl flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  isAct
                    ? 'bg-white border border-[#164e43]/20 text-[#164e43] shadow-[0_4px_18px_rgba(22,78,67,0.10)] font-semibold'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50 font-medium'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11.5px] leading-none">{label}</span>
              </a>
            );
          })}
        </aside>

        {/* Center Preview Stage */}
        <main className="flex-1 bg-[#f8fafc] flex flex-col items-center overflow-y-auto px-6 py-5 min-w-0">
          {/* Centered Celular / Computador Segmented Switcher */}
          <div className="inline-flex items-center bg-white border border-slate-200/90 rounded-full p-1 shadow-xs mb-5 shrink-0">
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              className={`px-5 py-1.5 rounded-full text-[13px] font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                viewport === 'mobile'
                  ? 'bg-[#ecfdf5] text-[#164e43] shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <IoPhonePortraitOutline className="w-3.5 h-3.5" />
              <span>Celular</span>
            </button>
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              className={`px-5 py-1.5 rounded-full text-[13px] font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                viewport === 'desktop'
                  ? 'bg-[#ecfdf5] text-[#164e43] shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <DesktopLaptopIcon className="w-3.5 h-3.5" />
              <span>Computador</span>
            </button>
          </div>

          {/* Live Company URL Embedded Web Preview */}
          {viewport === 'mobile' ? (
            <div className="w-[376px] max-w-full rounded-[28px] border border-slate-200/90 bg-white shadow-[0_14px_40px_rgba(15,23,42,0.10)] overflow-hidden shrink-0 flex flex-col">
              <div className="h-9 px-3.5 bg-slate-50/90 border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1.5 min-w-0 text-[12px] font-medium text-slate-600 truncate">
                  <IoLockClosedOutline className="w-3 h-3 text-[#164e43] shrink-0" />
                  <span className="truncate">{publishedDomainUrl}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewRefreshKey((k) => k + 1)}
                    aria-label="Recargar vista previa"
                    title="Recargar vista previa"
                    className="w-6 h-6 rounded-full hover:bg-slate-200/70 flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer transition-colors"
                  >
                    <IoRefreshOutline className={`w-3.5 h-3.5 ${isPreviewLoading ? 'animate-spin' : ''}`} />
                  </button>
                  <a
                    href={livePreviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Abrir tienda en nueva pestaña"
                    title="Abrir en nueva pestaña"
                    className="w-6 h-6 rounded-full hover:bg-slate-200/70 flex items-center justify-center text-slate-500 hover:text-slate-800 transition-colors"
                  >
                    <IoOpenOutline className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
              <div className="relative h-[calc(100dvh-230px)] min-h-[540px] w-full bg-white">
                {isPreviewLoading && (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-white/85 pointer-events-none">
                    <div className="w-7 h-7 rounded-full border-3 border-[#164e43]/20 border-t-[#164e43] animate-spin" />
                    <span className="text-[12px] font-medium text-slate-500">
                      Cargando {publishedDomainUrl}...
                    </span>
                  </div>
                )}
                <iframe
                  key={`mobile-${livePreviewUrl}-${previewRefreshKey}`}
                  src={livePreviewUrl}
                  title={`Vista previa web de ${publishedDomainUrl} (Celular)`}
                  onLoad={() => setIsPreviewLoading(false)}
                  className="w-full h-full border-0 bg-white block"
                  loading="eager"
                />
              </div>
            </div>
          ) : (
            <div className="w-full max-w-[960px] rounded-2xl border border-slate-200/90 bg-white shadow-[0_12px_36px_rgba(15,23,42,0.08)] overflow-hidden shrink-0 flex flex-col">
              <div className="h-9 px-4 bg-slate-50/90 border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-1.5 min-w-0 text-[12px] font-medium text-slate-600 truncate">
                  <IoLockClosedOutline className="w-3.5 h-3.5 text-[#164e43] shrink-0" />
                  <span className="truncate">{publishedDomainUrl}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewRefreshKey((k) => k + 1)}
                    aria-label="Recargar vista previa"
                    title="Recargar vista previa"
                    className="w-6 h-6 rounded-full hover:bg-slate-200/70 flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer transition-colors"
                  >
                    <IoRefreshOutline className={`w-3.5 h-3.5 ${isPreviewLoading ? 'animate-spin' : ''}`} />
                  </button>
                  <a
                    href={livePreviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Abrir tienda en nueva pestaña"
                    title="Abrir en nueva pestaña"
                    className="w-6 h-6 rounded-full hover:bg-slate-200/70 flex items-center justify-center text-slate-500 hover:text-slate-800 transition-colors"
                  >
                    <IoOpenOutline className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
              <div className="relative h-[calc(100dvh-230px)] min-h-[560px] w-full bg-white">
                {isPreviewLoading && (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-white/85 pointer-events-none">
                    <div className="w-7 h-7 rounded-full border-3 border-[#164e43]/20 border-t-[#164e43] animate-spin" />
                    <span className="text-[12px] font-medium text-slate-500">
                      Cargando {publishedDomainUrl}...
                    </span>
                  </div>
                )}
                <iframe
                  key={`desktop-${livePreviewUrl}-${previewRefreshKey}`}
                  src={livePreviewUrl}
                  title={`Vista previa web de ${publishedDomainUrl} (Computador)`}
                  onLoad={() => setIsPreviewLoading(false)}
                  className="w-full h-full border-0 bg-white block"
                  loading="eager"
                />
              </div>
            </div>
          )}
        </main>

        {/* Right Inspector Panel */}
        <aside className="w-[360px] lg:w-[390px] bg-white border-l border-slate-200/80 overflow-y-auto shrink-0">
          {renderInspectorContent(activeRail)}
        </aside>
      </div>

      {/* ===================================================================
          MOBILE STUDIO (< md)
          =================================================================== */}
      <div className="flex md:hidden flex-col h-[100dvh] bg-white relative">
        <header className="px-3 py-2.5 border-b border-slate-200/80 bg-white flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onBackToHome}
            aria-label="Volver al panel"
            className="w-9 h-9 rounded-full border border-slate-200 bg-white flex items-center justify-center text-slate-700 cursor-pointer shrink-0"
          >
            <IoChevronBackOutline className="w-4 h-4" />
          </button>

          <div className="text-center min-w-0">
            <p className="text-[14.5px] font-bold text-slate-900 leading-tight">Tu tienda</p>
            <p className="text-[11.5px] text-slate-500 leading-tight">{activeRailLabel}</p>
          </div>

          <a
            href={fullPublicUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-9 h-9 rounded-full border border-slate-200 bg-white flex items-center justify-center text-slate-700 shrink-0"
            title="Ver tienda"
          >
            <IoOpenOutline className="w-4 h-4" />
          </a>
        </header>

        <div className="flex-1 relative overflow-hidden bg-[#f8fafc]">
          {isPreviewLoading && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-white/85 pointer-events-none">
              <div className="w-7 h-7 rounded-full border-3 border-[#164e43]/20 border-t-[#164e43] animate-spin" />
              <span className="text-[12px] font-medium text-slate-500">
                Cargando {publishedDomainUrl}...
              </span>
            </div>
          )}
          <iframe
            key={`studio-mobile-${livePreviewUrl}-${previewRefreshKey}`}
            src={livePreviewUrl}
            title={`Vista previa web de ${publishedDomainUrl}`}
            onLoad={() => setIsPreviewLoading(false)}
            className="w-full h-full border-0 bg-white block"
            loading="eager"
          />
        </div>

        {/* Mobile Bottom Sheet */}
        {mobileSheetOpen && (
          <div className="absolute inset-x-0 bottom-[66px] z-30 max-h-[68dvh] bg-white rounded-t-2xl shadow-2xl border-t border-slate-200 flex flex-col">
            <div className="pt-2.5 pb-1 px-4 flex items-center justify-between shrink-0">
              <div className="w-7" />
              <div className="w-10 h-1 rounded-full bg-slate-300" />
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="Cerrar panel"
                className="w-7 h-7 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
              >
                <IoCloseOutline className="w-4.5 h-4.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {renderInspectorContent(activeRail)}
            </div>
          </div>
        )}

        {/* Mobile Fixed Bottom Nav (4 tabs + Publicar) */}
        <nav className="h-[66px] bg-white border-t border-slate-200 px-2.5 flex items-center justify-between gap-1.5 shrink-0 z-40">
          {railItems.map(({ id, label, Icon }) => {
            const isAct = activeRail === id && mobileSheetOpen;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (activeRail === id && mobileSheetOpen) {
                    setMobileSheetOpen(false);
                  } else {
                    handleRailSwitch(id);
                    setMobileSheetOpen(true);
                  }
                }}
                className={`flex-1 py-1.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] transition-colors cursor-pointer ${
                  isAct
                    ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                    : 'text-slate-500 font-medium'
                }`}
              >
                <Icon className="w-4.5 h-4.5" />
                <span>{label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={handlePublish}
            disabled={isPublishing}
            className="px-3.5 py-2.5 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[12.5px] font-semibold flex items-center gap-1.5 shrink-0 shadow-xs cursor-pointer disabled:opacity-70"
          >
            <span>{isPublishing ? '...' : 'Publicar'}</span>
            {pendingChangesCount > 0 && (
              <span className="w-5 h-5 rounded-full bg-[#10b981] text-[#062019] text-[11px] font-extrabold flex items-center justify-center leading-none">
                {pendingChangesCount}
              </span>
            )}
          </button>
        </nav>
      </div>

      {/* ===================================================================
          THEME DECK MODAL
          =================================================================== */}
      <TemplateDeckModal
        open={templateDeckOpen}
        onClose={() => setTemplateDeckOpen(false)}
        settings={settings}
        products={products}
        config={draft}
        categoriesFull={resolvedCategoriesFull}
        dbContext={liveDbContext}
        onApplyTemplate={handleApplyTemplate}
        onSaveCustomTemplate={(name, desc) => handleSaveCustomTemplate(name, desc)}
        onDeleteCustomTemplate={handleDeleteCustomTemplate}
      />
    </div>
  );
};
