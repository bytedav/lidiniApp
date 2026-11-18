import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ConfiguracionSubTab,
  MiWebBorderStyle,
  MiWebCardSize,
  MiWebCategoryDisplay,
  MiWebCategorySort,
  MiWebColorMode,
  MiWebConfig,
  MiWebFontPreset,
  MiWebPhotoRatio,
  MiWebProductSort,
  MiWebSectionKey,
  MiWebTitleCase,
  Product,
  StoreCategoryItem,
  StoreSettings,
} from '../types';
import {
  applyMiWebPreset,
  computeMiWebReadiness,
  countMiWebPendingChanges,
  createDefaultMiWebConfig,
  MI_WEB_BRAND_COLORS,
  MI_WEB_FONT_OPTIONS,
} from './miweb/miWebUtils';
import { StorefrontRenderer } from './miweb/StorefrontRenderer';
import {
  generateMiWebAiFillApi,
  publishMiWebApi,
  saveMiWebCategoriesApi,
} from '../services/miWebService';
import { uploadImageToR2 } from '../services/r2Service';
import { notifyAction } from '../components/ActionToast';
import {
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
    }
  }, [settings.id]);

  // UI Navigation states
  const [viewport, setViewport] = useState<'mobile' | 'desktop'>('mobile');
  const [activeRail, setActiveRail] = useState<RailTab | null>('secciones');
  const [mobileSheetTab, setMobileSheetTab] = useState<RailTab | null>(null);
  const [selectedSectionEditor, setSelectedSectionEditor] = useState<MiWebSectionKey | null>(null);
  const [settingsDrill, setSettingsDrill] = useState<SettingsDrill>(null);
  const [fontTarget, setFontTarget] = useState<'title' | 'body'>('title');
  const [isReadinessOpen, setIsReadinessOpen] = useState(false);
  const [showSectionHint, setShowSectionHint] = useState(true);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isAiFilling, setIsAiFilling] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);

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
          groupingMode: draft.display.groupBySubcategory ? 'colapsada' : 'fluida',
          layoutBlock: draft.display.cardSize === 'grande' ? 'vertical' : 'horizontal',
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
        groupingMode: draft.display.groupBySubcategory ? 'colapsada' : 'fluida',
        layoutBlock: draft.display.cardSize === 'grande' ? 'vertical' : 'horizontal',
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
      notifyAction('¡Tu web ha sido publicada correctamente!');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleSelectSectionFromCanvas = (section: MiWebSectionKey) => {
    setShowSectionHint(false);
    setSelectedSectionEditor(section);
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
      setSettingsDrill(null);
    };

    // ------------------- SECCIONES -------------------
    if (tab === 'secciones') {
      if (selectedSectionEditor === 'announcement') {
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
                <span>Barra de avisos</span>
              </button>
              <button type="button" onClick={closeInspector} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <IoCloseOutline className="w-4.5 h-4.5" />
              </button>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-slate-50/50">
              <span className="font-semibold">Mostrar barra superior</span>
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
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                Etiqueta destacada (opcional)
              </label>
              <input
                type="text"
                value={draft.sections.announcement.badge || ''}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    sections: {
                      ...prev.sections,
                      announcement: { ...prev.sections.announcement, badge: e.target.value },
                    },
                  }))
                }
                placeholder="Ej: NUEVO o ENVÍO GRATIS"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                Texto del aviso
              </label>
              <textarea
                rows={3}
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
                placeholder="Escríbenos por WhatsApp para consultar"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] outline-none focus:border-[#164e43] resize-none"
              />
            </div>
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

            <div className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-slate-50/50">
              <span className="font-semibold">Mostrar portada</span>
              <EmeraldSwitch
                checked={draft.sections.cover.visible}
                onChange={(v) =>
                  setDraft((prev) => ({
                    ...prev,
                    sections: { ...prev.sections, cover: { ...prev.sections.cover, visible: v } },
                  }))
                }
              />
            </div>

            {/* Banner Desktop & Mobile */}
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

            <div>
              <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                Título principal
              </label>
              <input
                type="text"
                value={draft.sections.cover.title}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    sections: { ...prev.sections, cover: { ...prev.sections.cover, title: e.target.value } },
                  }))
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                Subtítulo
              </label>
              <textarea
                rows={2}
                value={draft.sections.cover.subtitle}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    sections: {
                      ...prev.sections,
                      cover: { ...prev.sections.cover, subtitle: e.target.value },
                    },
                  }))
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] outline-none focus:border-[#164e43] resize-none"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                Texto del botón
              </label>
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
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
              />
            </div>
          </div>
        );
      }

      if (selectedSectionEditor === 'catalog') {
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
                <span>Catálogo</span>
              </button>
              <button type="button" onClick={closeInspector} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <IoCloseOutline className="w-4.5 h-4.5" />
              </button>
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                Título de la sección
              </label>
              <input
                type="text"
                value={draft.sections.catalog.title}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    sections: {
                      ...prev.sections,
                      catalog: { ...prev.sections.catalog, title: e.target.value },
                    },
                  }))
                }
                placeholder="Nuestros productos"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                Texto del buscador
              </label>
              <input
                type="text"
                value={draft.sections.catalog.searchPlaceholder}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    sections: {
                      ...prev.sections,
                      catalog: { ...prev.sections.catalog, searchPlaceholder: e.target.value },
                    },
                  }))
                }
                placeholder="Buscar en la tienda"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
              />
            </div>

            <div className="p-3 rounded-xl bg-[#f0fdf4] border border-emerald-200 text-[12px] text-emerald-950">
              Para editar el estilo visual de productos y categorías ve a{' '}
              <button
                type="button"
                onClick={() => {
                  setSelectedSectionEditor(null);
                  setActiveRail('ajustes');
                  if (isMobileSheet) setMobileSheetTab('ajustes');
                }}
                className="font-bold underline cursor-pointer"
              >
                Ajustes
              </button>
              .
            </div>
          </div>
        );
      }

      if (selectedSectionEditor === 'promises') {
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
                <span>Promesas</span>
              </button>
              <button type="button" onClick={closeInspector} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <IoCloseOutline className="w-4.5 h-4.5" />
              </button>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-slate-50/50">
              <span className="font-semibold">Mostrar promesas</span>
              <EmeraldSwitch
                checked={draft.sections.promises.visible}
                onChange={(v) =>
                  setDraft((prev) => ({
                    ...prev,
                    sections: { ...prev.sections, promises: { ...prev.sections.promises, visible: v } },
                  }))
                }
              />
            </div>

            <div className="space-y-3">
              {draft.sections.promises.items.map((item, idx) => (
                <div key={item.id} className="p-3 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500 uppercase">
                      Promesa {idx + 1}
                    </span>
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
                      className="text-[11px] border border-slate-200 rounded px-2 py-1 bg-white"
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
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-[12px] font-semibold"
                  />
                  <textarea
                    rows={2}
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
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-[12px] resize-none"
                  />
                </div>
              ))}
            </div>
          </div>
        );
      }

      // Main Secciones list matching reference screenshot
      const sectionMeta: Record<
        MiWebSectionKey,
        { title: string; subtitle: string; canHide: boolean; visible: boolean }
      > = {
        announcement: {
          title: 'Barra de avisos',
          subtitle: draft.sections.announcement.text || 'Escríbenos por WhatsApp...',
          canHide: true,
          visible: draft.sections.announcement.visible,
        },
        cover: {
          title: 'Portada',
          subtitle: draft.sections.cover.visible ? draft.sections.cover.title : 'Sin configurar',
          canHide: true,
          visible: draft.sections.cover.visible,
        },
        catalog: {
          title: 'Catálogo',
          subtitle: `${products.filter((p) => !p.isArchived && p.productType !== 'Oculto:').length} productos`,
          canHide: false,
          visible: true,
        },
        promises: {
          title: 'Promesas',
          subtitle: 'Envío · WhatsApp · Compra protegida',
          canHide: true,
          visible: draft.sections.promises.visible,
        },
      };

      return (
        <div className="p-4 space-y-4 text-slate-900">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-bold">Secciones</h3>
              <p className="text-[12px] text-slate-500 mt-0.5">
                Toca una para editar. Arrastra o reordena.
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

          <button
            type="button"
            onClick={handleAiFill}
            disabled={isAiFilling}
            className="w-full py-2.5 px-4 rounded-xl bg-[#062019] hover:bg-[#123e35] text-white text-[13px] font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer disabled:opacity-70"
          >
            <IoSparklesOutline className="w-4 h-4 text-emerald-300" />
            <span>{isAiFilling ? 'Generando textos...' : 'Rellenar con IA'}</span>
          </button>

          <div className="space-y-2.5">
            {draft.sectionOrder.map((secKey, idx) => {
              const info = sectionMeta[secKey];
              return (
                <div
                  key={secKey}
                  onClick={() => setSelectedSectionEditor(secKey)}
                  className="p-3 rounded-xl border border-slate-200 hover:border-[#164e43]/50 bg-white flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <div
                    className="flex flex-col text-slate-400 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveSection(idx, -1)}
                      className="hover:text-slate-700 disabled:opacity-25 cursor-pointer p-0.5"
                      title="Subir sección"
                    >
                      <IoArrowUpCircleOutline className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === draft.sectionOrder.length - 1}
                      onClick={() => handleMoveSection(idx, 1)}
                      className="hover:text-slate-700 disabled:opacity-25 cursor-pointer p-0.5"
                      title="Bajar sección"
                    >
                      <IoArrowDownCircleOutline className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-bold text-slate-900">{info.title}</span>
                      {!info.visible && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                          Oculta
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">{info.subtitle}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {info.canHide ? (
                      <EmeraldSwitch
                        checked={info.visible}
                        onChange={(v) => {
                          setDraft((prev) => ({
                            ...prev,
                            sections: {
                              ...prev.sections,
                              [secKey]: { ...(prev.sections as any)[secKey], visible: v },
                            },
                          }));
                        }}
                      />
                    ) : (
                      <span title="El catálogo siempre es visible en tu tienda">
                        <IoInformationCircleOutline className="w-4.5 h-4.5 text-slate-300" />
                      </span>
                    )}
                    <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    // ------------------- DISEÑO -------------------
    if (tab === 'diseno') {
      return (
        <div className="p-4 space-y-5 text-slate-900 text-[13px]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-bold">Diseño</h3>
              <p className="text-[12px] text-slate-500 mt-0.5">
                Colores, tipografía y estilo de tu tienda.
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

          {/* Logo de tu marca */}
          <div className="space-y-1.5">
            <span className="block text-[12px] font-bold">Logo de tu marca</span>
            <p className="text-[11px] text-slate-500">
              Se muestra cuadrado en la cabecera y como ícono en el navegador. Mín. 100×100 px.
            </p>
            <div className="flex items-center gap-3 pt-1">
              <div className="w-14 h-14 rounded-xl border border-slate-200 overflow-hidden bg-slate-50 flex items-center justify-center shrink-0">
                {draft.design.logoUrl ? (
                  <img
                    src={draft.design.logoUrl}
                    alt="Logo"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div
                    style={{ backgroundColor: draft.design.primaryColor }}
                    className="w-full h-full flex items-center justify-center text-white font-bold text-lg"
                  >
                    {(draftBusinessName || settings.username || 'L').charAt(0).toLowerCase()}
                  </div>
                )}
              </div>
              <label className="flex-1 py-2.5 px-3 border border-slate-200 hover:border-[#164e43] rounded-xl text-center text-[12px] font-semibold cursor-pointer bg-white">
                {uploadingKey === 'logo'
                  ? 'Subiendo...'
                  : draft.design.logoUrl
                    ? 'Cambiar logo'
                    : 'Subir logo'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    handleUploadAsset(f, 'logo', draft.design.logoUrl, (url) =>
                      setDraft((prev) => ({ ...prev, design: { ...prev.design, logoUrl: url } }))
                    );
                  }}
                />
              </label>
              {draft.design.logoUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, design: { ...prev.design, logoUrl: '' } }))
                  }
                  className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                  title="Quitar logo"
                >
                  <IoTrashOutline className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Logo largo */}
          <div className="space-y-1.5">
            <span className="block text-[12px] font-bold">Logo largo (opcional)</span>
            <p className="text-[11px] text-slate-500">
              Para marcas cuyo nombre está en el logo. Se muestra en lugar del ícono en la cabecera. Mín. 240×80 px.
            </p>
            <div className="flex items-center gap-2">
              <label className="flex-1 py-3 px-4 border border-dashed border-slate-300 hover:border-[#164e43] rounded-xl flex items-center justify-center gap-2 text-[12px] font-semibold text-slate-700 cursor-pointer bg-slate-50/60">
                <IoCloudUploadOutline className="w-4 h-4" />
                <span>
                  {uploadingKey === 'long-logo'
                    ? 'Subiendo...'
                    : draft.design.longLogoUrl
                      ? 'Cambiar logo largo'
                      : 'Subir logo largo'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    handleUploadAsset(f, 'long-logo', draft.design.longLogoUrl, (url) =>
                      setDraft((prev) => ({ ...prev, design: { ...prev.design, longLogoUrl: url } }))
                    );
                  }}
                />
              </label>
              {draft.design.longLogoUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, design: { ...prev.design, longLogoUrl: '' } }))
                  }
                  className="p-2.5 text-rose-500 hover:bg-rose-50 rounded-lg border border-slate-200 cursor-pointer"
                >
                  <IoTrashOutline className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Posición del logo */}
          <div className="space-y-2">
            <span className="block text-[12px] font-bold">Posición del logo</span>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { id: 'left' as const, label: 'A la izquierda' },
                { id: 'center' as const, label: 'Al centro' },
              ].map((opt) => {
                const isSel = draft.design.logoPosition === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        design: { ...prev.design, logoPosition: opt.id },
                      }))
                    }
                    className={`p-3 rounded-xl border text-center transition-all cursor-pointer relative ${
                      isSel
                        ? 'border-[#164e43] bg-[#f0fdf4]'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    {isSel && (
                      <IoCheckmarkCircle className="w-4 h-4 text-[#164e43] absolute top-2 right-2" />
                    )}
                    <div
                      className={`h-8 bg-slate-100 rounded-md mb-2 flex items-center px-2 ${
                        opt.id === 'center' ? 'justify-center' : 'justify-start'
                      }`}
                    >
                      <span
                        style={{ backgroundColor: draft.design.primaryColor }}
                        className="w-4 h-4 rounded-sm"
                      />
                    </div>
                    <span className="text-[12px] font-semibold">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Color de tu marca */}
          <div className="space-y-2">
            <span className="block text-[12px] font-bold">Color de tu marca</span>
            <p className="text-[11px] text-slate-500">Se usa en botones, enlaces y acentos.</p>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={draft.design.primaryColor}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    design: { ...prev.design, primaryColor: e.target.value },
                  }))
                }
                className="w-10 h-10 rounded-xl border border-slate-200 cursor-pointer p-0.5 bg-white"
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
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-[12px] font-mono uppercase"
              />
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {MI_WEB_BRAND_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      design: { ...prev.design, primaryColor: hex },
                    }))
                  }
                  style={{ backgroundColor: hex }}
                  className={`w-7 h-7 rounded-lg cursor-pointer transition-transform ${
                    draft.design.primaryColor.toLowerCase() === hex.toLowerCase()
                      ? 'ring-2 ring-offset-1 ring-[#164e43] scale-110'
                      : 'hover:scale-105'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Estilos / Presets matching screenshots */}
          <div className="space-y-2">
            <span className="block text-[12px] font-bold">Estilos rápidos</span>
            <div className="space-y-2">
              {[
                {
                  id: 'editorial' as const,
                  title: 'Editorial',
                  desc: 'Elegante + Geométrica · fotos altas, mayúsculas',
                  btn: 'Usar Editorial',
                },
                {
                  id: 'minimal' as const,
                  title: 'Minimal',
                  desc: 'Limpia + Limpia · fotos verticales, sin distracciones',
                  btn: 'Usar Minimal',
                },
                {
                  id: 'moderno' as const,
                  title: 'Moderno',
                  desc: 'Directa + Moderna · el balance clásico para tienda',
                  btn: 'Usar Moderno',
                },
              ].map((p) => (
                <div
                  key={p.id}
                  className="p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-[12px] font-bold">{p.title}</p>
                    <p className="text-[11px] text-slate-500">{p.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDraft((prev) => applyMiWebPreset(prev, p.id));
                      notifyAction(`Estilo ${p.title} aplicado`);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-[#164e43] hover:text-[#164e43] text-[11px] font-semibold shrink-0 cursor-pointer"
                  >
                    {p.btn}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Textos (8-font grid) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-bold">Textos</span>
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setFontTarget('title')}
                  className={`px-2 py-1 rounded-md cursor-pointer ${
                    fontTarget === 'title' ? 'bg-white shadow-2xs text-[#164e43]' : 'text-slate-600'
                  }`}
                >
                  Títulos
                </button>
                <button
                  type="button"
                  onClick={() => setFontTarget('body')}
                  className={`px-2 py-1 rounded-md cursor-pointer ${
                    fontTarget === 'body' ? 'bg-white shadow-2xs text-[#164e43]' : 'text-slate-600'
                  }`}
                >
                  Cuerpo
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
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
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      isSel
                        ? 'border-[#164e43] bg-[#f0fdf4]'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <p style={{ fontFamily: f.fontFamily }} className="text-[14px] font-bold">
                      Aa Bb
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5">{f.label}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bordes */}
          <div className="space-y-2">
            <span className="block text-[12px] font-bold">Bordes</span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'redondo' as MiWebBorderStyle, label: 'Redondo' },
                { id: 'suave' as MiWebBorderStyle, label: 'Suave' },
                { id: 'recto' as MiWebBorderStyle, label: 'Recto' },
              ].map((b) => {
                const isSel = draft.design.borders === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        design: { ...prev.design, borders: b.id },
                      }))
                    }
                    className={`py-2 px-2 rounded-xl border text-[12px] font-semibold cursor-pointer ${
                      isSel
                        ? 'border-[#164e43] bg-[#f0fdf4] text-[#164e43]'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {b.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Modo de color */}
          <div className="space-y-1.5">
            <span className="block text-[12px] font-bold">Modo de color</span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'automatico' as MiWebColorMode, label: 'Automático' },
                { id: 'claro' as MiWebColorMode, label: 'Claro' },
                { id: 'oscuro' as MiWebColorMode, label: 'Oscuro' },
              ].map((m) => {
                const isSel = draft.design.colorMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        design: { ...prev.design, colorMode: m.id },
                      }))
                    }
                    className={`py-2 px-2 rounded-xl border text-[12px] font-semibold cursor-pointer ${
                      isSel
                        ? 'border-[#164e43] bg-[#f0fdf4] text-[#164e43]'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500">
              {draft.design.colorMode === 'automatico'
                ? 'Tus clientes eligen el modo claro u oscuro.'
                : draft.design.colorMode === 'claro'
                  ? 'Siempre fondo blanco limpio.'
                  : 'Fondo oscuro elegante.'}
            </p>
          </div>

          {/* Ocultar decimales */}
          <div className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
            <div>
              <p className="text-[12px] font-bold">Ocultar decimales</p>
              <p className="text-[11px] text-slate-500">Muestra S/ 35 en vez de S/ 35.00</p>
            </div>
            <EmeraldSwitch
              checked={draft.design.hideDecimals}
              onChange={(v) =>
                setDraft((prev) => ({ ...prev, design: { ...prev.design, hideDecimals: v } }))
              }
            />
          </div>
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
                      display: { ...prev.display, cardSize: opt.id },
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
              <p className="text-[12px] font-bold">Agrupar por subcategoría</p>
              <p className="text-[11px] text-slate-500">Separa el catálogo por secciones</p>
            </div>
            <EmeraldSwitch
              checked={draft.display.groupBySubcategory}
              onChange={(v) =>
                setDraft((prev) => ({
                  ...prev,
                  display: { ...prev.display, groupBySubcategory: v },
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

        {/* Center Preview Stage */}
        <div className="flex-1 min-w-0 bg-[#f5f6f8] p-5 flex flex-col items-center justify-center relative overflow-hidden">
          {viewport === 'mobile' ? (
            <div className="w-[390px] h-full max-h-[760px] bg-white rounded-[26px] shadow-2xl border border-slate-200/90 overflow-y-auto relative">
              <StorefrontRenderer
                settings={settings}
                products={products}
                config={draft}
                categoriesFull={draftCategories}
                viewport="mobile"
                editMode
                selectedSection={selectedSectionEditor}
                onSelectSection={handleSelectSectionFromCanvas}
              />
            </div>
          ) : (
            <div className="w-full max-w-[960px] h-full bg-white rounded-2xl shadow-xl border border-slate-200 overflow-y-auto relative">
              <StorefrontRenderer
                settings={settings}
                products={products}
                config={draft}
                categoriesFull={draftCategories}
                viewport="desktop"
                editMode
                selectedSection={selectedSectionEditor}
                onSelectSection={handleSelectSectionFromCanvas}
              />
            </div>
          )}

          {showSectionHint && (
            <button
              type="button"
              onClick={() => setShowSectionHint(false)}
              className="mt-3 px-4 py-1.5 rounded-full bg-slate-900/85 text-white text-[12px] font-medium shadow-lg backdrop-blur-xs cursor-pointer hover:bg-slate-900"
            >
              Toca una sección para editarla
            </button>
          )}
        </div>

        {/* Right Inspector */}
        {activeRail && (
          <aside className="w-[350px] lg:w-[390px] bg-white border-l border-slate-200 overflow-y-auto shrink-0">
            {renderInspectorContent(activeRail, false)}
          </aside>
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
            viewport="mobile"
            editMode
            selectedSection={selectedSectionEditor}
            onSelectSection={handleSelectSectionFromCanvas}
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
      </div>
    </div>
  );
};
