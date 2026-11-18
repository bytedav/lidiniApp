import type { Data } from '@measured/puck';
import {
  MiWebBlock,
  MiWebConfig,
  MiWebPuckComponentItem,
  MiWebPuckData,
  MiWebTemplate,
  StoreSettings,
} from '../../types';
import { MiWebAiFillResult } from '../../services/miWebService';
import {
  applyTemplateToConfig,
  createDefaultBlocks,
  DEFAULT_PROMISES,
  DEFAULT_STOREFRONT_FIELDS,
} from './miWebUtils';

function blocksToPuckContent(
  blocks: MiWebBlock[],
  config: MiWebConfig,
  settings: StoreSettings
): MiWebPuckComponentItem[] {
  const fieldsCfg = {
    ...DEFAULT_STOREFRONT_FIELDS,
    ...(config.storefrontFields || {}),
  };

  const items: MiWebPuckComponentItem[] = [];

  for (const blk of blocks) {
    if (!blk.enabled) continue;
    const bp = blk.props || {};
    const id = blk.id || `puck-${blk.type}-${items.length}`;

    switch (blk.type) {
      case 'store_header':
        items.push({
          type: 'StoreHeader',
          props: {
            id,
            showBanner: config.sections.cover.visible !== false,
            titleOverride: '',
            subtitleOverride: '',
            showStatusBadge: bp.showStatusBadge ?? fieldsCfg.showStatusBadge,
            showDescription: bp.showDescription ?? fieldsCfg.showDescription,
            showLocation: bp.showLocation ?? fieldsCfg.showLocation,
            showWhatsappButton: bp.showWhatsappButton ?? fieldsCfg.showWhatsappButton,
            showDarkModeToggle: bp.showDarkModeToggle ?? fieldsCfg.showDarkModeToggle,
          },
        });
        break;

      case 'announcement_bar':
        if (config.sections.announcement.visible !== false) {
          items.push({
            type: 'AnnouncementBar',
            props: {
              id,
              badge: bp.badge ?? config.sections.announcement.badge ?? '',
              text:
                bp.title ??
                config.sections.announcement.text ??
                '¡Bienvenido a nuestra tienda online!',
              align: 'center',
            },
          });
        }
        break;

      case 'promo_banner':
        items.push({
          type: 'PromoBanner',
          props: {
            id,
            title: bp.title || 'Promociones vigentes',
            allowCouponsInCart: bp.allowCouponsInCart ?? fieldsCfg.allowCouponsInCart,
            autoHideIfEmpty: blk.dbBinding?.autoHideIfEmpty ?? true,
          },
        });
        break;

      case 'featured_carousel':
        if (fieldsCfg.showDestacado !== false) {
          items.push({
            type: 'FeaturedCarousel',
            props: {
              id,
              title: bp.title || 'Destacado',
              maxItems: blk.dbBinding?.maxItems ?? 10,
              showBadges: bp.showBadges ?? fieldsCfg.showBadges,
              autoHideIfEmpty: blk.dbBinding?.autoHideIfEmpty ?? true,
            },
          });
        }
        break;

      case 'catalog_grid':
        items.push({
          type: 'CatalogGrid',
          props: {
            id,
            title: bp.title || config.sections.catalog.title || 'Nuestros productos',
            columnsDesktop:
              bp.columnsDesktop ||
              fieldsCfg.desktopColumns ||
              (config.display.layoutBlock === 'vertical' ? 4 : 2),
            filterCategory: blk.dbBinding?.filterCategory || '',
            onlyDiscounted: Boolean(blk.dbBinding?.onlyDiscounted),
            showSearchBar: bp.showSearchBar ?? true,
            showCategoryFilter: bp.showCategoryFilter ?? true,
            showBadges: bp.showBadges ?? fieldsCfg.showBadges,
            showPreviousPrice: bp.showPreviousPrice ?? fieldsCfg.showPreviousPrice,
            showStockWarning: bp.showStockWarning ?? fieldsCfg.showStockWarning,
            showShortDescription: bp.showDescription ?? fieldsCfg.showShortDescription,
            showCategoryHeaderImage: bp.showCategoryHeaderImage ?? fieldsCfg.showCategoryThumb,
          },
        });
        break;

      case 'shipping_payments_info':
        items.push({
          type: 'ShippingPaymentsInfo',
          props: {
            id,
            title: bp.title || 'Envíos y medios de pago',
            autoHideIfEmpty: blk.dbBinding?.autoHideIfEmpty ?? true,
          },
        });
        break;

      case 'custom_hero':
        items.push({
          type: 'CustomHero',
          props: {
            id,
            badge: bp.badge || 'NUEVO',
            title: bp.title || 'Nueva colección disponible',
            subtitle:
              bp.subtitle || 'Pide directo por WhatsApp con envío rápido a todo el país.',
            ctaText: bp.ctaText || 'Ver productos',
            ctaHref: '#storefront-catalog',
            imageUrl: bp.imageUrl || '',
            styleVariant: 'brand',
          },
        });
        break;

      case 'promises_grid':
        items.push({
          type: 'PromisesGrid',
          props: {
            id,
            columns: 3,
            items: (config.sections.promises.items?.length
              ? config.sections.promises.items
              : DEFAULT_PROMISES
            ).map((it) => ({
              icon: it.icon,
              title: it.title,
              description: it.description,
            })),
          },
        });
        break;

      case 'social_channels':
        items.push({
          type: 'SocialChannels',
          props: {
            id,
            showChannelPills: true,
            customFooterNote: '',
          },
        });
        break;

      default:
        break;
    }
  }

  if (items.length === 0) {
    return blocksToPuckContent(createDefaultBlocks(settings), config, settings);
  }

  return items;
}

export function miWebConfigToPuckData(config: MiWebConfig, settings: StoreSettings): Data {
  if (config.puckData && Array.isArray(config.puckData.content) && config.puckData.content.length > 0) {
    return {
      root: {
        props: {
          title:
            config.puckData.root?.props?.title ||
            settings.businessName ||
            config.sections.cover.title ||
            'Mi tienda online',
          ...(config.puckData.root?.props || {}),
        },
      },
      content: config.puckData.content as Data['content'],
      zones: (config.puckData.zones || {}) as Data['zones'],
    };
  }

  const baseBlocks =
    Array.isArray(config.blocks) && config.blocks.length > 0
      ? config.blocks
      : createDefaultBlocks(settings);

  return {
    root: {
      props: {
        title: settings.businessName || config.sections.cover.title || 'Mi tienda online',
      },
    },
    content: blocksToPuckContent(baseBlocks, config, settings) as Data['content'],
    zones: {},
  };
}

export function syncPuckDataToMiWebConfig(prev: MiWebConfig, puckData: Data): MiWebConfig {
  const normalizedPuckData: MiWebPuckData = {
    root: {
      props: {
        ...(puckData.root?.props || {}),
      },
    },
    content: (puckData.content || []).map((c) => ({
      type: String(c.type),
      props: { ...(c.props || {}), id: String(c.props?.id || `puck-${Date.now()}`) },
      ...(c.readOnly ? { readOnly: c.readOnly } : {}),
    })),
    ...(puckData.zones ? { zones: puckData.zones as MiWebPuckData['zones'] } : {}),
  };

  let nextSections = { ...prev.sections };
  let nextFields = {
    ...DEFAULT_STOREFRONT_FIELDS,
    ...(prev.storefrontFields || {}),
  };

  const ann = normalizedPuckData.content.find((c) => c.type === 'AnnouncementBar');
  if (ann) {
    nextSections = {
      ...nextSections,
      announcement: {
        ...nextSections.announcement,
        visible: true,
        text: String(ann.props.text ?? nextSections.announcement.text),
        badge: String(ann.props.badge ?? nextSections.announcement.badge ?? ''),
      },
    };
  } else {
    nextSections = {
      ...nextSections,
      announcement: { ...nextSections.announcement, visible: false },
    };
  }

  const header = normalizedPuckData.content.find((c) => c.type === 'StoreHeader');
  if (header) {
    nextSections = {
      ...nextSections,
      cover: {
        ...nextSections.cover,
        visible: header.props.showBanner !== false,
      },
    };
    nextFields = {
      ...nextFields,
      showStatusBadge: header.props.showStatusBadge ?? nextFields.showStatusBadge,
      showDescription: header.props.showDescription ?? nextFields.showDescription,
      showLocation: header.props.showLocation ?? nextFields.showLocation,
      showWhatsappButton: header.props.showWhatsappButton ?? nextFields.showWhatsappButton,
      showDarkModeToggle: header.props.showDarkModeToggle ?? nextFields.showDarkModeToggle,
    };
  }

  const catalog = normalizedPuckData.content.find((c) => c.type === 'CatalogGrid');
  if (catalog) {
    nextSections = {
      ...nextSections,
      catalog: {
        ...nextSections.catalog,
        title: String(catalog.props.title ?? nextSections.catalog.title),
      },
    };
    nextFields = {
      ...nextFields,
      desktopColumns: (catalog.props.columnsDesktop as 2 | 3 | 4) || nextFields.desktopColumns,
      showBadges: catalog.props.showBadges ?? nextFields.showBadges,
      showPreviousPrice: catalog.props.showPreviousPrice ?? nextFields.showPreviousPrice,
      showStockWarning: catalog.props.showStockWarning ?? nextFields.showStockWarning,
      showShortDescription: catalog.props.showShortDescription ?? nextFields.showShortDescription,
      showCategoryThumb: catalog.props.showCategoryHeaderImage ?? nextFields.showCategoryThumb,
    };
  }

  const promises = normalizedPuckData.content.find((c) => c.type === 'PromisesGrid');
  if (promises && Array.isArray(promises.props.items)) {
    nextSections = {
      ...nextSections,
      promises: {
        visible: true,
        items: promises.props.items.map((it: any, idx: number) => ({
          id: `prom-${idx}`,
          icon: it.icon || 'sparkles',
          title: it.title || '',
          description: it.description || '',
        })),
      },
    };
  }

  return {
    ...prev,
    puckData: normalizedPuckData,
    sections: nextSections,
    storefrontFields: nextFields,
  };
}

export function applyAiFillToPuckData(puckData: Data, g: MiWebAiFillResult): Data {
  const nextContent = [...(puckData.content || [])];

  const updateOrInsert = (
    type: string,
    updater: (existingProps: Record<string, any>) => Record<string, any>
  ) => {
    const idx = nextContent.findIndex((c) => c.type === type);
    if (idx >= 0) {
      nextContent[idx] = {
        ...nextContent[idx],
        props: updater(nextContent[idx].props || {}),
      };
    } else {
      nextContent.push({
        type,
        props: {
          id: `puck-${type.toLowerCase()}-${Date.now()}`,
          ...updater({}),
        },
      });
    }
  };

  updateOrInsert('AnnouncementBar', (p) => ({
    badge: p.badge || '',
    align: p.align || 'center',
    ...p,
    text: g.announcementText,
  }));

  const headerIdx = nextContent.findIndex((c) => c.type === 'StoreHeader');
  if (headerIdx >= 0) {
    nextContent[headerIdx] = {
      ...nextContent[headerIdx],
      props: {
        ...nextContent[headerIdx].props,
        subtitleOverride: g.coverSubtitle,
      },
    };
  }

  const catalogIdx = nextContent.findIndex((c) => c.type === 'CatalogGrid');
  if (catalogIdx >= 0) {
    nextContent[catalogIdx] = {
      ...nextContent[catalogIdx],
      props: {
        ...nextContent[catalogIdx].props,
        title: g.catalogTitle,
      },
    };
  }

  updateOrInsert('PromisesGrid', (p) => ({
    columns: 3,
    ...p,
    items: g.promises.map((item) => ({
      icon: item.icon,
      title: item.title,
      description: item.description,
    })),
  }));

  return {
    ...puckData,
    content: nextContent,
  };
}

export function applyTemplateWithPuck(
  config: MiWebConfig,
  template: MiWebTemplate,
  settings: StoreSettings
): MiWebConfig {
  const nextConfig = applyTemplateToConfig(config, template);
  if (
    template.configSnapshot.puckData &&
    Array.isArray(template.configSnapshot.puckData.content) &&
    template.configSnapshot.puckData.content.length > 0
  ) {
    const clonedPuck: MiWebPuckData = JSON.parse(
      JSON.stringify(template.configSnapshot.puckData)
    );
    return {
      ...nextConfig,
      puckData: clonedPuck,
    };
  }
  const templateBlocks = template.configSnapshot.blocks || [];
  const nextPuckData: MiWebPuckData = {
    root: {
      props: {
        title: settings.businessName || nextConfig.sections.cover.title || 'Mi tienda online',
      },
    },
    content: blocksToPuckContent(templateBlocks, nextConfig, settings),
    zones: {},
  };
  return {
    ...nextConfig,
    puckData: nextPuckData,
  };
}
