import {
  GroupingMode,
  LayoutBlock,
  MiWebBlock,
  MiWebBlockType,
  MiWebBorderStyle,
  MiWebConfig,
  MiWebFontPreset,
  MiWebLiveDbContext,
  MiWebPromiseItem,
  MiWebSectionKey,
  MiWebStorefrontFields,
  MiWebTemplate,
  Product,
  StoreSettings,
} from '../../types';
import { colorPalette } from '../../mockData';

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

export const MI_WEB_BRAND_COLORS: string[] = colorPalette.map((c) => c.hex);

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
      id: 'blk-promises',
      type: 'promises_grid',
      label: 'Promesas y beneficios',
      enabled: false,
      dbBinding: {
        source: 'custom',
        autoHideIfEmpty: false,
        condition: 'always',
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
  {
    type: 'promises_grid',
    label: 'Beneficios y confianza',
    description: 'Tarjetas de garantía, envíos y atención al cliente.',
    defaultBinding: { source: 'custom', autoHideIfEmpty: false, condition: 'always' },
  },
];

export const BUILT_IN_TEMPLATES: MiWebTemplate[] = [
  {
    id: 'tpl-lidini-clasico',
    name: 'Lidini Clásico (Horizontal)',
    description: 'Portada limpia, barra bienvenida, carrusel Destacado y tarjetas horizontales de 2 columnas.',
    isBuiltIn: true,
    configSnapshot: {
      display: {
        groupingMode: 'fluida',
        groupBySubcategory: false,
        layoutBlock: 'horizontal',
        cardSize: 'estandar',
        photoRatio: 'estandar',
        categoryDisplay: 'sellos',
      },
      design: { borders: 'suave' },
      storefrontFields: { ...DEFAULT_STOREFRONT_FIELDS, desktopColumns: 2 },
      blocks: [
        {
          id: 'blk-header',
          type: 'store_header',
          label: 'Cabecera y portada de tienda',
          enabled: true,
          dbBinding: { source: 'schedules', autoHideIfEmpty: false, condition: 'always' },
          props: { showStatusBadge: true, showDescription: true, showLocation: true, showWhatsappButton: true, showDarkModeToggle: true },
        },
        {
          id: 'blk-announcement',
          type: 'announcement_bar',
          label: 'Barra de bienvenida / aviso',
          enabled: true,
          dbBinding: { source: 'store', autoHideIfEmpty: false, condition: 'always' },
        },
        {
          id: 'blk-featured',
          type: 'featured_carousel',
          label: 'Carrusel Destacado (BD)',
          enabled: true,
          dbBinding: { source: 'featured_products', autoHideIfEmpty: true, condition: 'if_featured_products', maxItems: 10 },
          props: { title: 'Destacado' },
        },
        {
          id: 'blk-catalog',
          type: 'catalog_grid',
          label: 'Catálogo de productos y categorías',
          enabled: true,
          dbBinding: { source: 'products', autoHideIfEmpty: false, condition: 'always' },
          props: { columnsDesktop: 2, showSearchBar: true, showCategoryFilter: true, showBadges: true, showPreviousPrice: true, showStockWarning: true, showCategoryHeaderImage: true },
        },
        {
          id: 'blk-social',
          type: 'social_channels',
          label: 'Canales de atención',
          enabled: true,
          dbBinding: { source: 'store', autoHideIfEmpty: false, condition: 'always' },
        },
      ],
    },
  },
  {
    id: 'tpl-boutique-vertical',
    name: 'Boutique Visual (4 Columnas)',
    description: 'Tarjetas verticales grandes en 4 columnas con badges superpuestos, destacados en marco dorado y promos BD.',
    isBuiltIn: true,
    configSnapshot: {
      display: {
        groupingMode: 'fluida',
        groupBySubcategory: false,
        layoutBlock: 'vertical',
        cardSize: 'grande',
        photoRatio: 'vertical',
        categoryDisplay: 'sellos',
      },
      design: { borders: 'suave' },
      storefrontFields: { ...DEFAULT_STOREFRONT_FIELDS, desktopColumns: 4 },
      blocks: [
        {
          id: 'blk-header',
          type: 'store_header',
          label: 'Cabecera y portada de tienda',
          enabled: true,
          dbBinding: { source: 'schedules', autoHideIfEmpty: false, condition: 'always' },
          props: { showStatusBadge: true, showDescription: true, showLocation: true, showWhatsappButton: true, showDarkModeToggle: true },
        },
        {
          id: 'blk-promos',
          type: 'promo_banner',
          label: 'Promociones y cupones (BD)',
          enabled: true,
          dbBinding: { source: 'promotions', autoHideIfEmpty: true, condition: 'if_promotions_active' },
          props: { title: 'Promociones vigentes', allowCouponsInCart: true },
        },
        {
          id: 'blk-featured',
          type: 'featured_carousel',
          label: 'Carrusel Destacado (BD)',
          enabled: true,
          dbBinding: { source: 'featured_products', autoHideIfEmpty: true, condition: 'if_featured_products', maxItems: 12 },
          props: { title: 'Destacado' },
        },
        {
          id: 'blk-catalog',
          type: 'catalog_grid',
          label: 'Catálogo de productos y categorías',
          enabled: true,
          dbBinding: { source: 'products', autoHideIfEmpty: false, condition: 'always' },
          props: { columnsDesktop: 4, showSearchBar: true, showCategoryFilter: true, showBadges: true, showPreviousPrice: true, showStockWarning: true, showCategoryHeaderImage: true },
        },
        {
          id: 'blk-social',
          type: 'social_channels',
          label: 'Canales de atención',
          enabled: true,
          dbBinding: { source: 'store', autoHideIfEmpty: false, condition: 'always' },
        },
      ],
    },
  },
  {
    id: 'tpl-rapido-colapsado',
    name: 'Catálogo Rápido (+50 productos)',
    description: 'Categorías colapsadas por defecto, buscador inmediato e información de envíos y pagos.',
    isBuiltIn: true,
    configSnapshot: {
      display: {
        groupingMode: 'colapsada',
        groupBySubcategory: true,
        layoutBlock: 'horizontal',
        cardSize: 'estandar',
        photoRatio: 'estandar',
        categoryDisplay: 'sellos',
      },
      design: { borders: 'suave' },
      storefrontFields: { ...DEFAULT_STOREFRONT_FIELDS, desktopColumns: 2 },
      blocks: [
        {
          id: 'blk-header',
          type: 'store_header',
          label: 'Cabecera y portada de tienda',
          enabled: true,
          dbBinding: { source: 'schedules', autoHideIfEmpty: false, condition: 'always' },
          props: { showStatusBadge: true, showDescription: true, showLocation: true, showWhatsappButton: true, showDarkModeToggle: true },
        },
        {
          id: 'blk-catalog',
          type: 'catalog_grid',
          label: 'Catálogo de productos y categorías',
          enabled: true,
          dbBinding: { source: 'products', autoHideIfEmpty: false, condition: 'always' },
          props: { columnsDesktop: 2, showSearchBar: true, showCategoryFilter: true, showBadges: true, showPreviousPrice: true, showStockWarning: true, showCategoryHeaderImage: true },
        },
        {
          id: 'blk-shipping-payments',
          type: 'shipping_payments_info',
          label: 'Zonas de envío y métodos de pago (BD)',
          enabled: true,
          dbBinding: { source: 'shipping_zones', autoHideIfEmpty: true, condition: 'if_shipping_active' },
          props: { title: 'Envíos y medios de pago' },
        },
        {
          id: 'blk-social',
          type: 'social_channels',
          label: 'Canales de atención',
          enabled: true,
          dbBinding: { source: 'store', autoHideIfEmpty: false, condition: 'always' },
        },
      ],
    },
  },
  {
    id: 'tpl-campana-promo',
    name: 'Campaña y Ofertas Activas',
    description: 'Hero promocional arriba, banda reactiva de promociones BD, productos con descuento y beneficios.',
    isBuiltIn: true,
    configSnapshot: {
      display: {
        groupingMode: 'fluida',
        groupBySubcategory: false,
        layoutBlock: 'vertical',
        cardSize: 'grande',
        photoRatio: 'estandar',
        categoryDisplay: 'circulos',
      },
      design: { borders: 'redondo' },
      storefrontFields: { ...DEFAULT_STOREFRONT_FIELDS, desktopColumns: 4 },
      blocks: [
        {
          id: 'blk-header',
          type: 'store_header',
          label: 'Cabecera y portada de tienda',
          enabled: true,
          dbBinding: { source: 'schedules', autoHideIfEmpty: false, condition: 'always' },
          props: { showStatusBadge: true, showDescription: true, showLocation: true, showWhatsappButton: true, showDarkModeToggle: true },
        },
        {
          id: 'blk-hero-cta',
          type: 'custom_hero',
          label: 'Hero Campaña Especial',
          enabled: true,
          dbBinding: { source: 'custom', autoHideIfEmpty: false, condition: 'always' },
          props: {
            badge: 'CAMPAÑA',
            title: 'Descuentos por tiempo limitado',
            subtitle: 'Aprovecha precios especiales y coordina tu entrega directo por WhatsApp.',
            ctaText: 'Ver ofertas',
          },
        },
        {
          id: 'blk-promos',
          type: 'promo_banner',
          label: 'Promociones y cupones (BD)',
          enabled: true,
          dbBinding: { source: 'promotions', autoHideIfEmpty: true, condition: 'if_promotions_active' },
          props: { title: 'Promos y cupones activos', allowCouponsInCart: true },
        },
        {
          id: 'blk-featured',
          type: 'featured_carousel',
          label: 'Carrusel Destacado (BD)',
          enabled: true,
          dbBinding: { source: 'featured_products', autoHideIfEmpty: true, condition: 'if_featured_products', maxItems: 10 },
          props: { title: 'Destacado' },
        },
        {
          id: 'blk-catalog',
          type: 'catalog_grid',
          label: 'Catálogo de productos y categorías',
          enabled: true,
          dbBinding: { source: 'products', autoHideIfEmpty: false, condition: 'always' },
          props: { columnsDesktop: 4, showSearchBar: true, showCategoryFilter: true, showBadges: true, showPreviousPrice: true, showStockWarning: true, showCategoryHeaderImage: true },
        },
        {
          id: 'blk-promises',
          type: 'promises_grid',
          label: 'Promesas y beneficios',
          enabled: true,
          dbBinding: { source: 'custom', autoHideIfEmpty: false, condition: 'always' },
        },
      ],
    },
  },
];

export interface BlockDbEvaluation {
  visible: boolean;
  reason: string;
  count?: number;
  tone: 'emerald' | 'amber' | 'slate';
}

export function evaluateBlockDbStatus(
  block: MiWebBlock,
  dbContext: MiWebLiveDbContext | null,
  settings: StoreSettings,
  products: Product[]
): BlockDbEvaluation {
  if (!block.enabled) {
    return { visible: false, reason: 'Desactivado manualmente', tone: 'slate' };
  }

  const binding = block.dbBinding || { source: 'custom', autoHideIfEmpty: false, condition: 'always' };
  const visibleProds = products.filter((p) => !p.isArchived && p.productType !== 'Oculto:');
  const featuredCount = dbContext?.products.featured ?? visibleProds.filter((p) => p.isFeatured).length;
  const discountedCount =
    dbContext?.products.discounted ??
    visibleProds.filter((p) => p.previousPrice && p.previousPrice > p.price).length;
  const promoCount =
    (dbContext?.promotions.activeCount ?? (settings.promotions || []).filter((p) => p.isActive).length) +
    (dbContext?.coupons.activeCount ?? (settings.coupons || []).filter((c) => c.isActive).length);
  const shippingCount =
    dbContext?.shipping.zonesCount ?? (settings.shippingZones || []).filter((z) => z.isActive).length;
  const paymentCount =
    dbContext?.payments.activeMethodsCount ??
    ((settings.paymentConfig?.manualMethods || []).filter((m) => m.isActive).length +
      (settings.paymentConfig?.mercadoPagoConnected ? 1 : 0));

  if (binding.condition === 'if_promotions_active' || block.type === 'promo_banner') {
    if (binding.autoHideIfEmpty && promoCount === 0) {
      return {
        visible: false,
        reason: 'Auto-oculto: 0 promos o cupones activos en BD',
        count: 0,
        tone: 'amber',
      };
    }
    return {
      visible: true,
      reason: `BD: ${promoCount} promo${promoCount === 1 ? '' : 's'}/cupón activo${promoCount === 1 ? '' : 's'}`,
      count: promoCount,
      tone: 'emerald',
    };
  }

  if (binding.condition === 'if_featured_products' || block.type === 'featured_carousel') {
    if (binding.autoHideIfEmpty && featuredCount === 0) {
      return {
        visible: false,
        reason: 'Auto-oculto: 0 productos destacados en BD',
        count: 0,
        tone: 'amber',
      };
    }
    return {
      visible: true,
      reason: `BD: ${featuredCount} destacado${featuredCount === 1 ? '' : 's'}`,
      count: featuredCount,
      tone: 'emerald',
    };
  }

  if (binding.condition === 'if_shipping_active' || block.type === 'shipping_payments_info') {
    const totalCfg = shippingCount + paymentCount;
    if (binding.autoHideIfEmpty && totalCfg === 0) {
      return {
        visible: false,
        reason: 'Auto-oculto: sin zonas de envío ni pagos activos',
        count: 0,
        tone: 'amber',
      };
    }
    return {
      visible: true,
      reason: `BD: ${shippingCount} envío${shippingCount === 1 ? '' : 's'} · ${paymentCount} pago${paymentCount === 1 ? '' : 's'}`,
      count: totalCfg,
      tone: 'emerald',
    };
  }

  if (binding.condition === 'if_store_open') {
    const open = dbContext?.schedules.isOpenNow ?? true;
    if (!open) {
      return {
        visible: false,
        reason: 'Auto-oculto: tienda cerrada según horario BD',
        tone: 'amber',
      };
    }
    return { visible: true, reason: 'BD: tienda abierta ahora', tone: 'emerald' };
  }

  if (block.type === 'catalog_grid') {
    let scoped = visibleProds;
    if (binding.filterCategory) {
      scoped = scoped.filter(
        (p) => (p.category || '').trim().toLowerCase() === binding.filterCategory!.trim().toLowerCase()
      );
    }
    if (binding.onlyDiscounted) {
      scoped = scoped.filter((p) => p.previousPrice && p.previousPrice > p.price);
    }
    if (binding.autoHideIfEmpty && scoped.length === 0) {
      return {
        visible: false,
        reason: binding.onlyDiscounted
          ? 'Auto-oculto: 0 productos con descuento en BD'
          : 'Auto-oculto: 0 productos en filtro BD',
        count: 0,
        tone: 'amber',
      };
    }
    return {
      visible: true,
      reason: `BD: ${scoped.length} producto${scoped.length === 1 ? '' : 's'} visible${scoped.length === 1 ? '' : 's'}`,
      count: scoped.length,
      tone: 'emerald',
    };
  }

  if (binding.onlyDiscounted && discountedCount === 0 && binding.autoHideIfEmpty) {
    return { visible: false, reason: 'Auto-oculto: 0 ofertas activas en BD', count: 0, tone: 'amber' };
  }

  if (block.type === 'store_header') {
    return {
      visible: true,
      reason: `BD: ${dbContext?.schedules.statusLabel || 'Conectado a Tienda y Horarios'}`,
      tone: 'emerald',
    };
  }

  return { visible: true, reason: 'Activo y conectado', tone: 'emerald' };
}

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
      ? stored!.blocks
      : createDefaultBlocks(settings);

  return {
    sectionOrder: normalizedOrder,
    sections: {
      announcement: {
        visible: stored?.sections?.announcement?.visible ?? Boolean(settings.highlightMessage),
        text:
          stored?.sections?.announcement?.text ??
          (settings.highlightMessage || '¡Bienvenido a nuestra tienda online!'),
        badge: stored?.sections?.announcement?.badge ?? '',
      },
      cover: {
        visible: stored?.sections?.cover?.visible ?? hasCoverBanner,
        title:
          stored?.sections?.cover?.title ??
          (settings.businessName || 'Tu tienda online'),
        subtitle:
          stored?.sections?.cover?.subtitle ??
          (settings.description || 'Explora nuestro catálogo y haz pedidos por WhatsApp.'),
        ctaText: stored?.sections?.cover?.ctaText ?? 'Ver catálogo',
        desktopBannerUrl: stored?.sections?.cover?.desktopBannerUrl ?? (settings.bannerUrl || ''),
        mobileBannerUrl: stored?.sections?.cover?.mobileBannerUrl ?? (settings.mobileBannerUrl || ''),
      },
      catalog: {
        title: stored?.sections?.catalog?.title ?? 'Nuestros productos',
        searchPlaceholder: stored?.sections?.catalog?.searchPlaceholder ?? 'Buscar...',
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
      logoPosition: stored?.design?.logoPosition === 'center' ? 'center' : 'left',
      primaryColor: resolvedPrimaryColor,
      titleFont: stored?.design?.titleFont || 'Directa',
      bodyFont: stored?.design?.bodyFont || 'Moderna',
      borders: stored?.design?.borders || 'suave',
      colorMode: stored?.design?.colorMode || (settings.isDarkMode ? 'oscuro' : 'automatico'),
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
    savedTemplates: Array.isArray(stored?.savedTemplates) ? stored!.savedTemplates : [],
    activeTemplateId: stored?.activeTemplateId || 'tpl-lidini-clasico',
    storefrontFields: {
      ...DEFAULT_STOREFRONT_FIELDS,
      ...(stored?.storefrontFields || {}),
      desktopColumns:
        stored?.storefrontFields?.desktopColumns ||
        (resolvedBlock === 'vertical' ? 4 : 2),
    },
    puckData: stored?.puckData || null,
    customDomain: stored?.customDomain || '',
    marketplaceEnabled: stored?.marketplaceEnabled ?? false,
  };
}

export function applyTemplateToConfig(config: MiWebConfig, template: MiWebTemplate): MiWebConfig {
  const snap = template.configSnapshot;
  const clonedBlocks: MiWebBlock[] = JSON.parse(JSON.stringify(snap.blocks || []));
  const nextDisplay = {
    ...config.display,
    ...(snap.display || {}),
  };
  const nextFields: MiWebStorefrontFields = {
    ...(config.storefrontFields || DEFAULT_STOREFRONT_FIELDS),
    ...(snap.storefrontFields || {}),
  };

  const hasAnnBlock = clonedBlocks.some((b) => b.type === 'announcement_bar' && b.enabled);
  const hasPromisesBlock = clonedBlocks.some((b) => b.type === 'promises_grid' && b.enabled);

  return {
    ...config,
    activeTemplateId: template.id,
    blocks: clonedBlocks,
    design: {
      ...config.design,
      ...(snap.design || {}),
    },
    display: nextDisplay,
    storefrontFields: nextFields,
    sections: {
      ...config.sections,
      announcement: {
        ...config.sections.announcement,
        visible: hasAnnBlock,
      },
      promises: {
        ...config.sections.promises,
        visible: hasPromisesBlock,
      },
    },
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
  if (JSON.stringify(draft.blocks || []) !== JSON.stringify(published.blocks || [])) diffs++;
  if (JSON.stringify(draft.savedTemplates || []) !== JSON.stringify(published.savedTemplates || [])) diffs++;
  if (JSON.stringify(draft.storefrontFields || {}) !== JSON.stringify(published.storefrontFields || {})) diffs++;
  if (JSON.stringify(draft.puckData || null) !== JSON.stringify(published.puckData || null)) diffs++;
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
