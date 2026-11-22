import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ConfiguracionSubTab,
  GroupingMode,
  LayoutBlock,
  MiWebBorderStyle,
  MiWebConfig,
  MiWebCoverMode,
  MiWebFontPreset,
  MiWebHowToBuyIcon,
  MiWebHowToBuyStep,
  MiWebLiveDbContext,
  MiWebProductSort,
  MiWebStorefrontFields,
  MiWebStorefrontStyle,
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
  MI_WEB_COLOR_PRESETS,
  MI_WEB_FONT_OPTIONS,
} from './miweb/miWebUtils';
import { TemplateDeckModal } from './miweb/TemplateDeckModal';
import {
  fetchMiWebLiveContextApi,
  generateMiWebAiFillApi,
  publishMiWebApi,
  saveMiWebCategoriesApi,
} from '../services/miWebService';
import { uploadImageToR2 } from '../services/r2Service';
import { notifyAction } from '../components/ActionToast';
import {
  IoArrowDownCircleOutline,
  IoArrowUpCircleOutline,
  IoBagHandleOutline,
  IoCarOutline,
  IoCheckmarkOutline,
  IoChevronBackOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoChevronUpOutline,
  IoCloseOutline,
  IoCloudUploadOutline,
  IoColorPaletteOutline,
  IoCopyOutline,
  IoEyeOffOutline,
  IoEyeOutline,
  IoImageOutline,
  IoLayersOutline,
  IoLocationOutline,
  IoLockClosedOutline,
  IoLogoWhatsapp,
  IoOpenOutline,
  IoPhonePortraitOutline,
  IoRefreshOutline,
  IoSearchOutline,
  IoSettingsOutline,
  IoShieldCheckmarkOutline,
  IoSparklesOutline,
  MenuChatWebIcon,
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

const HOW_TO_BUY_ICONS: Array<{ id: MiWebHowToBuyIcon; label: string }> = [
  { id: 'search', label: 'Buscar' },
  { id: 'bag', label: 'Bolsa' },
  { id: 'chat', label: 'Chat' },
  { id: 'truck', label: 'Envío' },
  { id: 'card', label: 'Pago' },
  { id: 'pin', label: 'Retiro' },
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

  const buildInitialCategories = (): StoreCategoryItem[] => {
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
  };

  const [draftCategories, setDraftCategories] = useState<StoreCategoryItem[]>(buildInitialCategories);
  const [categoriesDirty, setCategoriesDirty] = useState<boolean>(false);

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
      setDraftCategories(buildInitialCategories());
      setCategoriesDirty(false);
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
    if (d.startsWith('sec-')) return 'secciones';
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
  const [showAllColors, setShowAllColors] = useState<boolean>(false);
  const [customHexInput, setCustomHexInput] = useState<string>(draft.design.primaryColor || '#164e43');
  const [fontTarget, setFontTarget] = useState<'title' | 'body'>('title');
  const [slugInput, setSlugInput] = useState<string>(settings.username || '');
  const [newChannelType, setNewChannelType] = useState<'instagram' | 'tiktok' | 'whatsapp'>('instagram');
  const [newChannelHandle, setNewChannelHandle] = useState<string>('');

  // Section form buffers (Nosotros, Sé revendedor, Cómo comprar, Contacto)
  const [aboutTextBuf, setAboutTextBuf] = useState<string>(draft.sections.about?.text || '');
  const [resellerTitleBuf, setResellerTitleBuf] = useState<string>(draft.sections.reseller?.title || 'Sé revendedor');
  const [resellerTextBuf, setResellerTextBuf] = useState<string>(draft.sections.reseller?.text || '');
  const [howToTitleBuf, setHowToTitleBuf] = useState<string>(draft.sections.howToBuy?.title || 'Cómo comprar');
  const [howToStepsBuf, setHowToStepsBuf] = useState<MiWebHowToBuyStep[]>(
    draft.sections.howToBuy?.steps?.length
      ? draft.sections.howToBuy.steps
      : [{ id: `step-${Date.now()}`, icon: 'search', title: '', description: '' }]
  );
  const [contactAddressBuf, setContactAddressBuf] = useState<string>(draft.sections.contact?.address || '');

  // Change history for "Lo que cambió"
  const [changeHistory, setChangeHistory] = useState<ChangeLogEntry[]>([]);

  // Modals & advanced editor access
  const [photoPickerTarget, setPhotoPickerTarget] = useState<'cover' | 'logo' | null>(null);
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
    if (!categoriesDirty) {
      setDraftCategories(buildInitialCategories());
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
    settings.categoriesFull,
    categories,
    changeHistory.length,
    categoriesDirty,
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

  const storeGalleryImages = useMemo(() => {
    const urls = new Set<string>();
    if (settings.bannerUrl) urls.add(settings.bannerUrl);
    if (settings.mobileBannerUrl) urls.add(settings.mobileBannerUrl);
    if (settings.logoUrl) urls.add(settings.logoUrl);
    if (draft.sections.cover.desktopBannerUrl) urls.add(draft.sections.cover.desktopBannerUrl);
    if (draft.design.logoUrl) urls.add(draft.design.logoUrl);
    draftCategories.forEach((c) => {
      if (c.imageUrl) urls.add(c.imageUrl);
    });
    products.forEach((p) => {
      if (p.imageUrl) urls.add(p.imageUrl);
      (p.images || []).forEach((img) => {
        if (img) urls.add(img);
      });
    });
    return Array.from(urls);
  }, [settings, draft, draftCategories, products]);

  const visibleProducts = useMemo(
    () => products.filter((p) => !p.isArchived && p.productType !== 'Oculto:'),
    [products]
  );

  const activeCategoryNames = useMemo(() => {
    const set = new Set<string>();
    visibleProducts.forEach((p) => {
      if (p.category?.trim()) set.add(p.category.trim());
    });
    return Array.from(set);
  }, [visibleProducts]);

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
      draftIsDisabled !== Boolean(settings.isDisabled) ||
      categoriesDirty;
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
    categoriesDirty,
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

  const handleMoveCategory = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= draftCategories.length) return;
    const next = [...draftCategories];
    [next[index], next[targetIdx]] = [next[targetIdx], next[index]];
    setDraftCategories(next.map((c, i) => ({ ...c, sortOrder: i })));
    setCategoriesDirty(true);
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
          cover: {
            ...prev.sections.cover,
            visible: true,
            title: g.coverTitle,
            subtitle: g.coverSubtitle,
            ctaText: g.coverCtaText,
          },
          catalog: {
            ...prev.sections.catalog,
            title: g.catalogTitle,
          },
          promises: {
            ...prev.sections.promises,
            visible: true,
            items: g.promises.map((item, idx) => ({
              id: `prom-ai-${Date.now()}-${idx}`,
              icon: item.icon,
              title: item.title,
              description: item.description,
            })),
          },
        },
      }));
      notifyAction('Secciones rellenadas con IA. Revisa y pulsa Publicar.');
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
          bannerUrl: draft.sections.cover.desktopBannerUrl,
          mobileBannerUrl: draft.sections.cover.mobileBannerUrl,
          minOrderDelivery: draft.checkout.minShippingOrderEnabled
            ? draft.checkout.minShippingAmount ?? 0
            : null,
          isDisabled: draftIsDisabled,
          disabledReason: draftDisabledReason.trim() || null,
        },
        categories: draftCategories,
      });

      if (!res.success) {
        notifyAction(res.error || 'No se pudo publicar tu web.', 'error');
        return;
      }

      if (categoriesDirty) {
        const catRes = await saveMiWebCategoriesApi(res.newUsername || targetSlug, draftCategories);
        if (!catRes.success) {
          notifyAction(catRes.error || 'Se publicó la web, pero hubo un error al guardar categorías.', 'error');
        } else {
          setCategoriesDirty(false);
        }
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
        bannerUrl: draft.sections.cover.desktopBannerUrl,
        mobileBannerUrl: draft.sections.cover.mobileBannerUrl,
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
        categoriesFull: draftCategories,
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
  const currentStyle: MiWebStorefrontStyle =
    draft.design.storefrontStyle === 'revista' ? 'revista' : 'vitrina';
  const currentStyleLabel = currentStyle === 'revista' ? 'Revista' : 'Vitrina';
  const currentGroupingMode: 'fluida' | 'colapsada' =
    draft.display.groupingMode || (draft.display.groupBySubcategory ? 'colapsada' : 'fluida');
  const currentLayoutBlock: 'vertical' | 'horizontal' =
    draft.display.layoutBlock || (draft.display.cardSize === 'grande' ? 'vertical' : 'horizontal');

  const currentColorPreset = useMemo(() => {
    return (
      MI_WEB_COLOR_PRESETS.find((c) => c.id === draft.design.colorPresetId) ||
      MI_WEB_COLOR_PRESETS.find(
        (c) => c.primaryColor.toLowerCase() === (draft.design.primaryColor || '').toLowerCase()
      )
    );
  }, [draft.design.colorPresetId, draft.design.primaryColor]);
  const currentColorLabel = currentColorPreset?.name || draft.design.primaryColor || 'Esmeralda LIDINI';

  const currentCoverMode: MiWebCoverMode =
    draft.sections.cover.mode ||
    (draft.sections.cover.visible === false ? 'sin_portada' : 'campana');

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

  const applyColorPreset = (presetId: string) => {
    const found = MI_WEB_COLOR_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    const prevColor = draft.design.primaryColor;
    const prevPresetId = draft.design.colorPresetId;
    const prevTint = draft.design.surfaceTint;
    const oldLabel = currentColorLabel;

    setDraft((prev) => ({
      ...prev,
      design: {
        ...prev.design,
        primaryColor: found.primaryColor,
        colorPresetId: found.id,
        surfaceTint: found.surfaceTint,
      },
    }));
    setCustomHexInput(found.primaryColor);
    recordChange('color', 'Colores', oldLabel, found.name, () => {
      setDraft((prev) => ({
        ...prev,
        design: {
          ...prev.design,
          primaryColor: prevColor,
          colorPresetId: prevPresetId,
          surfaceTint: prevTint,
        },
      }));
    });
  };

  const applyCustomHexColor = () => {
    const clean = customHexInput.trim().startsWith('#')
      ? customHexInput.trim()
      : `#${customHexInput.trim()}`;
    if (!/^#[0-9a-fA-F]{6}$/.test(clean)) {
      notifyAction('Ingresa un código hex válido, como #164e43', 'error');
      return;
    }
    const prevColor = draft.design.primaryColor;
    const prevPresetId = draft.design.colorPresetId;
    const prevTint = draft.design.surfaceTint;
    const oldLabel = currentColorLabel;
    setDraft((prev) => ({
      ...prev,
      design: {
        ...prev.design,
        primaryColor: clean,
        colorPresetId: 'personalizado',
        surfaceTint: '#ffffff',
      },
    }));
    recordChange('color', 'Colores', oldLabel, clean.toUpperCase(), () => {
      setDraft((prev) => ({
        ...prev,
        design: {
          ...prev.design,
          primaryColor: prevColor,
          colorPresetId: prevPresetId,
          surfaceTint: prevTint,
        },
      }));
    });
  };

  const setStorefrontStyle = (nextStyle: MiWebStorefrontStyle) => {
    const prevStyle = currentStyle;
    if (prevStyle === nextStyle) return;
    setDraft((prev) => ({
      ...prev,
      design: {
        ...prev.design,
        storefrontStyle: nextStyle,
        logoPosition: nextStyle === 'revista' ? 'center' : 'left',
      },
    }));
    recordChange(
      'style',
      'Estilo',
      prevStyle === 'revista' ? 'Revista' : 'Vitrina',
      nextStyle === 'revista' ? 'Revista' : 'Vitrina',
      () => {
        setDraft((prev) => ({
          ...prev,
          design: {
            ...prev.design,
            storefrontStyle: prevStyle,
            logoPosition: prevStyle === 'revista' ? 'center' : 'left',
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

  const setCoverMode = (mode: MiWebCoverMode) => {
    const modeLabels: Record<MiWebCoverMode, string> = {
      novedades: 'Novedades',
      producto: 'Un producto',
      campana: 'Campaña',
      sin_portada: 'Sin portada',
    };
    const prevMode = currentCoverMode;
    const prevVisible = draft.sections.cover.visible;
    if (prevMode === mode) return;
    setDraft((prev) => ({
      ...prev,
      sections: {
        ...prev.sections,
        cover: {
          ...prev.sections.cover,
          mode,
          visible: mode !== 'sin_portada',
        },
      },
    }));
    recordChange('cover', 'Portada', modeLabels[prevMode], modeLabels[mode], () => {
      setDraft((prev) => ({
        ...prev,
        sections: {
          ...prev.sections,
          cover: {
            ...prev.sections.cover,
            mode: prevMode,
            visible: prevVisible,
          },
        },
      }));
    });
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
    if (drill === 'diseno-estilo') {
      const hasCoverPhoto = Boolean(
        draft.sections.cover.desktopBannerUrl || draft.sections.cover.mobileBannerUrl
      );
      return (
        <div>
          {renderBackHeader('Estilo')}
          <div className="p-5 space-y-5">
            <div className="grid grid-cols-2 gap-3">
              {/* Vitrina Card */}
              <button
                type="button"
                onClick={() => setStorefrontStyle('vitrina')}
                className="text-left group cursor-pointer"
              >
                <div
                  className={`h-24 rounded-2xl border-2 transition-all bg-slate-50 flex flex-col items-center justify-center p-3 ${
                    currentStyle === 'vitrina'
                      ? 'border-[#164e43] bg-[#ecfdf5]/35 shadow-xs'
                      : 'border-slate-200 group-hover:border-slate-300'
                  }`}
                >
                  <div className="w-full grid grid-cols-2 gap-1.5">
                    <div className="h-7 rounded bg-white border border-slate-200/80" />
                    <div className="h-7 rounded bg-white border border-slate-200/80" />
                    <div className="h-7 rounded bg-white border border-slate-200/80" />
                    <div className="h-7 rounded bg-white border border-slate-200/80" />
                  </div>
                </div>
                <p
                  className={`mt-2 text-[14px] font-bold ${
                    currentStyle === 'vitrina' ? 'text-[#164e43]' : 'text-slate-900'
                  }`}
                >
                  Vitrina
                </p>
                <p className="text-[12px] text-slate-500 leading-snug mt-0.5">
                  Fotos lado a lado. Para cualquier tienda.
                </p>
              </button>

              {/* Revista Card */}
              <div className="text-left">
                <button
                  type="button"
                  onClick={() => setStorefrontStyle('revista')}
                  className="w-full text-left group cursor-pointer"
                >
                  <div
                    className={`h-24 rounded-2xl border-2 transition-all bg-slate-100/80 flex flex-col items-center justify-center p-2.5 text-center overflow-hidden ${
                      currentStyle === 'revista'
                        ? 'border-[#164e43] bg-[#ecfdf5]/35 shadow-xs'
                        : 'border-slate-200 group-hover:border-slate-300'
                    }`}
                  >
                    {hasCoverPhoto ? (
                      <div className="w-full h-full rounded-lg overflow-hidden relative">
                        <img
                          src={draft.sections.cover.desktopBannerUrl || draft.sections.cover.mobileBannerUrl}
                          alt="Portada"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : (
                      <span className="text-[12px] font-semibold text-slate-700 leading-tight px-1">
                        Necesita una foto de portada
                      </span>
                    )}
                  </div>
                  <p
                    className={`mt-2 text-[14px] font-bold ${
                      currentStyle === 'revista' ? 'text-[#164e43]' : 'text-slate-900'
                    }`}
                  >
                    Revista
                  </p>
                  <p className="text-[12px] text-slate-500 leading-snug mt-0.5">
                    Una foto grande en la portada y las categorías en fotos.
                  </p>
                </button>
                {!hasCoverPhoto && (
                  <button
                    type="button"
                    onClick={() => setPhotoPickerTarget('cover')}
                    className="mt-2 text-[12.5px] font-semibold text-[#164e43] underline underline-offset-4 hover:text-[#123e35] cursor-pointer"
                  >
                    Elegir de mis fotos
                  </button>
                )}
              </div>
            </div>

            <p className="text-[12.5px] text-slate-500 leading-relaxed pt-1">
              En los dos, la clienta ve lo mismo: aviso, mínimos, colores y tallas, bolsa y WhatsApp.
            </p>

            {/* Agrupación */}
            <div className="pt-4 border-t border-slate-100">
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

    if (drill === 'diseno-colores') {
      const primaryPresets = MI_WEB_COLOR_PRESETS.slice(0, 5);
      const extraPresets = MI_WEB_COLOR_PRESETS.slice(5);
      const visiblePresets = showAllColors ? [...primaryPresets, ...extraPresets] : primaryPresets;

      return (
        <div>
          {renderBackHeader('Colores')}
          <div className="p-5 space-y-2.5">
            {visiblePresets.map((preset) => {
              const isSelected = draft.design.colorPresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyColorPreset(preset.id)}
                  className={`w-full flex items-center gap-3.5 px-3 py-2.5 rounded-2xl border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-2 border-[#164e43] bg-[#ecfdf5]/30 shadow-2xs'
                      : 'border-transparent hover:bg-slate-50'
                  }`}
                >
                  <div
                    className="w-11 h-11 rounded-xl border border-slate-200/90 overflow-hidden flex flex-col shrink-0 shadow-2xs"
                    style={{ backgroundColor: preset.cardBg }}
                  >
                    <div className="flex-1 flex items-center justify-center text-[13px] font-semibold text-slate-800">
                      Aa
                    </div>
                    <div className="h-1.5 w-full" style={{ backgroundColor: preset.barColor }} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-bold text-slate-900 leading-tight">
                      {preset.name}
                    </p>
                    <p className="text-[12.5px] text-slate-500 mt-0.5">{preset.subtitle}</p>
                  </div>
                  {isSelected && (
                    <IoCheckmarkOutline className="w-4 h-4 text-[#164e43] shrink-0" />
                  )}
                </button>
              );
            })}

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowAllColors((s) => !s)}
                className="text-[13.5px] font-bold text-slate-900 underline underline-offset-4 hover:text-[#164e43] cursor-pointer"
              >
                {showAllColors
                  ? 'Ver menos colores'
                  : `Ver ${extraPresets.length} colores más`}
              </button>
            </div>

            <div className="pt-4 border-t border-slate-100 mt-3 space-y-2.5">
              <p className="text-[13.5px] font-bold text-slate-900">Otro color</p>
              <div className="flex items-center gap-2">
                <label
                  className="w-10 h-10 rounded-xl border border-slate-200 shrink-0 cursor-pointer overflow-hidden relative"
                  style={{ backgroundColor: /^#[0-9a-fA-F]{6}$/.test(customHexInput) ? customHexInput : draft.design.primaryColor }}
                  title="Elegir color"
                >
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(customHexInput) ? customHexInput : '#164e43'}
                    onChange={(e) => setCustomHexInput(e.target.value)}
                    className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                  />
                </label>
                <input
                  type="text"
                  value={customHexInput}
                  onChange={(e) => setCustomHexInput(e.target.value)}
                  placeholder="#164E43"
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 text-[13px] font-mono text-slate-800 outline-none focus:border-[#164e43]"
                />
                <button
                  type="button"
                  onClick={applyCustomHexColor}
                  className="px-3.5 py-2 rounded-full border border-slate-200 bg-white hover:bg-[#ecfdf5] hover:border-[#164e43]/40 text-[12.5px] font-semibold text-slate-800 hover:text-[#164e43] shrink-0 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Usar este color
                </button>
              </div>
              <p className="text-[12px] text-slate-400">Código del color, como #164E43</p>
            </div>
          </div>
        </div>
      );
    }

    if (drill === 'diseno-letra') {
      const selectedFont = fontTarget === 'title' ? draft.design.titleFont : draft.design.bodyFont;
      return (
        <div>
          {renderBackHeader('Letra')}
          <div className="p-5 space-y-5">
            <div className="grid grid-cols-2 p-1 rounded-full bg-slate-100">
              {(['title', 'body'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFontTarget(t)}
                  className={`py-1.5 rounded-full text-[12.5px] font-semibold transition-colors cursor-pointer ${
                    fontTarget === t
                      ? 'bg-white text-[#164e43] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t === 'title' ? 'Títulos' : 'Textos'}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              {MI_WEB_FONT_OPTIONS.map((font) => {
                const isAct = selectedFont === font.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    onClick={() => {
                      const prevFont = selectedFont;
                      setDraft((prev) => ({
                        ...prev,
                        design: {
                          ...prev.design,
                          [fontTarget === 'title' ? 'titleFont' : 'bodyFont']: font.id as MiWebFontPreset,
                        },
                      }));
                      recordChange(
                        fontTarget === 'title' ? 'titleFont' : 'bodyFont',
                        fontTarget === 'title' ? 'Letra de títulos' : 'Letra de textos',
                        prevFont,
                        font.label,
                        () => {
                          setDraft((prev) => ({
                            ...prev,
                            design: {
                              ...prev.design,
                              [fontTarget === 'title' ? 'titleFont' : 'bodyFont']: prevFont,
                            },
                          }));
                        }
                      );
                    }}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      isAct
                        ? 'border-2 border-[#164e43] bg-[#ecfdf5]/30 text-[#164e43]'
                        : 'border-slate-200/80 hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div>
                      <p style={{ fontFamily: font.fontFamily }} className="text-[14.5px] font-bold">
                        {font.label}
                      </p>
                      <p style={{ fontFamily: font.fontFamily }} className="text-[11.5px] text-slate-500">
                        {draftBusinessName || 'Tu tienda online'}
                      </p>
                    </div>
                    {isAct && <IoCheckmarkOutline className="w-4 h-4 text-[#164e43] shrink-0" />}
                  </button>
                );
              })}
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-3">
              <p className="text-[13px] font-bold text-slate-900">Bordes y formato</p>
              <div className="grid grid-cols-3 gap-2">
                {(['recto', 'suave', 'redondo'] as MiWebBorderStyle[]).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, design: { ...prev.design, borders: b } }))
                    }
                    className={`py-2 rounded-xl border text-[12px] font-semibold capitalize cursor-pointer ${
                      draft.design.borders === b
                        ? 'border-2 border-[#164e43] bg-[#ecfdf5]/40 text-[#164e43]'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between pt-2">
                <div>
                  <p className="text-[13.5px] font-medium text-slate-900">Ocultar decimales</p>
                  <p className="text-[12px] text-slate-500">Muestra S/ 45 en lugar de S/ 45.00</p>
                </div>
                <EmeraldSwitch
                  checked={draft.design.hideDecimals}
                  onChange={(v) =>
                    setDraft((prev) => ({ ...prev, design: { ...prev.design, hideDecimals: v } }))
                  }
                  label="Ocultar decimales"
                />
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (drill === 'diseno-logo') {
      const currentLogo = draft.design.logoUrl;
      return (
        <div>
          {renderBackHeader('Logo', 'Recomendado: imagen cuadrada de 600 × 600 px.')}
          <div className="p-5 space-y-5">
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 flex flex-col items-center justify-center text-center gap-3">
              {currentLogo ? (
                <div className="relative">
                  <img
                    src={currentLogo}
                    alt="Logo de la tienda"
                    className="w-24 h-24 rounded-full object-cover border-2 border-white shadow-md"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const prevUrl = currentLogo;
                      setDraft((prev) => ({ ...prev, design: { ...prev.design, logoUrl: '' } }));
                      recordChange('logo', 'Logo', 'Con logo', 'Sin logo', () => {
                        setDraft((prev) => ({ ...prev, design: { ...prev.design, logoUrl: prevUrl } }));
                      });
                    }}
                    className="mt-3 text-[12px] font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Quitar logo
                  </button>
                </div>
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-slate-400">
                  <IoImageOutline className="w-7 h-7" />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setPhotoPickerTarget('logo')}
                  className="px-3.5 py-2 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-[12.5px] font-semibold text-slate-700 cursor-pointer flex items-center gap-1.5"
                >
                  <IoImageOutline className="w-4 h-4" />
                  <span>Mis fotos</span>
                </button>
                <button
                  type="button"
                  disabled={uploadingKey === 'logo'}
                  onClick={() => logoFileInputRef.current?.click()}
                  className="px-4 py-2 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[12.5px] font-semibold cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                >
                  <IoCloudUploadOutline className="w-4 h-4" />
                  <span>{uploadingKey === 'logo' ? 'Subiendo...' : 'Subir logo'}</span>
                </button>
              </div>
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
            </div>

            <div className="space-y-2">
              <p className="text-[13px] font-bold text-slate-900">Posición en la cabecera</p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'left', label: 'Izquierda' },
                    { id: 'center', label: 'Centro' },
                  ] as const
                ).map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        design: { ...prev.design, logoPosition: pos.id },
                      }))
                    }
                    className={`py-2 rounded-xl border text-[13px] font-semibold cursor-pointer ${
                      draft.design.logoPosition === pos.id
                        ? 'border-2 border-[#164e43] bg-[#ecfdf5]/40 text-[#164e43]'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // 2. SECCIONES DRILL-INS
    // -----------------------------------------------------------------------
    if (drill === 'sec-categorias') {
      return (
        <div>
          {renderBackHeader('Categorías')}
          <div className="p-5 space-y-4">
            {draftCategories.length === 0 && activeCategoryNames.length === 0 ? (
              <p className="text-[13.5px] text-slate-500">
                Aún no hay categorías en tu catálogo.
              </p>
            ) : (
              <>
                <div className="space-y-2">
                  <p className="text-[12.5px] font-semibold text-slate-700">
                    Cómo mostrar las categorías
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'sellos', label: 'Lista' },
                        { id: 'circulos', label: 'Círculos' },
                        { id: 'tarjetas', label: 'Tarjetas' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            display: { ...prev.display, categoryDisplay: opt.id },
                          }))
                        }
                        className={`py-2 rounded-xl border text-[12px] font-semibold cursor-pointer ${
                          draft.display.categoryDisplay === opt.id
                            ? 'border-2 border-[#164e43] bg-[#ecfdf5]/40 text-[#164e43]'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-2xl overflow-hidden">
                  {draftCategories.map((cat, idx) => (
                    <div
                      key={cat.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white"
                    >
                      <span className="text-[13px] font-semibold text-slate-800 truncate">
                        {cat.name}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleMoveCategory(idx, -1)}
                          disabled={idx === 0}
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                          title="Subir"
                        >
                          <IoArrowUpCircleOutline className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveCategory(idx, 1)}
                          disabled={idx === draftCategories.length - 1}
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                          title="Bajar"
                        >
                          <IoArrowDownCircleOutline className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDraftCategories((prev) =>
                              prev.map((c) =>
                                c.id === cat.id ? { ...c, isVisible: c.isVisible === false } : c
                              )
                            );
                            setCategoriesDirty(true);
                          }}
                          className="p-1 text-slate-500 hover:text-[#164e43] cursor-pointer"
                          title={cat.isVisible === false ? 'Mostrar' : 'Ocultar'}
                        >
                          {cat.isVisible === false ? (
                            <IoEyeOffOutline className="w-4 h-4 text-slate-400" />
                          ) : (
                            <IoEyeOutline className="w-4 h-4 text-[#164e43]" />
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      );
    }

    if (drill === 'sec-nosotros') {
      return (
        <div>
          {renderBackHeader('Nosotros')}
          <div className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="block text-[13px] font-bold text-slate-900">Texto</label>
              <textarea
                rows={5}
                value={aboutTextBuf}
                onChange={(e) => setAboutTextBuf(e.target.value)}
                placeholder="Cuenta quién es tu tienda."
                className="w-full px-3.5 py-3 rounded-2xl border border-slate-200 text-[13.5px] text-slate-800 outline-none focus:border-[#164e43] resize-y"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const prevText = draft.sections.about?.text || '';
                const clean = aboutTextBuf.trim();
                setDraft((prev) => ({
                  ...prev,
                  sections: {
                    ...prev.sections,
                    about: { visible: Boolean(clean), text: clean },
                  },
                }));
                recordChange(
                  'about',
                  'Nosotros',
                  prevText ? prevText.slice(0, 24) : 'Sin texto',
                  clean ? clean.slice(0, 24) : 'Sin texto',
                  () => {
                    setDraft((prev) => ({
                      ...prev,
                      sections: {
                        ...prev.sections,
                        about: { visible: Boolean(prevText), text: prevText },
                      },
                    }));
                    setAboutTextBuf(prevText);
                  }
                );
                setDrill(null);
                notifyAction('Sección Nosotros guardada');
              }}
              className="w-full py-3 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold shadow-sm transition-colors cursor-pointer"
            >
              Guardar
            </button>
          </div>
        </div>
      );
    }

    if (drill === 'sec-revendedor') {
      return (
        <div>
          {renderBackHeader('Sé revendedor')}
          <div className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="block text-[13px] font-bold text-slate-900">Título</label>
              <input
                type="text"
                value={resellerTitleBuf}
                onChange={(e) => setResellerTitleBuf(e.target.value)}
                placeholder="Sé revendedor"
                className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-[13.5px] text-slate-800 outline-none focus:border-[#164e43]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-[13px] font-bold text-slate-900">Texto</label>
              <textarea
                rows={5}
                value={resellerTextBuf}
                onChange={(e) => setResellerTextBuf(e.target.value)}
                placeholder="Dile a quien quiera revender cómo funciona."
                className="w-full px-3.5 py-3 rounded-2xl border border-slate-200 text-[13.5px] text-slate-800 outline-none focus:border-[#164e43] resize-y"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const prevReseller = draft.sections.reseller || { visible: false, title: 'Sé revendedor', text: '' };
                const cleanTitle = resellerTitleBuf.trim() || 'Sé revendedor';
                const cleanText = resellerTextBuf.trim();
                setDraft((prev) => ({
                  ...prev,
                  sections: {
                    ...prev.sections,
                    reseller: { visible: Boolean(cleanText), title: cleanTitle, text: cleanText },
                  },
                }));
                recordChange(
                  'reseller',
                  'Sé revendedor',
                  prevReseller.text ? 'Configurado' : 'Sin texto',
                  cleanText ? 'Configurado' : 'Sin texto',
                  () => {
                    setDraft((prev) => ({
                      ...prev,
                      sections: { ...prev.sections, reseller: prevReseller },
                    }));
                    setResellerTitleBuf(prevReseller.title);
                    setResellerTextBuf(prevReseller.text);
                  }
                );
                setDrill(null);
                notifyAction('Sección Sé revendedor guardada');
              }}
              className="w-full py-3 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold shadow-sm transition-colors cursor-pointer"
            >
              Guardar
            </button>
          </div>
        </div>
      );
    }

    if (drill === 'sec-como-comprar') {
      const renderStepIconSvg = (icon: MiWebHowToBuyIcon) => {
        switch (icon) {
          case 'bag':
            return <IoBagHandleOutline className="w-4 h-4" />;
          case 'chat':
            return <MenuChatWebIcon className="w-4 h-4" />;
          case 'truck':
            return <IoCarOutline className="w-4 h-4" />;
          case 'card':
            return <IoShieldCheckmarkOutline className="w-4 h-4" />;
          case 'pin':
            return <IoLocationOutline className="w-4 h-4" />;
          case 'search':
          default:
            return <IoSearchOutline className="w-4 h-4" />;
        }
      };

      return (
        <div>
          {renderBackHeader('Cómo comprar', 'Muestra cómo comprar en tu tienda en hasta 8 pasos.')}
          <div className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="block text-[13px] font-bold text-slate-900">Título</label>
              <input
                type="text"
                value={howToTitleBuf}
                onChange={(e) => setHowToTitleBuf(e.target.value)}
                placeholder="Cómo comprar"
                className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-[13.5px] text-slate-800 outline-none focus:border-[#164e43]"
              />
            </div>

            <div className="space-y-3">
              {howToStepsBuf.map((step, idx) => (
                <div
                  key={step.id}
                  className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[13.5px] font-bold text-slate-900">
                      Paso {idx + 1}
                    </span>
                    <div className="flex items-center gap-1.5 text-slate-400">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => {
                          if (idx === 0) return;
                          const next = [...howToStepsBuf];
                          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                          setHowToStepsBuf(next);
                        }}
                        className="p-1 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                        aria-label="Subir paso"
                      >
                        <IoChevronUpOutline className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === howToStepsBuf.length - 1}
                        onClick={() => {
                          if (idx === howToStepsBuf.length - 1) return;
                          const next = [...howToStepsBuf];
                          [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                          setHowToStepsBuf(next);
                        }}
                        className="p-1 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                        aria-label="Bajar paso"
                      >
                        <IoChevronDownOutline className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setHowToStepsBuf((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1 hover:text-rose-600 cursor-pointer"
                        aria-label="Quitar paso"
                      >
                        <IoCloseOutline className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-[12.5px] font-bold text-slate-900">Ícono</p>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {HOW_TO_BUY_ICONS.map((ic) => {
                        const isSel = step.icon === ic.id;
                        return (
                          <button
                            key={ic.id}
                            type="button"
                            title={ic.label}
                            onClick={() =>
                              setHowToStepsBuf((prev) =>
                                prev.map((s, i) => (i === idx ? { ...s, icon: ic.id } : s))
                              )
                            }
                            className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                              isSel
                                ? 'border-2 border-[#164e43] bg-[#ecfdf5]/50 text-[#164e43]'
                                : 'border border-transparent text-slate-500 hover:bg-slate-100'
                            }`}
                          >
                            {renderStepIconSvg(ic.id)}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[12.5px] font-bold text-slate-900">Título</label>
                    <input
                      type="text"
                      value={step.title}
                      onChange={(e) =>
                        setHowToStepsBuf((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, title: e.target.value } : s))
                        )
                      }
                      placeholder="Qué hace la persona"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-[13px] text-slate-800 outline-none focus:border-[#164e43]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[12.5px] font-bold text-slate-900">Explicación</label>
                    <textarea
                      rows={2}
                      value={step.description}
                      onChange={(e) =>
                        setHowToStepsBuf((prev) =>
                          prev.map((s, i) =>
                            i === idx ? { ...s, description: e.target.value } : s
                          )
                        )
                      }
                      placeholder="Explícalo en una frase"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-[13px] text-slate-800 outline-none focus:border-[#164e43] resize-y"
                    />
                  </div>
                </div>
              ))}
            </div>

            {howToStepsBuf.length < 8 && (
              <button
                type="button"
                onClick={() =>
                  setHowToStepsBuf((prev) => [
                    ...prev,
                    {
                      id: `step-${Date.now()}`,
                      icon: prev.length % 2 === 0 ? 'bag' : 'chat',
                      title: '',
                      description: '',
                    },
                  ])
                }
                className="inline-flex items-center gap-1.5 text-[13.5px] font-bold text-slate-900 underline underline-offset-4 hover:text-[#164e43] cursor-pointer"
              >
                <span>+</span>
                <span>Agregar un paso</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const prevHow = draft.sections.howToBuy || { visible: false, title: 'Cómo comprar', steps: [] };
                const cleanSteps = howToStepsBuf.filter(
                  (s) => s.title.trim() || s.description.trim()
                );
                setDraft((prev) => ({
                  ...prev,
                  sections: {
                    ...prev.sections,
                    howToBuy: {
                      visible: cleanSteps.length > 0,
                      title: howToTitleBuf.trim() || 'Cómo comprar',
                      steps: cleanSteps,
                    },
                  },
                }));
                recordChange(
                  'howToBuy',
                  'Cómo comprar',
                  `${prevHow.steps.length} paso(s)`,
                  `${cleanSteps.length} paso(s)`,
                  () => {
                    setDraft((prev) => ({
                      ...prev,
                      sections: { ...prev.sections, howToBuy: prevHow },
                    }));
                    setHowToStepsBuf(prevHow.steps);
                  }
                );
                setDrill(null);
                notifyAction('Pasos de compra guardados');
              }}
              className="w-full py-3 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold shadow-sm transition-colors cursor-pointer"
            >
              Guardar
            </button>
          </div>
        </div>
      );
    }

    if (drill === 'sec-contacto') {
      return (
        <div>
          {renderBackHeader('Contacto')}
          <div className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="block text-[13px] font-bold text-slate-900">Dónde estamos</label>
              <input
                type="text"
                value={contactAddressBuf}
                onChange={(e) => setContactAddressBuf(e.target.value)}
                placeholder="Calle, número, barrio y ciudad"
                className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-[13.5px] text-slate-800 outline-none focus:border-[#164e43]"
              />
              <p className="text-[12px] text-slate-500 pt-1">
                Si tienes retiro, la tienda muestra la dirección del retiro.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const prevAddress = draft.sections.contact?.address || '';
                const clean = contactAddressBuf.trim();
                setDraft((prev) => ({
                  ...prev,
                  sections: {
                    ...prev.sections,
                    contact: { address: clean },
                  },
                }));
                recordChange(
                  'contactAddress',
                  'Dirección',
                  prevAddress || 'Sin dirección',
                  clean || 'Sin dirección',
                  () => {
                    setDraft((prev) => ({
                      ...prev,
                      sections: { ...prev.sections, contact: { address: prevAddress } },
                    }));
                    setContactAddressBuf(prevAddress);
                  }
                );
                setDrill(null);
                notifyAction('Dirección guardada');
              }}
              className="w-full py-3 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold shadow-sm transition-colors cursor-pointer"
            >
              Guardar
            </button>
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
                  {currentStyleLabel} · {currentGroupingMode === 'colapsada' ? 'Colapsada' : 'Fluida'} ·{' '}
                  {currentLayoutBlock === 'vertical' ? 'Vertical' : 'Horizontal'}
                </p>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setDrill('diseno-colores')}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
            >
              <div>
                <p className="text-[15px] font-semibold text-slate-900">Colores</p>
                <p className="text-[13px] text-slate-500 mt-0.5">{currentColorLabel}</p>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setDrill('diseno-letra')}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
            >
              <div>
                <p className="text-[15px] font-semibold text-slate-900">Letra</p>
                <p className="text-[13px] text-slate-500 mt-0.5">{draft.design.titleFont}</p>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setDrill('diseno-logo')}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
            >
              <div>
                <p className="text-[15px] font-semibold text-slate-900">Logo</p>
                <p className="text-[13px] text-slate-500 mt-0.5">
                  {draft.design.logoUrl ? 'subido' : 'falta subir'}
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
      const coverOptions: Array<{ id: MiWebCoverMode; title: string; desc: string }> = [
        {
          id: 'novedades',
          title: 'Novedades',
          desc: 'La portada muestra lo que llegó y cambia sola.',
        },
        {
          id: 'producto',
          title: 'Un producto',
          desc: 'Una pieza tuya ocupa la portada.',
        },
        {
          id: 'campana',
          title: 'Campaña',
          desc: 'Tu foto, con un título y un botón.',
        },
        {
          id: 'sin_portada',
          title: 'Sin portada',
          desc: 'Tu tienda abre directo con tus categorías, o con el catálogo si no se muestran.',
        },
      ];

      const coverBannerUrl =
        draft.sections.cover.desktopBannerUrl || draft.sections.cover.mobileBannerUrl || '';

      return (
        <div>
          <div className="px-5 pt-5 pb-3 border-b border-slate-100">
            <h2 className="text-[18px] font-bold text-slate-900 tracking-tight">Portada</h2>
          </div>

          <div className="p-4 space-y-2">
            {coverOptions.map((opt) => {
              const isSelected = currentCoverMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCoverMode(opt.id)}
                  className={`w-full text-left px-4 py-3.5 rounded-2xl transition-all cursor-pointer ${
                    isSelected
                      ? 'border-2 border-[#164e43] bg-[#ecfdf5]/30 shadow-2xs'
                      : 'border border-transparent hover:bg-slate-50'
                  }`}
                >
                  <p className="text-[15px] font-bold text-slate-900">{opt.title}</p>
                  <p className="text-[13px] text-slate-500 mt-0.5 leading-snug">{opt.desc}</p>
                </button>
              );
            })}

            {currentCoverMode === 'producto' && visibleProducts.length > 0 && (
              <div className="pt-3 px-1 space-y-2">
                <label className="block text-[13px] font-bold text-slate-900">
                  Elige el producto de portada
                </label>
                <select
                  value={draft.sections.cover.productId || ''}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      sections: {
                        ...prev.sections,
                        cover: { ...prev.sections.cover, productId: e.target.value },
                      },
                    }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-white text-[13px] text-slate-800 outline-none focus:border-[#164e43]"
                >
                  <option value="">Primer producto destacado o reciente</option>
                  {visibleProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {currentCoverMode === 'campana' && (
              <div className="pt-4 px-1 space-y-4">
                <div className="space-y-2">
                  <p className="text-[14px] font-bold text-slate-900">Foto de portada</p>
                  <div className="w-full h-36 rounded-2xl bg-slate-100 border border-slate-200/80 overflow-hidden flex items-center justify-center relative">
                    {coverBannerUrl ? (
                      <>
                        <img
                          src={coverBannerUrl}
                          alt="Foto de portada"
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              sections: {
                                ...prev.sections,
                                cover: {
                                  ...prev.sections.cover,
                                  desktopBannerUrl: '',
                                  mobileBannerUrl: '',
                                },
                              },
                            }))
                          }
                          className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer"
                          title="Quitar foto"
                        >
                          <IoCloseOutline className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <IoImageOutline className="w-7 h-7 text-slate-400" />
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setPhotoPickerTarget('cover')}
                      className="py-2.5 px-3 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-900 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <IoImageOutline className="w-4 h-4" />
                      <span>Mis fotos</span>
                    </button>
                    <button
                      type="button"
                      disabled={uploadingKey === 'cover'}
                      onClick={() => coverFileInputRef.current?.click()}
                      className="py-2.5 px-3 rounded-full border border-slate-200 bg-white hover:bg-[#ecfdf5] hover:border-[#164e43]/40 text-[13px] font-semibold text-slate-900 hover:text-[#164e43] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <IoCloudUploadOutline className="w-4 h-4" />
                      <span>{uploadingKey === 'cover' ? 'Subiendo...' : 'Subir una foto'}</span>
                    </button>
                  </div>
                  <input
                    ref={coverFileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        handleUploadAsset(
                          file,
                          'cover',
                          draft.sections.cover.desktopBannerUrl,
                          (url) => {
                            setDraft((prev) => ({
                              ...prev,
                              sections: {
                                ...prev.sections,
                                cover: {
                                  ...prev.sections.cover,
                                  visible: true,
                                  mode: 'campana',
                                  desktopBannerUrl: url,
                                },
                              },
                            }));
                          }
                        );
                      }
                      e.target.value = '';
                    }}
                  />
                </div>

                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <label className="block text-[12.5px] font-bold text-slate-900">Título</label>
                    <input
                      type="text"
                      value={draft.sections.cover.title}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          sections: {
                            ...prev.sections,
                            cover: { ...prev.sections.cover, title: e.target.value },
                          },
                        }))
                      }
                      placeholder="Ej: Nueva colección"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-[13px] text-slate-800 outline-none focus:border-[#164e43]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[12.5px] font-bold text-slate-900">Botón</label>
                    <input
                      type="text"
                      value={draft.sections.cover.ctaText}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          sections: {
                            ...prev.sections,
                            cover: { ...prev.sections.cover, ctaText: e.target.value },
                          },
                        }))
                      }
                      placeholder="Ver catálogo"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-[13px] text-slate-800 outline-none focus:border-[#164e43]"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // ROOT TAB 3: SECCIONES DE LA TIENDA
    // -----------------------------------------------------------------------
    if (tab === 'secciones') {
      const hasAnyCategory =
        draftCategories.length > 0 || activeCategoryNames.length > 0;
      const categoriesVisible = draft.sections.categoriesVisible !== false;
      const bestSellersVisible = Boolean(draft.sections.bestSellersVisible);
      const aboutText = (draft.sections.about?.text || '').trim();
      const resellerText = (draft.sections.reseller?.text || '').trim();
      const howToBuySteps = draft.sections.howToBuy?.steps || [];
      const contactAddress = (draft.sections.contact?.address || '').trim();

      return (
        <div>
          <div className="px-5 pt-5 pb-3 border-b border-slate-100">
            <h2 className="text-[18px] font-bold text-slate-900 tracking-tight">
              Secciones de la tienda
            </h2>
            <p className="text-[13px] font-semibold text-slate-800 mt-3">
              Lo que aparece en la tienda
            </p>
          </div>

          <div className="divide-y divide-slate-100">
            {/* Catálogo */}
            <div className="px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[15px] font-semibold text-slate-900">Catálogo</p>
                <p className="text-[13px] text-slate-500 mt-0.5">siempre aparece</p>
              </div>
              <span className="text-[13px] text-slate-400 shrink-0">siempre</span>
            </div>

            {/* Categorías */}
            <div className="px-5 py-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setDrill('sec-categorias')}
                className="text-left flex-1 min-w-0 cursor-pointer"
              >
                <p className="text-[15px] font-semibold text-slate-900">Categorías</p>
                <p className="text-[13px] text-slate-500 mt-0.5 leading-snug">
                  {hasAnyCategory
                    ? categoriesVisible
                      ? `${Math.max(draftCategories.length, activeCategoryNames.length)} categoría(s) activas`
                      : 'Ocultas en la tienda'
                    : 'Aún no se ve: tus productos todavía no tienen categorías.'}
                </p>
              </button>
              <EmeraldSwitch
                checked={categoriesVisible}
                onChange={(next) => {
                  const prevVal = categoriesVisible;
                  setDraft((prev) => ({
                    ...prev,
                    sections: { ...prev.sections, categoriesVisible: next },
                  }));
                  recordChange(
                    'categoriesVisible',
                    'Categorías',
                    prevVal ? 'Visible' : 'Oculto',
                    next ? 'Visible' : 'Oculto',
                    () =>
                      setDraft((prev) => ({
                        ...prev,
                        sections: { ...prev.sections, categoriesVisible: prevVal },
                      }))
                  );
                }}
                label="Mostrar categorías"
              />
            </div>

            {/* Más vendidos */}
            <div className="px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-semibold text-slate-900">Más vendidos</p>
                <p className="text-[13px] text-slate-500 mt-0.5 leading-snug">
                  {visibleProducts.filter((p) => p.isFeatured).length >= 3
                    ? 'Muestra tus productos destacados arriba del catálogo.'
                    : 'Aún no se ve: aparece sola cuando 3 productos vendan 20 o más en 90 días.'}
                </p>
              </div>
              <EmeraldSwitch
                checked={bestSellersVisible}
                onChange={(next) => {
                  const prevVal = bestSellersVisible;
                  setDraft((prev) => ({
                    ...prev,
                    sections: { ...prev.sections, bestSellersVisible: next },
                  }));
                  recordChange(
                    'bestSellersVisible',
                    'Más vendidos',
                    prevVal ? 'Visible' : 'Oculto',
                    next ? 'Visible' : 'Oculto',
                    () =>
                      setDraft((prev) => ({
                        ...prev,
                        sections: { ...prev.sections, bestSellersVisible: prevVal },
                      }))
                  );
                }}
                label="Mostrar más vendidos"
              />
            </div>

            {/* Nosotros */}
            <div className="px-5 py-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-slate-900">Nosotros</p>
                <p className="text-[13px] text-slate-500 mt-0.5 truncate max-w-[230px]">
                  {aboutText || 'falta escribir'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAboutTextBuf(draft.sections.about?.text || '');
                  setDrill('sec-nosotros');
                }}
                className="text-[13.5px] font-semibold text-[#164e43] underline underline-offset-4 hover:text-[#123e35] shrink-0 cursor-pointer"
              >
                {aboutText ? 'Editar' : 'Escribir'}
              </button>
            </div>

            {/* Sé revendedor */}
            <div className="px-5 py-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-slate-900">Sé revendedor</p>
                <p className="text-[13px] text-slate-500 mt-0.5 truncate max-w-[230px]">
                  {resellerText || 'abre tu WhatsApp'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setResellerTitleBuf(draft.sections.reseller?.title || 'Sé revendedor');
                  setResellerTextBuf(draft.sections.reseller?.text || '');
                  setDrill('sec-revendedor');
                }}
                className="text-[13.5px] font-semibold text-[#164e43] underline underline-offset-4 hover:text-[#123e35] shrink-0 cursor-pointer"
              >
                {resellerText ? 'Editar' : 'Escribir'}
              </button>
            </div>

            {/* Cómo comprar */}
            <div className="px-5 py-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-slate-900">Cómo comprar</p>
                <p className="text-[13px] text-slate-500 mt-0.5">
                  {howToBuySteps.length > 0
                    ? `${howToBuySteps.length} paso(s) configurados`
                    : 'el paso a paso de la compra'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setHowToTitleBuf(draft.sections.howToBuy?.title || 'Cómo comprar');
                  setHowToStepsBuf(
                    draft.sections.howToBuy?.steps?.length
                      ? draft.sections.howToBuy.steps
                      : [{ id: `step-${Date.now()}`, icon: 'search', title: '', description: '' }]
                  );
                  setDrill('sec-como-comprar');
                }}
                className="text-[13.5px] font-semibold text-[#164e43] underline underline-offset-4 hover:text-[#123e35] shrink-0 cursor-pointer"
              >
                {howToBuySteps.length > 0 ? 'Editar' : 'Escribir'}
              </button>
            </div>

            {/* Contacto */}
            <div className="px-5 py-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-slate-900">Contacto</p>
                <p className="text-[13px] text-slate-500 mt-0.5 truncate max-w-[230px]">
                  {contactAddress || 'WhatsApp y dirección de la tienda'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setContactAddressBuf(draft.sections.contact?.address || '');
                  setDrill('sec-contacto');
                }}
                className="text-[13.5px] font-semibold text-[#164e43] underline underline-offset-4 hover:text-[#123e35] shrink-0 cursor-pointer"
              >
                {contactAddress ? 'Editar' : 'Escribir'}
              </button>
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
    { id: 'secciones', label: 'Secciones', Icon: IoLayersOutline },
    { id: 'ajustes', label: 'Ajustes', Icon: IoSettingsOutline },
  ];

  const activeRailLabel = railItems.find((r) => r.id === activeRail)?.label || 'Diseño';

  const publishButtonLabel =
    pendingChangesCount === 1
      ? 'Publicar 1 cambio'
      : `Publicar ${pendingChangesCount} cambios`;

  return (
    <div className="flex flex-col h-[100dvh] w-full bg-white text-slate-900 overflow-hidden">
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
          "MIS FOTOS" STORE GALLERY PICKER MODAL
          =================================================================== */}
      {photoPickerTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPhotoPickerTarget(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[80dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-[15px] font-bold text-slate-900">Mis fotos</h3>
                <p className="text-[12px] text-slate-500">
                  Elige una imagen de tus productos o tienda
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPhotoPickerTarget(null)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1">
              {storeGalleryImages.length === 0 ? (
                <div className="py-10 text-center text-slate-500 text-[13px]">
                  Todavía no tienes fotos cargadas en tus productos. Sube una imagen desde tu dispositivo.
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2.5">
                  {storeGalleryImages.map((imgUrl, idx) => (
                    <button
                      key={`${imgUrl}-${idx}`}
                      type="button"
                      onClick={() => {
                        if (photoPickerTarget === 'cover') {
                          setDraft((prev) => ({
                            ...prev,
                            sections: {
                              ...prev.sections,
                              cover: {
                                ...prev.sections.cover,
                                visible: true,
                                mode: 'campana',
                                desktopBannerUrl: imgUrl,
                              },
                            },
                          }));
                        } else if (photoPickerTarget === 'logo') {
                          setDraft((prev) => ({
                            ...prev,
                            design: { ...prev.design, logoUrl: imgUrl },
                          }));
                        }
                        setPhotoPickerTarget(null);
                        notifyAction('Foto seleccionada');
                      }}
                      className="aspect-square rounded-xl border border-slate-200 overflow-hidden hover:border-2 hover:border-[#164e43] cursor-pointer bg-slate-50"
                    >
                      <img src={imgUrl} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          THEME DECK MODAL
          =================================================================== */}
      <TemplateDeckModal
        open={templateDeckOpen}
        onClose={() => setTemplateDeckOpen(false)}
        settings={settings}
        products={products}
        config={draft}
        categoriesFull={draftCategories}
        dbContext={liveDbContext}
        onApplyTemplate={handleApplyTemplate}
        onSaveCustomTemplate={(name, desc) => handleSaveCustomTemplate(name, desc)}
        onDeleteCustomTemplate={handleDeleteCustomTemplate}
      />
    </div>
  );
};
