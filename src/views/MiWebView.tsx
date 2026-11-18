import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  closestCenter,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ConfiguracionSubTab,
  GroupingMode,
  LayoutBlock,
  MiWebBlock,
  MiWebBlockType,
  MiWebBorderStyle,
  MiWebCardSize,
  MiWebCategoryDisplay,
  MiWebCategorySort,
  MiWebConfig,
  MiWebDbCondition,
  MiWebFontPreset,
  MiWebLiveDbContext,
  MiWebPhotoRatio,
  MiWebProductSort,
  MiWebSectionKey,
  MiWebStorefrontFields,
  MiWebTemplate,
  MiWebTitleCase,
  Product,
  StoreCategoryItem,
  StoreSettings,
} from '../types';
import { colorPalette } from '../mockData';
import {
  applyMiWebPreset,
  applyTemplateToConfig,
  BLOCK_LIBRARY_CATALOG,
  BUILT_IN_TEMPLATES,
  computeMiWebReadiness,
  countMiWebPendingChanges,
  createDefaultBlocks,
  createDefaultMiWebConfig,
  DEFAULT_STOREFRONT_FIELDS,
  evaluateBlockDbStatus,
  MI_WEB_FONT_OPTIONS,
} from './miweb/miWebUtils';
import type { Data as PuckData } from '@measured/puck';
import { MiWebPuckEditor } from './miweb/MiWebPuckEditor';
import {
  applyAiFillToPuckData,
  applyTemplateWithPuck,
  miWebConfigToPuckData,
  syncPuckDataToMiWebConfig,
} from './miweb/puckAdapter';
import { StorefrontRenderer } from './miweb/StorefrontRenderer';
import {
  fetchMiWebLiveContextApi,
  generateMiWebAiFillApi,
  publishMiWebApi,
  saveMiWebCategoriesApi,
  updateMiWebOrderFieldApi,
} from '../services/miWebService';
import { uploadImageToR2 } from '../services/r2Service';
import { notifyAction } from '../components/ActionToast';
import {
  IoAddCircleOutline,
  IoArrowDownCircleOutline,
  IoArrowUpCircleOutline,
  IoCheckmarkCircle,
  IoCheckmarkOutline,
  IoChevronBackOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoCloudUploadOutline,
  IoColorPaletteOutline,
  IoCopyOutline,
  IoEyeOffOutline,
  IoEyeOutline,
  IoGlobeOutline,
  IoHelpCircleOutline,
  IoInformationCircleOutline,
  IoLayersOutline,
  IoOpenOutline,
  IoPhonePortraitOutline,
  IoRefreshOutline,
  IoSettingsOutline,
  IoSparklesOutline,
  IoStorefrontOutline,
  IoTrashOutline,
} from '../components/Icons';

type RailTab = 'secciones' | 'diseno' | 'ajustes';
type SettingsDrill =
  | null
  | 'url'
  | 'domain'
  | 'channels'
  | 'checkout'
  | 'product-sort'
  | 'categories-manager'
  | 'store-data'
  | 'pause-web';

interface MiWebViewProps {
  settings: StoreSettings;
  products: Product[];
  categories: string[];
  onUpdateSettings: (newSettings: StoreSettings) => void | Promise<boolean | void>;
  onBackToHome: () => void;
  onNavigateToSettings: (subTab: ConfiguracionSubTab) => void;
  onOpenHelp?: () => void;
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

const DragGripIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <circle cx="9" cy="6" r="1.5" />
    <circle cx="15" cy="6" r="1.5" />
    <circle cx="9" cy="12" r="1.5" />
    <circle cx="15" cy="12" r="1.5" />
    <circle cx="9" cy="18" r="1.5" />
    <circle cx="15" cy="18" r="1.5" />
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
    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
      checked ? 'bg-[#164e43]' : 'bg-slate-200'
    }`}
  >
    <span
      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
        checked ? 'translate-x-4.5' : 'translate-x-0.5'
      }`}
    />
  </button>
);

interface SortableBlockCardProps {
  block: MiWebBlock;
  isSelected: boolean;
  dbEval: { visible: boolean; reason: string; tone: 'emerald' | 'amber' | 'slate' };
  onSelect: () => void;
  onToggleEnabled: (next: boolean) => void;
}

const SortableBlockCard: React.FC<SortableBlockCardProps> = ({
  block,
  isSelected,
  dbEval,
  onSelect,
  onToggleEnabled,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: block.id,
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 20 : undefined,
  };

  const badgeTone =
    dbEval.tone === 'emerald'
      ? 'bg-[#ecfdf5] text-[#164e43] border-emerald-200/80'
      : dbEval.tone === 'amber'
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-slate-100 text-slate-500 border-slate-200';

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onSelect}
      className={`p-3 rounded-xl border bg-white flex items-center gap-2.5 cursor-pointer transition-all ${
        isDragging
          ? 'shadow-lg border-[#164e43] opacity-90'
          : isSelected
            ? 'border-[#164e43] ring-1 ring-[#164e43]/25 bg-[#f0fdf4]/40'
            : 'border-slate-200 hover:border-[#164e43]/45'
      }`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        onClick={(e) => e.stopPropagation()}
        className="p-1 text-slate-400 hover:text-slate-700 cursor-grab active:cursor-grabbing shrink-0 touch-none"
        title="Arrastrar para reordenar"
      >
        <DragGripIcon className="w-4 h-4" />
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[12.5px] font-bold text-slate-900 truncate">{block.label}</span>
        </div>
        <span
          className={`mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold leading-none ${badgeTone}`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              dbEval.tone === 'emerald'
                ? 'bg-emerald-500'
                : dbEval.tone === 'amber'
                  ? 'bg-amber-500'
                  : 'bg-slate-400'
            }`}
          />
          <span className="truncate max-w-[175px]">{dbEval.reason}</span>
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <EmeraldSwitch
          checked={block.enabled}
          label={`Activar ${block.label}`}
          onChange={onToggleEnabled}
        />
        <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
      </div>
    </div>
  );
};

const PRODUCT_SORT_OPTIONS: Array<{ id: MiWebProductSort; label: string }> = [
  { id: 'relevancia', label: 'Relevancia' },
  { id: 'mas_recientes', label: 'Más recientes' },
  { id: 'mas_vendidos', label: 'Más vendidos' },
  { id: 'manual', label: 'Ordenar a mano' },
  { id: 'menor_precio', label: 'Menor precio' },
  { id: 'mayor_precio', label: 'Mayor precio' },
  { id: 'nombre', label: 'Por nombre (A-Z)' },
];

export const MiWebView: React.FC<MiWebViewProps> = ({
  settings,
  products,
  categories,
  onUpdateSettings,
  onBackToHome,
  onNavigateToSettings,
  onOpenHelp,
}) => {
  const [draft, setDraft] = useState<MiWebConfig>(() => createDefaultMiWebConfig(settings));
  const [draftSlug, setDraftSlug] = useState<string>(settings.username || '');
  const [editingSlug, setEditingSlug] = useState<boolean>(false);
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

  // Sync if store switches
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
      setPuckSessionKey((k) => k + 1);
    }
  }, [settings.id]);

  // UI Navigation states
  const [viewport, setViewport] = useState<'mobile' | 'desktop'>('mobile');
  const [activeRail, setActiveRail] = useState<RailTab | null>('secciones');
  const [mobileSheetTab, setMobileSheetTab] = useState<RailTab | null>(null);
  const [mobilePuckOpen, setMobilePuckOpen] = useState<boolean>(false);
  const [puckSessionKey, setPuckSessionKey] = useState<number>(0);
  const [selectedSectionEditor, setSelectedSectionEditor] = useState<MiWebSectionKey | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [seccionesSubTab, setSeccionesSubTab] = useState<'bloques' | 'plantillas'>('bloques');
  const [showBlockLibrary, setShowBlockLibrary] = useState<boolean>(false);
  const [newTemplateName, setNewTemplateName] = useState<string>('');
  const [newTemplateDesc, setNewTemplateDesc] = useState<string>('');
  const [liveDbContext, setLiveDbContext] = useState<MiWebLiveDbContext | null>(null);
  const [loadingDbContext, setLoadingDbContext] = useState<boolean>(false);
  const [savingFieldId, setSavingFieldId] = useState<string | null>(null);
  const [settingsDrill, setSettingsDrill] = useState<SettingsDrill>(null);
  const [fontTarget, setFontTarget] = useState<'title' | 'body'>('title');
  const [isReadinessOpen, setIsReadinessOpen] = useState(false);
  const [showSectionHint, setShowSectionHint] = useState(true);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isAiFilling, setIsAiFilling] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const refreshLiveDbContext = useCallback(async () => {
    const slug = settings.username;
    if (!slug) return;
    setLoadingDbContext(true);
    try {
      const res = await fetchMiWebLiveContextApi(slug);
      if (res.success && res.context) {
        setLiveDbContext(res.context);
      }
    } finally {
      setLoadingDbContext(false);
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

  const handleDragEndBlock = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = activeBlocks.findIndex((b) => b.id === active.id);
    const newIndex = activeBlocks.findIndex((b) => b.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const reordered = arrayMove(activeBlocks, oldIndex, newIndex);
    setDraft((prev) => ({ ...prev, blocks: reordered }));
  };

  const handleAddBlockFromLibrary = (item: (typeof BLOCK_LIBRARY_CATALOG)[number]) => {
    const nextBlock: MiWebBlock = {
      id: `blk-${item.type}-${Date.now()}`,
      type: item.type,
      label: item.label,
      enabled: true,
      dbBinding: { ...item.defaultBinding },
      props: item.defaultProps ? { ...item.defaultProps } : {},
    };
    setDraft((prev) => {
      const base = prev.blocks && prev.blocks.length > 0 ? prev.blocks : createDefaultBlocks(settings);
      return { ...prev, blocks: [...base, nextBlock] };
    });
    setSelectedBlockId(nextBlock.id);
    setShowBlockLibrary(false);
    notifyAction(`Bloque "${item.label}" añadido`);
  };

  const handleUpdateBlock = (blockId: string, updater: (prev: MiWebBlock) => MiWebBlock) => {
    setDraft((prev) => {
      const base = prev.blocks && prev.blocks.length > 0 ? prev.blocks : createDefaultBlocks(settings);
      return {
        ...prev,
        blocks: base.map((b) => (b.id === blockId ? updater(b) : b)),
      };
    });
  };

  const handleRemoveBlock = (blockId: string) => {
    setDraft((prev) => {
      const base = prev.blocks && prev.blocks.length > 0 ? prev.blocks : createDefaultBlocks(settings);
      return { ...prev, blocks: base.filter((b) => b.id !== blockId) };
    });
    setSelectedBlockId(null);
    notifyAction('Bloque eliminado del lienzo');
  };

  const handlePuckDataChange = useCallback((nextPuckData: PuckData) => {
    setDraft((prev) => syncPuckDataToMiWebConfig(prev, nextPuckData));
  }, []);

  const handleApplyTemplate = (tpl: MiWebTemplate) => {
    setDraft((prev) => applyTemplateWithPuck(prev, tpl, settings));
    setSelectedBlockId(null);
    setPuckSessionKey((k) => k + 1);
    notifyAction(`Plantilla "${tpl.name}" aplicada`);
  };

  const handleSaveCustomTemplate = (
    customName?: string,
    customDesc?: string,
    customPuckData?: PuckData
  ) => {
    const cleanName = (customName ?? newTemplateName).trim();
    if (!cleanName) {
      notifyAction('Escribe un nombre para tu plantilla', 'error');
      return;
    }
    const resolvedDesc = (customDesc ?? newTemplateDesc).trim();
    const effectivePuck = customPuckData || miWebConfigToPuckData(draft, settings);
    const syncedDraft = syncPuckDataToMiWebConfig(draft, effectivePuck);
    const newTpl: MiWebTemplate = {
      id: `tpl-custom-${Date.now()}`,
      name: cleanName,
      description:
        resolvedDesc ||
        `${effectivePuck.content.length} bloques · ${
          draft.display.layoutBlock === 'vertical' ? 'Vertical' : 'Horizontal'
        }`,
      isBuiltIn: false,
      createdAt: new Date().toISOString(),
      configSnapshot: {
        blocks: JSON.parse(JSON.stringify(activeBlocks)),
        puckData: syncedDraft.puckData
          ? JSON.parse(JSON.stringify(syncedDraft.puckData))
          : null,
        design: {
          borders: draft.design.borders,
          titleFont: draft.design.titleFont,
          bodyFont: draft.design.bodyFont,
        },
        display: {
          groupingMode: draft.display.groupingMode,
          groupBySubcategory: draft.display.groupBySubcategory,
          layoutBlock: draft.display.layoutBlock,
          cardSize: draft.display.cardSize,
          photoRatio: draft.display.photoRatio,
          categoryDisplay: draft.display.categoryDisplay,
        },
        storefrontFields: { ...currentStorefrontFields },
      },
    };
    setDraft((prev) => ({
      ...prev,
      puckData: syncedDraft.puckData,
      activeTemplateId: newTpl.id,
      savedTemplates: [newTpl, ...(prev.savedTemplates || [])],
    }));
    if (customName === undefined) {
      setNewTemplateName('');
      setNewTemplateDesc('');
    }
    notifyAction(`Plantilla "${cleanName}" guardada`);
  };

  const handleDeleteCustomTemplate = (templateId: string) => {
    setDraft((prev) => ({
      ...prev,
      savedTemplates: (prev.savedTemplates || []).filter((t) => t.id !== templateId),
    }));
    notifyAction('Plantilla eliminada');
  };

  const handleToggleOrderFieldDb = async (
    fieldId: string,
    patch: { isActive?: boolean; isRequired?: boolean }
  ) => {
    const slug = settings.username;
    if (!slug) return;
    setSavingFieldId(fieldId);
    try {
      const res = await updateMiWebOrderFieldApi({
        storeSlug: slug,
        fieldId,
        ...patch,
      });
      if (res.success && res.orderFields) {
        setLiveDbContext((prev) =>
          prev ? { ...prev, orderFields: res.orderFields! } : prev
        );
        notifyAction('Campo de pedido actualizado en BD');
      } else {
        notifyAction(res.error || 'No se pudo actualizar el campo.', 'error');
      }
    } finally {
      setSavingFieldId(null);
    }
  };

  const currentPanelTab = activeRail || mobileSheetTab || 'secciones';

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

  const readiness = useMemo(
    () =>
      computeMiWebReadiness(
        draft,
        {
          ...settings,
          businessName: draftBusinessName,
          whatsappNumber: draftWhatsapp,
          logoUrl: draft.design.logoUrl || settings.logoUrl,
        },
        products.filter((p) => !p.isArchived && p.productType !== 'Oculto:').length
      ),
    [draft, settings, draftBusinessName, draftWhatsapp, products]
  );

  const activeSlug = (draftSlug || settings.username || 'tienda').trim().toLowerCase();
  const fullPublicUrl = `https://lidini.com/${encodeURIComponent(activeSlug)}`;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(fullPublicUrl);
      notifyAction('Enlace de tu web copiado');
    } catch {
      notifyAction('Copia este enlace: ' + fullPublicUrl);
    }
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

  const handleMoveSection = (index: number, delta: -1 | 1) => {
    const nextOrder = [...draft.sectionOrder];
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= nextOrder.length) return;
    [nextOrder[index], nextOrder[targetIdx]] = [nextOrder[targetIdx], nextOrder[index]];
    setDraft((prev) => ({ ...prev, sectionOrder: nextOrder }));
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
      setDraft((prev) => {
        const nextWithSections: MiWebConfig = {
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
        };
        const nextPuck = applyAiFillToPuckData(
          miWebConfigToPuckData(nextWithSections, settings),
          g
        );
        return syncPuckDataToMiWebConfig(nextWithSections, nextPuck);
      });
      setPuckSessionKey((k) => k + 1);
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
        await saveMiWebCategoriesApi(res.newUsername || targetSlug, draftCategories);
        setCategoriesDirty(false);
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
      refreshLiveDbContext();
      notifyAction('¡Tu web ha sido publicada correctamente!');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleSelectSectionFromCanvas = (section: MiWebSectionKey) => {
    setShowSectionHint(false);
    setSelectedSectionEditor(section);
    setSelectedBlockId(null);
    setSettingsDrill(null);
    setActiveRail('secciones');
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setMobileSheetTab('secciones');
    }
  };

  const handleSelectBlockFromCanvas = (blk: MiWebBlock) => {
    setShowSectionHint(false);
    setSelectedSectionEditor(null);
    setSelectedBlockId(blk.id);
    setSeccionesSubTab('bloques');
    setSettingsDrill(null);
    setActiveRail('secciones');
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setMobileSheetTab('secciones');
    }
  };

  const activeDeliveryTypesCount = useMemo(
    () =>
      (settings.shippingZones || [])
        .filter((z) => z.isActive)
        .flatMap((z) => z.deliveryTypes.filter((d) => d.isReady !== false)).length,
    [settings.shippingZones]
  );

  // =========================================================================
  // RENDER RIGHT INSPECTOR / MOBILE DRAWER CONTENT
  // =========================================================================
  const renderInspectorContent = (tab: RailTab, isMobileSheet: boolean) => {
    const closeInspector = () => {
      if (isMobileSheet) {
        setMobileSheetTab(null);
      } else {
        setActiveRail(null);
      }
      setSelectedSectionEditor(null);
      setSelectedBlockId(null);
      setSettingsDrill(null);
    };

    // ------------------- SECCIONES -------------------
    if (tab === 'secciones') {
      const editedBlock = selectedBlockId
        ? activeBlocks.find((b) => b.id === selectedBlockId) || null
        : null;

      if (editedBlock) {
        const evalResult = evaluateBlockDbStatus(editedBlock, liveDbContext, settings, products);
        const canRemove = editedBlock.type !== 'store_header';
        const bProps = editedBlock.props || {};
        const updateProps = (patch: Partial<NonNullable<MiWebBlock['props']>>) =>
          handleUpdateBlock(editedBlock.id, (prev) => ({
            ...prev,
            props: { ...(prev.props || {}), ...patch },
          }));

        return (
          <div className="p-4 space-y-4 text-[13px] text-slate-900">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedBlockId(null)}
                className="inline-flex items-center gap-1.5 font-bold text-slate-900 hover:text-[#164e43] cursor-pointer min-w-0"
              >
                <span className="w-7 h-7 rounded-lg bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                  <IoChevronBackOutline className="w-4 h-4" />
                </span>
                <span className="truncate">{editedBlock.label}</span>
              </button>
              <button
                type="button"
                onClick={closeInspector}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
              >
                <IoCloseOutline className="w-4.5 h-4.5" />
              </button>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-slate-50/60">
              <div>
                <p className="font-semibold">Bloque habilitado</p>
                <p className="text-[11px] text-slate-500">{evalResult.reason}</p>
              </div>
              <EmeraldSwitch
                checked={editedBlock.enabled}
                onChange={(v) => handleUpdateBlock(editedBlock.id, (p) => ({ ...p, enabled: v }))}
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                Nombre interno del bloque
              </label>
              <input
                type="text"
                value={editedBlock.label}
                onChange={(e) =>
                  handleUpdateBlock(editedBlock.id, (p) => ({ ...p, label: e.target.value }))
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12.5px] outline-none focus:border-[#164e43]"
              />
            </div>

            {/* DB Automation Card */}
            <div className="p-3 rounded-xl border border-emerald-200/80 bg-[#f0fdf4]/70 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#164e43]">
                  Automatización con Base de Datos
                </span>
                <button
                  type="button"
                  onClick={refreshLiveDbContext}
                  className="text-[11px] font-semibold text-[#164e43] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <IoRefreshOutline className={`w-3.5 h-3.5 ${loadingDbContext ? 'animate-spin' : ''}`} />
                  <span>Sincronizar</span>
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Regla de activación automática
                </label>
                <select
                  value={editedBlock.dbBinding?.condition || 'always'}
                  onChange={(e) =>
                    handleUpdateBlock(editedBlock.id, (p) => ({
                      ...p,
                      dbBinding: {
                        ...p.dbBinding,
                        condition: e.target.value as MiWebDbCondition,
                      },
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[12px] outline-none focus:border-[#164e43]"
                >
                  <option value="always">Siempre visible mientras esté habilitado</option>
                  <option value="if_featured_products">Si existen productos Destacados en BD</option>
                  <option value="if_promotions_active">Si hay Promociones o Cupones activos en BD</option>
                  <option value="if_shipping_active">Si hay Zonas de Envío / Pagos en BD</option>
                  <option value="if_store_open">Solo cuando la tienda esté Abierta (Horario BD)</option>
                  <option value="has_records">Si el filtro tiene productos en BD</option>
                </select>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11.5px] font-medium text-slate-700">
                  Auto-ocultar si la BD está vacía
                </span>
                <EmeraldSwitch
                  checked={Boolean(editedBlock.dbBinding?.autoHideIfEmpty)}
                  onChange={(v) =>
                    handleUpdateBlock(editedBlock.id, (p) => ({
                      ...p,
                      dbBinding: { ...p.dbBinding, autoHideIfEmpty: v },
                    }))
                  }
                />
              </div>
            </div>

            {/* Specific Props Editors by Block Type */}
            {editedBlock.type === 'store_header' && (
              <div className="space-y-2 pt-1">
                <p className="text-[11.5px] font-bold text-slate-500 uppercase tracking-wider">
                  Campos visibles en cabecera
                </p>
                {[
                  { key: 'showStatusBadge' as const, label: 'Estado horario BD (Abierto ahora / 24h)' },
                  { key: 'showDescription' as const, label: 'Descripción de tienda' },
                  { key: 'showLocation' as const, label: 'Ubicación / País en tarjeta' },
                  { key: 'showWhatsappButton' as const, label: 'Botón flotante WhatsApp' },
                  { key: 'showDarkModeToggle' as const, label: 'Switch Modo Oscuro para visitante' },
                ].map((f) => {
                  const isOn = bProps[f.key] ?? currentStorefrontFields[f.key];
                  return (
                    <div
                      key={f.key}
                      className="p-2.5 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2"
                    >
                      <span className="text-[12px] font-medium text-slate-800">{f.label}</span>
                      <EmeraldSwitch
                        checked={isOn}
                        onChange={(v) => {
                          updateProps({ [f.key]: v });
                          setDraft((prev) => ({
                            ...prev,
                            storefrontFields: { ...currentStorefrontFields, [f.key]: v },
                          }));
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            )}

            {editedBlock.type === 'announcement_bar' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                    Etiqueta (opcional)
                  </label>
                  <input
                    type="text"
                    value={bProps.badge ?? draft.sections.announcement.badge ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateProps({ badge: val });
                      setDraft((prev) => ({
                        ...prev,
                        sections: {
                          ...prev.sections,
                          announcement: { ...prev.sections.announcement, badge: val },
                        },
                      }));
                    }}
                    placeholder="Ej: NUEVO · ENVÍO GRATIS"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12.5px] outline-none focus:border-[#164e43]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                    Mensaje del aviso
                  </label>
                  <textarea
                    rows={2}
                    value={bProps.title ?? draft.sections.announcement.text}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateProps({ title: val });
                      setDraft((prev) => ({
                        ...prev,
                        sections: {
                          ...prev.sections,
                          announcement: { ...prev.sections.announcement, text: val },
                        },
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12.5px] resize-none outline-none focus:border-[#164e43]"
                  />
                </div>
              </div>
            )}

            {editedBlock.type === 'promo_banner' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                    Título de la banda
                  </label>
                  <input
                    type="text"
                    value={bProps.title || ''}
                    onChange={(e) => updateProps({ title: e.target.value })}
                    placeholder="Promociones vigentes"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12.5px]"
                  />
                </div>
                <div className="p-2.5 rounded-xl border border-slate-200 bg-white flex items-center justify-between">
                  <span className="text-[12px] font-medium">Permitir cupones BD en el carrito</span>
                  <EmeraldSwitch
                    checked={bProps.allowCouponsInCart ?? currentStorefrontFields.allowCouponsInCart}
                    onChange={(v) => {
                      updateProps({ allowCouponsInCart: v });
                      setDraft((prev) => ({
                        ...prev,
                        storefrontFields: { ...currentStorefrontFields, allowCouponsInCart: v },
                      }));
                    }}
                  />
                </div>
                {liveDbContext && (
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
                    <p className="font-bold text-slate-800">Resumen BD actual:</p>
                    <p>Promociones activas: {liveDbContext.promotions.activeCount}</p>
                    <p>
                      Cupones activos: {liveDbContext.coupons.activeCount}{' '}
                      {liveDbContext.coupons.codes.length > 0 &&
                        `(${liveDbContext.coupons.codes.join(', ')})`}
                    </p>
                  </div>
                )}
              </div>
            )}

            {editedBlock.type === 'featured_carousel' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                    Título del carrusel
                  </label>
                  <input
                    type="text"
                    value={bProps.title ?? 'Destacado'}
                    onChange={(e) => updateProps({ title: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12.5px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                    Máximo de productos destacados
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={24}
                    value={editedBlock.dbBinding.maxItems ?? 10}
                    onChange={(e) =>
                      handleUpdateBlock(editedBlock.id, (p) => ({
                        ...p,
                        dbBinding: {
                          ...p.dbBinding,
                          maxItems: Math.max(2, Number(e.target.value) || 10),
                        },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12.5px]"
                  />
                </div>
              </div>
            )}

            {editedBlock.type === 'catalog_grid' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                    Columnas en laptop / computadora
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([2, 3, 4] as const).map((cols) => {
                      const activeCols =
                        bProps.columnsDesktop || currentStorefrontFields.desktopColumns || 4;
                      return (
                        <button
                          key={cols}
                          type="button"
                          onClick={() => {
                            updateProps({ columnsDesktop: cols });
                            setDraft((prev) => ({
                              ...prev,
                              storefrontFields: { ...currentStorefrontFields, desktopColumns: cols },
                            }));
                          }}
                          className={`py-2 rounded-lg border text-[12px] font-bold cursor-pointer ${
                            activeCols === cols
                              ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          {cols} columnas
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                    Filtrar categoría específica (BD)
                  </label>
                  <select
                    value={editedBlock.dbBinding.filterCategory || ''}
                    onChange={(e) =>
                      handleUpdateBlock(editedBlock.id, (p) => ({
                        ...p,
                        dbBinding: {
                          ...p.dbBinding,
                          filterCategory: e.target.value || undefined,
                        },
                      }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-[12px]"
                  >
                    <option value="">Todas las categorías visibles</option>
                    {draftCategories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-2.5 rounded-xl border border-slate-200 bg-white flex items-center justify-between">
                  <span className="text-[12px] font-medium">Solo productos con descuento BD</span>
                  <EmeraldSwitch
                    checked={Boolean(editedBlock.dbBinding.onlyDiscounted)}
                    onChange={(v) =>
                      handleUpdateBlock(editedBlock.id, (p) => ({
                        ...p,
                        dbBinding: { ...p.dbBinding, onlyDiscounted: v },
                      }))
                    }
                  />
                </div>

                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider pt-1">
                  Campos visibles en tarjetas
                </p>
                {[
                  { key: 'showBadges' as const, label: 'Badges (Nuevo, % DTO, A consultar)' },
                  { key: 'showPreviousPrice' as const, label: 'Precio anterior tachado' },
                  { key: 'showStockWarning' as const, label: 'Alertas de stock bajo / Sin stock' },
                  { key: 'showShortDescription' as const, label: 'Descripción breve del producto' },
                  { key: 'showCategoryThumb' as const, label: 'Miniatura difuminada en encabezado' },
                ].map((f) => {
                  const val = currentStorefrontFields[f.key];
                  return (
                    <div
                      key={f.key}
                      className="p-2.5 rounded-xl border border-slate-200 bg-white flex items-center justify-between"
                    >
                      <span className="text-[12px] font-medium">{f.label}</span>
                      <EmeraldSwitch
                        checked={val}
                        onChange={(v) => {
                          setDraft((prev) => ({
                            ...prev,
                            storefrontFields: { ...currentStorefrontFields, [f.key]: v },
                          }));
                          if (f.key === 'showBadges' || f.key === 'showPreviousPrice' || f.key === 'showStockWarning') {
                            updateProps({ [f.key]: v });
                          }
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            )}

            {editedBlock.type === 'custom_hero' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">Etiqueta</label>
                  <input
                    type="text"
                    value={bProps.badge || ''}
                    onChange={(e) => updateProps({ badge: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12.5px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">Título</label>
                  <input
                    type="text"
                    value={bProps.title || ''}
                    onChange={(e) => updateProps({ title: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12.5px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">Subtítulo</label>
                  <textarea
                    rows={2}
                    value={bProps.subtitle || ''}
                    onChange={(e) => updateProps({ subtitle: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12.5px] resize-none"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">Texto botón CTA</label>
                  <input
                    type="text"
                    value={bProps.ctaText || ''}
                    onChange={(e) => updateProps({ ctaText: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12.5px]"
                  />
                </div>
              </div>
            )}

            {editedBlock.type === 'promises_grid' && (
              <div className="space-y-2.5">
                {draft.sections.promises.items.map((item, idx) => (
                  <div key={item.id} className="p-2.5 rounded-xl border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-500">Promesa {idx + 1}</span>
                      <select
                        value={item.icon}
                        onChange={(e) => {
                          const nextItems = [...draft.sections.promises.items];
                          nextItems[idx] = { ...item, icon: e.target.value as any };
                          setDraft((prev) => ({
                            ...prev,
                            sections: {
                              ...prev.sections,
                              promises: { ...prev.sections.promises, items: nextItems },
                            },
                          }));
                        }}
                        className="text-[11px] border border-slate-200 rounded px-1.5 py-0.5 bg-white"
                      >
                        <option value="shipping">Envío</option>
                        <option value="whatsapp">WhatsApp</option>
                        <option value="shield">Seguridad</option>
                        <option value="sparkles">Calidad</option>
                      </select>
                    </div>
                    <input
                      type="text"
                      value={item.title}
                      onChange={(e) => {
                        const nextItems = [...draft.sections.promises.items];
                        nextItems[idx] = { ...item, title: e.target.value };
                        setDraft((prev) => ({
                          ...prev,
                          sections: {
                            ...prev.sections,
                            promises: { ...prev.sections.promises, items: nextItems },
                          },
                        }));
                      }}
                      className="w-full px-2.5 py-1 rounded-lg border border-slate-200 text-[12px] font-semibold"
                    />
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) => {
                        const nextItems = [...draft.sections.promises.items];
                        nextItems[idx] = { ...item, description: e.target.value };
                        setDraft((prev) => ({
                          ...prev,
                          sections: {
                            ...prev.sections,
                            promises: { ...prev.sections.promises, items: nextItems },
                          },
                        }));
                      }}
                      className="w-full px-2.5 py-1 rounded-lg border border-slate-200 text-[11.5px]"
                    />
                  </div>
                ))}
              </div>
            )}

            {canRemove && (
              <button
                type="button"
                onClick={() => handleRemoveBlock(editedBlock.id)}
                className="w-full py-2.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-[12px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <IoTrashOutline className="w-4 h-4" />
                <span>Eliminar este bloque</span>
              </button>
            )}
          </div>
        );
      }

      if (selectedSectionEditor === 'cover') {
        return (
          <div className="p-4 space-y-4 text-[13px] text-slate-900">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedSectionEditor(null)}
                className="inline-flex items-center gap-1.5 font-bold text-slate-900 hover:text-[#164e43] cursor-pointer"
              >
                <span className="w-7 h-7 rounded-lg bg-[#ecfdf5] text-[#164e43] flex items-center justify-center">
                  <IoChevronBackOutline className="w-4 h-4" />
                </span>
                <span>Portada</span>
              </button>
              <button type="button" onClick={closeInspector} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <IoCloseOutline className="w-4.5 h-4.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <span className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Imagen computadora
                </span>
                <label className="block border border-dashed border-slate-300 rounded-xl h-20 overflow-hidden cursor-pointer hover:border-[#164e43] relative bg-slate-50">
                  {draft.sections.cover.desktopBannerUrl ? (
                    <img
                      src={draft.sections.cover.desktopBannerUrl}
                      alt="Portada desktop"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-[11px] text-slate-500 gap-1">
                      <IoCloudUploadOutline className="w-4 h-4" />
                      <span>{uploadingKey === 'cover-desktop' ? 'Subiendo...' : 'Subir'}</span>
                    </div>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      handleUploadAsset(
                        f,
                        'cover-desktop',
                        draft.sections.cover.desktopBannerUrl,
                        (url) =>
                          setDraft((prev) => ({
                            ...prev,
                            sections: {
                              ...prev.sections,
                              cover: { ...prev.sections.cover, desktopBannerUrl: url, visible: true },
                            },
                          }))
                      );
                    }}
                  />
                </label>
              </div>
              <div>
                <span className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Imagen celular
                </span>
                <label className="block border border-dashed border-slate-300 rounded-xl h-20 overflow-hidden cursor-pointer hover:border-[#164e43] relative bg-slate-50">
                  {draft.sections.cover.mobileBannerUrl ? (
                    <img
                      src={draft.sections.cover.mobileBannerUrl}
                      alt="Portada móvil"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-[11px] text-slate-500 gap-1">
                      <IoCloudUploadOutline className="w-4 h-4" />
                      <span>{uploadingKey === 'cover-mobile' ? 'Subiendo...' : 'Subir'}</span>
                    </div>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      handleUploadAsset(
                        f,
                        'cover-mobile',
                        draft.sections.cover.mobileBannerUrl,
                        (url) =>
                          setDraft((prev) => ({
                            ...prev,
                            sections: {
                              ...prev.sections,
                              cover: { ...prev.sections.cover, mobileBannerUrl: url, visible: true },
                            },
                          }))
                      );
                    }}
                  />
                </label>
              </div>
            </div>
          </div>
        );
      }

      // Main Constructor: Bloques (DnD + DB reactivity) | Plantillas flexibles
      return (
        <div className="p-4 space-y-4 text-slate-900">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-bold">Constructor Web</h3>
              <p className="text-[11.5px] text-slate-500 mt-0.5">
                Bloques conectados a BD y plantillas flexibles.
              </p>
            </div>
            <button
              type="button"
              onClick={closeInspector}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <IoCloseOutline className="w-4.5 h-4.5" />
            </button>
          </div>

          {isMobileSheet && (
            <button
              type="button"
              onClick={() => {
                setMobileSheetTab(null);
                setMobilePuckOpen(true);
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12.5px] font-bold flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              <IoLayersOutline className="w-4 h-4" />
              <span>Abrir Editor Visual (Puck)</span>
            </button>
          )}

          {/* Sub-Tabs: Bloques vs Plantillas */}
          <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 text-[12px] font-bold">
            <button
              type="button"
              onClick={() => setSeccionesSubTab('bloques')}
              className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                seccionesSubTab === 'bloques'
                  ? 'bg-white text-[#164e43] shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Bloques ({activeBlocks.length})
            </button>
            <button
              type="button"
              onClick={() => setSeccionesSubTab('plantillas')}
              className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                seccionesSubTab === 'plantillas'
                  ? 'bg-white text-[#164e43] shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Plantillas
            </button>
          </div>

          {seccionesSubTab === 'bloques' ? (
            <div className="space-y-3">
              {/* Live DB Telemetry Strip */}
              <div className="p-2.5 rounded-xl bg-[#f0fdf4] border border-emerald-200/80 flex items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[#164e43] font-semibold">
                  <span>{liveDbContext?.products.available ?? products.length} prod.</span>
                  <span>· {liveDbContext?.products.featured ?? 0} dest.</span>
                  <span>
                    · {(liveDbContext?.promotions.activeCount ?? 0) + (liveDbContext?.coupons.activeCount ?? 0)} promos
                  </span>
                </div>
                <button
                  type="button"
                  onClick={refreshLiveDbContext}
                  title="Actualizar desde base de datos"
                  className="p-1 rounded-lg hover:bg-emerald-100 text-[#164e43] cursor-pointer shrink-0"
                >
                  <IoRefreshOutline className={`w-3.5 h-3.5 ${loadingDbContext ? 'animate-spin' : ''}`} />
                </button>
              </div>

              <button
                type="button"
                onClick={handleAiFill}
                disabled={isAiFilling}
                className="w-full py-2.5 px-4 rounded-xl bg-[#062019] hover:bg-[#123e35] text-white text-[12.5px] font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer disabled:opacity-70"
              >
                <IoSparklesOutline className="w-4 h-4 text-emerald-300" />
                <span>{isAiFilling ? 'Generando textos...' : 'Rellenar textos con IA'}</span>
              </button>

              {/* Draggable @dnd-kit Block List */}
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEndBlock}
              >
                <SortableContext
                  items={activeBlocks.map((b) => b.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-2">
                    {activeBlocks.map((blk) => (
                      <SortableBlockCard
                        key={blk.id}
                        block={blk}
                        isSelected={selectedBlockId === blk.id}
                        dbEval={evaluateBlockDbStatus(blk, liveDbContext, settings, products)}
                        onSelect={() => setSelectedBlockId(blk.id)}
                        onToggleEnabled={(v) =>
                          handleUpdateBlock(blk.id, (prev) => ({ ...prev, enabled: v }))
                        }
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>

              {/* Add Block Drawer / Library */}
              <button
                type="button"
                onClick={() => setShowBlockLibrary((s) => !s)}
                className="w-full py-2.5 px-3 rounded-xl border-2 border-dashed border-[#164e43]/35 hover:border-[#164e43] text-[#164e43] bg-[#ecfdf5]/40 text-[12.5px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <IoAddCircleOutline className="w-4.5 h-4.5" />
                <span>{showBlockLibrary ? 'Cerrar biblioteca de bloques' : 'Agregar bloque con BD'}</span>
              </button>

              {showBlockLibrary && (
                <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Biblioteca de bloques flexibles
                  </p>
                  {BLOCK_LIBRARY_CATALOG.map((item) => (
                    <button
                      key={item.type + item.label}
                      type="button"
                      onClick={() => handleAddBlockFromLibrary(item)}
                      className="w-full p-2.5 rounded-xl border border-slate-200 bg-white hover:border-[#164e43] text-left cursor-pointer transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-bold text-slate-900">{item.label}</span>
                        <span className="text-[11px] font-bold text-[#164e43]">+ Añadir</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        {item.description}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Plantillas Flexibles */
            <div className="space-y-4">
              {/* Save Current As Custom Template */}
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                <p className="text-[12px] font-bold text-slate-800">
                  Guardar diseño actual como plantilla
                </p>
                <input
                  type="text"
                  value={newTemplateName}
                  onChange={(e) => setNewTemplateName(e.target.value)}
                  placeholder="Ej: Mi plantilla Navidad"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-[12px] outline-none focus:border-[#164e43]"
                />
                <input
                  type="text"
                  value={newTemplateDesc}
                  onChange={(e) => setNewTemplateDesc(e.target.value)}
                  placeholder="Descripción breve (opcional)"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-[11.5px] outline-none focus:border-[#164e43]"
                />
                <button
                  type="button"
                  onClick={() => handleSaveCustomTemplate()}
                  className="w-full py-2 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-[12px] font-bold cursor-pointer transition-colors"
                >
                  Guardar nueva plantilla
                </button>
              </div>

              {(draft.savedTemplates || []).length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    Mis plantillas guardadas
                  </p>
                  {(draft.savedTemplates || []).map((tpl) => {
                    const isAct = draft.activeTemplateId === tpl.id;
                    return (
                      <div
                        key={tpl.id}
                        className={`p-3 rounded-xl border space-y-2 ${
                          isAct ? 'border-[#164e43] bg-[#f0fdf4]/50' : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[12.5px] font-bold text-slate-900">{tpl.name}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">{tpl.description}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                savedTemplates: (prev.savedTemplates || []).filter(
                                  (t) => t.id !== tpl.id
                                ),
                              }))
                            }
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            title="Eliminar plantilla"
                          >
                            <IoTrashOutline className="w-4 h-4" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleApplyTemplate(tpl)}
                          className="w-full py-1.5 rounded-lg border border-[#164e43] text-[#164e43] hover:bg-[#ecfdf5] text-[11.5px] font-bold cursor-pointer"
                        >
                          {isAct ? 'Plantilla activa' : 'Aplicar plantilla'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="space-y-2">
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Plantillas predefinidas Lidini
                </p>
                {BUILT_IN_TEMPLATES.map((tpl) => {
                  const isAct = draft.activeTemplateId === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      className={`p-3 rounded-xl border space-y-2 transition-colors ${
                        isAct ? 'border-[#164e43] bg-[#f0fdf4]/50' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12.5px] font-bold text-slate-900">{tpl.name}</span>
                        {isAct && (
                          <span className="px-2 py-0.5 rounded bg-[#164e43] text-white text-[10px] font-bold">
                            Activa
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 leading-snug">{tpl.description}</p>
                      <div className="flex flex-wrap gap-1">
                        {tpl.configSnapshot.blocks.map((b) => (
                          <span
                            key={b.id}
                            className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium"
                          >
                            {b.label.replace(' (BD)', '')}
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleApplyTemplate(tpl)}
                        className={`w-full py-1.5 rounded-lg text-[11.5px] font-bold cursor-pointer transition-colors ${
                          isAct
                            ? 'bg-[#ecfdf5] text-[#164e43]'
                            : 'bg-[#164e43] hover:bg-[#123e35] text-white'
                        }`}
                      >
                        {isAct ? 'Reaplicar plantilla' : 'Usar esta plantilla'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      );
    }

    // ------------------- DISEÑO -------------------
    if (tab === 'diseno') {
      const currentGrouping: GroupingMode =
        draft.display.groupingMode ||
        (draft.display.groupBySubcategory ? 'colapsada' : 'fluida');
      const currentBlock: LayoutBlock =
        draft.display.layoutBlock ||
        (draft.display.cardSize === 'grande' ? 'vertical' : 'horizontal');
      const isDarkOn = draft.design.colorMode === 'oscuro';

      return (
        <div className="p-4 space-y-6 text-slate-900 text-[13px]">
          {/* Header matching Diseño: Personaliza tu cuenta Lidini + Guardar */}
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[17px] font-bold tracking-tight text-slate-900">Diseño</h3>
              <p className="text-[12px] text-slate-500 mt-0.5">
                Personaliza tu cuenta Lidini
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handlePublish}
                disabled={isPublishing}
                className="px-3.5 py-1.5 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-[12px] font-bold cursor-pointer transition-colors disabled:opacity-60"
              >
                {isPublishing ? 'Guardando...' : 'Guardar'}
              </button>
              <button
                type="button"
                onClick={closeInspector}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Cerrar panel"
              >
                <IoCloseOutline className="w-4.5 h-4.5" />
              </button>
            </div>
          </div>

          {/* Logo e imagen de cabecera (Banner 1120x224 + Overlapping Logo 600x600) */}
          <div className="space-y-2.5">
            <label className="block text-[12.5px] font-bold text-slate-900">
              Logo e imagen de cabecera
            </label>

            <div className="relative mb-9">
              {/* Banner 1120 x 224 */}
              {draft.sections.cover.desktopBannerUrl ? (
                <div className="w-full h-28 rounded-xl overflow-hidden relative border border-slate-200 bg-slate-100">
                  <img
                    src={draft.sections.cover.desktopBannerUrl}
                    alt="Portada"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        sections: {
                          ...prev.sections,
                          cover: { ...prev.sections.cover, desktopBannerUrl: '' },
                        },
                      }))
                    }
                    className="absolute top-2 right-2 px-2 py-1 bg-black/60 hover:bg-black/80 text-white rounded-md text-[11px] font-medium cursor-pointer"
                  >
                    Quitar
                  </button>
                </div>
              ) : (
                <label className="w-full h-28 bg-[#edf2f7] border border-dashed border-slate-400 rounded-xl flex flex-col items-center justify-center text-slate-700 cursor-pointer hover:bg-slate-200/75 transition-colors">
                  {uploadingKey === 'cover-desktop' ? (
                    <span className="text-[12px] font-medium text-slate-600">Subiendo imagen...</span>
                  ) : (
                    <>
                      <span className="text-xl font-light leading-none text-slate-800">+</span>
                      <span className="text-[12px] font-medium text-slate-800 mt-1">Subir imagen</span>
                      <span className="text-[11px] text-slate-500">1120 × 224</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      handleUploadAsset(
                        f,
                        'cover-desktop',
                        draft.sections.cover.desktopBannerUrl,
                        (url) =>
                          setDraft((prev) => ({
                            ...prev,
                            sections: {
                              ...prev.sections,
                              cover: {
                                ...prev.sections.cover,
                                desktopBannerUrl: url,
                                visible: true,
                              },
                            },
                            puckData: prev.puckData
                              ? {
                                  ...prev.puckData,
                                  content: prev.puckData.content.map((c) =>
                                    c.type === 'StoreHeader'
                                      ? { ...c, props: { ...c.props, showBanner: true } }
                                      : c
                                  ),
                                }
                              : prev.puckData,
                          }))
                      );
                    }}
                  />
                </label>
              )}

              {/* Overlapping Circular Logo 600 x 600 */}
              <div className="absolute -bottom-7 left-4 z-10">
                {draft.design.logoUrl ? (
                  <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-white shadow-md relative bg-white group">
                    <img
                      src={draft.design.logoUrl}
                      alt="Logo"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          design: { ...prev.design, logoUrl: '' },
                        }))
                      }
                      className="absolute inset-0 bg-black/55 text-white text-[10px] font-bold flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      Quitar
                    </button>
                  </div>
                ) : (
                  <label className="w-16 h-16 rounded-full bg-white border border-dashed border-slate-400 shadow-sm flex flex-col items-center justify-center text-slate-700 cursor-pointer hover:bg-slate-50">
                    {uploadingKey === 'logo' ? (
                      <span className="text-[10px] text-slate-500">...</span>
                    ) : (
                      <>
                        <span className="text-sm font-light leading-none text-slate-800">+</span>
                        <span className="text-[9.5px] font-medium text-slate-800 text-center leading-tight mt-0.5">
                          Subir logo
                          <br />
                          600 × 600
                        </span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        handleUploadAsset(f, 'logo', draft.design.logoUrl, (url) =>
                          setDraft((prev) => ({
                            ...prev,
                            design: { ...prev.design, logoUrl: url },
                          }))
                        );
                      }}
                    />
                  </label>
                )}
              </div>
            </div>
          </div>

          {/* Color principal * (11-swatch Lidini palette) */}
          <div className="space-y-2.5 pt-1">
            <label className="block text-[12.5px] font-bold text-slate-900">
              Color principal <span className="text-emerald-600">*</span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {colorPalette.map((col) => {
                const isSelected =
                  draft.design.primaryColor.toLowerCase() === col.hex.toLowerCase();
                return (
                  <button
                    key={col.hex}
                    type="button"
                    title={col.name}
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        design: { ...prev.design, primaryColor: col.hex },
                      }))
                    }
                    style={{ backgroundColor: col.hex }}
                    className={`w-8 h-8 rounded-lg cursor-pointer transition-all ${
                      isSelected
                        ? 'ring-3 ring-[#06b6d4]/50 border-2 border-white shadow-sm scale-105'
                        : 'border border-black/10 hover:scale-105'
                    }`}
                  />
                );
              })}
            </div>
            <div className="flex items-center gap-2 pt-0.5">
              <input
                type="color"
                value={draft.design.primaryColor}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    design: { ...prev.design, primaryColor: e.target.value },
                  }))
                }
                className="w-7 h-7 rounded-md border border-slate-200 cursor-pointer p-0.5 bg-white shrink-0"
                title="Color personalizado"
              />
              <input
                type="text"
                value={draft.design.primaryColor}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    design: { ...prev.design, primaryColor: e.target.value },
                  }))
                }
                className="w-28 px-2.5 py-1 rounded-md border border-slate-200 text-[11.5px] font-mono uppercase text-slate-700"
              />
            </div>
          </div>

          {/* Modo oscuro */}
          <div className="space-y-1.5">
            <p className="text-[12.5px] font-bold text-slate-900">Modo oscuro</p>
            <div className="flex items-center gap-3">
              <EmeraldSwitch
                checked={isDarkOn}
                label="Modo oscuro"
                onChange={(v) =>
                  setDraft((prev) => ({
                    ...prev,
                    design: { ...prev.design, colorMode: v ? 'oscuro' : 'automatico' },
                  }))
                }
              />
            </div>
            <p className="text-[11.5px] text-slate-500 leading-snug">
              Tu tienda se muestra con fondo oscuro. Tus clientes pueden cambiarlo desde la tienda.
            </p>
          </div>

          {/* Ocultar decimales */}
          <div className="space-y-1.5">
            <p className="text-[12.5px] font-bold text-slate-900">Ocultar decimales</p>
            <div className="flex items-center gap-3">
              <EmeraldSwitch
                checked={draft.design.hideDecimals}
                label="Ocultar decimales"
                onChange={(v) =>
                  setDraft((prev) => ({
                    ...prev,
                    design: { ...prev.design, hideDecimals: v },
                  }))
                }
              />
            </div>
            <p className="text-[11.5px] text-slate-500 leading-snug">
              Tus clientes ven los precios de tu tienda sin decimales.
            </p>
          </div>

          <div className="border-t border-slate-200 pt-5 space-y-5">
            {/* Estructura */}
            <div>
              <h4 className="text-[15px] font-bold text-slate-900">Estructura</h4>
              <p className="text-[12px] text-slate-500 mt-0.5">
                Elige la mejor forma de mostrar tus productos.
              </p>
            </div>

            {/* Agrupación * (Fluida vs Colapsada) */}
            <div className="space-y-2">
              <label className="block text-[12.5px] font-bold text-slate-900">
                Agrupación <span className="text-emerald-600">*</span>
              </label>
              <div className="grid grid-cols-2 gap-3">
                {/* Fluida */}
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      display: {
                        ...prev.display,
                        groupingMode: 'fluida',
                        groupBySubcategory: false,
                      },
                    }))
                  }
                  className={`bg-[#edf2f7] p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col items-center text-center ${
                    currentGrouping === 'fluida'
                      ? 'border-[#164e43] ring-1 ring-[#164e43]/20'
                      : 'border-transparent hover:border-slate-300'
                  }`}
                >
                  <div className="w-full bg-slate-400/80 h-2 rounded-sm mb-2" />
                  <div className="grid grid-cols-2 gap-1.5 w-full mb-3">
                    <div className="bg-slate-400/80 h-10 rounded-sm" />
                    <div className="bg-slate-400/80 h-10 rounded-sm" />
                  </div>
                  <span className="text-[12px] font-semibold text-slate-900">Fluida</span>
                  <div
                    className={`w-4.5 h-4.5 rounded-full border-2 bg-white mt-1.5 flex items-center justify-center ${
                      currentGrouping === 'fluida' ? 'border-[#164e43]' : 'border-slate-300'
                    }`}
                  >
                    {currentGrouping === 'fluida' && (
                      <div className="w-2 h-2 rounded-full bg-[#164e43]" />
                    )}
                  </div>
                </button>

                {/* Colapsada */}
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      display: {
                        ...prev.display,
                        groupingMode: 'colapsada',
                        groupBySubcategory: true,
                      },
                    }))
                  }
                  className={`bg-[#edf2f7] p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col items-center text-center ${
                    currentGrouping === 'colapsada'
                      ? 'border-[#164e43] ring-1 ring-[#164e43]/20'
                      : 'border-transparent hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-1 w-full mb-3">
                    {[0, 1, 2].map((i) => (
                      <div
                        key={i}
                        className="bg-slate-400/80 h-3.5 rounded-sm flex items-center justify-between px-1.5"
                      >
                        <span className="w-9 h-1 bg-slate-200 rounded" />
                        <span className="text-[7px] text-slate-700 leading-none">▼</span>
                      </div>
                    ))}
                  </div>
                  <span className="text-[12px] font-semibold text-slate-900">Colapsada</span>
                  <div
                    className={`w-4.5 h-4.5 rounded-full border-2 bg-white mt-1.5 flex items-center justify-center ${
                      currentGrouping === 'colapsada' ? 'border-[#164e43]' : 'border-slate-300'
                    }`}
                  >
                    {currentGrouping === 'colapsada' && (
                      <div className="w-2 h-2 rounded-full bg-[#164e43]" />
                    )}
                  </div>
                </button>
              </div>
              <p className="text-[11.5px] text-slate-500 leading-relaxed">
                La agrupación fluída muestra todas las categorías con sus productos, una debajo de otra. La colapsada sólo enseña la lista de categorías y es ideal si tienes más de 50 productos.
              </p>
            </div>

            {/* Bloque * (Vertical vs Horizontal) */}
            <div className="space-y-2">
              <label className="block text-[12.5px] font-bold text-slate-900">
                Bloque <span className="text-emerald-600">*</span>
              </label>
              <div className="grid grid-cols-2 gap-3">
                {/* Vertical */}
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      display: {
                        ...prev.display,
                        layoutBlock: 'vertical',
                        cardSize: 'grande',
                      },
                      storefrontFields: { ...currentStorefrontFields, desktopColumns: 4 },
                      blocks: (prev.blocks || activeBlocks).map((b) =>
                        b.type === 'catalog_grid'
                          ? { ...b, props: { ...(b.props || {}), columnsDesktop: 4 } }
                          : b
                      ),
                      puckData: prev.puckData
                        ? {
                            ...prev.puckData,
                            content: prev.puckData.content.map((c) =>
                              c.type === 'CatalogGrid'
                                ? { ...c, props: { ...c.props, columnsDesktop: 4 } }
                                : c
                            ),
                          }
                        : prev.puckData,
                    }))
                  }
                  className={`bg-[#edf2f7] p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col items-center text-center ${
                    currentBlock === 'vertical'
                      ? 'border-[#164e43] ring-1 ring-[#164e43]/20'
                      : 'border-transparent hover:border-slate-300'
                  }`}
                >
                  <div className="grid grid-cols-3 gap-1 w-full mb-3">
                    {[0, 1, 2].map((i) => (
                      <div
                        key={i}
                        className="bg-slate-400/80 h-11 rounded-sm flex flex-col justify-end p-0.5"
                      >
                        <div className="h-3 bg-slate-500/30 rounded-xs" />
                      </div>
                    ))}
                  </div>
                  <span className="text-[12px] font-semibold text-slate-900">Vertical</span>
                  <div
                    className={`w-4.5 h-4.5 rounded-full border-2 bg-white mt-1.5 flex items-center justify-center ${
                      currentBlock === 'vertical' ? 'border-[#164e43]' : 'border-slate-300'
                    }`}
                  >
                    {currentBlock === 'vertical' && (
                      <div className="w-2 h-2 rounded-full bg-[#164e43]" />
                    )}
                  </div>
                </button>

                {/* Horizontal */}
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      display: {
                        ...prev.display,
                        layoutBlock: 'horizontal',
                        cardSize: 'estandar',
                      },
                      storefrontFields: { ...currentStorefrontFields, desktopColumns: 2 },
                      blocks: (prev.blocks || activeBlocks).map((b) =>
                        b.type === 'catalog_grid'
                          ? { ...b, props: { ...(b.props || {}), columnsDesktop: 2 } }
                          : b
                      ),
                      puckData: prev.puckData
                        ? {
                            ...prev.puckData,
                            content: prev.puckData.content.map((c) =>
                              c.type === 'CatalogGrid'
                                ? { ...c, props: { ...c.props, columnsDesktop: 2 } }
                                : c
                            ),
                          }
                        : prev.puckData,
                    }))
                  }
                  className={`bg-[#edf2f7] p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col items-center text-center ${
                    currentBlock === 'horizontal'
                      ? 'border-[#164e43] ring-1 ring-[#164e43]/20'
                      : 'border-transparent hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-1.5 w-full mb-3">
                    {[0, 1].map((i) => (
                      <div key={i} className="bg-slate-400/80 h-5 rounded-sm flex items-center p-0.5">
                        <div className="w-3.5 h-3.5 bg-slate-500/30 rounded-xs" />
                      </div>
                    ))}
                  </div>
                  <span className="text-[12px] font-semibold text-slate-900">Horizontal</span>
                  <div
                    className={`w-4.5 h-4.5 rounded-full border-2 bg-white mt-1.5 flex items-center justify-center ${
                      currentBlock === 'horizontal' ? 'border-[#164e43]' : 'border-slate-300'
                    }`}
                  >
                    {currentBlock === 'horizontal' && (
                      <div className="w-2 h-2 rounded-full bg-[#164e43]" />
                    )}
                  </div>
                </button>
              </div>
              <p className="text-[11.5px] text-slate-500 leading-relaxed">
                El diseño vertical está pensado para rubros donde la imagen es central; el horizontal para rubros con muchos productos o donde la descripción es importante.
              </p>
            </div>
          </div>

          {/* Collapsible Advanced Typography / Borders / Logo options */}
          <details className="border-t border-slate-200 pt-4 group">
            <summary className="text-[12px] font-bold text-slate-700 cursor-pointer flex items-center justify-between list-none">
              <span>Tipografía, bordes y opciones avanzadas</span>
              <IoChevronForwardOutline className="w-3.5 h-3.5 text-slate-400 transition-transform group-open:rotate-90" />
            </summary>

            <div className="pt-4 space-y-4">
              {/* Posición del logo */}
              <div className="space-y-1.5">
                <span className="block text-[12px] font-bold">Posición del logo</span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'left' as const, label: 'A la izquierda' },
                    { id: 'center' as const, label: 'Al centro' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          design: { ...prev.design, logoPosition: opt.id },
                        }))
                      }
                      className={`py-2 px-2.5 rounded-xl border text-[12px] font-semibold cursor-pointer ${
                        draft.design.logoPosition === opt.id
                          ? 'border-[#164e43] bg-[#f0fdf4] text-[#164e43]'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Estilos rápidos */}
              <div className="space-y-1.5">
                <span className="block text-[12px] font-bold">Estilos rápidos</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'editorial' as const, label: 'Editorial' },
                    { id: 'minimal' as const, label: 'Minimal' },
                    { id: 'moderno' as const, label: 'Moderno' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setDraft((prev) => applyMiWebPreset(prev, p.id));
                        notifyAction(`Estilo ${p.label} aplicado`);
                      }}
                      className="py-1.5 px-2 rounded-lg border border-slate-200 hover:border-[#164e43] hover:text-[#164e43] text-[11px] font-semibold cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Textos */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-bold">Textos</span>
                  <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setFontTarget('title')}
                      className={`px-2 py-0.5 rounded-md cursor-pointer ${
                        fontTarget === 'title' ? 'bg-white shadow-2xs text-[#164e43]' : 'text-slate-600'
                      }`}
                    >
                      Títulos
                    </button>
                    <button
                      type="button"
                      onClick={() => setFontTarget('body')}
                      className={`px-2 py-0.5 rounded-md cursor-pointer ${
                        fontTarget === 'body' ? 'bg-white shadow-2xs text-[#164e43]' : 'text-slate-600'
                      }`}
                    >
                      Cuerpo
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {MI_WEB_FONT_OPTIONS.map((f) => {
                    const currentVal =
                      fontTarget === 'title' ? draft.design.titleFont : draft.design.bodyFont;
                    const isSel = currentVal === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            design: {
                              ...prev.design,
                              [fontTarget === 'title' ? 'titleFont' : 'bodyFont']:
                                f.id as MiWebFontPreset,
                            },
                          }))
                        }
                        className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                          isSel
                            ? 'border-[#164e43] bg-[#f0fdf4]'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <p style={{ fontFamily: f.fontFamily }} className="text-[13px] font-bold">
                          Aa Bb
                        </p>
                        <p className="text-[10.5px] text-slate-600">{f.label}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bordes */}
              <div className="space-y-1.5">
                <span className="block text-[12px] font-bold">Bordes</span>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'redondo' as MiWebBorderStyle, label: 'Redondo' },
                    { id: 'suave' as MiWebBorderStyle, label: 'Suave' },
                    { id: 'recto' as MiWebBorderStyle, label: 'Recto' },
                  ].map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          design: { ...prev.design, borders: b.id },
                        }))
                      }
                      className={`py-1.5 px-2 rounded-xl border text-[11.5px] font-semibold cursor-pointer ${
                        draft.design.borders === b.id
                          ? 'border-[#164e43] bg-[#f0fdf4] text-[#164e43]'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </details>
        </div>
      );
    }

    // ------------------- AJUSTES -------------------
    const renderDrillHeader = (title: string, subtitle?: string) => (
      <div className="space-y-1.5 pb-3 border-b border-slate-100">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSettingsDrill(null)}
            className="inline-flex items-center gap-2 font-bold text-[15px] text-slate-900 hover:text-[#164e43] cursor-pointer"
          >
            <span className="w-7 h-7 rounded-lg bg-[#ecfdf5] text-[#164e43] flex items-center justify-center">
              <IoChevronBackOutline className="w-4 h-4" />
            </span>
            <span>{title}</span>
          </button>
          <button
            type="button"
            onClick={closeInspector}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <IoCloseOutline className="w-4.5 h-4.5" />
          </button>
        </div>
        {subtitle && <p className="text-[12px] text-slate-500">{subtitle}</p>}
      </div>
    );

    if (settingsDrill === 'url') {
      return (
        <div className="p-4 space-y-4 text-[13px] text-slate-900">
          {renderDrillHeader('Dirección de tu web')}
          <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500">Enlace de Lidini</p>
                <p className="text-[13px] font-bold text-slate-900 truncate">
                  lidini.com/{draftSlug || settings.username}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingSlug((e) => !e)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 text-[12px] font-semibold hover:border-[#164e43] cursor-pointer"
              >
                {editingSlug ? 'Listo' : 'Cambiar'}
              </button>
            </div>
            {editingSlug && (
              <div>
                <input
                  type="text"
                  value={draftSlug}
                  onChange={(e) =>
                    setDraftSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))
                  }
                  placeholder="mi-tienda"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Solo minúsculas, números y guiones. Al publicar se actualizará tu enlace.
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={handleCopyUrl}
              className="w-full py-2 rounded-lg bg-[#ecfdf5] text-[#164e43] font-semibold text-[12px] flex items-center justify-center gap-1.5 hover:bg-emerald-100 cursor-pointer"
            >
              <IoCopyOutline className="w-4 h-4" />
              <span>Copiar enlace</span>
            </button>
          </div>
        </div>
      );
    }

    if (settingsDrill === 'domain') {
      return (
        <div className="p-4 space-y-4 text-[13px] text-slate-900">
          {renderDrillHeader(
            'Dominio propio',
            'Conecta tu propio dominio (ej: tienda.tudominio.com) a tu catálogo en LIDINI.'
          )}
          <div className="space-y-3">
            <div>
              <label className="block text-[12px] font-semibold mb-1">Tu dominio</label>
              <input
                type="text"
                value={draft.customDomain}
                onChange={(e) => setDraft((prev) => ({ ...prev, customDomain: e.target.value }))}
                placeholder="tienda.midominio.com"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
              />
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
              <p className="font-bold text-slate-800">Configuración DNS:</p>
              <p>Crea un registro CNAME apuntando tu subdominio a:</p>
              <code className="block px-2 py-1 bg-white rounded border border-slate-200 text-[#164e43] font-mono">
                cname.lidini.com
              </code>
            </div>
          </div>
        </div>
      );
    }

    if (settingsDrill === 'channels') {
      return (
        <div className="p-4 space-y-3 text-[13px] text-slate-900">
          {renderDrillHeader(
            'Dónde te piden',
            'Por dónde te pueden hacer un pedido. Enciende los que quieras que aparezcan en tu web.'
          )}

          <div className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
            <div>
              <p className="font-bold text-[13px]">Chat en tu web</p>
              <p className="text-[11px] text-slate-500">Tu vendedor IA atiende el pedido</p>
            </div>
            <EmeraldSwitch
              checked={draft.channels.webChat}
              onChange={(v) =>
                setDraft((prev) => ({ ...prev, channels: { ...prev.channels, webChat: v } }))
              }
            />
          </div>

          <div className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
            <div>
              <p className="font-bold text-[13px]">WhatsApp</p>
              <p className="text-[11px] text-slate-500">El pedido llega escrito</p>
            </div>
            <EmeraldSwitch
              checked={draft.channels.whatsapp}
              onChange={(v) =>
                setDraft((prev) => ({ ...prev, channels: { ...prev.channels, whatsapp: v } }))
              }
            />
          </div>

          <div className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
            <div>
              <p className="font-bold text-[13px] text-slate-700">Telegram</p>
              <p className="text-[11px] text-slate-400">
                {draft.channels.telegram ? 'Activo' : 'Sin conectar'}
              </p>
            </div>
            <EmeraldSwitch
              checked={draft.channels.telegram}
              onChange={(v) =>
                setDraft((prev) => ({ ...prev, channels: { ...prev.channels, telegram: v } }))
              }
            />
          </div>

          <div className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
            <div>
              <p className="font-bold text-[13px] text-slate-700">Messenger</p>
              <p className="text-[11px] text-slate-400">
                {draft.channels.messenger ? 'Activo' : 'Sin conectar'}
              </p>
            </div>
            <EmeraldSwitch
              checked={draft.channels.messenger}
              onChange={(v) =>
                setDraft((prev) => ({ ...prev, channels: { ...prev.channels, messenger: v } }))
              }
            />
          </div>

          <div className="p-3 rounded-xl border border-slate-200 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-bold text-[13px]">Instagram</p>
                <p className="text-[11px] text-slate-500">
                  Ahí no se puede mandar escrito: tu cliente lo copia y lo pega
                </p>
              </div>
              <EmeraldSwitch
                checked={draft.channels.instagram}
                onChange={(v) =>
                  setDraft((prev) => ({ ...prev, channels: { ...prev.channels, instagram: v } }))
                }
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Tu usuario</label>
              <input
                type="text"
                value={draftInstagram}
                onChange={(e) => setDraftInstagram(e.target.value)}
                placeholder="@mi_cuenta"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12px]"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl border border-slate-200 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-bold text-[13px]">TikTok</p>
                <p className="text-[11px] text-slate-500">Se muestra en el pie de tu tienda</p>
              </div>
              <EmeraldSwitch
                checked={draft.channels.tiktok}
                onChange={(v) =>
                  setDraft((prev) => ({ ...prev, channels: { ...prev.channels, tiktok: v } }))
                }
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Tu usuario</label>
              <input
                type="text"
                value={draftTiktok}
                onChange={(e) => setDraftTiktok(e.target.value)}
                placeholder="@mi_cuenta"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12px]"
              />
            </div>
          </div>
        </div>
      );
    }

    if (settingsDrill === 'checkout') {
      return (
        <div className="p-4 space-y-4 text-[13px] text-slate-900">
          {renderDrillHeader('Finalizar compra')}

          <div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
              Compra en tu web
            </p>
            <div className="p-3 rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold">Finalizar compra</p>
                  <p className="text-[11px] text-slate-500">
                    Tu web tendrá un flujo para completar el pedido sin pasar por chat.
                  </p>
                </div>
                <EmeraldSwitch
                  checked={draft.checkout.enabled}
                  onChange={(v) =>
                    setDraft((prev) => ({ ...prev, checkout: { ...prev.checkout, enabled: v } }))
                  }
                />
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-600">
                  {activeDeliveryTypesCount > 0
                    ? `Tu web ofrecería ${activeDeliveryTypesCount} tipos de entrega configurados.`
                    : 'Configura tus tipos de entrega en Envíos y plazos.'}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateToSettings('envios-plazos')}
                  className="text-[11px] font-bold text-[#164e43] hover:underline shrink-0 cursor-pointer"
                >
                  Configurar entregas
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="p-3 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold">Coordinar el pago</p>
                  <p className="text-[11px] text-slate-500">
                    Si el cliente elige coordinar, termina en WhatsApp
                  </p>
                </div>
                <EmeraldSwitch
                  checked={draft.checkout.coordinatePayment}
                  onChange={(v) =>
                    setDraft((prev) => ({
                      ...prev,
                      checkout: { ...prev.checkout, coordinatePayment: v },
                    }))
                  }
                />
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-[12px]">Pedir los datos de entrega en la tienda</p>
                  <p className="text-[11px] text-slate-500">
                    Antes de ir al chat el cliente ingresa su dirección
                  </p>
                </div>
                <EmeraldSwitch
                  checked={draft.checkout.askDeliveryInStore}
                  onChange={(v) =>
                    setDraft((prev) => ({
                      ...prev,
                      checkout: { ...prev.checkout, askDeliveryInStore: v },
                    }))
                  }
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigateToSettings('metodos-pago')}
              className="w-full p-3 rounded-xl border border-slate-200 bg-white hover:border-[#164e43]/50 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div>
                <p className="font-bold text-[12px]">Mercado Pago y pagos manuales</p>
                <p className="text-[11px] text-slate-500">
                  {settings.paymentConfig?.mercadoPagoConnected
                    ? 'Mercado Pago conectado'
                    : 'Conecta Mercado Pago o Yape/Plin en Métodos de pago'}
                </p>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          </div>

          <div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
              Pedido mínimo para envío
            </p>
            <div className="p-3 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold">Pedir por chat</p>
                  <p className="text-[11px] text-slate-500">
                    Exige un monto mínimo para envíos a domicilio.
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
                />
              </div>
              {draft.checkout.minShippingOrderEnabled && (
                <div>
                  <label className="block text-[11px] font-semibold mb-1">
                    Monto mínimo para envío (S/)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={draft.checkout.minShippingAmount ?? ''}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        checkout: {
                          ...prev.checkout,
                          minShippingAmount: e.target.value === '' ? null : Number(e.target.value),
                        },
                      }))
                    }
                    placeholder="Ej: 40"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12px]"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Cupones y Campos de Pedido conectados a BD */}
          <div className="space-y-2.5">
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Carrito y campos del pedido (BD)
            </p>
            <div className="p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2">
              <div>
                <p className="font-bold text-[12px]">Cupones en el carrito</p>
                <p className="text-[11px] text-slate-500">
                  Permite canjear los {liveDbContext?.coupons.activeCount ?? 0} cupones activos en BD
                </p>
              </div>
              <EmeraldSwitch
                checked={currentStorefrontFields.allowCouponsInCart}
                onChange={(v) =>
                  setDraft((prev) => ({
                    ...prev,
                    storefrontFields: { ...currentStorefrontFields, allowCouponsInCart: v },
                  }))
                }
              />
            </div>

            <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2">
              <div className="flex items-center justify-between">
                <p className="font-bold text-[12px]">Campos de &quot;Completa tu pedido&quot;</p>
                <span className="text-[10px] font-semibold text-[#164e43] bg-[#ecfdf5] px-1.5 py-0.5 rounded">
                  Tiempo real BD
                </span>
              </div>
              <div className="space-y-1.5">
                {(liveDbContext?.orderFields || settings.orderFields || []).map((field) => {
                  const isBusy = savingFieldId === field.id;
                  return (
                    <div
                      key={field.id}
                      className="flex items-center justify-between gap-2 py-1.5 border-t border-slate-100 first:border-t-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] font-semibold text-slate-800 truncate">
                          {field.name}
                        </p>
                        <button
                          type="button"
                          disabled={isBusy || !field.isActive}
                          onClick={() =>
                            handleToggleOrderFieldDb(field.id, { isRequired: !field.isRequired })
                          }
                          className={`text-[10.5px] font-semibold cursor-pointer disabled:opacity-40 ${
                            field.isRequired ? 'text-red-600' : 'text-slate-400'
                          }`}
                        >
                          {field.isRequired ? '* Obligatorio (clic para cambiar)' : 'Opcional (clic para cambiar)'}
                        </button>
                      </div>
                      <EmeraldSwitch
                        checked={field.isActive}
                        disabled={isBusy}
                        label={`Activar campo ${field.name}`}
                        onChange={(v) => handleToggleOrderFieldDb(field.id, { isActive: v })}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (settingsDrill === 'product-sort') {
      return (
        <div className="p-4 space-y-4 text-[13px] text-slate-900">
          {renderDrillHeader('Orden de los productos', 'Elige cómo se ordenan los productos en tu web.')}
          <div className="space-y-2">
            {PRODUCT_SORT_OPTIONS.map((opt) => {
              const isSel = draft.display.productSort === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      display: { ...prev.display, productSort: opt.id },
                    }))
                  }
                  className={`w-full px-3.5 py-3 rounded-xl border flex items-center justify-between text-left cursor-pointer transition-colors ${
                    isSel ? 'border-[#164e43] bg-[#f0fdf4]' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-semibold">{opt.label}</span>
                    {opt.id === 'relevancia' && (
                      <span className="px-1.5 py-0.5 rounded bg-[#ecfdf5] text-[#164e43] text-[10px] font-bold">
                        Actual
                      </span>
                    )}
                  </div>
                  <span
                    className={`w-4.5 h-4.5 rounded-full border-2 flex items-center justify-center ${
                      isSel ? 'border-[#164e43]' : 'border-slate-300'
                    }`}
                  >
                    {isSel && <span className="w-2.5 h-2.5 rounded-full bg-[#164e43]" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    if (settingsDrill === 'categories-manager') {
      return (
        <div className="p-4 space-y-4 text-[13px] text-slate-900">
          {renderDrillHeader(
            'Categorías en la tienda',
            'Elige qué categorías mostrar y en qué orden.'
          )}
          {draftCategories.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-slate-200 text-center space-y-1">
              <p className="font-semibold text-slate-700">Todavía no tienes categorías.</p>
              <p className="text-[11px] text-slate-500">
                Crea categorías en la pestaña Productos para organizarlas aquí.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {draftCategories.map((cat, idx) => (
                <div
                  key={cat.id}
                  className="p-2.5 rounded-xl border border-slate-200 bg-white flex items-center gap-2.5"
                >
                  <div className="flex flex-col text-slate-400">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveCategory(idx, -1)}
                      className="hover:text-slate-700 disabled:opacity-25 cursor-pointer"
                    >
                      <IoArrowUpCircleOutline className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === draftCategories.length - 1}
                      onClick={() => handleMoveCategory(idx, 1)}
                      className="hover:text-slate-700 disabled:opacity-25 cursor-pointer"
                    >
                      <IoArrowDownCircleOutline className="w-4 h-4" />
                    </button>
                  </div>

                  <label className="w-9 h-9 rounded-full border border-slate-200 overflow-hidden bg-slate-50 flex items-center justify-center shrink-0 cursor-pointer">
                    {cat.imageUrl ? (
                      <img src={cat.imageUrl} alt={cat.name} className="w-full h-full object-cover" />
                    ) : (
                      <IoCloudUploadOutline className="w-4 h-4 text-slate-400" />
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        handleUploadAsset(f, `cat-${cat.id}`, cat.imageUrl || undefined, (url) => {
                          setDraftCategories((prev) =>
                            prev.map((c) => (c.id === cat.id ? { ...c, imageUrl: url } : c))
                          );
                          setCategoriesDirty(true);
                        });
                      }}
                    />
                  </label>

                  <span className="flex-1 text-[13px] font-semibold truncate">{cat.name}</span>

                  <button
                    type="button"
                    onClick={() => {
                      setDraftCategories((prev) =>
                        prev.map((c) => (c.id === cat.id ? { ...c, isVisible: !c.isVisible } : c))
                      );
                      setCategoriesDirty(true);
                    }}
                    className={`p-1.5 rounded-lg cursor-pointer ${
                      cat.isVisible ? 'text-[#164e43] bg-[#ecfdf5]' : 'text-slate-400 bg-slate-100'
                    }`}
                    title={cat.isVisible ? 'Visible en la tienda' : 'Oculta'}
                  >
                    {cat.isVisible ? (
                      <IoEyeOutline className="w-4 h-4" />
                    ) : (
                      <IoEyeOffOutline className="w-4 h-4" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (settingsDrill === 'store-data') {
      return (
        <div className="p-4 space-y-4 text-[13px] text-slate-900">
          {renderDrillHeader('Datos de tu web')}
          <div className="space-y-3">
            <div>
              <label className="block text-[12px] font-semibold mb-1">Nombre de la tienda</label>
              <input
                type="text"
                value={draftBusinessName}
                onChange={(e) => setDraftBusinessName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">WhatsApp de pedidos</label>
              <input
                type="text"
                value={draftWhatsapp}
                onChange={(e) => setDraftWhatsapp(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">País</label>
              <input
                type="text"
                value={draftCountry}
                onChange={(e) => setDraftCountry(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px]"
              />
            </div>
            <button
              type="button"
              onClick={() => onNavigateToSettings('informacion-general')}
              className="w-full py-2.5 rounded-xl border border-slate-200 text-[#164e43] font-semibold text-[12px] hover:bg-[#f0fdf4] cursor-pointer"
            >
              Editar horarios y datos fiscales en Tu negocio
            </button>
          </div>
        </div>
      );
    }

    if (settingsDrill === 'pause-web') {
      return (
        <div className="p-4 space-y-4 text-[13px] text-slate-900">
          {renderDrillHeader('Pausar web')}
          <div className="p-3.5 rounded-xl border border-slate-200 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-bold">Tienda en pausa</p>
                <p className="text-[11px] text-slate-500">
                  Tus visitantes verán un aviso temporal y no podrán hacer nuevos pedidos.
                </p>
              </div>
              <EmeraldSwitch checked={draftIsDisabled} onChange={setDraftIsDisabled} />
            </div>
            {draftIsDisabled && (
              <div>
                <label className="block text-[11px] font-semibold mb-1">Mensaje de pausa</label>
                <textarea
                  rows={2}
                  value={draftDisabledReason}
                  onChange={(e) => setDraftDisabledReason(e.target.value)}
                  placeholder="Estamos actualizando nuestro catálogo. Volvemos pronto."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12px] resize-none"
                />
              </div>
            )}
          </div>
        </div>
      );
    }

    // Main Ajustes root list
    return (
      <div className="p-4 space-y-4 text-slate-900 text-[13px]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-bold">Ajustes</h3>
            <p className="text-[12px] text-slate-500 mt-0.5">
              Dirección, canales, checkout y organización.
            </p>
          </div>
          <button
            type="button"
            onClick={closeInspector}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <IoCloseOutline className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* Dirección de tu web + Dominio propio */}
        <div className="space-y-2">
          <div
            onClick={() => setSettingsDrill('url')}
            className="p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2 cursor-pointer hover:border-[#164e43]/50"
          >
            <div className="min-w-0">
              <p className="text-[13px] font-bold">Dirección de tu web</p>
              <p className="text-[11px] text-slate-500 truncate">
                lidini.com/{draftSlug || settings.username}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCopyUrl();
                }}
                className="p-1.5 text-slate-400 hover:text-[#164e43] cursor-pointer"
                title="Copiar enlace"
              >
                <IoCopyOutline className="w-4 h-4" />
              </button>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSettingsDrill('domain')}
            className="w-full p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2 text-left cursor-pointer hover:border-[#164e43]/50"
          >
            <div>
              <p className="text-[13px] font-bold">Dominio propio</p>
              <p className="text-[11px] text-slate-500">
                {draft.customDomain || 'Sin dominio conectado'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-md bg-[#ecfdf5] text-[#164e43] text-[11px] font-bold">
                {draft.customDomain ? 'Conectado' : 'Conectar'}
              </span>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
            </div>
          </button>
        </div>

        {/* Canales y Checkout */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setSettingsDrill('channels')}
            className="w-full p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2 text-left cursor-pointer hover:border-[#164e43]/50"
          >
            <div>
              <p className="text-[13px] font-bold">Dónde te piden</p>
              <p className="text-[11px] text-slate-500">
                {[
                  draft.channels.webChat && 'Chat web',
                  draft.channels.whatsapp && 'WhatsApp',
                  draft.channels.instagram && 'Instagram',
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Sin canales activos'}
              </p>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setSettingsDrill('checkout')}
            className="w-full p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2 text-left cursor-pointer hover:border-[#164e43]/50"
          >
            <div>
              <p className="text-[13px] font-bold">Finalizar compra</p>
              <p className="text-[11px] text-slate-500">
                {draft.checkout.enabled ? 'Activo' : 'Solo por chat'} ·{' '}
                {draft.checkout.coordinatePayment ? 'Pago por coordinar' : 'Solo online'}
              </p>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>

        {/* Display Options */}
        <div className="space-y-3 pt-1">
          <button
            type="button"
            onClick={() => setSettingsDrill('product-sort')}
            className="w-full p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2 text-left cursor-pointer hover:border-[#164e43]/50"
          >
            <div>
              <p className="text-[13px] font-bold">Orden de los productos</p>
              <p className="text-[11px] text-slate-500">
                {PRODUCT_SORT_OPTIONS.find((o) => o.id === draft.display.productSort)?.label ||
                  'Relevancia'}
              </p>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
          </button>

          <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2">
            <p className="text-[12px] font-bold">Orden de las categorías</p>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'mas_productos' as MiWebCategorySort, label: 'Más prod.' },
                { id: 'az' as MiWebCategorySort, label: 'A a la Z' },
                { id: 'manual' as MiWebCategorySort, label: 'A mano' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      display: { ...prev.display, categorySort: opt.id },
                    }))
                  }
                  className={`py-1.5 px-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                    draft.display.categorySort === opt.id
                      ? 'border-[#164e43] bg-[#f0fdf4] text-[#164e43]'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2">
            <p className="text-[12px] font-bold">Categorías</p>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'circulos' as MiWebCategoryDisplay, label: 'Círculos' },
                { id: 'sellos' as MiWebCategoryDisplay, label: 'Sellos' },
                { id: 'tarjetas' as MiWebCategoryDisplay, label: 'Tarjetas' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      display: { ...prev.display, categoryDisplay: opt.id },
                    }))
                  }
                  className={`py-1.5 px-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                    draft.display.categoryDisplay === opt.id
                      ? 'border-[#164e43] bg-[#f0fdf4] text-[#164e43]'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2">
            <p className="text-[12px] font-bold">Foto de los productos</p>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'estandar' as MiWebPhotoRatio, label: 'Estándar' },
                { id: 'vertical' as MiWebPhotoRatio, label: 'Vertical' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      display: { ...prev.display, photoRatio: opt.id },
                    }))
                  }
                  className={`py-2 px-2 rounded-lg border text-[12px] font-semibold cursor-pointer ${
                    draft.display.photoRatio === opt.id
                      ? 'border-[#164e43] bg-[#f0fdf4] text-[#164e43]'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2">
            <p className="text-[12px] font-bold">Nombres de los productos</p>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'normales' as MiWebTitleCase, label: 'Normales' },
                { id: 'mayusculas' as MiWebTitleCase, label: 'En mayúsculas' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      display: { ...prev.display, titleCase: opt.id },
                    }))
                  }
                  className={`py-2 px-2 rounded-lg border text-[12px] font-semibold cursor-pointer ${
                    draft.display.titleCase === opt.id
                      ? 'border-[#164e43] bg-[#f0fdf4] text-[#164e43]'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2">
            <p className="text-[12px] font-bold">Tarjeta de los productos</p>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'estandar' as MiWebCardSize, label: 'Estándar' },
                { id: 'compacta' as MiWebCardSize, label: 'Compacta' },
                { id: 'grande' as MiWebCardSize, label: 'Grande' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      display: {
                        ...prev.display,
                        cardSize: opt.id,
                        layoutBlock: opt.id === 'grande' ? 'vertical' : 'horizontal',
                      },
                    }))
                  }
                  className={`py-1.5 px-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                    draft.display.cardSize === opt.id
                      ? 'border-[#164e43] bg-[#f0fdf4] text-[#164e43]'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2">
            <div>
              <p className="text-[12px] font-bold">Agrupación colapsada</p>
              <p className="text-[11px] text-slate-500">Muestra las categorías plegadas por defecto</p>
            </div>
            <EmeraldSwitch
              checked={
                (draft.display.groupingMode ||
                  (draft.display.groupBySubcategory ? 'colapsada' : 'fluida')) === 'colapsada'
              }
              onChange={(v) =>
                setDraft((prev) => ({
                  ...prev,
                  display: {
                    ...prev.display,
                    groupBySubcategory: v,
                    groupingMode: v ? 'colapsada' : 'fluida',
                  },
                }))
              }
            />
          </div>

          <button
            type="button"
            onClick={() => setSettingsDrill('categories-manager')}
            className="w-full p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2 text-left cursor-pointer hover:border-[#164e43]/50"
          >
            <div>
              <p className="text-[13px] font-bold">Categorías en la tienda</p>
              <p className="text-[11px] text-slate-500">
                {draftCategories.length} configuradas
              </p>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => setSettingsDrill('store-data')}
            className="w-full p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2 text-left cursor-pointer hover:border-[#164e43]/50"
          >
            <div>
              <p className="text-[13px] font-bold">Datos de tu web</p>
              <p className="text-[11px] text-slate-500">Nombre, WhatsApp y país</p>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
          </button>

          <div className="p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2">
            <div>
              <p className="text-[12px] font-bold">
                Aparecer en el marketplace de {settings.category || 'LIDINI'}
              </p>
              <p className="text-[11px] text-slate-500">Aumenta la visibilidad orgánica</p>
            </div>
            <EmeraldSwitch
              checked={draft.marketplaceEnabled}
              onChange={(v) => setDraft((prev) => ({ ...prev, marketplaceEnabled: v }))}
            />
          </div>

          <button
            type="button"
            onClick={() => setSettingsDrill('pause-web')}
            className="w-full p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2 text-left cursor-pointer hover:border-[#164e43]/50"
          >
            <div>
              <p className="text-[13px] font-bold">Pausar web</p>
              <p className="text-[11px] text-slate-500">
                {draftIsDisabled ? 'Tienda pausada temporalmente' : 'Tienda activa y recibiendo pedidos'}
              </p>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
          </button>
        </div>
      </div>
    );
  };

  const statusText = useMemo(() => {
    const pubLabel = settings.lastPublishedAt || settings.webBuilderPublished ? 'Publicada' : 'Borrador';
    if (pendingChangesCount > 0) {
      return `${pubLabel} · ${pendingChangesCount} ${
        pendingChangesCount === 1 ? 'cambio sin publicar' : 'cambios sin publicar'
      }`;
    }
    return `${pubLabel} · Al día`;
  }, [settings.lastPublishedAt, settings.webBuilderPublished, pendingChangesCount]);

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#f5f6f8]">
      {/* ===================================================================
          DESKTOP / LAPTOP TOP BAR (hidden on mobile)
          =================================================================== */}
      <div className="hidden md:flex items-center justify-between gap-4 px-5 py-3 bg-white border-b border-slate-200 shrink-0 relative">
        <div>
          <h1 className="text-[17px] font-bold text-slate-900 leading-tight">Mi web</h1>
          <div className="flex items-center gap-1.5 text-[12px] text-slate-500 mt-0.5">
            <span
              className={`w-2 h-2 rounded-full ${
                pendingChangesCount > 0 ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
            />
            <span>{statusText}</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Readiness Checklist Pill */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsReadinessOpen((o) => !o)}
              className="px-3 py-1.5 rounded-xl bg-[#ecfdf5] text-[#164e43] hover:bg-emerald-100 text-[12px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <span>
                Lista para vender · {readiness.completedCount} de {readiness.totalCount}
              </span>
            </button>

            {isReadinessOpen && (
              <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-xl border border-slate-200 p-4 z-50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-bold text-slate-900">
                    Checklist de tu web
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsReadinessOpen(false)}
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </button>
                </div>
                <div className="space-y-2">
                  {readiness.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setIsReadinessOpen(false);
                        setActiveRail(item.target.panel);
                        setSettingsDrill((item.target.drill as SettingsDrill) || null);
                      }}
                      className="w-full p-2.5 rounded-xl border border-slate-100 hover:border-[#164e43]/40 flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                          item.done
                            ? 'bg-emerald-100 text-[#164e43]'
                            : 'bg-slate-100 text-slate-400'
                        }`}
                      >
                        <IoCheckmarkOutline className="w-3.5 h-3.5" />
                      </span>
                      <span className="text-[12px] font-medium text-slate-700 flex-1">
                        {item.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Device Switcher */}
          <div className="inline-flex items-center p-1 rounded-xl border border-slate-200 bg-slate-50">
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[12px] font-semibold cursor-pointer transition-colors ${
                viewport === 'mobile'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <IoPhonePortraitOutline className="w-3.5 h-3.5" />
              <span>Celular</span>
            </button>
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[12px] font-semibold cursor-pointer transition-colors ${
                viewport === 'desktop'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <DesktopLaptopIcon className="w-3.5 h-3.5" />
              <span>Computadora</span>
            </button>
          </div>

          <a
            href={fullPublicUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-bold text-slate-800 transition-colors"
          >
            <IoOpenOutline className="w-3.5 h-3.5" />
            <span>Ver mi web</span>
          </a>

          <button
            type="button"
            onClick={handlePublish}
            disabled={isPublishing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12px] font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-70"
          >
            <span>{isPublishing ? 'Publicando...' : 'Publicar'}</span>
            {pendingChangesCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-300 text-[#062019] text-[10px] font-extrabold leading-none">
                {pendingChangesCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* ===================================================================
          DESKTOP / LAPTOP 3-COLUMN STUDIO
          =================================================================== */}
      <div className="hidden md:flex flex-1 min-h-0 overflow-hidden">
        {/* Left Vertical Rail (72px) */}
        <aside className="w-[74px] bg-white border-r border-slate-200 flex flex-col items-center py-3 justify-between shrink-0">
          <div className="flex flex-col items-center gap-2 w-full px-1.5">
            {[
              { id: 'secciones' as RailTab, label: 'Secciones', Icon: IoLayersOutline },
              { id: 'diseno' as RailTab, label: 'Diseño', Icon: IoColorPaletteOutline },
              { id: 'ajustes' as RailTab, label: 'Ajustes', Icon: IoSettingsOutline },
            ].map(({ id, label, Icon }) => {
              const isAct = activeRail === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setActiveRail(isAct ? null : id);
                    setSettingsDrill(null);
                    setSelectedSectionEditor(null);
                  }}
                  className={`w-full py-2.5 rounded-xl flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                    isAct
                      ? 'bg-[#ecfdf5] text-[#164e43]'
                      : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-[11px] font-semibold">{label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenHelp}
            title="Ayuda"
            className="w-9 h-9 rounded-full border border-slate-200 text-slate-500 hover:text-[#164e43] flex items-center justify-center cursor-pointer"
          >
            <IoHelpCircleOutline className="w-5 h-5" />
          </button>
        </aside>

        {/* Main Stage / Puck Visual Editor */}
        {activeRail === 'secciones' ? (
          <MiWebPuckEditor
            key={puckSessionKey}
            settings={settings}
            products={products}
            config={draft}
            categoriesFull={draftCategories}
            dbContext={liveDbContext}
            viewport={viewport}
            isAiFilling={isAiFilling}
            onAiFill={handleAiFill}
            onChangeData={handlePuckDataChange}
            onApplyTemplate={handleApplyTemplate}
            onSaveCustomTemplate={handleSaveCustomTemplate}
            onDeleteCustomTemplate={handleDeleteCustomTemplate}
          />
        ) : (
          <>
            {/* Center Preview Stage */}
            <div className="flex-1 min-w-0 bg-[#f5f6f8] p-5 flex flex-col items-center justify-center relative overflow-hidden">
              {viewport === 'mobile' ? (
                <div className="w-[390px] h-full max-h-[760px] bg-white rounded-[26px] shadow-2xl border border-slate-200/90 overflow-y-auto relative transform-gpu">
                  <StorefrontRenderer
                    settings={settings}
                    products={products}
                    config={draft}
                    categoriesFull={draftCategories}
                    dbContext={liveDbContext}
                    viewport="mobile"
                    editMode={false}
                    selectedSection={selectedSectionEditor}
                    selectedBlockId={selectedBlockId}
                    onSelectSection={handleSelectSectionFromCanvas}
                    onSelectBlock={handleSelectBlockFromCanvas}
                  />
                </div>
              ) : (
                <div className="w-full max-w-[960px] h-full bg-white rounded-2xl shadow-xl border border-slate-200 overflow-y-auto relative transform-gpu">
                  <StorefrontRenderer
                    settings={settings}
                    products={products}
                    config={draft}
                    categoriesFull={draftCategories}
                    dbContext={liveDbContext}
                    viewport="desktop"
                    editMode={false}
                    selectedSection={selectedSectionEditor}
                    selectedBlockId={selectedBlockId}
                    onSelectSection={handleSelectSectionFromCanvas}
                    onSelectBlock={handleSelectBlockFromCanvas}
                  />
                </div>
              )}

              {showSectionHint && (
                <button
                  type="button"
                  onClick={() => setShowSectionHint(false)}
                  className="mt-3 px-4 py-1.5 rounded-full bg-slate-900/85 text-white text-[12px] font-medium shadow-lg backdrop-blur-xs cursor-pointer hover:bg-slate-900"
                >
                  Cambia a Secciones para arrastrar y editar bloques con Puck
                </button>
              )}
            </div>

            {/* Right Inspector */}
            {activeRail && (
              <aside className="w-[350px] lg:w-[390px] bg-white border-l border-slate-200 overflow-y-auto shrink-0">
                {renderInspectorContent(activeRail, false)}
              </aside>
            )}
          </>
        )}
      </div>

      {/* ===================================================================
          MOBILE STUDIO (md:hidden)
          =================================================================== */}
      <div className="flex md:hidden flex-col h-[100dvh] bg-white relative">
        {/* Mobile Header */}
        <header className="px-3 py-2.5 border-b border-slate-200 bg-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBackToHome}
              className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
              aria-label="Volver al panel"
            >
              <IoChevronBackOutline className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-slate-900 leading-tight">Mi web</p>
              <p className="text-[11px] text-slate-500 truncate">{statusText}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsReadinessOpen((o) => !o)}
              className="px-2.5 py-1 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11px] font-bold cursor-pointer"
            >
              {readiness.completedCount} de {readiness.totalCount}
            </button>
            <a
              href={fullPublicUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700"
              title="Abrir tienda en lidini.com"
            >
              <IoOpenOutline className="w-4 h-4" />
            </a>
          </div>
        </header>

        {/* Mobile Live Storefront Preview */}
        <div className="flex-1 overflow-y-auto relative bg-white">
          <StorefrontRenderer
            settings={settings}
            products={products}
            config={draft}
            categoriesFull={draftCategories}
            dbContext={liveDbContext}
            viewport="mobile"
            editMode
            selectedSection={selectedSectionEditor}
            selectedBlockId={selectedBlockId}
            onSelectSection={handleSelectSectionFromCanvas}
            onSelectBlock={handleSelectBlockFromCanvas}
          />
          {showSectionHint && !mobileSheetTab && (
            <div className="sticky bottom-3 flex justify-center pointer-events-none">
              <button
                type="button"
                onClick={() => setShowSectionHint(false)}
                className="pointer-events-auto px-4 py-1.5 rounded-full bg-slate-900/85 text-white text-[12px] font-medium shadow-lg"
              >
                Toca una sección para editarla
              </button>
            </div>
          )}
        </div>

        {/* Mobile Slide-Up Sheet */}
        {mobileSheetTab && (
          <div className="absolute inset-x-0 bottom-[60px] z-30 max-h-[64dvh] bg-white rounded-t-2xl shadow-2xl border-t border-slate-200 flex flex-col">
            <div className="pt-2 pb-1 flex justify-center shrink-0">
              <div className="w-10 h-1 rounded-full bg-slate-300" />
            </div>
            <div className="flex-1 overflow-y-auto">
              {renderInspectorContent(mobileSheetTab, true)}
            </div>
          </div>
        )}

        {/* Mobile Fixed Bottom Action Bar */}
        <nav className="h-[60px] bg-white border-t border-slate-200 px-3 flex items-center justify-between gap-2 shrink-0 z-40">
          {[
            { id: 'secciones' as RailTab, label: 'Secciones', Icon: IoLayersOutline },
            { id: 'diseno' as RailTab, label: 'Diseño', Icon: IoColorPaletteOutline },
            { id: 'ajustes' as RailTab, label: 'Ajustes', Icon: IoSettingsOutline },
          ].map(({ id, label, Icon }) => {
            const isAct = mobileSheetTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setMobileSheetTab(isAct ? null : id);
                  setSettingsDrill(null);
                  setSelectedSectionEditor(null);
                }}
                className={`flex-1 py-1.5 rounded-xl flex flex-col items-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
                  isAct ? 'bg-[#ecfdf5] text-[#164e43]' : 'text-slate-600'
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
            className="px-3.5 py-2.5 rounded-xl bg-[#164e43] text-white text-[12px] font-bold flex items-center gap-1.5 shrink-0 shadow-xs cursor-pointer disabled:opacity-70"
          >
            <span>{isPublishing ? '...' : 'Publicar'}</span>
            {pendingChangesCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-300 text-[#062019] text-[10px] font-extrabold leading-none">
                {pendingChangesCount}
              </span>
            )}
          </button>
        </nav>

        {/* Mobile Fullscreen Puck Editor */}
        {mobilePuckOpen && (
          <div className="fixed inset-0 z-50 bg-white flex flex-col">
            <MiWebPuckEditor
              key={puckSessionKey}
              settings={settings}
              products={products}
              config={draft}
              categoriesFull={draftCategories}
              dbContext={liveDbContext}
              viewport="mobile"
              isAiFilling={isAiFilling}
              onAiFill={handleAiFill}
              onChangeData={handlePuckDataChange}
              onApplyTemplate={handleApplyTemplate}
              onSaveCustomTemplate={handleSaveCustomTemplate}
              onDeleteCustomTemplate={handleDeleteCustomTemplate}
              onCloseMobile={() => setMobilePuckOpen(false)}
            />
          </div>
        )}
      </div>
    </div>
  );
};
