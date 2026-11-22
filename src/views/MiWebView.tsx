import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ConfiguracionSubTab,
  DaySchedule,
  DayScheduleMode,
  GroupingMode,
  LayoutBlock,
  MiWebAdditionalCheckoutField,
  MiWebConfig,
  MiWebProductSort,
  PaymentPageConfig,
  StoreSettings,
} from '../types';
import {
  cloneDefaultAdditionalCheckoutFields,
  countMiWebPendingChanges,
  createDefaultMiWebConfig,
  DEFAULT_STOREFRONT_FIELDS,
} from './miweb/miWebUtils';
import { colorPalette, normalizeBusinessHoursSchedule } from '../mockData';
import {
  generateMiWebAiFillApi,
  publishMiWebApi,
} from '../services/miWebService';
import { uploadImageToR2 } from '../services/r2Service';
import { notifyAction } from '../components/ActionToast';
import {
  IoAddOutline,
  IoCheckmarkOutline,
  IoChevronBackOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoColorPaletteOutline,
  IoCopyOutline,
  IoImageOutline,
  IoLockClosedOutline,
  IoLogoFacebook,
  IoLogoInstagram,
  IoLogoTiktok,
  IoLogoTwitter,
  IoLogoWhatsapp,
  IoOpenOutline,
  IoPhonePortraitOutline,
  IoRefreshOutline,
  IoSettingsOutline,
  IoSparklesOutline,
  IoTimeOutline,
  IoTrashOutline,
} from '../components/Icons';

import {
  isPlainLeftClick,
  MiWebDrill,
  MiWebRail,
  pathFromState,
} from '../routing/dashboardRoutes';

type RailTab = MiWebRail;

type InspectorDrill = MiWebDrill | null;

const BUSINESS_HOURS_TIMEZONES = [
  { value: 'America/Lima', label: 'Perú (America/Lima)' },
  { value: 'America/Mexico_City', label: 'México (America/Mexico_City)' },
  { value: 'America/Bogota', label: 'Colombia (America/Bogota)' },
  { value: 'America/Santiago', label: 'Chile (America/Santiago)' },
  { value: 'America/Argentina/Buenos_Aires', label: 'Argentina (Buenos Aires)' },
  { value: 'America/Guayaquil', label: 'Ecuador (America/Guayaquil)' },
  { value: 'Europe/Madrid', label: 'España (Europe/Madrid)' },
  { value: 'America/New_York', label: 'EE.UU. Este (New York)' },
];

interface MiWebViewProps {
  settings: StoreSettings;
  onUpdateSettings: (newSettings: StoreSettings) => void | Promise<boolean | void>;
  onSavePaymentConfig?: (nextPaymentConfig: PaymentPageConfig) => Promise<boolean>;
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

export const MiWebView: React.FC<MiWebViewProps> = ({
  settings,
  onUpdateSettings,
  onSavePaymentConfig,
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
  const [draftFacebook, setDraftFacebook] = useState<string>(settings.facebookPage || '');
  const [draftTwitter, setDraftTwitter] = useState<string>(settings.twitterUser || '');
  const [draftHasBusinessHours, setDraftHasBusinessHours] = useState<boolean>(
    Boolean(settings.hasBusinessHours)
  );
  const [draftBusinessHoursTimezone, setDraftBusinessHoursTimezone] = useState<string>(
    settings.businessHoursTimezone || 'America/Lima'
  );
  const [draftBusinessHoursSchedule, setDraftBusinessHoursSchedule] = useState<DaySchedule[]>(() =>
    normalizeBusinessHoursSchedule(settings.businessHoursSchedule)
  );
  const [draftIsDisabled, setDraftIsDisabled] = useState<boolean>(Boolean(settings.isDisabled));
  const [draftDisabledReason, setDraftDisabledReason] = useState<string>(
    settings.disabledReason || ''
  );
  const [draftMinOrderGeneral, setDraftMinOrderGeneral] = useState<number>(
    Number(settings.minOrder?.general || 0)
  );
  const [draftMinOrderPickup, setDraftMinOrderPickup] = useState<number | null>(
    settings.minOrder?.pickup != null ? Number(settings.minOrder.pickup) : null
  );

  // Sync if active store changes
  const storeIdRef = useRef<string | undefined>(settings.id);
  const prevSettingsRef = useRef<StoreSettings>(settings);
  useEffect(() => {
    if (storeIdRef.current !== settings.id) {
      storeIdRef.current = settings.id;
      prevSettingsRef.current = settings;
      setDraft(createDefaultMiWebConfig(settings));
      setDraftSlug(settings.username || '');
      setDraftBusinessName(settings.businessName || '');
      setDraftWhatsapp(settings.whatsappNumber || '');
      setDraftCountry(settings.country || 'Perú');
      setDraftInstagram(settings.instagramUser || '');
      setDraftTiktok(settings.tiktokUser || '');
      setDraftFacebook(settings.facebookPage || '');
      setDraftTwitter(settings.twitterUser || '');
      setDraftHasBusinessHours(Boolean(settings.hasBusinessHours));
      setDraftBusinessHoursTimezone(settings.businessHoursTimezone || 'America/Lima');
      setDraftBusinessHoursSchedule(normalizeBusinessHoursSchedule(settings.businessHoursSchedule));
      setDraftIsDisabled(Boolean(settings.isDisabled));
      setDraftDisabledReason(settings.disabledReason || '');
      setDraftMinOrderGeneral(Number(settings.minOrder?.general || 0));
      setDraftMinOrderPickup(
        settings.minOrder?.pickup != null ? Number(settings.minOrder.pickup) : null
      );
    }
  }, [settings]);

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
  const [newChannelType, setNewChannelType] = useState<
    'instagram' | 'tiktok' | 'facebook' | 'twitter' | 'whatsapp'
  >('facebook');
  const [newChannelHandle, setNewChannelHandle] = useState<string>('');

  // Additional checkout fields creator state (Ajustes -> Pago)
  const [isCreatingField, setIsCreatingField] = useState<boolean>(false);
  const [newFieldLabel, setNewFieldLabel] = useState<string>('');
  const [newFieldType, setNewFieldType] = useState<'text' | 'textarea' | 'select'>('text');
  const [newFieldPlaceholder, setNewFieldPlaceholder] = useState<string>('');
  const [newFieldOptionsText, setNewFieldOptionsText] = useState<string>('');
  const [newFieldRequired, setNewFieldRequired] = useState<boolean>(false);

  // Publishing & asset upload state
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [isSavingPaymentConfig, setIsSavingPaymentConfig] = useState<boolean>(false);
  const [isAiFilling, setIsAiFilling] = useState<boolean>(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [previewRefreshKey, setPreviewRefreshKey] = useState<number>(0);

  // Keep external updates in sync (e.g. changes from TuNegocioView or LiveSync) when that field has not been edited locally
  useEffect(() => {
    if (storeIdRef.current !== settings.id || isPublishing) return;
    const prev = prevSettingsRef.current;
    if (prev === settings) return;

    const prevSlug = prev.username || '';
    const nextSlug = settings.username || '';
    if (prevSlug !== nextSlug) {
      setDraftSlug((cur) => (cur === prevSlug ? nextSlug : cur));
    }

    const prevBusinessName = prev.businessName || '';
    const nextBusinessName = settings.businessName || '';
    if (prevBusinessName !== nextBusinessName) {
      setDraftBusinessName((cur) => (cur === prevBusinessName ? nextBusinessName : cur));
    }

    const prevWhatsapp = prev.whatsappNumber || '';
    const nextWhatsapp = settings.whatsappNumber || '';
    if (prevWhatsapp !== nextWhatsapp) {
      setDraftWhatsapp((cur) => (cur === prevWhatsapp ? nextWhatsapp : cur));
    }

    const prevCountry = prev.country || 'Perú';
    const nextCountry = settings.country || 'Perú';
    if (prevCountry !== nextCountry) {
      setDraftCountry((cur) => (cur === prevCountry ? nextCountry : cur));
    }

    const prevInstagram = prev.instagramUser || '';
    const nextInstagram = settings.instagramUser || '';
    if (prevInstagram !== nextInstagram) {
      setDraftInstagram((cur) => (cur === prevInstagram ? nextInstagram : cur));
    }

    const prevTiktok = prev.tiktokUser || '';
    const nextTiktok = settings.tiktokUser || '';
    if (prevTiktok !== nextTiktok) {
      setDraftTiktok((cur) => (cur === prevTiktok ? nextTiktok : cur));
    }

    const prevFacebook = prev.facebookPage || '';
    const nextFacebook = settings.facebookPage || '';
    if (prevFacebook !== nextFacebook) {
      setDraftFacebook((cur) => (cur === prevFacebook ? nextFacebook : cur));
    }

    const prevTwitter = prev.twitterUser || '';
    const nextTwitter = settings.twitterUser || '';
    if (prevTwitter !== nextTwitter) {
      setDraftTwitter((cur) => (cur === prevTwitter ? nextTwitter : cur));
    }

    const prevHasHours = Boolean(prev.hasBusinessHours);
    const nextHasHours = Boolean(settings.hasBusinessHours);
    if (prevHasHours !== nextHasHours) {
      setDraftHasBusinessHours((cur) => (cur === prevHasHours ? nextHasHours : cur));
    }

    const prevTz = prev.businessHoursTimezone || 'America/Lima';
    const nextTz = settings.businessHoursTimezone || 'America/Lima';
    if (prevTz !== nextTz) {
      setDraftBusinessHoursTimezone((cur) => (cur === prevTz ? nextTz : cur));
    }

    const prevScheduleStr = JSON.stringify(
      normalizeBusinessHoursSchedule(prev.businessHoursSchedule)
    );
    const nextSchedule = normalizeBusinessHoursSchedule(settings.businessHoursSchedule);
    const nextScheduleStr = JSON.stringify(nextSchedule);
    if (prevScheduleStr !== nextScheduleStr) {
      setDraftBusinessHoursSchedule((cur) => {
        const curStr = JSON.stringify(cur);
        if (curStr === nextScheduleStr) return cur;
        return curStr === prevScheduleStr ? nextSchedule : cur;
      });
    }

    const prevDisabled = Boolean(prev.isDisabled);
    const nextDisabled = Boolean(settings.isDisabled);
    if (prevDisabled !== nextDisabled) {
      setDraftIsDisabled((cur) => (cur === prevDisabled ? nextDisabled : cur));
    }

    const prevDisabledReason = prev.disabledReason || '';
    const nextDisabledReason = settings.disabledReason || '';
    if (prevDisabledReason !== nextDisabledReason) {
      setDraftDisabledReason((cur) => (cur === prevDisabledReason ? nextDisabledReason : cur));
    }

    const prevMinGeneral = Number(prev.minOrder?.general || 0);
    const nextMinGeneral = Number(settings.minOrder?.general || 0);
    if (prevMinGeneral !== nextMinGeneral) {
      setDraftMinOrderGeneral((cur) => (cur === prevMinGeneral ? nextMinGeneral : cur));
    }

    const prevMinPickup = prev.minOrder?.pickup != null ? Number(prev.minOrder.pickup) : null;
    const nextMinPickup = settings.minOrder?.pickup != null ? Number(settings.minOrder.pickup) : null;
    if (prevMinPickup !== nextMinPickup) {
      setDraftMinOrderPickup((cur) => (cur === prevMinPickup ? nextMinPickup : cur));
    }

    const prevMinDelivery = prev.minOrder?.delivery != null ? Number(prev.minOrder.delivery) : null;
    const nextMinDelivery = settings.minOrder?.delivery != null ? Number(settings.minOrder.delivery) : null;
    if (prevMinDelivery !== nextMinDelivery) {
      setDraft((cur) => ({
        ...cur,
        checkout: {
          ...cur.checkout,
          minShippingOrderEnabled: nextMinDelivery !== null && nextMinDelivery >= 0,
          minShippingAmount: nextMinDelivery,
        },
      }));
    }

    prevSettingsRef.current = settings;
  }, [settings, isPublishing]);

  const coverFileInputRef = useRef<HTMLInputElement | null>(null);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);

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
      draftFacebook !== (settings.facebookPage || '') ||
      draftTwitter !== (settings.twitterUser || '') ||
      draftHasBusinessHours !== Boolean(settings.hasBusinessHours) ||
      draftBusinessHoursTimezone !== (settings.businessHoursTimezone || 'America/Lima') ||
      JSON.stringify(draftBusinessHoursSchedule) !==
        JSON.stringify(normalizeBusinessHoursSchedule(settings.businessHoursSchedule)) ||
      draftCountry !== (settings.country || 'Perú') ||
      draftIsDisabled !== Boolean(settings.isDisabled) ||
      draftMinOrderGeneral !== Number(settings.minOrder?.general || 0) ||
      draftMinOrderPickup !==
        (settings.minOrder?.pickup != null ? Number(settings.minOrder.pickup) : null);
    return baseDiff + (extraDirty ? 1 : 0);
  }, [
    draft,
    settings,
    draftSlug,
    draftBusinessName,
    draftWhatsapp,
    draftInstagram,
    draftTiktok,
    draftFacebook,
    draftTwitter,
    draftHasBusinessHours,
    draftBusinessHoursTimezone,
    draftBusinessHoursSchedule,
    draftCountry,
    draftIsDisabled,
    draftMinOrderGeneral,
    draftMinOrderPickup,
  ]);

  const activeSlug = (draftSlug || settings.username || 'tienda').trim().toLowerCase();
  const displayDomainUrl = `lidini.com/${activeSlug}`;
  const fullPublicUrl = `https://lidini.com/${encodeURIComponent(activeSlug)}`;
  const publishedSlug = (settings.username || activeSlug).trim().toLowerCase();
  const publishedDomainUrl = `lidini.com/${publishedSlug}`;
  const livePreviewUrl = fullPublicUrl;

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
          facebookPage: draftFacebook.trim(),
          twitterUser: draftTwitter.trim(),
          hasBusinessHours: draftHasBusinessHours,
          businessHoursTimezone: draftBusinessHoursTimezone,
          businessHoursSchedule: draftBusinessHoursSchedule,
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
          minOrderGeneral: Math.max(0, Number(draftMinOrderGeneral || 0)),
          minOrderPickup:
            draftMinOrderPickup != null ? Math.max(0, Number(draftMinOrderPickup)) : null,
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
        facebookPage: draftFacebook.trim(),
        twitterUser: draftTwitter.trim(),
        hasBusinessHours: draftHasBusinessHours,
        businessHoursTimezone: draftBusinessHoursTimezone,
        businessHoursSchedule: draftBusinessHoursSchedule,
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
          general: Math.max(0, Number(draftMinOrderGeneral || 0)),
          pickup:
            draftMinOrderPickup != null ? Math.max(0, Number(draftMinOrderPickup)) : undefined,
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
      prevSettingsRef.current = nextSettings;
      await onUpdateSettings(nextSettings);
      if (res.newUsername) {
        setDraftSlug(res.newUsername);
        setSlugInput(res.newUsername);
      }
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
    const pc = settings.paymentConfig;
    if (pc?.onlinePaymentEnabled && pc?.mercadoPagoConnected) parts.push('Mercado Pago');
    const activeManual = (pc?.manualMethods || []).filter((m) => m && m.isActive !== false && m.name?.trim());
    for (const m of activeManual.slice(0, 3)) {
      parts.push(m.name.trim());
    }
    if (activeManual.length > 3) {
      parts.push(`+${activeManual.length - 3} más`);
    }
    const activeExtra = (draft.checkout.additionalFields || []).filter((f) => f.isActive).length;
    if (activeExtra > 0) parts.push(`${activeExtra} campo(s)`);
    return parts.length > 0 ? parts.join(' · ') : 'Sin métodos activos';
  }, [settings.paymentConfig, draft.checkout.additionalFields]);

  const activeChannelsSummary = useMemo(() => {
    const parts: string[] = [];
    if (draft.channels.whatsapp) parts.push('WhatsApp');
    if (draft.channels.facebook && draftFacebook) parts.push('Facebook');
    if (draft.channels.instagram && draftInstagram) parts.push('Instagram');
    if (draft.channels.twitter && draftTwitter) parts.push('Twitter');
    if (draft.channels.tiktok && draftTiktok) parts.push('TikTok');
    return parts.length > 0 ? parts.join(' · ') : 'Ninguno activo';
  }, [draft.channels, draftFacebook, draftInstagram, draftTwitter, draftTiktok]);

  const applyBrandColorHex = (hex: string) => {
    const clean = hex.trim().startsWith('#') ? hex.trim() : `#${hex.trim()}`;
    if (!/^#[0-9a-fA-F]{6}$/.test(clean)) return;
    setDraft((prev) => ({
      ...prev,
      design: {
        ...prev.design,
        primaryColor: clean,
      },
    }));
  };

  const setGroupingMode = (nextMode: 'fluida' | 'colapsada') => {
    if (currentGroupingMode === nextMode) return;
    setDraft((prev) => ({
      ...prev,
      display: {
        ...prev.display,
        groupingMode: nextMode,
        groupBySubcategory: nextMode === 'colapsada',
      },
    }));
  };

  const setLayoutBlock = (nextBlock: 'vertical' | 'horizontal') => {
    const nextCardSize = nextBlock === 'vertical' ? 'grande' : 'estandar';
    if (currentLayoutBlock === nextBlock && draft.display.cardSize === nextCardSize) return;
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
                    onClick={() => applyBrandColorHex(col.hex)}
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
                setDraftSlug(clean);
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
      const minGeneralEnabled = draftMinOrderGeneral > 0;
      const minPickupEnabled = draftMinOrderPickup !== null;
      return (
        <div>
          {renderBackHeader('Entregas', 'Opciones de envío, dirección de retiro y pedido mínimo.')}
          <div className="p-5 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[14px] font-semibold text-slate-900">
                  Preguntar modalidad de entrega
                </p>
                <p className="text-[12.5px] text-slate-500">
                  Permite elegir entre envío a domicilio o retiro en tienda al comprar.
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
                label="Preguntar modalidad de entrega"
              />
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[14px] font-semibold text-slate-900">
                    Pedido mínimo general
                  </p>
                  <p className="text-[12.5px] text-slate-500">
                    Monto mínimo obligatorio para cualquier pedido de la tienda.
                  </p>
                </div>
                <EmeraldSwitch
                  checked={minGeneralEnabled}
                  onChange={(v) => setDraftMinOrderGeneral(v ? Math.max(1, draftMinOrderGeneral || 15) : 0)}
                  label="Pedido mínimo general"
                />
              </div>
              {minGeneralEnabled && (
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={draftMinOrderGeneral}
                  onChange={(e) =>
                    setDraftMinOrderGeneral(
                      e.target.value === '' ? 0 : Math.max(0, Number(e.target.value))
                    )
                  }
                  placeholder="Monto mínimo general (ej. 15)"
                  className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-[13.5px] text-slate-800 outline-none focus:border-[#164e43]"
                />
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2.5">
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
                  placeholder="Monto mínimo envío (ej. 25)"
                  className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-[13.5px] text-slate-800 outline-none focus:border-[#164e43]"
                />
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[14px] font-semibold text-slate-900">
                    Pedido mínimo para retiro en tienda
                  </p>
                  <p className="text-[12.5px] text-slate-500">
                    Exige un monto mínimo cuando eligen recoger en tienda.
                  </p>
                </div>
                <EmeraldSwitch
                  checked={minPickupEnabled}
                  onChange={(v) =>
                    setDraftMinOrderPickup(v ? Math.max(0, draftMinOrderPickup ?? 10) : null)
                  }
                  label="Pedido mínimo para retiro en tienda"
                />
              </div>
              {minPickupEnabled && (
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={draftMinOrderPickup ?? ''}
                  onChange={(e) =>
                    setDraftMinOrderPickup(
                      e.target.value === '' ? null : Math.max(0, Number(e.target.value))
                    )
                  }
                  placeholder="Monto mínimo retiro (ej. 10)"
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
      const additionalFields =
        draft.checkout.additionalFields && draft.checkout.additionalFields.length > 0
          ? draft.checkout.additionalFields
          : cloneDefaultAdditionalCheckoutFields();

      const updateAdditionalFields = (
        updater: (current: MiWebAdditionalCheckoutField[]) => MiWebAdditionalCheckoutField[]
      ) => {
        setDraft((prev) => {
          const current =
            prev.checkout.additionalFields && prev.checkout.additionalFields.length > 0
              ? prev.checkout.additionalFields
              : cloneDefaultAdditionalCheckoutFields();
          return {
            ...prev,
            checkout: {
              ...prev.checkout,
              additionalFields: updater(current),
            },
          };
        });
      };

      const handleCreateAdditionalField = () => {
        const cleanLabel = newFieldLabel.trim();
        if (!cleanLabel) {
          notifyAction('Escribe un nombre para el campo adicional', 'error');
          return;
        }
        const parsedOptions =
          newFieldType === 'select'
            ? newFieldOptionsText
                .split(',')
                .map((opt) => opt.trim())
                .filter(Boolean)
            : undefined;
        if (newFieldType === 'select' && (!parsedOptions || parsedOptions.length === 0)) {
          notifyAction('Agrega al menos una opción separada por coma', 'error');
          return;
        }
        const newField: MiWebAdditionalCheckoutField = {
          id: `cf-custom-${Date.now()}`,
          label: cleanLabel,
          type: newFieldType,
          placeholder: newFieldPlaceholder.trim() || undefined,
          options: parsedOptions,
          required: newFieldRequired,
          isActive: true,
        };
        updateAdditionalFields((curr) => [...curr, newField]);
        setNewFieldLabel('');
        setNewFieldType('text');
        setNewFieldPlaceholder('');
        setNewFieldOptionsText('');
        setNewFieldRequired(false);
        setIsCreatingField(false);
        notifyAction('Campo adicional creado. Pulsa Publicar para aplicarlo.');
      };

      const pc = settings.paymentConfig;
      const manualMethods = pc?.manualMethods || [];
      const isMpConnected = Boolean(pc?.mercadoPagoConnected);
      const isMpEnabled = Boolean(pc?.onlinePaymentEnabled && isMpConnected);

      const persistPaymentConfigPatch = async (
        nextPc: PaymentPageConfig,
        successMsg: string
      ) => {
        if (!onSavePaymentConfig) {
          onNavigateToSettings('metodos-pago');
          return;
        }
        setIsSavingPaymentConfig(true);
        try {
          const ok = await onSavePaymentConfig(nextPc);
          if (ok) {
            notifyAction(successMsg);
          } else {
            notifyAction('No se pudo actualizar los métodos de pago.', 'error');
          }
        } finally {
          setIsSavingPaymentConfig(false);
        }
      };

      const handleToggleOnlinePayment = (nextEnabled: boolean) => {
        if (!pc || !isMpConnected) {
          onNavigateToSettings('metodos-pago');
          return;
        }
        void persistPaymentConfigPatch(
          { ...pc, onlinePaymentEnabled: nextEnabled },
          nextEnabled ? 'Pago en línea activado.' : 'Pago en línea desactivado.'
        );
      };

      const handleToggleManualMethod = (methodId: string, nextActive: boolean) => {
        if (!pc) {
          onNavigateToSettings('metodos-pago');
          return;
        }
        const nextMethods = manualMethods.map((m) =>
          m.id === methodId ? { ...m, isActive: nextActive } : m
        );
        void persistPaymentConfigPatch(
          { ...pc, manualMethods: nextMethods },
          nextActive ? 'Método de pago activado.' : 'Método de pago desactivado.'
        );
      };

      return (
        <div>
          {renderBackHeader(
            'Pago',
            'Sincronizado con tus Métodos de pago (fuente única) y campos adicionales del pedido.'
          )}

          {/* Pago en línea (Mercado Pago) desde store_payment_configs */}
          <div className="divide-y divide-slate-100">
            <div className="px-5 py-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[14.5px] font-semibold text-slate-900">Pago en línea</p>
                <p className="text-[12.5px] text-slate-500 mt-0.5 truncate">
                  {isMpConnected
                    ? `Mercado Pago · ${pc?.mercadoPagoAccountLabel || 'Conectado'}`
                    : 'Conecta Mercado Pago para cobrar al instante'}
                </p>
              </div>
              <EmeraldSwitch
                checked={isMpEnabled}
                disabled={isSavingPaymentConfig}
                onChange={handleToggleOnlinePayment}
                label="Pago en línea"
              />
            </div>

            {/* Métodos manuales desde store_manual_payment_methods */}
            {manualMethods.length > 0 ? (
              manualMethods.map((method) => (
                <div
                  key={method.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-slate-900 truncate">
                      {method.name}
                    </p>
                    <p className="text-[12px] text-slate-500 mt-0.5 truncate">
                      {method.instructions?.trim() || method.category || 'Pago manual'}
                    </p>
                  </div>
                  <EmeraldSwitch
                    checked={method.isActive !== false}
                    disabled={isSavingPaymentConfig}
                    onChange={(next) => handleToggleManualMethod(method.id, next)}
                    label={method.name}
                  />
                </div>
              ))
            ) : (
              <div className="px-5 py-4 text-[12.5px] text-slate-500">
                Aún no tienes métodos manuales configurados en Métodos de pago.
              </div>
            )}
          </div>

          <div className="px-5 pt-4 pb-5">
            <button
              type="button"
              onClick={() => onNavigateToSettings('metodos-pago')}
              className="w-full py-3 rounded-full border border-slate-200 bg-white hover:bg-[#ecfdf5] hover:border-[#164e43]/40 text-[13.5px] font-semibold text-slate-900 hover:text-[#164e43] shadow-2xs transition-colors cursor-pointer"
            >
              Gestionar en Métodos de pago
            </button>
          </div>

          {/* Campos adicionales */}
          <div className="border-t border-slate-100 px-5 py-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[14.5px] font-bold text-slate-900">Campos adicionales</p>
                <p className="text-[12px] text-slate-500 mt-0.5 leading-snug">
                  Activa, desactiva o crea campos extra para el formulario de compra.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreatingField((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#ecfdf5] text-[#164e43] hover:bg-[#d1fae5] text-[12px] font-semibold shrink-0 cursor-pointer transition-colors"
              >
                <IoAddOutline className="w-3.5 h-3.5" />
                <span>{isCreatingField ? 'Cerrar' : 'Crear nuevo'}</span>
              </button>
            </div>

            {isCreatingField && (
              <div className="p-3.5 rounded-2xl border border-[#164e43]/25 bg-[#ecfdf5]/30 space-y-3">
                <div>
                  <label className="block text-[12px] font-bold text-slate-800 mb-1">
                    Nombre del campo <span className="text-[#164e43]">*</span>
                  </label>
                  <input
                    type="text"
                    value={newFieldLabel}
                    onChange={(e) => setNewFieldLabel(e.target.value)}
                    placeholder="Ej: RUC / Razón social"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-[13px] text-slate-800 outline-none focus:border-[#164e43]"
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-bold text-slate-800 mb-1">
                    Tipo de campo
                  </label>
                  <select
                    value={newFieldType}
                    onChange={(e) =>
                      setNewFieldType(e.target.value as 'text' | 'textarea' | 'select')
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-[13px] text-slate-800 outline-none focus:border-[#164e43]"
                  >
                    <option value="text">Texto corto</option>
                    <option value="textarea">Texto largo</option>
                    <option value="select">Lista desplegable</option>
                  </select>
                </div>

                {newFieldType === 'select' ? (
                  <div>
                    <label className="block text-[12px] font-bold text-slate-800 mb-1">
                      Opciones (separadas por coma)
                    </label>
                    <input
                      type="text"
                      value={newFieldOptionsText}
                      onChange={(e) => setNewFieldOptionsText(e.target.value)}
                      placeholder="Ej: Boleta, Factura"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-[13px] text-slate-800 outline-none focus:border-[#164e43]"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[12px] font-bold text-slate-800 mb-1">
                      Texto de ejemplo (opcional)
                    </label>
                    <input
                      type="text"
                      value={newFieldPlaceholder}
                      onChange={(e) => setNewFieldPlaceholder(e.target.value)}
                      placeholder="Ej: Ingresa tu número de RUC"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-[13px] text-slate-800 outline-none focus:border-[#164e43]"
                    />
                  </div>
                )}

                <div className="flex items-center justify-between pt-0.5">
                  <span className="text-[12.5px] font-medium text-slate-700">
                    Campo obligatorio
                  </span>
                  <EmeraldSwitch
                    checked={newFieldRequired}
                    onChange={setNewFieldRequired}
                    label="Campo obligatorio"
                  />
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleCreateAdditionalField}
                    className="flex-1 py-2 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[12.5px] font-semibold cursor-pointer transition-colors"
                  >
                    Guardar campo
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCreatingField(false)}
                    className="px-3.5 py-2 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[12.5px] font-medium cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white overflow-hidden">
              {additionalFields.map((field) => {
                const typeLabel =
                  field.type === 'textarea'
                    ? 'Texto largo'
                    : field.type === 'select'
                      ? `Lista (${field.options?.length || 0})`
                      : 'Texto corto';
                return (
                  <div
                    key={field.id}
                    className="px-3.5 py-3 flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-semibold text-slate-900 truncate">
                        {field.label}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        <span className="text-[11.5px] text-slate-500">{typeLabel}</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateAdditionalFields((curr) =>
                              curr.map((f) =>
                                f.id === field.id ? { ...f, required: !f.required } : f
                              )
                            )
                          }
                          className={`text-[11px] font-medium px-1.5 py-0.5 rounded border cursor-pointer transition-colors ${
                            field.required
                              ? 'bg-[#ecfdf5] border-[#164e43]/30 text-[#164e43]'
                              : 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-700'
                          }`}
                        >
                          {field.required ? 'Obligatorio' : 'Opcional'}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!field.systemKey && (
                        <button
                          type="button"
                          onClick={() => {
                            updateAdditionalFields((curr) =>
                              curr.filter((f) => f.id !== field.id)
                            );
                            notifyAction('Campo eliminado del borrador');
                          }}
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          aria-label={`Eliminar ${field.label}`}
                        >
                          <IoTrashOutline className="w-4 h-4" />
                        </button>
                      )}
                      <EmeraldSwitch
                        checked={field.isActive}
                        onChange={(nextVal) =>
                          updateAdditionalFields((curr) =>
                            curr.map((f) =>
                              f.id === field.id ? { ...f, isActive: nextVal } : f
                            )
                          )
                        }
                        label={`Activar ${field.label}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    if (drill === 'aj-canales') {
      const formatSocialHandle = (raw: string, type: 'facebook' | 'instagram' | 'twitter' | 'tiktok') => {
        const trimmed = raw.trim();
        if (!trimmed) return '';
        if (type === 'facebook') {
          return trimmed
            .replace(/^https?:\/\/(www\.)?(facebook|fb)\.com\//i, '')
            .replace(/^\/+|\/+$/g, '')
            .replace(/^@/, '');
        }
        const domainRegex =
          type === 'instagram'
            ? /^https?:\/\/(www\.)?instagram\.com\//i
            : type === 'tiktok'
              ? /^https?:\/\/(www\.)?tiktok\.com\//i
              : /^https?:\/\/(www\.)?(twitter|x)\.com\//i;
        return trimmed
          .replace(domainRegex, '')
          .replace(/^\/+|\/+$/g, '')
          .replace(/^@/, '');
      };

      const channelList: Array<{
        id: 'whatsapp' | 'facebook' | 'instagram' | 'twitter' | 'tiktok';
        label: string;
        value: string;
        isPrincipal?: boolean;
        icon: React.ReactNode;
        onRemove: () => void;
      }> = [];

      if (draft.channels.whatsapp) {
        channelList.push({
          id: 'whatsapp',
          label: 'WhatsApp',
          value: draftWhatsapp || settings.whatsappNumber || 'Sin número configurado',
          isPrincipal: true,
          icon: <IoLogoWhatsapp className="w-4 h-4 text-[#25D366] shrink-0" />,
          onRemove: () =>
            setDraft((prev) => ({ ...prev, channels: { ...prev.channels, whatsapp: false } })),
        });
      }
      if (draft.channels.facebook && draftFacebook) {
        channelList.push({
          id: 'facebook',
          label: 'Facebook',
          value: `facebook.com/${formatSocialHandle(draftFacebook, 'facebook')}`,
          icon: <IoLogoFacebook className="w-4 h-4 text-[#1877F2] shrink-0" />,
          onRemove: () => {
            setDraftFacebook('');
            setDraft((prev) => ({ ...prev, channels: { ...prev.channels, facebook: false } }));
          },
        });
      }
      if (draft.channels.instagram && draftInstagram) {
        channelList.push({
          id: 'instagram',
          label: 'Instagram',
          value: `@${formatSocialHandle(draftInstagram, 'instagram')}`,
          icon: <IoLogoInstagram className="w-4 h-4 text-rose-500 shrink-0" />,
          onRemove: () => {
            setDraftInstagram('');
            setDraft((prev) => ({ ...prev, channels: { ...prev.channels, instagram: false } }));
          },
        });
      }
      if (draft.channels.twitter && draftTwitter) {
        channelList.push({
          id: 'twitter',
          label: 'Twitter',
          value: `@${formatSocialHandle(draftTwitter, 'twitter')}`,
          icon: <IoLogoTwitter className="w-4 h-4 text-sky-500 shrink-0" />,
          onRemove: () => {
            setDraftTwitter('');
            setDraft((prev) => ({ ...prev, channels: { ...prev.channels, twitter: false } }));
          },
        });
      }
      if (draft.channels.tiktok && draftTiktok) {
        channelList.push({
          id: 'tiktok',
          label: 'TikTok',
          value: `@${formatSocialHandle(draftTiktok, 'tiktok')}`,
          icon: <IoLogoTiktok className="w-4 h-4 text-slate-800 shrink-0" />,
          onRemove: () => {
            setDraftTiktok('');
            setDraft((prev) => ({ ...prev, channels: { ...prev.channels, tiktok: false } }));
          },
        });
      }

      const placeholderByChannel: Record<typeof newChannelType, string> = {
        facebook: 'Página o enlace de Facebook',
        instagram: '@usuario de Instagram',
        twitter: '@usuario de Twitter',
        tiktok: '@usuario de TikTok',
        whatsapp: 'Número de WhatsApp',
      };

      return (
        <div>
          {renderBackHeader('Canales', 'El principal recibe los pedidos; los otros van al pie.')}
          <div className="divide-y divide-slate-100">
            {channelList.map((ch) => (
              <div key={ch.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {ch.icon}
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-slate-900 flex items-center gap-2">
                      <span>{ch.label}</span>
                      {ch.isPrincipal && (
                        <span className="text-[12px] font-normal text-slate-400">principal</span>
                      )}
                    </p>
                    <p className="text-[13px] text-slate-500 truncate mt-0.5">{ch.value}</p>
                  </div>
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
                <option value="facebook">Facebook</option>
                <option value="instagram">Instagram</option>
                <option value="twitter">Twitter</option>
                <option value="tiktok">TikTok</option>
                <option value="whatsapp">WhatsApp</option>
              </select>
              <input
                type="text"
                value={newChannelHandle}
                onChange={(e) => setNewChannelHandle(e.target.value)}
                placeholder={placeholderByChannel[newChannelType]}
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl border border-slate-200 text-[13px] text-slate-800 outline-none focus:border-[#164e43]"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const rawVal = newChannelHandle.trim();
                if (!rawVal && newChannelType !== 'whatsapp') {
                  notifyAction('Ingresa el usuario o enlace de la red social', 'error');
                  return;
                }
                if (newChannelType === 'facebook') {
                  const cleanFb = formatSocialHandle(rawVal, 'facebook');
                  setDraftFacebook(cleanFb);
                  setDraft((prev) => ({
                    ...prev,
                    channels: { ...prev.channels, facebook: true },
                  }));
                } else if (newChannelType === 'instagram') {
                  setDraftInstagram(formatSocialHandle(rawVal, 'instagram'));
                  setDraft((prev) => ({
                    ...prev,
                    channels: { ...prev.channels, instagram: true },
                  }));
                } else if (newChannelType === 'twitter') {
                  setDraftTwitter(formatSocialHandle(rawVal, 'twitter'));
                  setDraft((prev) => ({
                    ...prev,
                    channels: { ...prev.channels, twitter: true },
                  }));
                } else if (newChannelType === 'tiktok') {
                  setDraftTiktok(formatSocialHandle(rawVal, 'tiktok'));
                  setDraft((prev) => ({
                    ...prev,
                    channels: { ...prev.channels, tiktok: true },
                  }));
                } else if (newChannelType === 'whatsapp') {
                  if (rawVal) setDraftWhatsapp(rawVal);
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

    if (drill === 'aj-horarios') {
      const updateDaySchedule = (dayName: DaySchedule['day'], updater: (d: DaySchedule) => DaySchedule) => {
        setDraftBusinessHoursSchedule((prev) =>
          prev.map((item) => (item.day === dayName ? updater(item) : item))
        );
      };

      const copyMondayToWeekdays = () => {
        const monday = draftBusinessHoursSchedule.find((d) => d.day === 'Lunes');
        if (!monday) return;
        const targetDays = new Set(['Martes', 'Miércoles', 'Jueves', 'Viernes']);
        setDraftBusinessHoursSchedule((prev) =>
          prev.map((d) =>
            targetDays.has(d.day)
              ? {
                  ...d,
                  mode: monday.mode,
                  ranges: monday.ranges.map((r, idx) => ({
                    id: `r-${d.day.toLowerCase()}-${Date.now()}-${idx}`,
                    open: r.open,
                    close: r.close,
                  })),
                }
              : d
          )
        );
        notifyAction('Horario del lunes copiado de martes a viernes');
      };

      return (
        <div>
          {renderBackHeader(
            'Horario de atención',
            'Activa los horarios para definir cuándo tu tienda atiende pedidos.'
          )}
          <div className="p-5 space-y-4">
            <div className="p-4 rounded-2xl border border-slate-200/90 bg-white shadow-2xs flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <IoTimeOutline className="w-5 h-5 text-[#164e43] shrink-0" />
                <p className="text-[14.5px] font-bold text-slate-900">
                  Mi tienda tiene horario de atención
                </p>
              </div>
              <EmeraldSwitch
                checked={draftHasBusinessHours}
                onChange={(next) => setDraftHasBusinessHours(next)}
                label="Mi tienda tiene horario de atención"
              />
            </div>

            {!draftHasBusinessHours ? (
              <p className="text-[13px] text-slate-500 leading-relaxed px-1">
                Tu tienda se muestra abierta las 24 horas todos los días. Activa el interruptor para configurar horarios específicos por día.
              </p>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="block text-[12.5px] font-bold text-slate-800 mb-1.5">
                    Zona horaria
                  </label>
                  <select
                    value={draftBusinessHoursTimezone}
                    onChange={(e) => setDraftBusinessHoursTimezone(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-white text-[13px] text-slate-800 outline-none focus:border-[#164e43]"
                  >
                    {BUSINESS_HOURS_TIMEZONES.map((tz) => (
                      <option key={tz.value} value={tz.value}>
                        {tz.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <p className="text-[13px] font-bold text-slate-900">Horarios por día</p>
                  <button
                    type="button"
                    onClick={copyMondayToWeekdays}
                    className="text-[12px] font-semibold text-[#164e43] hover:underline cursor-pointer"
                  >
                    Copiar lunes a Lun-Vie
                  </button>
                </div>

                <div className="space-y-2.5">
                  {draftBusinessHoursSchedule.map((dayRow) => (
                    <div
                      key={dayRow.day}
                      className="p-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/40 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13.5px] font-bold text-slate-900">
                          {dayRow.day}
                        </span>
                        <select
                          value={dayRow.mode}
                          onChange={(e) => {
                            const nextMode = e.target.value as DayScheduleMode;
                            updateDaySchedule(dayRow.day, (curr) => ({
                              ...curr,
                              mode: nextMode,
                              ranges:
                                nextMode === 'con-horarios' && curr.ranges.length === 0
                                  ? [
                                      {
                                        id: `r-${dayRow.day.toLowerCase()}-${Date.now()}`,
                                        open: '09:00',
                                        close: '18:00',
                                      },
                                    ]
                                  : curr.ranges,
                            }));
                          }}
                          className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[12px] font-semibold text-slate-700 outline-none focus:border-[#164e43]"
                        >
                          <option value="con-horarios">Con horarios</option>
                          <option value="abierto-24h">Abierto 24h</option>
                          <option value="cerrado">Cerrado</option>
                        </select>
                      </div>

                      {dayRow.mode === 'con-horarios' && (
                        <div className="space-y-2">
                          {dayRow.ranges.map((range) => (
                            <div key={range.id} className="flex items-center gap-2">
                              <input
                                type="time"
                                value={range.open}
                                onChange={(e) =>
                                  updateDaySchedule(dayRow.day, (curr) => ({
                                    ...curr,
                                    ranges: curr.ranges.map((r) =>
                                      r.id === range.id ? { ...r, open: e.target.value } : r
                                    ),
                                  }))
                                }
                                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[12.5px] text-slate-800 outline-none focus:border-[#164e43]"
                              />
                              <span className="text-[12px] text-slate-400">a</span>
                              <input
                                type="time"
                                value={range.close}
                                onChange={(e) =>
                                  updateDaySchedule(dayRow.day, (curr) => ({
                                    ...curr,
                                    ranges: curr.ranges.map((r) =>
                                      r.id === range.id ? { ...r, close: e.target.value } : r
                                    ),
                                  }))
                                }
                                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[12.5px] text-slate-800 outline-none focus:border-[#164e43]"
                              />
                              {dayRow.ranges.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDaySchedule(dayRow.day, (curr) => ({
                                      ...curr,
                                      ranges: curr.ranges.filter((r) => r.id !== range.id),
                                    }))
                                  }
                                  className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                                  aria-label="Quitar franja horaria"
                                >
                                  <IoTrashOutline className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          ))}

                          <button
                            type="button"
                            onClick={() =>
                              updateDaySchedule(dayRow.day, (curr) => ({
                                ...curr,
                                ranges: [
                                  ...curr.ranges,
                                  {
                                    id: `r-${dayRow.day.toLowerCase()}-${Date.now()}`,
                                    open: '14:00',
                                    close: '20:00',
                                  },
                                ],
                              }))
                            }
                            className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#164e43] hover:underline cursor-pointer"
                          >
                            <IoAddOutline className="w-3.5 h-3.5" />
                            <span>Agregar franja</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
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

            <div className="pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={isAiFilling}
                onClick={handleAiFill}
                className="w-full py-2.5 rounded-full bg-[#ecfdf5] border border-[#164e43]/25 text-[#164e43] hover:bg-[#d1fae5] text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <IoSparklesOutline className="w-4 h-4" />
                <span>{isAiFilling ? 'Generando textos...' : 'Completar textos con IA'}</span>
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

            <div className="px-5 py-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-slate-900">Modo oscuro</p>
                <p className="text-[13px] text-slate-500 mt-0.5 leading-snug">
                  aplica fondo oscuro en tu tienda
                </p>
              </div>
              <EmeraldSwitch
                checked={draft.design.colorMode === 'oscuro'}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    design: {
                      ...prev.design,
                      colorMode: checked ? 'oscuro' : 'claro',
                    },
                  }))
                }
                label="Modo oscuro"
              />
            </div>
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
                        setDraft((prev) => ({
                          ...prev,
                          design: {
                            ...prev.design,
                            bannerUrl: '',
                            mobileBannerUrl: '',
                          },
                        }));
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
                          setDraft((prev) => ({
                            ...prev,
                            design: { ...prev.design, logoUrl: '' },
                          }));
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
              onChange={(v) => setDraft((prev) => ({ ...prev, marketplaceEnabled: v }))}
              label="Tienda en el marketplace"
            />
          </div>

          <button
            type="button"
            onClick={() => setDrill('aj-horarios')}
            className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-slate-900">Horario de atención</p>
              <p className="text-[13px] text-slate-500 truncate mt-0.5">
                {draftHasBusinessHours ? 'Horarios configurados' : 'Abierto las 24 horas'}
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
                aviso, orden e IA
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
                    <IoRefreshOutline className="w-3.5 h-3.5" />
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
              <div className="relative h-[calc(100dvh-230px)] min-h-[540px] w-full bg-white overflow-hidden">
                <iframe
                  key={`mobile-${previewRefreshKey}-${publishedSlug}`}
                  src={livePreviewUrl}
                  title={`Vista móvil de ${publishedDomainUrl}`}
                  className="w-full h-full border-0 bg-white"
                  loading="lazy"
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
                    <IoRefreshOutline className="w-3.5 h-3.5" />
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
              <div className="relative h-[calc(100dvh-230px)] min-h-[560px] w-full bg-white overflow-hidden">
                <iframe
                  key={`desktop-${previewRefreshKey}-${publishedSlug}`}
                  src={livePreviewUrl}
                  title={`Vista escritorio de ${publishedDomainUrl}`}
                  className="w-full h-full border-0 bg-white"
                  loading="lazy"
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
          <iframe
            key={`studio-mobile-${previewRefreshKey}-${publishedSlug}`}
            src={livePreviewUrl}
            title={`Vista previa móvil de ${publishedDomainUrl}`}
            className="w-full h-full border-0 bg-white"
            loading="lazy"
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
    </div>
  );
};
