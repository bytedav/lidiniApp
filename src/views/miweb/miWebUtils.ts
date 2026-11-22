import {
  GroupingMode,
  LayoutBlock,
  MiWebAdditionalCheckoutField,
  MiWebBlock,
  MiWebBlockType,
  MiWebConfig,
  MiWebStorefrontFields,
  StoreSettings,
} from '../../types';
import { colorPalette } from '../../mockData';

export const MI_WEB_BRAND_COLORS: string[] = colorPalette.map((c) => c.hex);

export const DEFAULT_STOREFRONT_FIELDS: MiWebStorefrontFields = {
  showStatusBadge: true,
  showDescription: true,
  showLocation: true,
  showWhatsappButton: true,
  showDarkModeToggle: true,
  showDestacado: true,
  showBadges: true,
  showPreviousPrice: true,
  showStockWarning: true,
  showShortDescription: true,
  showCategoryThumb: true,
  allowCouponsInCart: true,
  desktopColumns: 4,
};

export const DEFAULT_ADDITIONAL_CHECKOUT_FIELDS: MiWebAdditionalCheckoutField[] = [
  {
    id: 'cf-dni',
    label: 'DNI / Documento de identidad',
    type: 'text',
    placeholder: 'Ingresa tu número de documento',
    required: false,
    isActive: false,
    systemKey: 'dni',
  },
  {
    id: 'cf-email',
    label: 'Correo electrónico',
    type: 'text',
    placeholder: 'correo@ejemplo.com',
    required: false,
    isActive: false,
    systemKey: 'correo',
  },
  {
    id: 'cf-horario-entrega',
    label: 'Fecha o rango horario de entrega',
    type: 'text',
    placeholder: 'Ej: Mañana entre 2:00 pm y 6:00 pm',
    required: false,
    isActive: false,
    systemKey: 'horario_entrega',
  },
  {
    id: 'cf-dedicatoria',
    label: 'Mensaje de regalo / dedicatoria',
    type: 'textarea',
    placeholder: 'Escribe aquí tu dedicatoria...',
    required: false,
    isActive: false,
    systemKey: 'dedicatoria',
  },
];

export function cloneDefaultAdditionalCheckoutFields(): MiWebAdditionalCheckoutField[] {
  return DEFAULT_ADDITIONAL_CHECKOUT_FIELDS.map((field) => ({
    ...field,
    options: field.options ? [...field.options] : undefined,
  }));
}

export function createDefaultBlocks(settings: StoreSettings): MiWebBlock[] {
  return [
    {
      id: 'blk-header',
      type: 'store_header',
      label: 'Cabecera y portada de tienda',
      enabled: true,
      dbBinding: {
        source: 'schedules',
        autoHideIfEmpty: false,
        condition: 'always',
      },
      props: {
        showStatusBadge: true,
        showDescription: true,
        showLocation: true,
        showWhatsappButton: true,
        showDarkModeToggle: true,
      },
    },
    {
      id: 'blk-announcement',
      type: 'announcement_bar',
      label: 'Barra de bienvenida / aviso',
      enabled: Boolean(settings.highlightMessage?.trim()) || true,
      dbBinding: {
        source: 'store',
        autoHideIfEmpty: false,
        condition: 'always',
      },
      props: {
        title: settings.highlightMessage || '¡Bienvenido a nuestra tienda online!',
        badge: '',
      },
    },
    {
      id: 'blk-promos',
      type: 'promo_banner',
      label: 'Promociones y cupones (BD)',
      enabled: true,
      dbBinding: {
        source: 'promotions',
        autoHideIfEmpty: true,
        condition: 'if_promotions_active',
      },
      props: {
        title: 'Promociones vigentes',
        allowCouponsInCart: true,
      },
    },
    {
      id: 'blk-featured',
      type: 'featured_carousel',
      label: 'Carrusel Destacado (BD)',
      enabled: true,
      dbBinding: {
        source: 'featured_products',
        autoHideIfEmpty: true,
        condition: 'if_featured_products',
        maxItems: 10,
      },
      props: {
        title: 'Destacado',
        showBadges: true,
        showPreviousPrice: true,
      },
    },
    {
      id: 'blk-catalog',
      type: 'catalog_grid',
      label: 'Catálogo de productos y categorías',
      enabled: true,
      dbBinding: {
        source: 'products',
        autoHideIfEmpty: false,
        condition: 'always',
      },
      props: {
        columnsDesktop: 4,
        showSearchBar: true,
        showCategoryFilter: true,
        showBadges: true,
        showPreviousPrice: true,
        showStockWarning: true,
        showCategoryHeaderImage: true,
      },
    },
    {
      id: 'blk-shipping-payments',
      type: 'shipping_payments_info',
      label: 'Zonas de envío y métodos de pago (BD)',
      enabled: false,
      dbBinding: {
        source: 'shipping_zones',
        autoHideIfEmpty: true,
        condition: 'if_shipping_active',
      },
      props: {
        title: 'Envíos y medios de pago aceptados',
      },
    },
    {
      id: 'blk-social',
      type: 'social_channels',
      label: 'Canales de atención',
      enabled: true,
      dbBinding: {
        source: 'store',
        autoHideIfEmpty: false,
        condition: 'always',
      },
    },
  ];
}

export const BLOCK_LIBRARY_CATALOG: Array<{
  type: MiWebBlockType;
  label: string;
  description: string;
  defaultBinding: MiWebBlock['dbBinding'];
  defaultProps?: MiWebBlock['props'];
}> = [
  {
    type: 'promo_banner',
    label: 'Banda de Promociones (BD)',
    description: 'Lee promociones/cupones activos en BD y se activa automáticamente.',
    defaultBinding: { source: 'promotions', autoHideIfEmpty: true, condition: 'if_promotions_active' },
    defaultProps: { title: 'Aprovecha nuestras promociones activas', allowCouponsInCart: true },
  },
  {
    type: 'featured_carousel',
    label: 'Carrusel Destacado (BD)',
    description: 'Muestra productos marcados como Destacados en tu catálogo.',
    defaultBinding: { source: 'featured_products', autoHideIfEmpty: true, condition: 'if_featured_products', maxItems: 10 },
    defaultProps: { title: 'Destacado', showBadges: true, showPreviousPrice: true },
  },
  {
    type: 'custom_hero',
    label: 'Banner CTA / Colección especial',
    description: 'Bloque flexible con título, subtítulo, botón y regla automática de BD.',
    defaultBinding: { source: 'custom', autoHideIfEmpty: false, condition: 'always' },
    defaultProps: {
      title: 'Nueva colección disponible',
      subtitle: 'Pide directo por WhatsApp con envío rápido a todo el país.',
      ctaText: 'Ver productos',
      badge: 'NUEVO',
    },
  },
  {
    type: 'catalog_grid',
    label: 'Catálogo o Categoría específica',
    description: 'Lista de productos conectada a BD (todo el catálogo o filtrada por categoría).',
    defaultBinding: { source: 'products', autoHideIfEmpty: true, condition: 'has_records' },
    defaultProps: {
      title: 'Ofertas imperdibles',
      columnsDesktop: 4,
      showSearchBar: true,
      showCategoryFilter: true,
      showBadges: true,
      showPreviousPrice: true,
      showStockWarning: true,
      showCategoryHeaderImage: true,
    },
  },
  {
    type: 'shipping_payments_info',
    label: 'Envíos y Métodos de Pago (BD)',
    description: 'Muestra zonas de envío y medios de pago activos desde tu configuración.',
    defaultBinding: { source: 'shipping_zones', autoHideIfEmpty: true, condition: 'if_shipping_active' },
    defaultProps: { title: 'Envíos y medios de pago' },
  },
  {
    type: 'announcement_bar',
    label: 'Barra de bienvenida / aviso',
    description: 'Franja tintada con el mensaje destacado o aviso promocional.',
    defaultBinding: { source: 'store', autoHideIfEmpty: false, condition: 'always' },
    defaultProps: { title: '¡Envíos a todo el país!' },
  },
];

export function createDefaultMiWebConfig(settings: StoreSettings): MiWebConfig {
  const stored = settings.webBuilderDraft || settings.webBuilderPublished;
  const resolvedPrimaryColor = stored?.design?.primaryColor || settings.primaryColor || '#164e43';

  const resolvedGrouping: GroupingMode =
    stored?.display?.groupingMode ||
    settings.groupingMode ||
    (stored?.display?.groupBySubcategory ? 'colapsada' : 'fluida');
  const resolvedBlock: LayoutBlock =
    stored?.display?.layoutBlock ||
    settings.layoutBlock ||
    (stored?.display?.cardSize === 'grande' ? 'vertical' : 'horizontal');

  const storedBlocks =
    Array.isArray(stored?.blocks) && stored!.blocks.length > 0
      ? stored!.blocks.filter((b) => (b.type as string) !== 'promises_grid')
      : createDefaultBlocks(settings);

  return {
    sections: {
      announcement: {
        visible: stored?.sections?.announcement?.visible ?? Boolean(settings.highlightMessage),
        text:
          stored?.sections?.announcement?.text ??
          (settings.highlightMessage || '¡Bienvenido a nuestra tienda online!'),
        badge: stored?.sections?.announcement?.badge ?? '',
      },
      catalog: {
        title: stored?.sections?.catalog?.title ?? 'Nuestros productos',
        searchPlaceholder: stored?.sections?.catalog?.searchPlaceholder ?? 'Buscar...',
      },
    },
    design: {
      logoUrl: stored?.design?.logoUrl ?? (settings.logoUrl || ''),
      bannerUrl: stored?.design?.bannerUrl ?? (settings.bannerUrl || ''),
      mobileBannerUrl: stored?.design?.mobileBannerUrl ?? (settings.mobileBannerUrl || ''),
      primaryColor: resolvedPrimaryColor,
      colorMode: stored?.design?.colorMode || (settings.isDarkMode ? 'oscuro' : 'automatico'),
      hideDecimals: stored?.design?.hideDecimals ?? Boolean(settings.hideDecimals),
    },
    channels: {
      whatsapp: stored?.channels?.whatsapp ?? Boolean(settings.whatsappNumber),
      instagram: stored?.channels?.instagram ?? Boolean(settings.instagramUser),
      tiktok: stored?.channels?.tiktok ?? Boolean(settings.tiktokUser),
      facebook: stored?.channels?.facebook ?? Boolean(settings.facebookPage),
      twitter: stored?.channels?.twitter ?? Boolean(settings.twitterUser),
    },
    checkout: {
      askDeliveryInStore: stored?.checkout?.askDeliveryInStore ?? true,
      minShippingOrderEnabled:
        stored?.checkout?.minShippingOrderEnabled ??
        Boolean(settings.minOrder?.delivery && settings.minOrder.delivery > 0),
      minShippingAmount:
        stored?.checkout?.minShippingAmount ??
        (settings.minOrder?.delivery != null ? Number(settings.minOrder.delivery) : null),
      additionalFields: Array.isArray(stored?.checkout?.additionalFields)
        ? stored!.checkout.additionalFields
        : cloneDefaultAdditionalCheckoutFields(),
    },
    display: {
      productSort: stored?.display?.productSort || 'relevancia',
      categorySort: stored?.display?.categorySort || 'mas_productos',
      categoryDisplay: stored?.display?.categoryDisplay || 'sellos',
      photoRatio: stored?.display?.photoRatio || 'estandar',
      titleCase: stored?.display?.titleCase || 'normales',
      cardSize:
        stored?.display?.cardSize || (resolvedBlock === 'vertical' ? 'grande' : 'estandar'),
      groupBySubcategory:
        stored?.display?.groupBySubcategory ?? resolvedGrouping === 'colapsada',
      groupingMode: resolvedGrouping,
      layoutBlock: resolvedBlock,
    },
    blocks: storedBlocks,
    storefrontFields: {
      ...DEFAULT_STOREFRONT_FIELDS,
      ...(stored?.storefrontFields || {}),
      desktopColumns:
        stored?.storefrontFields?.desktopColumns ||
        (resolvedBlock === 'vertical' ? 4 : 2),
    },
    marketplaceEnabled: stored?.marketplaceEnabled ?? false,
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
  if (JSON.stringify(draft.sections.announcement) !== JSON.stringify(published.sections.announcement)) diffs++;
  if (JSON.stringify(draft.sections.catalog) !== JSON.stringify(published.sections.catalog)) diffs++;
  if (JSON.stringify(draft.design) !== JSON.stringify(published.design)) diffs++;
  if (JSON.stringify(draft.channels) !== JSON.stringify(published.channels)) diffs++;
  if (JSON.stringify(draft.checkout) !== JSON.stringify(published.checkout)) diffs++;
  if (JSON.stringify(draft.display) !== JSON.stringify(published.display)) diffs++;
  if (JSON.stringify(draft.blocks || []) !== JSON.stringify(published.blocks || [])) diffs++;
  if (JSON.stringify(draft.storefrontFields || {}) !== JSON.stringify(published.storefrontFields || {})) diffs++;
  if (draft.marketplaceEnabled !== published.marketplaceEnabled) diffs++;
  if (draftExtra && publishedExtra) {
    if (draftExtra.username !== publishedExtra.username) diffs++;
    if (draftExtra.businessName !== publishedExtra.businessName) diffs++;
    if (draftExtra.whatsappNumber !== publishedExtra.whatsappNumber) diffs++;
  }
  return diffs;
}
