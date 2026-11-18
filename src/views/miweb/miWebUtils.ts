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
  StoreCategoryItem,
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

export function formatStoreCurrency(val: number, settings: StoreSettings, hideDecimals?: boolean): string {
  const map: Record<string, string> = {
    Perú: 'S/',
    Peru: 'S/',
    México: '$',
    Mexico: '$',
    Colombia: '$',
    Chile: '$',
    Argentina: '$',
    Ecuador: '$',
    España: '€',
    Spain: '€',
    'Estados Unidos': '$',
  };
  const sym = map[settings.country || 'Perú'] || 'S/';
  const num = Number(val) || 0;
  return hideDecimals ? `${sym} ${Math.round(num)}` : `${sym} ${num.toFixed(2)}`;
}

export function buildPersonalizedThemeDeck(
  settings: StoreSettings,
  products: Product[],
  categoriesFull?: StoreCategoryItem[],
  dbContext?: MiWebLiveDbContext | null
): MiWebTemplate[] {
  const storeName = (settings.businessName || settings.username || 'Tu tienda').trim();
  const storeDesc = (settings.description || '').trim();
  const storeRubro = (settings.category || '').trim();
  const highlightMsg = (settings.highlightMessage || '').trim();
  const hideDec = Boolean(settings.hideDecimals);

  const visibleProds = products.filter((p) => !p.isArchived && p.productType !== 'Oculto:');
  const featuredProds = visibleProds.filter((p) => p.isFeatured);
  const discountedProds = visibleProds.filter(
    (p) => p.previousPrice && Number(p.previousPrice) > Number(p.price)
  );

  // Rank visible real categories by product count
  const catStatsMap = new Map<string, { name: string; count: number; thumb: string }>();
  for (const p of visibleProds) {
    const cName = (p.category || '').trim();
    if (!cName) continue;
    const prev = catStatsMap.get(cName) || { name: cName, count: 0, thumb: '' };
    const img = p.imageUrl || (p.images && p.images[0]) || '';
    catStatsMap.set(cName, {
      name: cName,
      count: prev.count + 1,
      thumb: prev.thumb || img,
    });
  }
  if (categoriesFull && categoriesFull.length > 0) {
    for (const c of categoriesFull) {
      if (c.isVisible === false) {
        catStatsMap.delete(c.name);
        continue;
      }
      const existing = catStatsMap.get(c.name);
      if (existing && c.imageUrl) {
        existing.thumb = c.imageUrl;
      }
    }
  }
  const topCategories = Array.from(catStatsMap.values()).sort((a, b) => b.count - a.count);
  const topCat1 = topCategories[0];
  const topCat2 = topCategories[1];

  const spotlightProd = featuredProds[0] || discountedProds[0] || visibleProds[0] || null;
  const secondaryProd = featuredProds[1] || visibleProds[1] || null;
  const heroPhoto =
    settings.bannerUrl ||
    settings.mobileBannerUrl ||
    spotlightProd?.imageUrl ||
    spotlightProd?.images?.[0] ||
    '';

  const activePromos =
    dbContext?.promotions.items ||
    (settings.promotions || [])
      .filter((p) => p.isActive)
      .map((p) => ({ id: p.id, name: p.name }));
  const activeCoupons =
    dbContext?.coupons.codes ||
    (settings.coupons || []).filter((c) => c.isActive).map((c) => c.code);
  const activeZones = (settings.shippingZones || []).filter((z) => z.isActive);
  const manualMethods = (settings.paymentConfig?.manualMethods || []).filter((m) => m.isActive);
  const paymentLabels = [
    ...(settings.paymentConfig?.mercadoPagoConnected ? ['Mercado Pago'] : []),
    ...manualMethods.map((m) => m.name),
  ];

  const zonesLine = activeZones.map((z) => z.name).slice(0, 3).join(' · ');
  const paymentsLine = paymentLabels.slice(0, 3).join(' · ');
  const scheduleLabel =
    dbContext?.schedules.statusLabel ||
    (settings.hasBusinessHours ? 'Horario comercial activo' : 'Catálogo abierto 24h');

  // Trust items derived strictly from configured store capabilities
  const realTrustItems: Array<{
    icon: 'shipping' | 'whatsapp' | 'shield' | 'sparkles';
    title: string;
    description: string;
  }> = [];
  if (activeZones.length > 0) {
    realTrustItems.push({
      icon: 'shipping',
      title: `Cobertura: ${activeZones.map((z) => z.name).slice(0, 2).join(', ')}`,
      description: `${activeZones.reduce((acc, z) => acc + z.deliveryTypes.length, 0) || activeZones.length} modalidad(es) de entrega configuradas.`,
    });
  }
  if (settings.whatsappNumber) {
    realTrustItems.push({
      icon: 'whatsapp',
      title: 'Pedidos por WhatsApp',
      description: `Atención directa al ${settings.whatsappNumber}.`,
    });
  }
  if (paymentLabels.length > 0) {
    realTrustItems.push({
      icon: 'shield',
      title: 'Medios de pago activos',
      description: paymentLabels.join(', '),
    });
  }
  if (realTrustItems.length === 0) {
    realTrustItems.push({
      icon: 'sparkles',
      title: storeName,
      description: storeDesc || `${visibleProds.length} productos en línea.`,
    });
  }

  return [
    // 1. Clásico Directo
    {
      id: 'tpl-lidini-clasico',
      name: 'Clásico Directo',
      category: 'Clásico',
      tagline: `${visibleProds.length} productos en lectura horizontal rápida`,
      description:
        highlightMsg
          ? `Portada de ${storeName} con tu aviso "${highlightMsg}" y catálogo horizontal de 2 columnas.`
          : `Portada de ${storeName}, carrusel destacado y tarjetas horizontales de 2 columnas.`,
      accentColor: settings.primaryColor || '#164e43',
      surfaceTone: 'light',
      structureSummary: ['Cabecera', highlightMsg ? 'Tu aviso' : 'Bienvenida', 'Destacados', 'Catálogo 2 cols', 'Canales'],
      isBuiltIn: true,
      configSnapshot: {
        design: {
          primaryColor: settings.primaryColor || '#164e43',
          colorMode: 'automatico',
          titleFont: 'Directa',
          bodyFont: 'Moderna',
          borders: 'suave',
          logoPosition: 'left',
        },
        display: {
          groupingMode: 'fluida',
          groupBySubcategory: false,
          layoutBlock: 'horizontal',
          cardSize: 'estandar',
          photoRatio: 'estandar',
          categoryDisplay: 'sellos',
        },
        storefrontFields: { ...DEFAULT_STOREFRONT_FIELDS, desktopColumns: 2 },
        blocks: [
          {
            id: 'blk-header',
            type: 'store_header',
            label: 'Cabecera y portada de tienda',
            enabled: true,
            dbBinding: { source: 'schedules', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-announcement',
            type: 'announcement_bar',
            label: 'Barra de aviso',
            enabled: true,
            dbBinding: { source: 'store', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-featured',
            type: 'featured_carousel',
            label: 'Carrusel Destacado (BD)',
            enabled: true,
            dbBinding: { source: 'featured_products', autoHideIfEmpty: true, condition: 'if_featured_products', maxItems: 10 },
          },
          {
            id: 'blk-catalog',
            type: 'catalog_grid',
            label: 'Catálogo de productos',
            enabled: true,
            dbBinding: { source: 'products', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-social',
            type: 'social_channels',
            label: 'Canales de atención',
            enabled: true,
            dbBinding: { source: 'store', autoHideIfEmpty: false, condition: 'always' },
          },
        ],
        puckData: {
          root: { props: { title: storeName } },
          content: [
            {
              type: 'StoreHeader',
              props: {
                id: 'cls-header',
                showBanner: true,
                titleOverride: '',
                subtitleOverride: '',
                showStatusBadge: true,
                showDescription: true,
                showLocation: true,
                showWhatsappButton: true,
                showDarkModeToggle: true,
              },
            },
            {
              type: 'AnnouncementBar',
              props: {
                id: 'cls-ann',
                badge: storeRubro ? storeRubro.toUpperCase().slice(0, 14) : '',
                text:
                  highlightMsg ||
                  storeDesc ||
                  `${storeName} · ${visibleProds.length} productos disponibles`,
                align: 'center',
              },
            },
            {
              type: 'FeaturedCarousel',
              props: {
                id: 'cls-feat',
                title: 'Destacados',
                maxItems: 10,
                showBadges: true,
                autoHideIfEmpty: true,
              },
            },
            {
              type: 'CatalogGrid',
              props: {
                id: 'cls-cat',
                title: 'Catálogo',
                columnsDesktop: 2,
                filterCategory: '',
                onlyDiscounted: false,
                showSearchBar: true,
                showCategoryFilter: true,
                showBadges: true,
                showPreviousPrice: true,
                showStockWarning: true,
                showShortDescription: true,
                showCategoryHeaderImage: true,
              },
            },
            {
              type: 'SocialChannels',
              props: {
                id: 'cls-footer',
                showChannelPills: true,
                customFooterNote: '',
              },
            },
          ],
          zones: {},
        },
      },
    },

    // 2. Vitrina por Colecciones Reales (usa ColumnsLayout + tus categorías reales)
    {
      id: 'tpl-colecciones-reales',
      name: topCat1 ? `Colecciones: ${topCat1.name}` : 'Vitrina por Colecciones',
      category: 'Multi-sección',
      tagline:
        topCat1 && topCat2
          ? `Columnas dobles con ${topCat1.name} y ${topCat2.name} + grilla 3 cols`
          : 'Columnas dobles en Puck combinando tu catálogo y envíos reales',
      description:
        topCat1 && topCat2
          ? `Estructura de 2 columnas enfocada en tus categorías reales (${topCat1.name} y ${topCat2.name}) más el catálogo completo.`
          : `Usa columnas dobles para presentar lo mejor de ${storeName} junto a tus medios de entrega y catálogo.`,
      accentColor: '#0f766e',
      surfaceTone: 'warm',
      structureSummary: [
        'Portada centrada',
        topCat1 && topCat2 ? `Columnas: ${topCat1.name} | ${topCat2.name}` : 'Columnas dobles',
        topCat1 ? `Vitrina ${topCat1.name}` : 'Destacados',
        'Catálogo 3 cols',
      ],
      isBuiltIn: true,
      configSnapshot: {
        design: {
          primaryColor: '#0f766e',
          colorMode: 'automatico',
          titleFont: 'Directa',
          bodyFont: 'Limpia',
          borders: 'suave',
          logoPosition: 'center',
        },
        display: {
          groupingMode: 'fluida',
          groupBySubcategory: false,
          layoutBlock: 'vertical',
          cardSize: 'grande',
          photoRatio: 'estandar',
          categoryDisplay: 'tarjetas',
        },
        storefrontFields: { ...DEFAULT_STOREFRONT_FIELDS, desktopColumns: 3 },
        blocks: [
          {
            id: 'blk-header',
            type: 'store_header',
            label: 'Cabecera y portada de tienda',
            enabled: true,
            dbBinding: { source: 'schedules', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-catalog',
            type: 'catalog_grid',
            label: 'Catálogo de productos',
            enabled: true,
            dbBinding: { source: 'products', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-social',
            type: 'social_channels',
            label: 'Canales de atención',
            enabled: true,
            dbBinding: { source: 'store', autoHideIfEmpty: false, condition: 'always' },
          },
        ],
        puckData: {
          root: { props: { title: storeName } },
          content: [
            {
              type: 'StoreHeader',
              props: {
                id: 'col-header',
                showBanner: true,
                titleOverride: '',
                subtitleOverride: '',
                showStatusBadge: true,
                showDescription: true,
                showLocation: true,
                showWhatsappButton: true,
                showDarkModeToggle: true,
              },
            },
            {
              type: 'ColumnsLayout',
              props: {
                id: 'col-split',
                columns: 2,
                gap: 'md',
                colA: [
                  {
                    type: 'RichBanner',
                    props: {
                      id: 'col-card-a',
                      eyebrow: topCat1 ? `${topCat1.count} productos` : storeRubro || storeName,
                      heading: topCat1 ? topCat1.name : spotlightProd?.name || storeName,
                      body: topCat1
                        ? `Explora la categoría ${topCat1.name} de ${storeName}.`
                        : storeDesc || scheduleLabel,
                      imageUrl: topCat1?.thumb || spotlightProd?.imageUrl || '',
                      imagePosition: 'left',
                      buttonText: topCat1 ? `Ver ${topCat1.name}` : 'Ver catálogo',
                    },
                  },
                ],
                colB: [
                  topCat2
                    ? {
                        type: 'RichBanner',
                        props: {
                          id: 'col-card-b',
                          eyebrow: `${topCat2.count} productos`,
                          heading: topCat2.name,
                          body: `Descubre lo disponible en ${topCat2.name}.`,
                          imageUrl: topCat2.thumb || '',
                          imagePosition: 'left',
                          buttonText: `Ver ${topCat2.name}`,
                        },
                      }
                    : {
                        type: 'ShippingPaymentsInfo',
                        props: {
                          id: 'col-ship-b',
                          title: 'Entregas y medios de pago',
                          autoHideIfEmpty: false,
                        },
                      },
                ],
                colC: [],
              },
            },
            ...(topCat1
              ? [
                  {
                    type: 'CatalogGrid',
                    props: {
                      id: 'col-cat-focus',
                      title: topCat1.name,
                      columnsDesktop: 3,
                      filterCategory: topCat1.name,
                      onlyDiscounted: false,
                      showSearchBar: false,
                      showCategoryFilter: false,
                      showBadges: true,
                      showPreviousPrice: true,
                      showStockWarning: true,
                      showShortDescription: false,
                      showCategoryHeaderImage: false,
                    },
                  },
                ]
              : []),
            {
              type: 'CatalogGrid',
              props: {
                id: 'col-cat-all',
                title: `Catálogo completo (${visibleProds.length})`,
                columnsDesktop: 3,
                filterCategory: '',
                onlyDiscounted: false,
                showSearchBar: true,
                showCategoryFilter: true,
                showBadges: true,
                showPreviousPrice: true,
                showStockWarning: true,
                showShortDescription: true,
                showCategoryHeaderImage: true,
              },
            },
            {
              type: 'SocialChannels',
              props: {
                id: 'col-footer',
                showChannelPills: true,
                customFooterNote: '',
              },
            },
          ],
          zones: {},
        },
      },
    },

    // 3. Producto Estrella + Ficha Comercial
    {
      id: 'tpl-producto-estrella',
      name: spotlightProd ? `Enfoque: ${spotlightProd.name.slice(0, 22)}` : 'Producto Estrella',
      category: 'Visual y Galería',
      tagline: spotlightProd
        ? `Destaca "${spotlightProd.name}" (${formatStoreCurrency(spotlightProd.price, settings, hideDec)}) arriba`
        : 'Vitrina editorial con ficha principal de producto y envíos',
      description: spotlightProd
        ? `Abre tu tienda destacando "${spotlightProd.name}" con su foto real y precio, seguido de entregas y catálogo en 3 columnas.`
        : `Portada con bloque editorial real de ${storeName}, envíos configurados y catálogo 3 columnas.`,
      accentColor: '#1e293b',
      surfaceTone: 'light',
      structureSummary: [
        'Cabecera',
        spotlightProd ? `Estrella: ${spotlightProd.name.slice(0, 18)}` : 'Ficha destacada',
        'Envíos y pagos',
        'Catálogo 3 cols',
      ],
      isBuiltIn: true,
      configSnapshot: {
        design: {
          primaryColor: '#1e293b',
          colorMode: 'automatico',
          titleFont: 'Elegante',
          bodyFont: 'Limpia',
          borders: 'suave',
          logoPosition: 'left',
        },
        display: {
          groupingMode: 'fluida',
          groupBySubcategory: false,
          layoutBlock: 'vertical',
          cardSize: 'grande',
          photoRatio: 'vertical',
          categoryDisplay: 'tarjetas',
        },
        storefrontFields: { ...DEFAULT_STOREFRONT_FIELDS, desktopColumns: 3 },
        blocks: [
          {
            id: 'blk-header',
            type: 'store_header',
            label: 'Cabecera y portada de tienda',
            enabled: true,
            dbBinding: { source: 'schedules', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-shipping-payments',
            type: 'shipping_payments_info',
            label: 'Zonas de envío y pagos (BD)',
            enabled: true,
            dbBinding: { source: 'shipping_zones', autoHideIfEmpty: true, condition: 'if_shipping_active' },
          },
          {
            id: 'blk-catalog',
            type: 'catalog_grid',
            label: 'Catálogo de productos',
            enabled: true,
            dbBinding: { source: 'products', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-social',
            type: 'social_channels',
            label: 'Canales de atención',
            enabled: true,
            dbBinding: { source: 'store', autoHideIfEmpty: false, condition: 'always' },
          },
        ],
        puckData: {
          root: { props: { title: storeName } },
          content: [
            {
              type: 'StoreHeader',
              props: {
                id: 'star-header',
                showBanner: true,
                titleOverride: '',
                subtitleOverride: '',
                showStatusBadge: true,
                showDescription: true,
                showLocation: true,
                showWhatsappButton: true,
                showDarkModeToggle: true,
              },
            },
            {
              type: 'RichBanner',
              props: {
                id: 'star-hero',
                eyebrow: spotlightProd
                  ? `${spotlightProd.category || storeRubro || 'Producto'} · ${formatStoreCurrency(spotlightProd.price, settings, hideDec)}`
                  : storeRubro || storeName,
                heading: spotlightProd ? spotlightProd.name : storeName,
                body:
                  spotlightProd?.description?.trim() ||
                  storeDesc ||
                  `${visibleProds.length} productos disponibles en ${storeName}.`,
                imageUrl:
                  spotlightProd?.imageUrl ||
                  spotlightProd?.images?.[0] ||
                  secondaryProd?.imageUrl ||
                  settings.bannerUrl ||
                  '',
                imagePosition: 'right',
                buttonText: 'Ver en el catálogo',
              },
            },
            {
              type: 'ShippingPaymentsInfo',
              props: {
                id: 'star-ship',
                title: 'Cobertura y medios de pago',
                autoHideIfEmpty: true,
              },
            },
            {
              type: 'CatalogGrid',
              props: {
                id: 'star-cat',
                title: 'Todos los productos',
                columnsDesktop: 3,
                filterCategory: '',
                onlyDiscounted: false,
                showSearchBar: true,
                showCategoryFilter: true,
                showBadges: true,
                showPreviousPrice: true,
                showStockWarning: true,
                showShortDescription: true,
                showCategoryHeaderImage: true,
              },
            },
            {
              type: 'SocialChannels',
              props: {
                id: 'star-footer',
                showChannelPills: true,
                customFooterNote: '',
              },
            },
          ],
          zones: {},
        },
      },
    },

    // 4. Lookbook Galería 4 Columnas
    {
      id: 'tpl-boutique-vertical',
      name: 'Galería Visual 4 Cols',
      category: 'Visual y Galería',
      tagline: 'Logo centrado, fotos 3:4 y 4 columnas sin distracciones',
      description:
        'Maximiza el tamaño de tus fotografías reales en formato 3:4 con portada centrada y grilla de 4 columnas.',
      accentColor: '#7c2d12',
      surfaceTone: 'warm',
      structureSummary: ['Portada centrada', 'Promociones BD', 'Destacados', 'Catálogo 4 cols 3:4', 'Canales'],
      isBuiltIn: true,
      configSnapshot: {
        design: {
          primaryColor: '#7c2d12',
          colorMode: 'automatico',
          titleFont: 'Elegante',
          bodyFont: 'Geométrica',
          borders: 'recto',
          logoPosition: 'center',
        },
        display: {
          groupingMode: 'fluida',
          groupBySubcategory: false,
          layoutBlock: 'vertical',
          cardSize: 'grande',
          photoRatio: 'vertical',
          categoryDisplay: 'sellos',
        },
        storefrontFields: { ...DEFAULT_STOREFRONT_FIELDS, desktopColumns: 4 },
        blocks: [
          {
            id: 'blk-header',
            type: 'store_header',
            label: 'Cabecera y portada de tienda',
            enabled: true,
            dbBinding: { source: 'schedules', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-promos',
            type: 'promo_banner',
            label: 'Promociones y cupones (BD)',
            enabled: true,
            dbBinding: { source: 'promotions', autoHideIfEmpty: true, condition: 'if_promotions_active' },
          },
          {
            id: 'blk-featured',
            type: 'featured_carousel',
            label: 'Carrusel Destacado (BD)',
            enabled: true,
            dbBinding: { source: 'featured_products', autoHideIfEmpty: true, condition: 'if_featured_products', maxItems: 12 },
          },
          {
            id: 'blk-catalog',
            type: 'catalog_grid',
            label: 'Catálogo de productos',
            enabled: true,
            dbBinding: { source: 'products', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-social',
            type: 'social_channels',
            label: 'Canales de atención',
            enabled: true,
            dbBinding: { source: 'store', autoHideIfEmpty: false, condition: 'always' },
          },
        ],
        puckData: {
          root: { props: { title: storeName } },
          content: [
            {
              type: 'StoreHeader',
              props: {
                id: 'btq-header',
                showBanner: true,
                titleOverride: '',
                subtitleOverride: '',
                showStatusBadge: true,
                showDescription: true,
                showLocation: true,
                showWhatsappButton: true,
                showDarkModeToggle: true,
              },
            },
            {
              type: 'PromoBanner',
              props: {
                id: 'btq-promo',
                title: activePromos[0]?.name || 'Promociones vigentes',
                autoHideIfEmpty: true,
              },
            },
            {
              type: 'FeaturedCarousel',
              props: {
                id: 'btq-feat',
                title: 'Destacados',
                maxItems: 12,
                showBadges: true,
                autoHideIfEmpty: true,
              },
            },
            {
              type: 'CatalogGrid',
              props: {
                id: 'btq-cat',
                title: 'Catálogo',
                columnsDesktop: 4,
                filterCategory: '',
                onlyDiscounted: false,
                showSearchBar: true,
                showCategoryFilter: true,
                showBadges: true,
                showPreviousPrice: true,
                showStockWarning: true,
                showShortDescription: false,
                showCategoryHeaderImage: true,
              },
            },
            {
              type: 'SocialChannels',
              props: {
                id: 'btq-footer',
                showChannelPills: true,
                customFooterNote: '',
              },
            },
          ],
          zones: {},
        },
      },
    },

    // 5. Showroom Nocturno (Dark Mode)
    {
      id: 'tpl-showroom-nocturno',
      name: 'Showroom Nocturno',
      category: 'Oscuro',
      tagline: 'Fondo oscuro nativo, hero con tu foto real y tus datos verificados',
      description:
        `Superficie oscura con contraste alto para ${storeName}, mostrando tu banner/producto estrella y tus canales o entregas reales.`,
      accentColor: '#115e59',
      surfaceTone: 'dark',
      structureSummary: ['Cabecera dark', 'Hero con tus datos', 'Destacados', 'Catálogo 3 cols', 'Datos de tienda'],
      isBuiltIn: true,
      configSnapshot: {
        design: {
          primaryColor: '#115e59',
          colorMode: 'oscuro',
          titleFont: 'Geométrica',
          bodyFont: 'Limpia',
          borders: 'recto',
          logoPosition: 'left',
        },
        display: {
          groupingMode: 'fluida',
          groupBySubcategory: false,
          layoutBlock: 'vertical',
          cardSize: 'grande',
          photoRatio: 'estandar',
          categoryDisplay: 'tarjetas',
        },
        storefrontFields: { ...DEFAULT_STOREFRONT_FIELDS, desktopColumns: 3 },
        blocks: [
          {
            id: 'blk-header',
            type: 'store_header',
            label: 'Cabecera y portada de tienda',
            enabled: true,
            dbBinding: { source: 'schedules', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-hero-cta',
            type: 'custom_hero',
            label: 'Hero Showroom',
            enabled: true,
            dbBinding: { source: 'custom', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-featured',
            type: 'featured_carousel',
            label: 'Carrusel Destacado (BD)',
            enabled: true,
            dbBinding: { source: 'featured_products', autoHideIfEmpty: true, condition: 'if_featured_products', maxItems: 10 },
          },
          {
            id: 'blk-catalog',
            type: 'catalog_grid',
            label: 'Catálogo de productos',
            enabled: true,
            dbBinding: { source: 'products', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-promises',
            type: 'promises_grid',
            label: 'Datos clave de atención',
            enabled: true,
            dbBinding: { source: 'custom', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-social',
            type: 'social_channels',
            label: 'Canales de atención',
            enabled: true,
            dbBinding: { source: 'store', autoHideIfEmpty: false, condition: 'always' },
          },
        ],
        puckData: {
          root: { props: { title: storeName } },
          content: [
            {
              type: 'StoreHeader',
              props: {
                id: 'drk-header',
                showBanner: true,
                titleOverride: '',
                subtitleOverride: '',
                showStatusBadge: true,
                showDescription: true,
                showLocation: true,
                showWhatsappButton: true,
                showDarkModeToggle: true,
              },
            },
            {
              type: 'CustomHero',
              props: {
                id: 'drk-hero',
                badge: storeRubro ? storeRubro.toUpperCase() : scheduleLabel,
                title: storeName,
                subtitle:
                  storeDesc ||
                  `${visibleProds.length} productos disponibles${zonesLine ? ` · Envíos: ${zonesLine}` : ''}`,
                ctaText: 'Ver catálogo',
                ctaHref: '#storefront-catalog',
                imageUrl: heroPhoto,
                styleVariant: 'dark',
              },
            },
            {
              type: 'FeaturedCarousel',
              props: {
                id: 'drk-feat',
                title: 'Destacados',
                maxItems: 10,
                showBadges: true,
                autoHideIfEmpty: true,
              },
            },
            {
              type: 'CatalogGrid',
              props: {
                id: 'drk-cat',
                title: 'Productos',
                columnsDesktop: 3,
                filterCategory: '',
                onlyDiscounted: false,
                showSearchBar: true,
                showCategoryFilter: true,
                showBadges: true,
                showPreviousPrice: true,
                showStockWarning: true,
                showShortDescription: true,
                showCategoryHeaderImage: true,
              },
            },
            {
              type: 'PromisesGrid',
              props: {
                id: 'drk-prom',
                columns: Math.min(3, Math.max(1, realTrustItems.length)) as 1 | 2 | 3,
                items: realTrustItems,
              },
            },
            {
              type: 'SocialChannels',
              props: {
                id: 'drk-footer',
                showChannelPills: true,
                customFooterNote: '',
              },
            },
          ],
          zones: {},
        },
      },
    },

    // 6. Radar de Ofertas & Cupones (usa tus descuentos/promos/cupones reales)
    {
      id: 'tpl-campana-promo',
      name:
        activeCoupons[0]
          ? `Ofertas · Cupón ${activeCoupons[0]}`
          : discountedProds.length > 0
            ? `Ofertas (${discountedProds.length} rebajados)`
            : 'Vitrina Promocional',
      category: 'Ofertas y Promos',
      tagline:
        activePromos[0]?.name ||
        (discountedProds.length > 0
          ? `${discountedProds.length} productos con precio anterior rebajado arriba del catálogo`
          : 'Prepara promociones y cupones reactivos conectados a tu BD'),
      description:
        discountedProds.length > 0 || activePromos.length > 0 || activeCoupons.length > 0
          ? `Resalta tus promociones reales${activeCoupons[0] ? ` (cupón ${activeCoupons[0]})` : ''}${discountedProds.length > 0 ? ` y ${discountedProds.length} producto(s) con descuento` : ''}.`
          : `Estructura lista para campañas de ${storeName}: hero superior, banda de promos/cupones BD y grilla 4 columnas.`,
      accentColor: '#be123c',
      surfaceTone: 'light',
      structureSummary: [
        'Cabecera',
        activeCoupons[0] ? `Hero ${activeCoupons[0]}` : 'Hero campaña',
        'Promos BD',
        ...(discountedProds.length > 0 ? [`Solo ofertas (${discountedProds.length})`] : []),
        'Catálogo 4 cols',
      ],
      isBuiltIn: true,
      configSnapshot: {
        design: {
          primaryColor: '#be123c',
          colorMode: 'automatico',
          titleFont: 'Directa',
          bodyFont: 'Moderna',
          borders: 'redondo',
          logoPosition: 'left',
        },
        display: {
          groupingMode: 'fluida',
          groupBySubcategory: false,
          layoutBlock: 'vertical',
          cardSize: 'grande',
          photoRatio: 'estandar',
          categoryDisplay: 'circulos',
        },
        storefrontFields: { ...DEFAULT_STOREFRONT_FIELDS, desktopColumns: 4 },
        blocks: [
          {
            id: 'blk-header',
            type: 'store_header',
            label: 'Cabecera y portada de tienda',
            enabled: true,
            dbBinding: { source: 'schedules', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-hero-cta',
            type: 'custom_hero',
            label: 'Hero Promocional',
            enabled: true,
            dbBinding: { source: 'custom', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-promos',
            type: 'promo_banner',
            label: 'Promociones y cupones (BD)',
            enabled: true,
            dbBinding: { source: 'promotions', autoHideIfEmpty: true, condition: 'if_promotions_active' },
          },
          {
            id: 'blk-catalog',
            type: 'catalog_grid',
            label: 'Catálogo de productos',
            enabled: true,
            dbBinding: { source: 'products', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-social',
            type: 'social_channels',
            label: 'Canales de atención',
            enabled: true,
            dbBinding: { source: 'store', autoHideIfEmpty: false, condition: 'always' },
          },
        ],
        puckData: {
          root: { props: { title: storeName } },
          content: [
            {
              type: 'StoreHeader',
              props: {
                id: 'cmp-header',
                showBanner: true,
                titleOverride: '',
                subtitleOverride: '',
                showStatusBadge: true,
                showDescription: true,
                showLocation: true,
                showWhatsappButton: true,
                showDarkModeToggle: true,
              },
            },
            {
              type: 'CustomHero',
              props: {
                id: 'cmp-hero',
                badge: activeCoupons[0]
                  ? `CUPÓN ${activeCoupons[0]}`
                  : discountedProds.length > 0
                    ? `${discountedProds.length} EN OFERTA`
                    : storeRubro || storeName,
                title: activePromos[0]?.name || (discountedProds.length > 0 ? `Ofertas vigentes en ${storeName}` : storeName),
                subtitle:
                  activeCoupons[0]
                    ? `Aplica el código ${activeCoupons[0]} en tu carrito antes de enviar tu pedido.`
                    : storeDesc || `${visibleProds.length} productos disponibles en tienda.`,
                ctaText: 'Ver ofertas',
                ctaHref: '#storefront-catalog',
                imageUrl: discountedProds[0]?.imageUrl || heroPhoto,
                styleVariant: 'brand',
              },
            },
            {
              type: 'PromoBanner',
              props: {
                id: 'cmp-promo',
                title: activePromos[0]?.name || 'Promociones y cupones vigentes',
                autoHideIfEmpty: true,
              },
            },
            ...(discountedProds.length > 0
              ? [
                  {
                    type: 'CatalogGrid',
                    props: {
                      id: 'cmp-cat-discounted',
                      title: `Rebajados ahora (${discountedProds.length})`,
                      columnsDesktop: 4,
                      filterCategory: '',
                      onlyDiscounted: true,
                      showSearchBar: false,
                      showCategoryFilter: false,
                      showBadges: true,
                      showPreviousPrice: true,
                      showStockWarning: true,
                      showShortDescription: false,
                      showCategoryHeaderImage: false,
                    },
                  },
                ]
              : [
                  {
                    type: 'FeaturedCarousel',
                    props: {
                      id: 'cmp-feat',
                      title: 'Destacados',
                      maxItems: 10,
                      showBadges: true,
                      autoHideIfEmpty: true,
                    },
                  },
                ]),
            {
              type: 'CatalogGrid',
              props: {
                id: 'cmp-cat',
                title: 'Catálogo completo',
                columnsDesktop: 4,
                filterCategory: '',
                onlyDiscounted: false,
                showSearchBar: true,
                showCategoryFilter: true,
                showBadges: true,
                showPreviousPrice: true,
                showStockWarning: true,
                showShortDescription: false,
                showCategoryHeaderImage: true,
              },
            },
            {
              type: 'SocialChannels',
              props: {
                id: 'cmp-footer',
                showChannelPills: true,
                customFooterNote: '',
              },
            },
          ],
          zones: {},
        },
      },
    },

    // 7. Círculos & Entregas Express
    {
      id: 'tpl-menu-express',
      name: 'Círculos & Entregas',
      category: 'Clásico',
      tagline:
        zonesLine
          ? `Categorías circulares, lista horizontal y envíos (${zonesLine})`
          : 'Categorías circulares con fotos reales, vista rápida y pagos',
      description:
        `Navegación visual por círculos con las categorías de ${storeName}, tarjetas horizontales y tus datos reales de reparto y pago.`,
      accentColor: '#b45309',
      surfaceTone: 'warm',
      structureSummary: ['Portada con horario', 'Aviso horario/envío', 'Catálogo círculos horizontal', 'Envíos y pagos BD'],
      isBuiltIn: true,
      configSnapshot: {
        design: {
          primaryColor: '#b45309',
          colorMode: 'automatico',
          titleFont: 'Directa',
          bodyFont: 'Limpia',
          borders: 'redondo',
          logoPosition: 'left',
        },
        display: {
          groupingMode: 'fluida',
          groupBySubcategory: false,
          layoutBlock: 'horizontal',
          cardSize: 'estandar',
          photoRatio: 'estandar',
          categoryDisplay: 'circulos',
        },
        storefrontFields: { ...DEFAULT_STOREFRONT_FIELDS, desktopColumns: 2 },
        blocks: [
          {
            id: 'blk-header',
            type: 'store_header',
            label: 'Cabecera y portada de tienda',
            enabled: true,
            dbBinding: { source: 'schedules', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-announcement',
            type: 'announcement_bar',
            label: 'Barra de aviso',
            enabled: true,
            dbBinding: { source: 'store', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-featured',
            type: 'featured_carousel',
            label: 'Carrusel Destacado (BD)',
            enabled: true,
            dbBinding: { source: 'featured_products', autoHideIfEmpty: true, condition: 'if_featured_products', maxItems: 8 },
          },
          {
            id: 'blk-catalog',
            type: 'catalog_grid',
            label: 'Catálogo de productos',
            enabled: true,
            dbBinding: { source: 'products', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-shipping-payments',
            type: 'shipping_payments_info',
            label: 'Zonas de envío y pagos (BD)',
            enabled: true,
            dbBinding: { source: 'shipping_zones', autoHideIfEmpty: true, condition: 'if_shipping_active' },
          },
          {
            id: 'blk-social',
            type: 'social_channels',
            label: 'Canales de atención',
            enabled: true,
            dbBinding: { source: 'store', autoHideIfEmpty: false, condition: 'always' },
          },
        ],
        puckData: {
          root: { props: { title: storeName } },
          content: [
            {
              type: 'StoreHeader',
              props: {
                id: 'fd-header',
                showBanner: true,
                titleOverride: '',
                subtitleOverride: '',
                showStatusBadge: true,
                showDescription: true,
                showLocation: true,
                showWhatsappButton: true,
                showDarkModeToggle: true,
              },
            },
            {
              type: 'AnnouncementBar',
              props: {
                id: 'fd-ann',
                badge: scheduleLabel.slice(0, 14).toUpperCase(),
                text:
                  highlightMsg ||
                  (zonesLine
                    ? `Entregas en: ${zonesLine}${paymentsLine ? ` · Pagos: ${paymentsLine}` : ''}`
                    : `${storeName}${paymentsLine ? ` · Pagos: ${paymentsLine}` : ''}`),
                align: 'center',
              },
            },
            {
              type: 'FeaturedCarousel',
              props: {
                id: 'fd-feat',
                title: 'Destacados',
                maxItems: 8,
                showBadges: true,
                autoHideIfEmpty: true,
              },
            },
            {
              type: 'CatalogGrid',
              props: {
                id: 'fd-cat',
                title: 'Categorías y productos',
                columnsDesktop: 2,
                filterCategory: '',
                onlyDiscounted: false,
                showSearchBar: true,
                showCategoryFilter: true,
                showBadges: true,
                showPreviousPrice: true,
                showStockWarning: true,
                showShortDescription: true,
                showCategoryHeaderImage: true,
              },
            },
            {
              type: 'ShippingPaymentsInfo',
              props: {
                id: 'fd-ship',
                title: 'Zonas de reparto y medios de pago',
                autoHideIfEmpty: true,
              },
            },
            {
              type: 'SocialChannels',
              props: {
                id: 'fd-footer',
                showChannelPills: true,
                customFooterNote: '',
              },
            },
          ],
          zones: {},
        },
      },
    },

    // 8. Catálogo Rápido Colapsado (+50 productos)
    {
      id: 'tpl-rapido-colapsado',
      name: 'Catálogo Rápido',
      category: 'Catálogo Rápido',
      tagline: `${topCategories.length || 'Tus'} categorías colapsadas + búsqueda inmediata`,
      description:
        `Oculta el banner superior para ir directo al buscador y a tus ${topCategories.length} categorías colapsadas (${visibleProds.length} ítems).`,
      accentColor: '#1e3a8a',
      surfaceTone: 'slate',
      structureSummary: ['Cabecera compacta', `Categorías colapsadas (${topCategories.length})`, 'Envíos y pagos BD', 'Canales'],
      isBuiltIn: true,
      configSnapshot: {
        design: {
          primaryColor: '#1e3a8a',
          colorMode: 'automatico',
          titleFont: 'Directa',
          bodyFont: 'Moderna',
          borders: 'suave',
          logoPosition: 'left',
        },
        display: {
          groupingMode: 'colapsada',
          groupBySubcategory: true,
          layoutBlock: 'horizontal',
          cardSize: 'compacta',
          photoRatio: 'estandar',
          categoryDisplay: 'sellos',
        },
        storefrontFields: { ...DEFAULT_STOREFRONT_FIELDS, desktopColumns: 2 },
        blocks: [
          {
            id: 'blk-header',
            type: 'store_header',
            label: 'Cabecera de tienda',
            enabled: true,
            dbBinding: { source: 'schedules', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-catalog',
            type: 'catalog_grid',
            label: 'Catálogo colapsado',
            enabled: true,
            dbBinding: { source: 'products', autoHideIfEmpty: false, condition: 'always' },
          },
          {
            id: 'blk-shipping-payments',
            type: 'shipping_payments_info',
            label: 'Zonas de envío y pagos (BD)',
            enabled: true,
            dbBinding: { source: 'shipping_zones', autoHideIfEmpty: true, condition: 'if_shipping_active' },
          },
          {
            id: 'blk-social',
            type: 'social_channels',
            label: 'Canales de atención',
            enabled: true,
            dbBinding: { source: 'store', autoHideIfEmpty: false, condition: 'always' },
          },
        ],
        puckData: {
          root: { props: { title: storeName } },
          content: [
            {
              type: 'StoreHeader',
              props: {
                id: 'rap-header',
                showBanner: false,
                titleOverride: '',
                subtitleOverride: '',
                showStatusBadge: true,
                showDescription: true,
                showLocation: true,
                showWhatsappButton: true,
                showDarkModeToggle: true,
              },
            },
            {
              type: 'CatalogGrid',
              props: {
                id: 'rap-cat',
                title: 'Índice por categorías',
                columnsDesktop: 2,
                filterCategory: '',
                onlyDiscounted: false,
                showSearchBar: true,
                showCategoryFilter: true,
                showBadges: true,
                showPreviousPrice: true,
                showStockWarning: true,
                showShortDescription: false,
                showCategoryHeaderImage: true,
              },
            },
            {
              type: 'ShippingPaymentsInfo',
              props: {
                id: 'rap-ship',
                title: 'Despacho y medios de pago',
                autoHideIfEmpty: true,
              },
            },
            {
              type: 'SocialChannels',
              props: {
                id: 'rap-footer',
                showChannelPills: true,
                customFooterNote: '',
              },
            },
          ],
          zones: {},
        },
      },
    },
  ];
}

export const BUILT_IN_TEMPLATES: MiWebTemplate[] = buildPersonalizedThemeDeck(
  {
    username: 'tienda',
    businessName: 'Mi tienda',
    country: 'Perú',
    hasBusinessHours: false,
  } as StoreSettings,
  []
);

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

  // Preserve merchant-uploaded logo assets while applying theme styling
  const snapDesign = snap.design || {};
  const nextDesign: MiWebConfig['design'] = {
    ...config.design,
    ...snapDesign,
    logoUrl: config.design.logoUrl,
    longLogoUrl: config.design.longLogoUrl,
  };

  const hasAnnBlock = clonedBlocks.some((b) => b.type === 'announcement_bar' && b.enabled);
  const hasPromisesBlock = clonedBlocks.some((b) => b.type === 'promises_grid' && b.enabled);
  const puckHeader = snap.puckData?.content?.find((c) => c.type === 'StoreHeader');
  const resolvedCoverVisible =
    puckHeader && typeof puckHeader.props?.showBanner === 'boolean'
      ? puckHeader.props.showBanner
      : config.sections.cover.visible;

  return {
    ...config,
    activeTemplateId: template.id,
    blocks: clonedBlocks,
    design: nextDesign,
    display: nextDisplay,
    storefrontFields: nextFields,
    sections: {
      ...config.sections,
      cover: {
        ...config.sections.cover,
        visible: resolvedCoverVisible,
      },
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
