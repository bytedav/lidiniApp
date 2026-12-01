import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ConfiguracionSubTab,
  DaySchedule,
  DayScheduleMode,
  GroupingMode,
  LayoutBlock,
  MiWebConfig,
  PaymentPageConfig,
  StoreSettings,
} from '../types';
import {
  areMiWebValuesEqual,
  createDefaultMiWebConfig,
  DEFAULT_STOREFRONT_FIELDS,
} from './miweb/miWebUtils';
import { colorPalette, normalizeBusinessHoursSchedule } from '../mockData';
import { publishMiWebApi } from '../services/miWebService';
import { uploadImageToR2 } from '../services/r2Service';
import { notifyAction } from '../components/ActionToast';
import { validarNombre } from '@/lib/reserved';
import { getPrimaryStorePublicLinkInfo } from '../services/domainService';
import { loadWorkspaceConfig } from '../services/workspaceConfigService';
import { StoreLinkPanel } from './miweb/StoreLinkPanel';
import {
  IoAddOutline,
  IoChevronBackOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoColorPaletteOutline,
  IoCopyOutline,
  IoImageOutline,
  IoLogoFacebook,
  IoLogoInstagram,
  IoLogoTiktok,
  IoLogoTwitter,
  IoLogoWhatsapp,
  IoOpenOutline,
  IoPhonePortraitOutline,
  IoSettingsOutline,
  IoTimeOutline,
  IoTrashOutline,
} from '../components/Icons';

import {
  isPlainLeftClick,
  MiWebDrill,
  MiWebRail,
  pathFromState,
} from '../routing/dashboardRoutes';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Spinner } from '../components/ui/spinner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Switch } from '../components/ui/switch';
import { resolveStorePermissions } from '../utils/rolePermissions';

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
  onSaveStoreSlug?: (nextSlug: string) => Promise<{
    success: boolean;
    error?: string;
    newUsername?: string;
  }>;
  onSavePaymentConfig?: (nextPaymentConfig: PaymentPageConfig) => Promise<boolean>;
  onBackToHome: () => void;
  onNavigateToSettings: (subTab: ConfiguracionSubTab) => void;
  onNavigateToPlans?: () => void;
  subscriptionPlanKey?: string;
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
  <Switch
    checked={checked}
    onCheckedChange={onChange}
    disabled={disabled}
    aria-label={label}
    onClick={(e) => e.stopPropagation()}
  />
);

export const MiWebView: React.FC<MiWebViewProps> = ({
  settings,
  onUpdateSettings,
  onSaveStoreSlug,
  onSavePaymentConfig,
  onBackToHome,
  onNavigateToSettings,
  onNavigateToPlans,
  subscriptionPlanKey,
  activeRail: controlledRail,
  drill: controlledDrill,
  onRouteChange,
}) => {
  const { canEditMiWeb, canEditStoreIdentity } = resolveStorePermissions(settings);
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
  const [draftMinOrderGeneral, setDraftMinOrderGeneral] = useState<number>(
    Number(settings.minOrder?.general || 0)
  );
  const [draftMinOrderPickup, setDraftMinOrderPickup] = useState<number | null>(
    settings.minOrder?.pickup != null ? Number(settings.minOrder.pickup) : null
  );
  const [draftIsDisabled, setDraftIsDisabled] = useState<boolean>(
    Boolean(settings.isDisabled)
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
      setDraftMinOrderGeneral(Number(settings.minOrder?.general || 0));
      setDraftMinOrderPickup(
        settings.minOrder?.pickup != null ? Number(settings.minOrder.pickup) : null
      );
      setDraftIsDisabled(Boolean(settings.isDisabled));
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
    if (d.startsWith('portada-')) return 'portada';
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
  const [wsDomains, setWsDomains] = useState(
    () => loadWorkspaceConfig(settings.username).business.domains
  );
  useEffect(() => {
    const syncDomains = () => {
      setWsDomains(loadWorkspaceConfig(settings.username).business.domains);
    };
    syncDomains();
    window.addEventListener('lidini:workspace-cfg-changed', syncDomains);
    return () => window.removeEventListener('lidini:workspace-cfg-changed', syncDomains);
  }, [settings.username]);
  const [newChannelType, setNewChannelType] = useState<
    'instagram' | 'tiktok' | 'facebook' | 'twitter' | 'whatsapp'
  >('facebook');
  const [newChannelHandle, setNewChannelHandle] = useState<string>('');

  // Publishing & asset upload state
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [isSavingPaymentConfig, setIsSavingPaymentConfig] = useState<boolean>(false);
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

    const nextSchedule = normalizeBusinessHoursSchedule(settings.businessHoursSchedule);
    const prevSchedule = normalizeBusinessHoursSchedule(prev.businessHoursSchedule);
    if (!areMiWebValuesEqual(prevSchedule, nextSchedule)) {
      setDraftBusinessHoursSchedule((cur) => {
        if (areMiWebValuesEqual(cur, nextSchedule)) return cur;
        return areMiWebValuesEqual(cur, prevSchedule) ? nextSchedule : cur;
      });
    }

    if (
      !areMiWebValuesEqual(prev.webBuilderDraft, settings.webBuilderDraft) ||
      !areMiWebValuesEqual(prev.webBuilderPublished, settings.webBuilderPublished)
    ) {
      const prevConfig = createDefaultMiWebConfig(prev);
      const nextConfig = createDefaultMiWebConfig(settings);
      setDraft((cur) => (areMiWebValuesEqual(cur, prevConfig) ? nextConfig : cur));
    }

    const prevIsDisabled = Boolean(prev.isDisabled);
    const nextIsDisabled = Boolean(settings.isDisabled);
    if (prevIsDisabled !== nextIsDisabled) {
      setDraftIsDisabled((cur) => (cur === prevIsDisabled ? nextIsDisabled : cur));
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

  const activeSlug = (draftSlug || settings.username || 'tienda').trim().toLowerCase();
  const primaryStoreLink = getPrimaryStorePublicLinkInfo(activeSlug, wsDomains);
  const displayDomainUrl = primaryStoreLink.displayHost;
  const fullPublicUrl = primaryStoreLink.url;
  const publishedSlug = (settings.username || activeSlug).trim().toLowerCase();
  const publishedPrimaryLink = getPrimaryStorePublicLinkInfo(publishedSlug, wsDomains);
  const publishedDomainUrl = publishedPrimaryLink.displayHost;
  const livePreviewUrl = publishedPrimaryLink.url;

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
    if (!canEditMiWeb) {
      notifyAction('Solo los administradores pueden modificar imágenes de la tienda.', 'error');
      return;
    }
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

  const handlePublish = async () => {
    if (!canEditMiWeb) {
      notifyAction('Solo los administradores pueden publicar cambios en Mi Web.', 'error');
      return;
    }
    const targetSlug = settings.username;
    if (!targetSlug) return;
    if (canEditStoreIdentity) {
      const slugCheck = validarNombre(draftSlug);
      if (!slugCheck.valid) {
        notifyAction(slugCheck.error || 'El enlace de tu tienda no es válido.', 'error');
        return;
      }
    }
    setIsPublishing(true);
    try {
      const res = await publishMiWebApi({
        storeSlug: settings.id || targetSlug,
        config: draft,
        storePatch: {
          username: canEditStoreIdentity
            ? validarNombre(draftSlug).normalized
            : settings.username,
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
          isDisabled: canEditStoreIdentity ? draftIsDisabled : Boolean(settings.isDisabled),
          disabledReason: canEditStoreIdentity
            ? draftIsDisabled
              ? 'Tienda pausada temporalmente'
              : ''
            : settings.disabledReason || '',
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
        isDisabled: res.isDisabled !== undefined ? res.isDisabled : draftIsDisabled,
        disabledReason:
          res.disabledReason !== undefined
            ? res.disabledReason
            : draftIsDisabled
              ? 'Tienda pausada temporalmente'
              : '',
        suspensionReason:
          res.suspensionReason !== undefined
            ? res.suspensionReason
            : draftIsDisabled
              ? 'owner_pause'
              : null,
        lastPublishedAt: res.lastPublishedAt || new Date().toISOString(),
        webBuilderDraft: res.webBuilderDraft || draft,
        webBuilderPublished: publishedConfig,
      };
      prevSettingsRef.current = nextSettings;
      await onUpdateSettings(nextSettings);
      if (res.newUsername) {
        setDraftSlug(res.newUsername);
      }
      setPreviewRefreshKey((k) => k + 1);
      notifyAction(
        draftIsDisabled
          ? 'Tu tienda web se pausó y quedó oculta del público.'
          : 'Tu tienda se publicó en línea correctamente.'
      );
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
    return parts.length > 0 ? parts.join(' · ') : 'Sin métodos activos';
  }, [settings.paymentConfig]);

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
    if (!canEditMiWeb) return;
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
    if (!canEditMiWeb) return;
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
    if (!canEditMiWeb) return;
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
    <div className="px-4 pt-3 pb-2 border-b border-slate-100">
      <Button
        type="button"
        variant="ghost"
        size="xs"
        onClick={() => setDrill(null)}
        className="text-sm md:text-[0.78125rem] font-medium text-slate-600 hover:text-[#164e43] px-2 md:px-1 -ml-1 mb-1 h-11 md:h-7"
      >
        <IoChevronBackOutline className="w-4 h-4" />
        <span>Volver</span>
      </Button>
      <h2 className="text-base font-bold text-slate-900 tracking-tight">{title}</h2>
      {subtitle && <p className="hidden md:block text-xs text-slate-500 mt-0.5 leading-snug">{subtitle}</p>}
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
          <div className="p-3.5 sm:p-4">
            <label className="block font-bold text-xs md:text-[0.78125rem] text-slate-900 mb-2">
              Color principal <span className="text-emerald-600 font-bold">*</span>
            </label>
            <div className="flex items-center gap-2.5 md:gap-2 flex-wrap">
              {colorPalette.map((col) => {
                const isSelected =
                  (draft.design.primaryColor || '').toLowerCase() === col.hex.toLowerCase();
                return (
                  <button
                    key={col.hex}
                    type="button"
                    onClick={() => applyBrandColorHex(col.hex)}
                    style={{ backgroundColor: col.hex }}
                    className={`w-11 h-11 md:w-8 md:h-8 rounded-full transition-all cursor-pointer relative ${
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
          <div className="p-3.5 sm:p-4 space-y-3.5">
            {/* Agrupación */}
            <div>
              <p className="text-sm md:text-[0.8125rem] font-bold text-slate-900 mb-2">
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
                    className={`mt-2.5 text-sm md:text-[0.8125rem] font-semibold ${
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
                        <span className="w-0 h-0 border-l-[0.1875rem] border-l-transparent border-r-[0.1875rem] border-r-transparent border-t-[0.25rem] border-t-slate-800/75" />
                      </div>
                    ))}
                  </div>
                  <span
                    className={`mt-2.5 text-sm md:text-[0.8125rem] font-semibold ${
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
              <p className="hidden md:block text-xs text-slate-500 leading-relaxed mt-2.5">
                La agrupación fluída muestra todas las categorías con sus productos, una debajo de otra. La colapsada sólo enseña la lista de categorías y es ideal si tienes más de 50 productos.
              </p>
            </div>

            {/* Bloque */}
            <div className="pt-4 border-t border-slate-100">
              <p className="text-sm md:text-[0.84375rem] font-bold text-slate-900 mb-2.5">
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
                    className={`mt-2.5 text-sm md:text-[0.8125rem] font-semibold ${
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
                    className={`mt-2.5 text-sm md:text-[0.8125rem] font-semibold ${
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
              <p className="hidden md:block text-xs text-slate-500 leading-relaxed mt-2.5">
                El diseño vertical está pensado para rubros donde la imagen es central; el horizontal para rubros con muchos productos o donde la descripción es importante.
              </p>
            </div>
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // 2. PORTADA DRILL-INS
    // -----------------------------------------------------------------------
    if (drill === 'portada-cabecera') {
      const headerBannerUrl = draft.design.bannerUrl || draft.design.mobileBannerUrl || '';
      const headerLogoUrl = draft.design.logoUrl || '';

      return (
        <div>
          {renderBackHeader(
            'Logo e imagen de cabecera',
            'Personaliza el logo y la portada principal de tu tienda.'
          )}
          <div className="p-3.5 sm:p-4">
            <div className="relative mb-7">
              {headerBannerUrl ? (
                <div className="w-full h-32 rounded-xl overflow-hidden relative border border-slate-200 bg-slate-50">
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
                    className="absolute top-2 right-2 min-h-11 md:min-h-0 px-3 md:px-2.5 py-1.5 md:py-1 bg-black/60 text-white rounded text-xs hover:bg-black cursor-pointer font-medium"
                  >
                    Quitar portada
                  </button>
                </div>
              ) : (
                <div
                  onClick={() => uploadingKey !== 'cover' && coverFileInputRef.current?.click()}
                  className="w-full h-32 bg-[#edf2f7] border border-dashed border-slate-400 rounded-xl flex flex-col items-center justify-center text-slate-600 cursor-pointer hover:bg-slate-200/80 transition-colors"
                >
                  {uploadingKey === 'cover' ? (
                    <Spinner className="size-5 text-[#164e43]" />
                  ) : (
                    <>
                      <span className="text-2xl font-light mb-0.5 text-slate-800">+</span>
                      <span className="text-xs font-normal text-slate-800">Subir imagen</span>
                      <span className="text-xs md:text-[0.6875rem] text-slate-500 mt-0.5 font-normal">1120 x 224</span>
                    </>
                  )}
                </div>
              )}

              {/* Overlapping circular logo uploader */}
              <div className="absolute -bottom-6 left-4">
                {headerLogoUrl ? (
                  <div className="w-20 h-20 md:w-14 md:h-14 rounded-full overflow-hidden border-2 border-white shadow-md relative bg-white">
                    <img src={headerLogoUrl} alt="Logo" className="w-full h-full object-cover" />
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setDraft((prev) => ({
                          ...prev,
                          design: { ...prev.design, logoUrl: '' },
                        }));
                      }}
                      className="absolute inset-0 h-auto w-full rounded-none bg-black/55 hover:bg-black/65 text-white hover:text-white text-xs md:text-[0.6875rem] font-bold flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity"
                    >
                      Quitar
                    </Button>
                  </div>
                ) : (
                  <div
                    onClick={() => uploadingKey !== 'logo' && logoFileInputRef.current?.click()}
                    className="w-20 h-20 md:w-14 md:h-14 rounded-full bg-white border border-dashed border-slate-400 shadow-sm flex flex-col items-center justify-center text-slate-700 cursor-pointer hover:bg-slate-50"
                  >
                    {uploadingKey === 'logo' ? (
                      <Spinner className="size-4 text-[#164e43]" />
                    ) : (
                      <>
                        <span className="text-sm font-light text-slate-800">+</span>
                        <span className="text-xs md:text-[0.625rem] text-slate-800 text-center leading-tight">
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
      );
    }

    if (drill === 'portada-comunicado') {
      return (
        <div>
          {renderBackHeader('Comunicado')}
          <div className="p-3.5 sm:p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm md:text-[0.84375rem] font-semibold text-slate-900">
                  Mostrar comunicado
                </p>
                <p className="hidden md:block text-xs text-slate-500">
                  Muestra una barra de aviso fija encima de tu portada.
                </p>
              </div>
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
                label="Mostrar comunicado"
              />
            </div>

            {draft.sections.announcement.visible && (
              <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
                <Label className="block text-xs md:text-[0.78125rem] font-bold text-slate-900">
                  Texto del comunicado
                </Label>
                <Input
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
                  className="rounded-xl h-11 md:h-9 text-base md:text-[0.8125rem]"
                />
              </div>
            )}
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
          <StoreLinkPanel
            settings={settings}
            canEditStoreIdentity={canEditStoreIdentity}
            draftSlug={draftSlug}
            planKey={subscriptionPlanKey}
            onApplyDraftSlug={(nextSlug) => setDraftSlug(nextSlug)}
            onSaveStoreSlug={onSaveStoreSlug}
            onNavigateToPlans={onNavigateToPlans}
          />
        </div>
      );
    }

    if (drill === 'aj-entregas') {
      const activeZones = (settings.shippingZones || []).filter((z) => z.isActive);
      const minGeneralEnabled = draftMinOrderGeneral > 0;
      const minPickupEnabled = draftMinOrderPickup !== null;
      return (
        <div>
          {renderBackHeader('Entregas')}
          <div className="p-3.5 sm:p-4 space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm md:text-[0.84375rem] font-semibold text-slate-900">
                    Pedido mínimo general
                  </p>
                  <p className="hidden md:block text-xs text-slate-500">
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
                <Input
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
                  className="rounded-xl h-11 md:h-9 text-base md:text-[0.8125rem]"
                />
              )}
            </div>

            <div className="pt-2.5 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm md:text-[0.84375rem] font-semibold text-slate-900">
                    Pedido mínimo para envío
                  </p>
                  <p className="hidden md:block text-xs text-slate-500">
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
                <Input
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
                  className="rounded-xl h-11 md:h-9 text-base md:text-[0.8125rem]"
                />
              )}
            </div>

            <div className="pt-2.5 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm md:text-[0.84375rem] font-semibold text-slate-900">
                    Pedido mínimo para retiro en tienda
                  </p>
                  <p className="hidden md:block text-xs text-slate-500">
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
                <Input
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
                  className="rounded-xl h-11 md:h-9 text-base md:text-[0.8125rem]"
                />
              )}
            </div>

            <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
              <p className="text-xs md:text-[0.78125rem] font-bold text-slate-900">
                Zonas activas ({activeZones.length})
              </p>
              {activeZones.length > 0 ? (
                <div className="space-y-1.5">
                  {activeZones.map((z) => (
                    <Card
                      key={z.id}
                      className="px-3 py-1.5 rounded-xl bg-slate-50 flex-row items-center justify-between text-xs md:text-[0.78125rem] shadow-none"
                    >
                      <span className="font-semibold text-slate-800">{z.name}</span>
                      <span className="text-xs md:text-[0.71875rem] text-slate-500">
                        {z.deliveryTypes?.length || 0} modalidad(es)
                      </span>
                    </Card>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Aún no tienes zonas de envío configuradas.
                </p>
              )}
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={() => onNavigateToSettings('envios-plazos')}
              className="w-full h-11 md:h-auto md:py-2 rounded-full hover:bg-[#ecfdf5] hover:border-[#164e43]/40 text-sm md:text-[0.8125rem] text-slate-800 hover:text-[#164e43]"
            >
              Configurar envíos y plazos
            </Button>
          </div>
        </div>
      );
    }

    if (drill === 'aj-pago') {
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
            'Sincronizado con tus Métodos de pago (fuente única).'
          )}

          {/* Pago en línea (Mercado Pago) desde store_payment_configs */}
          <div className="divide-y divide-slate-100">
            <div className="px-4 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm md:text-[0.84375rem] font-semibold text-slate-900">Pago en línea</p>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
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
                  className="px-4 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm md:text-[0.84375rem] font-semibold text-slate-900 truncate">
                      {method.name}
                    </p>
                    <p className="text-xs md:text-[0.71875rem] text-slate-500 mt-0.5 truncate">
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
              <div className="px-4 py-3 text-xs text-slate-500">
                Aún no tienes métodos manuales configurados en Métodos de pago.
              </div>
            )}
          </div>

          <div className="px-4 pt-3 pb-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => onNavigateToSettings('metodos-pago')}
              className="w-full h-11 md:h-auto md:py-2 rounded-full hover:bg-[#ecfdf5] hover:border-[#164e43]/40 text-sm md:text-[0.8125rem] text-slate-900 hover:text-[#164e43]"
            >
              Gestionar en Métodos de pago
            </Button>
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
              <div key={ch.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {ch.icon}
                  <div className="min-w-0">
                    <p className="text-sm md:text-[0.84375rem] font-semibold text-slate-900 flex items-center gap-1.5">
                      <span>{ch.label}</span>
                      {ch.isPrincipal && (
                        <span className="text-xs md:text-[0.71875rem] font-normal text-slate-400">principal</span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">{ch.value}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={ch.onRemove}
                  className="h-11 w-11 md:h-7 md:w-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0"
                  aria-label={`Quitar ${ch.label}`}
                >
                  <IoCloseOutline className="w-4 h-4" />
                </Button>
              </div>
            ))}
          </div>

          <div className="p-3.5 sm:p-4 border-t border-slate-100 space-y-2.5">
            <p className="text-sm md:text-[0.8125rem] font-bold text-slate-900">Agregar un canal</p>
            <div className="flex items-center gap-2">
              <Select
                value={newChannelType}
                onValueChange={(val) => setNewChannelType(val as typeof newChannelType)}
              >
                <SelectTrigger className="w-[7.8125rem] shrink-0 rounded-xl h-11 md:h-9 text-base md:text-[0.78125rem] font-medium">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-[160]">
                  <SelectItem value="facebook">Facebook</SelectItem>
                  <SelectItem value="instagram">Instagram</SelectItem>
                  <SelectItem value="twitter">Twitter</SelectItem>
                  <SelectItem value="tiktok">TikTok</SelectItem>
                  <SelectItem value="whatsapp">WhatsApp</SelectItem>
                </SelectContent>
              </Select>
              <Input
                type="text"
                value={newChannelHandle}
                onChange={(e) => setNewChannelHandle(e.target.value)}
                placeholder={placeholderByChannel[newChannelType]}
                className="flex-1 min-w-0 rounded-xl h-11 md:h-9 text-base md:text-[0.78125rem]"
              />
            </div>
            <Button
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
              className="w-full h-11 md:h-auto md:py-2 rounded-full text-sm md:text-[0.8125rem]"
            >
              Agregar
            </Button>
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
          <div className="p-3.5 sm:p-4 space-y-3">
            <Card className="p-3 rounded-xl flex-row items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <IoTimeOutline className="w-4.5 h-4.5 text-[#164e43] shrink-0" />
                <p className="text-sm md:text-[0.84375rem] font-bold text-slate-900">
                  Mi tienda tiene horario de atención
                </p>
              </div>
              <EmeraldSwitch
                checked={draftHasBusinessHours}
                onChange={(next) => setDraftHasBusinessHours(next)}
                label="Mi tienda tiene horario de atención"
              />
            </Card>

            {!draftHasBusinessHours ? (
              <p className="hidden md:block text-xs md:text-[0.78125rem] text-slate-500 leading-snug px-1">
                Tu tienda se muestra abierta las 24 horas todos los días. Activa el interruptor para configurar horarios específicos por día.
              </p>
            ) : (
              <div className="space-y-3">
                <div>
                  <Label className="block text-xs font-bold text-slate-800 mb-1">
                    Zona horaria
                  </Label>
                  <Select
                    value={draftBusinessHoursTimezone}
                    onValueChange={setDraftBusinessHoursTimezone}
                  >
                    <SelectTrigger className="w-full rounded-xl h-11 md:h-9 text-base md:text-[0.78125rem]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="z-[160]">
                      {BUSINESS_HOURS_TIMEZONES.map((tz) => (
                        <SelectItem key={tz.value} value={tz.value}>
                          {tz.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs md:text-[0.78125rem] font-bold text-slate-900">Horarios por día</p>
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    onClick={copyMondayToWeekdays}
                    className="min-h-11 md:min-h-0 h-auto p-0 text-xs"
                  >
                    Copiar lunes a Lun-Vie
                  </Button>
                </div>

                <div className="space-y-2">
                  {draftBusinessHoursSchedule.map((dayRow) => (
                    <div
                      key={dayRow.day}
                      className="p-2.5 rounded-xl border border-slate-200/80 bg-slate-50/40 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm md:text-[0.84375rem] font-bold text-slate-900">
                          {dayRow.day}
                        </span>
                        <Select
                          value={dayRow.mode}
                          onValueChange={(val) => {
                            const nextMode = val as DayScheduleMode;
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
                        >
                          <SelectTrigger className="w-[8.75rem] h-11 md:h-8 rounded-xl text-base md:text-xs font-semibold text-slate-700">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="z-[160]">
                            <SelectItem value="con-horarios">Con horarios</SelectItem>
                            <SelectItem value="abierto-24h">Abierto 24h</SelectItem>
                            <SelectItem value="cerrado">Cerrado</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {dayRow.mode === 'con-horarios' && (
                        <div className="space-y-2">
                          {dayRow.ranges.map((range) => (
                            <div key={range.id} className="flex items-center gap-2">
                              <Input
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
                                className="flex-1 min-w-0 h-11 md:h-8 rounded-xl text-base md:text-[0.78125rem]"
                              />
                              <span className="text-xs text-slate-400">a</span>
                              <Input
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
                                className="flex-1 min-w-0 h-11 md:h-8 rounded-xl text-base md:text-[0.78125rem]"
                              />
                              {dayRow.ranges.length > 1 && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  onClick={() =>
                                    updateDaySchedule(dayRow.day, (curr) => ({
                                      ...curr,
                                      ranges: curr.ranges.filter((r) => r.id !== range.id),
                                    }))
                                  }
                                  className="h-11 w-11 md:h-7 md:w-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0"
                                  aria-label="Quitar franja horaria"
                                >
                                  <IoTrashOutline className="w-4 h-4" />
                                </Button>
                              )}
                            </div>
                          ))}

                          <Button
                            type="button"
                            variant="link"
                            size="xs"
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
                            className="min-h-11 md:min-h-0 h-auto p-0 text-xs"
                          >
                            <IoAddOutline className="w-3.5 h-3.5" />
                            <span>Agregar franja</span>
                          </Button>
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
          <div className="px-4 pt-3 pb-2 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900 tracking-tight">Diseño</h2>
          </div>

          <div className="divide-y divide-slate-100">
            <button
              type="button"
              onClick={() => setDrill('diseno-estilo')}
              className="w-full min-h-11 px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
            >
              <div>
                <p className="text-sm font-semibold text-slate-900">Estilo</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {currentGroupingMode === 'colapsada' ? 'Colapsada' : 'Fluida'} ·{' '}
                  {currentLayoutBlock === 'vertical' ? 'Vertical' : 'Horizontal'}
                </p>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setDrill('diseno-color')}
              className="w-full min-h-11 px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
            >
              <div>
                <p className="text-sm font-semibold text-slate-900">Color principal</p>
                <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                  <span
                    className="inline-block w-2.5 h-2.5 rounded-full border border-black/10 shrink-0"
                    style={{ backgroundColor: draft.design.primaryColor || '#164e43' }}
                  />
                  <span>{currentColorLabel}</span>
                </p>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <div className="px-4 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">Modo oscuro</p>
              </div>
              <EmeraldSwitch
                checked={draft.design.colorMode === 'oscuro'}
                disabled={!canEditMiWeb}
                onChange={(checked) => {
                  if (!canEditMiWeb) return;
                  setDraft((prev) => ({
                    ...prev,
                    design: {
                      ...prev.design,
                      colorMode: checked ? 'oscuro' : 'claro',
                    },
                  }));
                }}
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
      const cabeceraSummary = `${headerLogoUrl ? 'Logo cargado' : 'Sin logo'} · ${
        headerBannerUrl ? 'Portada cargada' : 'Sin portada'
      }`;
      const comunicadoSummary = draft.sections.announcement.visible
        ? draft.sections.announcement.text.trim() || 'Activo · sin mensaje'
        : 'Oculto';

      return (
        <div>
          <div className="px-4 pt-3 pb-2 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900 tracking-tight">Portada</h2>
          </div>

          <div className="divide-y divide-slate-100">
            <button
              type="button"
              onClick={() => setDrill('portada-cabecera')}
              className="w-full min-h-11 px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">
                  Logo e imagen de cabecera
                </p>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {cabeceraSummary}
                </p>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setDrill('portada-comunicado')}
              className="w-full min-h-11 px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">Comunicado</p>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {comunicadoSummary}
                </p>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // ROOT TAB 4: AJUSTES
    // -----------------------------------------------------------------------
    return (
      <div>
        <div className="px-4 pt-3 pb-2 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900 tracking-tight">Ajustes</h2>
        </div>

        <div className="divide-y divide-slate-100">
          <button
            type="button"
            onClick={() => setDrill('aj-enlace')}
            className="w-full min-h-11 px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">Enlace de tu tienda</p>
              <p className="text-xs text-slate-500 truncate mt-0.5">{displayDomainUrl}</p>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setDrill('aj-entregas')}
            className="w-full min-h-11 px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">Entregas</p>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setDrill('aj-pago')}
            className="w-full min-h-11 px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">Pago</p>
              <p className="text-xs text-slate-500 truncate mt-0.5">{paymentSummary}</p>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setDrill('aj-canales')}
            className="w-full min-h-11 px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">Canales</p>
              <p className="text-xs text-slate-500 truncate mt-0.5">{activeChannelsSummary}</p>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <div className="px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">Ocultar decimales</p>
              <p className="hidden md:block text-xs text-slate-500 mt-0.5 leading-snug">
                Muestra S/ 45 en lugar de S/ 45.00
              </p>
            </div>
            <EmeraldSwitch
              checked={draft.design.hideDecimals}
              disabled={!canEditMiWeb}
              onChange={(v) => {
                if (!canEditMiWeb) return;
                setDraft((prev) => ({
                  ...prev,
                  design: { ...prev.design, hideDecimals: v },
                }));
              }}
              label="Ocultar decimales"
            />
          </div>

          <div className="px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">Pausar tienda web</p>
              <p className={`${canEditStoreIdentity ? 'hidden md:block ' : ''}text-xs text-slate-500 mt-0.5 leading-snug`}>
                {canEditStoreIdentity
                  ? 'Oculta temporalmente el catálogo público.'
                  : 'Solo el propietario puede pausar o reactivar la tienda.'}
              </p>
            </div>
            <EmeraldSwitch
              checked={draftIsDisabled}
              disabled={!canEditMiWeb || !canEditStoreIdentity}
              onChange={(v) => {
                if (!canEditMiWeb || !canEditStoreIdentity) return;
                setDraftIsDisabled(v);
              }}
              label="Pausar tienda web"
            />
          </div>

          <div className="px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">Habilitar Marketplace</p>
              <p className="hidden md:block text-xs text-slate-500 mt-0.5 leading-snug">
                Muestra tu tienda y catálogo en el Marketplace.
              </p>
            </div>
            <EmeraldSwitch
              checked={Boolean(draft.marketplaceEnabled)}
              disabled={!canEditMiWeb}
              onChange={(v) => {
                if (!canEditMiWeb) return;
                setDraft((prev) => ({
                  ...prev,
                  marketplaceEnabled: v,
                }));
              }}
              label="Habilitar Marketplace"
            />
          </div>

          <button
            type="button"
            onClick={() => setDrill('aj-horarios')}
            className="w-full min-h-11 px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">Horario de atención</p>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {draftHasBusinessHours ? 'Horarios configurados' : 'Abierto las 24 horas'}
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

  return (
    <div className="flex flex-col h-dvh w-full bg-background text-slate-900 overflow-hidden">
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
      <header className="hidden md:flex items-center justify-between gap-3 px-4 h-14 bg-white border-b border-slate-200/80 shrink-0">
        {/* Left: Back arrow + Title */}
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={onBackToHome}
            aria-label="Volver al inicio"
            className="rounded-full shrink-0"
          >
            <IoChevronBackOutline className="w-4 h-4" />
          </Button>
          <h1 className="text-base font-bold text-slate-900 tracking-tight whitespace-nowrap">
            Tu tienda
          </h1>
        </div>

        {/* Center: Celular / Computador Segmented Switcher */}
        <div className="inline-flex items-center bg-white border border-slate-200/90 rounded-full p-1 shadow-2xs shrink-0">
          <Button
            type="button"
            variant={viewport === 'mobile' ? 'soft' : 'ghost'}
            size="sm"
            onClick={() => setViewport('mobile')}
            className={`rounded-full px-4 text-[0.8125rem] ${
              viewport === 'mobile' ? 'shadow-2xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <IoPhonePortraitOutline className="w-3.5 h-3.5" />
            <span>Celular</span>
          </Button>
          <Button
            type="button"
            variant={viewport === 'desktop' ? 'soft' : 'ghost'}
            size="sm"
            onClick={() => setViewport('desktop')}
            className={`rounded-full px-4 text-[0.8125rem] ${
              viewport === 'desktop' ? 'shadow-2xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <DesktopLaptopIcon className="w-3.5 h-3.5" />
            <span>Computador</span>
          </Button>
        </div>

        {/* Right Cluster: WhatsApp share + Copy + Ver tienda + Online / Publish */}
        <div className="flex items-center gap-2 min-w-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleShareWhatsapp}
            className="rounded-full px-3.5 text-[0.8125rem] hover:bg-[#ecfdf5] hover:border-[#164e43]/30 hover:text-[#164e43]"
          >
            <IoLogoWhatsapp className="w-4 h-4 text-[#164e43]" />
            <span>Enviar por WhatsApp</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopyUrl}
            className="rounded-full px-3.5 text-[0.8125rem]"
          >
            <IoCopyOutline className="w-4 h-4 text-slate-600" />
            <span>Copiar enlace</span>
          </Button>

          <Button
            asChild
            variant="outline"
            size="sm"
            className="rounded-full px-3.5 text-[0.8125rem]"
          >
            <a
              href={fullPublicUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>Ver tienda</span>
              <IoOpenOutline className="w-3.5 h-3.5 text-slate-600" />
            </a>
          </Button>

          {canEditMiWeb ? (
            <Button
              type="button"
              size="sm"
              onClick={handlePublish}
              disabled={isPublishing}
              className="rounded-full px-4 text-[0.8125rem]"
            >
              {isPublishing ? 'Publicando...' : 'Publicar'}
            </Button>
          ) : (
            <span className="px-3 py-1.5 rounded-full bg-slate-100 text-slate-600 text-xs font-medium shrink-0">
              Solo lectura
            </span>
          )}
        </div>
      </header>

      <div className="hidden md:flex flex-1 min-h-0 overflow-hidden">
        {/* Left Vertical Icon Rail */}
        <aside className="w-[4.75rem] bg-white border-r border-slate-100 py-3 px-2 flex flex-col items-center gap-1.5 shrink-0">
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
                className={`w-full py-2.5 px-1 rounded-xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                  isAct
                    ? 'bg-white border border-[#164e43]/20 text-[#164e43] shadow-[0_4px_14px_rgba(22,78,67,0.08)] font-semibold'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50 font-medium'
                }`}
              >
                <Icon className="w-[1.125rem] h-[1.125rem]" />
                <span className="text-[0.6875rem] leading-none">{label}</span>
              </a>
            );
          })}
        </aside>

        {/* Center Preview Stage */}
        <main className="flex-1 bg-background flex flex-col items-center overflow-y-auto px-4 py-3.5 min-w-0 gap-2.5">
          {draftIsDisabled && (
            <div className="w-full max-w-[60rem] rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900 flex items-center justify-between gap-3">
              <div>
                <span className="font-bold">Tienda web pausada:</span>{' '}
                <span>
                  El catálogo público está oculto temporalmente. Tu panel, caja y pedidos internos siguen activos.
                </span>
              </div>
            </div>
          )}
          {/* Live Company URL Embedded Web Preview */}
          {viewport === 'mobile' ? (
            <div className="w-[23.5rem] max-w-full rounded-[1.75rem] border border-slate-200/90 bg-white shadow-[0_14px_40px_rgba(15,23,42,0.10)] overflow-hidden shrink-0 flex flex-col">
              <div className="relative h-[calc(100dvh-13.125rem)] min-h-[32.5rem] w-full bg-white overflow-hidden">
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
            <div className="w-full max-w-[60rem] rounded-2xl border border-slate-200/90 bg-white shadow-[0_12px_36px_rgba(15,23,42,0.08)] overflow-hidden shrink-0 flex flex-col">
              <div className="relative h-[calc(100dvh-13.125rem)] min-h-[33.75rem] w-full bg-white overflow-hidden">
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
        <aside className="w-[21.25rem] lg:w-[22.5rem] bg-white border-l border-slate-200/80 overflow-y-auto shrink-0">
          {!canEditMiWeb && (
            <div className="mx-3.5 mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[0.71875rem] text-slate-600">
              <span className="font-semibold text-slate-800">Solo lectura · Rol Usuario.</span>{' '}
              Puedes revisar la configuración de Mi Web, pero solo administradores pueden editar o publicar.
            </div>
          )}
          <div className={!canEditMiWeb && drill ? 'pointer-events-none opacity-80' : undefined}>
            {renderInspectorContent(activeRail)}
          </div>
          {!canEditMiWeb && drill && (
            <div className="px-4 pb-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDrill(null)}
                className="w-full rounded-full"
              >
                <IoChevronBackOutline className="w-4 h-4" />
                <span>Volver</span>
              </Button>
            </div>
          )}
        </aside>
      </div>

      {/* ===================================================================
          MOBILE STUDIO (< md)
          =================================================================== */}
      <div className="flex md:hidden flex-col h-dvh bg-white relative">
        <header className="px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 border-b border-slate-200/80 bg-white flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onBackToHome}
            aria-label="Volver al panel"
            className="w-11 h-11 rounded-full border border-slate-200 bg-white flex items-center justify-center text-slate-700 cursor-pointer shrink-0 select-none active:scale-[0.98]"
          >
            <IoChevronBackOutline className="w-4 h-4" />
          </button>

          <div className="text-center min-w-0">
            <p className="text-sm font-bold text-slate-900 leading-tight">Tu tienda</p>
            <p className="text-xs text-slate-500 leading-tight">{activeRailLabel}</p>
          </div>

          <a
            href={fullPublicUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-11 h-11 rounded-full border border-slate-200 bg-white flex items-center justify-center text-slate-700 shrink-0 select-none active:scale-[0.98]"
            title="Ver tienda"
          >
            <IoOpenOutline className="w-4 h-4" />
          </a>
        </header>

        <div className="flex-1 relative overflow-hidden bg-background">
          <iframe
            key={`studio-mobile-${previewRefreshKey}-${publishedSlug}`}
            src={livePreviewUrl}
            title={`Vista previa móvil de ${publishedDomainUrl}`}
            className="w-full h-full border-0 bg-white"
            loading="lazy"
          />
          {mobileSheetOpen && (
            <div
              aria-hidden="true"
              onClick={() => setMobileSheetOpen(false)}
              className="absolute inset-0 z-20 bg-slate-950/75 backdrop-blur-[2px] animate-fade-in"
            />
          )}
        </div>

        {/* Mobile Bottom Sheet */}
        {mobileSheetOpen && (
          <div className="absolute inset-x-0 bottom-[calc(4.125rem+env(safe-area-inset-bottom))] z-30 max-h-[68dvh] bg-white rounded-t-3xl shadow-[0_-14px_38px_rgba(2,6,23,0.34)] border-t border-slate-200/90 flex flex-col">
            <div className="pt-2.5 pb-1 px-4 flex items-center justify-between shrink-0">
              <div className="w-11" />
              <div className="w-10 h-1 rounded-full bg-slate-300" />
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="Cerrar panel"
                className="w-11 h-11 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {!canEditMiWeb && (
                <div className="mx-4 mt-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">Solo lectura · Rol Usuario.</span>{' '}
                  Solo administradores pueden editar o publicar Mi Web.
                </div>
              )}
              <div className={!canEditMiWeb && drill ? 'pointer-events-none opacity-80' : undefined}>
                {renderInspectorContent(activeRail)}
              </div>
              {!canEditMiWeb && drill && (
                <div className="px-5 pb-4">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setDrill(null)}
                    className="w-full h-11 rounded-full"
                  >
                    <IoChevronBackOutline className="w-4 h-4" />
                    <span>Volver</span>
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Mobile Fixed Bottom Nav (4 tabs + Publicar) */}
        <nav className="min-h-[4.125rem] bg-white border-t border-slate-200 px-2.5 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-1.5 shrink-0 z-40">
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
                className={`flex-1 min-h-11 py-1.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-xs transition-colors cursor-pointer select-none active:scale-[0.98] ${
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

          {canEditMiWeb && (
            <Button
              type="button"
              onClick={handlePublish}
              disabled={isPublishing}
              className="px-4 h-11 rounded-full text-xs font-semibold shrink-0 select-none active:scale-[0.98]"
            >
              <span>{isPublishing ? '...' : 'Publicar'}</span>
            </Button>
          )}
        </nav>
      </div>
    </div>
  );
};
