import {
  MiWebBorderStyle,
  MiWebConfig,
  MiWebFontPreset,
  MiWebPromiseItem,
  MiWebSectionKey,
  StoreSettings,
} from '../../types';

export const MI_WEB_FONT_OPTIONS: Array<{
  id: MiWebFontPreset;
  label: string;
  fontFamily: string;
}> = [
  { id: 'Moderna', label: 'Moderna', fontFamily: "'Inter', 'Plus Jakarta Sans', system-ui, sans-serif" },
  { id: 'Artesanal', label: 'Artesanal', fontFamily: "'Georgia', 'Palatino Linotype', serif" },
  { id: 'Directa', label: 'Directa', fontFamily: "'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif" },
  { id: 'Clásica', label: 'Clásica', fontFamily: "'Times New Roman', 'Garamond', Georgia, serif" },
  { id: 'Limpia', label: 'Limpia', fontFamily: "'DM Sans', 'Helvetica Neue', Arial, sans-serif" },
  { id: 'Técnica', label: 'Técnica', fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace" },
  { id: 'Elegante', label: 'Elegante', fontFamily: "'Playfair Display', 'Georgia', serif" },
  { id: 'Geométrica', label: 'Geométrica', fontFamily: "'Montserrat', 'Century Gothic', system-ui, sans-serif" },
];

export const MI_WEB_BRAND_COLORS: string[] = [
  '#164e43', // Emerald LIDINI principal
  '#123e35', // Deep Emerald
  '#10b981', // Emerald Vibrant
  '#0f172a', // Ink Slate
  '#1d4ed8', // Cobalt Blue
  '#0f766e', // Teal
  '#3f6212', // Olive
  '#b45309', // Amber Gold
  '#9f1239', // Crimson
  '#7c2d12', // Terracotta
  '#57534e', // Espresso
];

export const DEFAULT_PROMISES: MiWebPromiseItem[] = [
  {
    id: 'prom-1',
    icon: 'shipping',
    title: 'Envíos rápidos',
    description: 'Despachamos tu pedido con seguimiento claro hasta tu puerta.',
  },
  {
    id: 'prom-2',
    icon: 'whatsapp',
    title: 'Atención por WhatsApp',
    description: 'Resolvemos tus dudas y confirmamos stock al instante.',
  },
  {
    id: 'prom-3',
    icon: 'shield',
    title: 'Compra protegida',
    description: 'Medios de pago verificados y atención directa con nuestra tienda.',
  },
];

export function getFontFamilyCss(preset?: MiWebFontPreset): string {
  const found = MI_WEB_FONT_OPTIONS.find((f) => f.id === preset);
  return found?.fontFamily || "'Inter', system-ui, sans-serif";
}

export function getBorderRadiusClasses(borders?: MiWebBorderStyle): {
  card: string;
  button: string;
  input: string;
  pill: string;
} {
  if (borders === 'recto') {
    return {
      card: 'rounded-none',
      button: 'rounded-none',
      input: 'rounded-none',
      pill: 'rounded-none',
    };
  }
  if (borders === 'suave') {
    return {
      card: 'rounded-xl',
      button: 'rounded-lg',
      input: 'rounded-lg',
      pill: 'rounded-md',
    };
  }
  return {
    card: 'rounded-2xl',
    button: 'rounded-full',
    input: 'rounded-xl',
    pill: 'rounded-full',
  };
}

export function createDefaultMiWebConfig(settings: StoreSettings): MiWebConfig {
  const stored = settings.webBuilderDraft || settings.webBuilderPublished;
  const baseOrder: MiWebSectionKey[] = ['cover', 'announcement', 'catalog', 'promises'];
  const existingOrder = Array.isArray(stored?.sectionOrder)
    ? (stored!.sectionOrder.filter((k): k is MiWebSectionKey =>
        k === 'announcement' || k === 'cover' || k === 'catalog' || k === 'promises'
      ) as MiWebSectionKey[])
    : [];
  const normalizedOrder: MiWebSectionKey[] =
    existingOrder.length === 4 ? existingOrder : baseOrder;

  const hasCoverBanner = Boolean(stored?.sections?.cover?.desktopBannerUrl || settings.bannerUrl);
  const resolvedPrimaryColor = stored?.design?.primaryColor || settings.primaryColor || '#164e43';

  return {
    sectionOrder: normalizedOrder,
    sections: {
      announcement: {
        visible: stored?.sections?.announcement?.visible ?? Boolean(settings.highlightMessage),
        text:
          stored?.sections?.announcement?.text ??
          (settings.highlightMessage || 'Escríbenos por WhatsApp para consultar'),
        badge: stored?.sections?.announcement?.badge ?? '',
      },
      cover: {
        visible: stored?.sections?.cover?.visible ?? hasCoverBanner,
        title:
          stored?.sections?.cover?.title ??
          (settings.businessName || 'Tu tienda online'),
        subtitle:
          stored?.sections?.cover?.subtitle ??
          (settings.description || 'Venta directa por WhatsApp y catálogo online actualizado.'),
        ctaText: stored?.sections?.cover?.ctaText ?? 'Ver catálogo',
        desktopBannerUrl: stored?.sections?.cover?.desktopBannerUrl ?? (settings.bannerUrl || ''),
        mobileBannerUrl: stored?.sections?.cover?.mobileBannerUrl ?? (settings.mobileBannerUrl || ''),
      },
      catalog: {
        title: stored?.sections?.catalog?.title ?? 'Nuestros productos',
        searchPlaceholder: stored?.sections?.catalog?.searchPlaceholder ?? 'Buscar en la tienda',
      },
      promises: {
        visible: stored?.sections?.promises?.visible ?? false,
        items:
          Array.isArray(stored?.sections?.promises?.items) &&
          stored!.sections.promises.items.length > 0
            ? stored!.sections.promises.items
            : DEFAULT_PROMISES,
      },
    },
    design: {
      logoUrl: stored?.design?.logoUrl ?? (settings.logoUrl || ''),
      longLogoUrl: stored?.design?.longLogoUrl ?? '',
      logoPosition: stored?.design?.logoPosition === 'left' ? 'left' : 'center',
      primaryColor: resolvedPrimaryColor,
      titleFont: stored?.design?.titleFont || 'Directa',
      bodyFont: stored?.design?.bodyFont || 'Moderna',
      borders: stored?.design?.borders || 'redondo',
      colorMode: stored?.design?.colorMode || (settings.isDarkMode ? 'oscuro' : 'claro'),
      hideDecimals: stored?.design?.hideDecimals ?? Boolean(settings.hideDecimals),
    },
    channels: {
      webChat: stored?.channels?.webChat ?? true,
      whatsapp: stored?.channels?.whatsapp ?? Boolean(settings.whatsappNumber),
      telegram: stored?.channels?.telegram ?? false,
      messenger: stored?.channels?.messenger ?? false,
      instagram: stored?.channels?.instagram ?? Boolean(settings.instagramUser),
      tiktok: stored?.channels?.tiktok ?? Boolean(settings.tiktokUser),
    },
    checkout: {
      enabled: stored?.checkout?.enabled ?? true,
      coordinatePayment: stored?.checkout?.coordinatePayment ?? true,
      askDeliveryInStore: stored?.checkout?.askDeliveryInStore ?? true,
      minShippingOrderEnabled:
        stored?.checkout?.minShippingOrderEnabled ??
        Boolean(settings.minOrder?.delivery && settings.minOrder.delivery > 0),
      minShippingAmount:
        stored?.checkout?.minShippingAmount ??
        (settings.minOrder?.delivery != null ? Number(settings.minOrder.delivery) : null),
    },
    display: {
      productSort: stored?.display?.productSort || 'relevancia',
      categorySort: stored?.display?.categorySort || 'mas_productos',
      categoryDisplay: stored?.display?.categoryDisplay || 'circulos',
      photoRatio: stored?.display?.photoRatio || 'estandar',
      titleCase: stored?.display?.titleCase || 'normales',
      cardSize: stored?.display?.cardSize || 'estandar',
      groupBySubcategory: stored?.display?.groupBySubcategory ?? false,
    },
    customDomain: stored?.customDomain || '',
    marketplaceEnabled: stored?.marketplaceEnabled ?? false,
  };
}

export function applyMiWebPreset(
  config: MiWebConfig,
  preset: 'editorial' | 'minimal' | 'moderno'
): MiWebConfig {
  if (preset === 'editorial') {
    return {
      ...config,
      design: {
        ...config.design,
        titleFont: 'Elegante',
        bodyFont: 'Geométrica',
      },
      display: {
        ...config.display,
        photoRatio: 'vertical',
        titleCase: 'mayusculas',
      },
    };
  }
  if (preset === 'minimal') {
    return {
      ...config,
      design: {
        ...config.design,
        titleFont: 'Limpia',
        bodyFont: 'Limpia',
      },
      display: {
        ...config.display,
        photoRatio: 'vertical',
        titleCase: 'normales',
      },
    };
  }
  return {
    ...config,
    design: {
      ...config.design,
      titleFont: 'Directa',
      bodyFont: 'Moderna',
    },
    display: {
      ...config.display,
      photoRatio: 'estandar',
      titleCase: 'normales',
    },
  };
}

export function countMiWebPendingChanges(
  draft: MiWebConfig,
  published: MiWebConfig | null | undefined,
  draftExtra?: { username?: string; businessName?: string; whatsappNumber?: string },
  publishedExtra?: { username?: string; businessName?: string; whatsappNumber?: string }
): number {
  if (!published) return 1;
  let diffs = 0;
  if (JSON.stringify(draft.sectionOrder) !== JSON.stringify(published.sectionOrder)) diffs++;
  if (JSON.stringify(draft.sections.announcement) !== JSON.stringify(published.sections.announcement)) diffs++;
  if (JSON.stringify(draft.sections.cover) !== JSON.stringify(published.sections.cover)) diffs++;
  if (JSON.stringify(draft.sections.catalog) !== JSON.stringify(published.sections.catalog)) diffs++;
  if (JSON.stringify(draft.sections.promises) !== JSON.stringify(published.sections.promises)) diffs++;
  if (JSON.stringify(draft.design) !== JSON.stringify(published.design)) diffs++;
  if (JSON.stringify(draft.channels) !== JSON.stringify(published.channels)) diffs++;
  if (JSON.stringify(draft.checkout) !== JSON.stringify(published.checkout)) diffs++;
  if (JSON.stringify(draft.display) !== JSON.stringify(published.display)) diffs++;
  if (draft.customDomain !== published.customDomain) diffs++;
  if (draft.marketplaceEnabled !== published.marketplaceEnabled) diffs++;
  if (draftExtra && publishedExtra) {
    if (draftExtra.username !== publishedExtra.username) diffs++;
    if (draftExtra.businessName !== publishedExtra.businessName) diffs++;
    if (draftExtra.whatsappNumber !== publishedExtra.whatsappNumber) diffs++;
  }
  return diffs;
}

export interface MiWebReadinessItem {
  id: string;
  label: string;
  done: boolean;
  target: { mode: 'rail'; panel: 'secciones' | 'diseno' | 'ajustes'; drill?: string };
}

export function computeMiWebReadiness(
  config: MiWebConfig,
  settings: StoreSettings,
  productsCount: number
): { items: MiWebReadinessItem[]; completedCount: number; totalCount: number } {
  const hasProducts = productsCount > 0;
  const hasBrand = Boolean((settings.businessName || '').trim() && (config.design.logoUrl || settings.logoUrl));
  const hasContactChannel = Boolean(
    (config.channels.whatsapp && (settings.whatsappNumber || '').trim()) || config.channels.webChat
  );
  const hasCheckoutOrDelivery = Boolean(
    config.checkout.enabled &&
      (config.checkout.coordinatePayment || settings.paymentConfig?.mercadoPagoConnected)
  );
  const hasStorePresentation = Boolean(
    config.sections.cover.visible || config.sections.announcement.visible || config.sections.promises.visible
  );

  const items: MiWebReadinessItem[] = [
    {
      id: 'products',
      label: 'Al menos un producto visible en catálogo',
      done: hasProducts,
      target: { mode: 'rail', panel: 'ajustes', drill: 'product-sort' },
    },
    {
      id: 'brand',
      label: 'Logo o identidad de marca configurada',
      done: hasBrand,
      target: { mode: 'rail', panel: 'diseno' },
    },
    {
      id: 'channel',
      label: 'Canal de pedidos activo (WhatsApp o Chat web)',
      done: hasContactChannel,
      target: { mode: 'rail', panel: 'ajustes', drill: 'channels' },
    },
    {
      id: 'checkout',
      label: 'Finalizar compra y forma de pago activados',
      done: hasCheckoutOrDelivery,
      target: { mode: 'rail', panel: 'ajustes', drill: 'checkout' },
    },
    {
      id: 'presentation',
      label: 'Secciones de portada, avisos o promesas activas',
      done: hasStorePresentation,
      target: { mode: 'rail', panel: 'secciones' },
    },
  ];

  return {
    items,
    completedCount: items.filter((i) => i.done).length,
    totalCount: items.length,
  };
}
