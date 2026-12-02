import type { Store, Product, Category, DaySchedule } from '../types/store.ts';
import {
  formatMoney,
  getCurrencyFromCountry,
  isProductConsultation,
  isProductHidden,
  isProductOutOfStock,
  isProductUnavailable,
  slugify,
  stripDescriptionLinks,
  getProductPrimaryImage,
  getProductDisplayImages,
} from './formatters.ts';

export interface StoreSeoParams {
  store: Store;
  selectedCategory?: string;
  selectedProduct?: Product | null;
  origin: string;
  pathname?: string;
  search?: string;
  isHostScoped?: boolean;
  isCustomDomain?: boolean;
}

export interface StoreSeoPayload {
  title: string;
  description: string;
  keywords: string;
  robots: string;
  canonicalUrl: string;
  faviconUrl: string | null;
  ogType: 'product' | 'website';
  ogTitle: string;
  ogDescription: string;
  ogSiteName: string;
  ogUrl: string;
  ogLocale: string;
  ogImage: string | null;
  productPriceAmount: string | null;
  productPriceCurrency: string | null;
  twitterCard: 'summary_large_image' | 'summary';
  twitterTitle: string;
  twitterDescription: string;
  twitterImage: string | null;
  twitterSite: string | null;
  jsonLd: Record<string, any>;
}

const COUNTRY_SEO_MAP: Array<{ match: string[]; code: string; locale: string }> = [
  { match: ['peru', 'pe'], code: 'PE', locale: 'es_PE' },
  { match: ['argentina', 'ar'], code: 'AR', locale: 'es_AR' },
  { match: ['mexico', 'mx'], code: 'MX', locale: 'es_MX' },
  { match: ['colombia', 'co'], code: 'CO', locale: 'es_CO' },
  { match: ['chile', 'cl'], code: 'CL', locale: 'es_CL' },
  { match: ['espana', 'spain', 'es'], code: 'ES', locale: 'es_ES' },
  { match: ['bolivia', 'bo'], code: 'BO', locale: 'es_BO' },
  { match: ['paraguay', 'py'], code: 'PY', locale: 'es_PY' },
  { match: ['uruguay', 'uy'], code: 'UY', locale: 'es_UY' },
  { match: ['ecuador', 'ec'], code: 'EC', locale: 'es_EC' },
  { match: ['venezuela', 've'], code: 'VE', locale: 'es_VE' },
  { match: ['estados unidos', 'usa', 'us'], code: 'US', locale: 'es_US' },
];

const SCHEMA_DAY_MAP: Record<string, string> = {
  lunes: 'https://schema.org/Monday',
  martes: 'https://schema.org/Tuesday',
  miercoles: 'https://schema.org/Wednesday',
  jueves: 'https://schema.org/Thursday',
  viernes: 'https://schema.org/Friday',
  sabado: 'https://schema.org/Saturday',
  domingo: 'https://schema.org/Sunday',
};

function getCountrySeoInfo(country?: string | null): { code?: string; locale: string } {
  const norm = (country || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const found = COUNTRY_SEO_MAP.find((entry) => entry.match.includes(norm));
  return found ? { code: found.code, locale: found.locale } : { locale: 'es_LA' };
}

function truncateClean(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

function parseKeywords(raw?: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
}

function buildSocialUrls(store: Store): string[] {
  const urls: string[] = [];
  if (store.facebookPage?.trim()) {
    const fb = store.facebookPage.trim();
    urls.push(fb.startsWith('http') ? fb : `https://facebook.com/${fb}`);
  }
  if (store.instagramUser?.trim()) {
    const ig = store.instagramUser.replace(/^@/, '').trim();
    if (ig) urls.push(`https://instagram.com/${ig}`);
  }
  if (store.tiktokUser?.trim()) {
    const tt = store.tiktokUser.replace(/^@/, '').trim();
    if (tt) urls.push(`https://tiktok.com/@${tt}`);
  }
  if (store.twitterUser?.trim()) {
    const tw = store.twitterUser.trim();
    urls.push(tw.startsWith('http') ? tw : `https://x.com/${tw.replace(/^@/, '')}`);
  }
  if (store.websiteUrl?.trim()) {
    const rawSite = store.websiteUrl.trim();
    const candidate = /^https?:\/\//i.test(rawSite)
      ? rawSite
      : !/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(rawSite)
      ? `https://${rawSite.replace(/^\/+/, '')}`
      : '';
    if (candidate) {
      try {
        const parsed = new URL(candidate);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          urls.push(parsed.toString());
        }
      } catch {
        // ignore invalid URL
      }
    }
  }
  return urls;
}

function buildOpeningHoursSpec(schedules?: DaySchedule[], hasBusinessHours?: boolean) {
  if (!hasBusinessHours || !schedules || schedules.length === 0) return undefined;
  const specs: Array<Record<string, any>> = [];

  for (const s of schedules) {
    if (s.mode === 'cerrado' || s.isOpen === false) continue;
    const normDay = (s.day || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const schemaDay = SCHEMA_DAY_MAP[normDay];
    if (!schemaDay) continue;

    if (s.mode === 'abierto_24h') {
      specs.push({
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: schemaDay,
        opens: '00:00',
        closes: '23:59',
      });
    } else if (Array.isArray(s.ranges)) {
      for (const r of s.ranges) {
        const opens = r.open || r.openTime;
        const closes = r.close || r.closeTime;
        if (opens && closes) {
          specs.push({
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: schemaDay,
            opens,
            closes,
          });
        }
      }
    }
  }

  return specs.length > 0 ? specs : undefined;
}

function toAbsoluteUrl(url?: string | null, origin?: string): string {
  const clean = (url || '').trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean) || clean.startsWith('data:')) return clean;
  if (!origin) return clean;
  return `${origin.replace(/\/+$/, '')}${clean.startsWith('/') ? '' : '/'}${clean}`;
}

function toHttpAbsoluteUrl(url?: string | null, origin?: string): string {
  const abs = toAbsoluteUrl(url, origin);
  return /^https?:\/\//i.test(abs) ? abs : '';
}

export function inferIconMimeType(url?: string | null): string | null {
  const clean = (url || '').trim().toLowerCase();
  if (!clean) return null;
  if (clean.startsWith('data:image/svg+xml')) return 'image/svg+xml';
  if (clean.startsWith('data:image/png')) return 'image/png';
  if (clean.startsWith('data:image/webp')) return 'image/webp';
  const pathOnly = clean.split('?')[0].split('#')[0];
  if (pathOnly.endsWith('.svg')) return 'image/svg+xml';
  if (pathOnly.endsWith('.png')) return 'image/png';
  if (pathOnly.endsWith('.webp')) return 'image/webp';
  if (pathOnly.endsWith('.jpg') || pathOnly.endsWith('.jpeg')) return 'image/jpeg';
  if (pathOnly.endsWith('.gif')) return 'image/gif';
  if (pathOnly.endsWith('.ico')) return 'image/x-icon';
  return null;
}

export function buildStoreMonogramSvg(
  businessName?: string | null,
  primaryColor?: string | null
): string {
  const safeColor = /^#[0-9a-fA-F]{3,8}$/.test((primaryColor || '').trim())
    ? (primaryColor || '').trim()
    : '#1e5144';
  const trimmedName = (businessName || '').trim();
  const initialMatch = trimmedName.match(/[a-zA-Z0-9\u00C0-\u024F]/);
  const initial = (initialMatch ? initialMatch[0] : 'T').toUpperCase();
  const safeInitial = escapeHtmlText(initial);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${safeColor}"/><text x="32" y="43" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="34" font-weight="800" fill="#ffffff">${safeInitial}</text></svg>`;
}

function buildProductSchemaNode(
  product: Product,
  store: Store,
  storeUrl: string,
  currencyCode: string,
  productUrl: string,
  origin: string
) {
  const numericPrice =
    typeof product.price === 'string' ? parseFloat(product.price) : Number(product.price || 0);
  const isConsultation = isProductConsultation(product.productType);
  const isUnavailable = isProductUnavailable(product);
  const isOut = isUnavailable || isProductOutOfStock(product);

  const offer: Record<string, any> = {
    '@type': 'Offer',
    url: productUrl,
    priceCurrency: currencyCode,
    availability: isOut ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
    itemCondition: 'https://schema.org/NewCondition',
    seller: { '@id': `${storeUrl}#store` },
  };

  if (!isConsultation && !isNaN(numericPrice)) {
    offer.price = numericPrice.toFixed(2);
  }

  const normalizedImages = getProductDisplayImages(product)
    .map((img) => toHttpAbsoluteUrl(img, origin))
    .filter(Boolean);

  const node: Record<string, any> = {
    '@type': 'Product',
    '@id': `${productUrl}#product`,
    sku: product.sku?.trim() || product.id,
    name: product.name,
    url: productUrl,
    brand: {
      '@type': 'Brand',
      name: store.businessName,
    },
    offers: offer,
  };

  if (product.barcode?.trim()) {
    node.gtin = product.barcode.trim();
  }
  const cleanProdDesc = stripDescriptionLinks(product.description);
  if (cleanProdDesc) {
    node.description = cleanProdDesc;
  }
  if (normalizedImages.length > 0) {
    node.image = normalizedImages;
  }
  if (product.categoryName?.trim()) {
    node.category = product.categoryName.trim();
  }
  if (product.weight?.trim()) {
    node.weight = { '@type': 'QuantitativeValue', value: product.weight.trim() };
  }

  return node;
}

export function buildStoreSeoPayload({
  store,
  selectedCategory = 'all',
  selectedProduct = null,
  origin,
  pathname = '',
  search = '',
  isHostScoped = false,
  isCustomDomain = false,
}: StoreSeoParams): StoreSeoPayload {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const businessName = (store.businessName || '').trim() || store.username;
  const storeCategory = (store.category || '').trim();
  const storeDescription = (store.description || '').trim();
  const storeCountry = (store.country || '').trim();
  const additionalKeywords = parseKeywords(store.keywords);
  const { code: currencyCode, symbol: currencySymbol } = getCurrencyFromCountry(store.country);
  const { code: countryCode, locale } = getCountrySeoInfo(store.country);

  const storeBaseUrl = isHostScoped
    ? cleanOrigin
    : `${cleanOrigin}/${encodeURIComponent(store.username)}`;

  const activeProducts = (store.products || []).filter(
    (p) => !p.isArchived && !isProductHidden(p.productType)
  );
  const categories: Category[] = store.categories || [];
  const activeCategoryObj =
    selectedCategory && selectedCategory !== 'all' && selectedCategory !== 'general_uncategorized'
      ? categories.find((c) => c.id === selectedCategory) || null
      : null;

  // Strictly normalized canonical URL (never includes ?category=, ?slug=, utm_*, etc.)
  let canonicalUrl = storeBaseUrl;
  if (selectedProduct) {
    canonicalUrl = `${storeBaseUrl}/${encodeURIComponent(selectedProduct.id)}`;
  } else if (activeCategoryObj) {
    const catSlug = slugify(activeCategoryObj.name);
    if (catSlug) {
      canonicalUrl = `${storeBaseUrl}/${encodeURIComponent(catSlug)}`;
    }
  }

  // 1. Page Title
  let pageTitle = `${businessName}${storeCategory ? ` – ${storeCategory}` : ' – Catálogo Online'}`;
  if (selectedProduct) {
    pageTitle = `${selectedProduct.name} | ${businessName}`;
  } else if (activeCategoryObj) {
    pageTitle = `${activeCategoryObj.name} | ${businessName}`;
  }

  // 2. Meta Description (nombre negocio + descripción + información adicional + productos)
  const topProductNames = activeProducts.slice(0, 4).map((p) => p.name);
  let rawDescription = '';

  if (selectedProduct) {
    const prodDesc = stripDescriptionLinks(selectedProduct.description);
    const isConsult = isProductConsultation(selectedProduct.productType);
    const priceLabel = isConsult
      ? 'Precio a consultar'
      : formatMoney(selectedProduct.price, store.hideDecimals, currencySymbol);
    if (prodDesc) {
      rawDescription = `${prodDesc} · ${priceLabel} en ${businessName}${
        storeCountry ? ` (${storeCountry})` : ''
      }.`;
    } else {
      rawDescription = `Compra ${selectedProduct.name} (${priceLabel}) en ${businessName}${
        storeCategory ? `, ${storeCategory}` : ''
      }${storeCountry ? ` - ${storeCountry}` : ''}. Pedidos directos por WhatsApp.`;
    }
  } else if (activeCategoryObj) {
    const catProductNames = activeProducts
      .filter((p) => p.categoryId === activeCategoryObj.id)
      .slice(0, 4)
      .map((p) => p.name);
    rawDescription = `Explora ${activeCategoryObj.name} en ${businessName}${
      storeCategory ? ` (${storeCategory})` : ''
    }${storeCountry ? ` - ${storeCountry}` : ''}.${
      catProductNames.length > 0 ? ` Productos: ${catProductNames.join(', ')}.` : ''
    }${storeDescription ? ` ${storeDescription}` : ''}`;
  } else {
    const parts: string[] = [];
    if (storeDescription) {
      parts.push(storeDescription);
    } else {
      parts.push(
        `Descubre el catálogo de ${businessName}${storeCategory ? `, ${storeCategory}` : ''}${
          storeCountry ? ` en ${storeCountry}` : ''
        }.`
      );
    }
    if (storeDescription && storeDescription.length < 95) {
      const extras: string[] = [];
      if (storeCategory && !storeDescription.toLowerCase().includes(storeCategory.toLowerCase())) {
        extras.push(storeCategory);
      }
      if (storeCountry && !storeDescription.toLowerCase().includes(storeCountry.toLowerCase())) {
        extras.push(storeCountry);
      }
      if (extras.length > 0) parts.push(`(${extras.join(' · ')})`);
    }
    if (topProductNames.length > 0 && parts.join(' ').length < 115) {
      parts.push(`Productos: ${topProductNames.join(', ')}.`);
    }
    if (parts.join(' ').length < 120) {
      parts.push('Compra fácil por WhatsApp.');
    }
    rawDescription = parts.join(' ');
  }

  const metaDescription = truncateClean(rawDescription, 160);

  // 3. Meta Keywords (strictly scoped to the current entity to avoid keyword cannibalization)
  const keywordSet = new Set<string>();
  const addKw = (val?: string | null) => {
    const clean = (val || '').trim();
    if (clean) keywordSet.add(clean);
  };
  addKw(businessName);
  addKw(storeCategory);
  addKw(storeCountry);
  if (selectedProduct) {
    addKw(selectedProduct.name);
    addKw(selectedProduct.categoryName);
  } else if (activeCategoryObj) {
    addKw(activeCategoryObj.name);
    activeProducts
      .filter((p) => p.categoryId === activeCategoryObj.id)
      .slice(0, 6)
      .forEach((p) => addKw(p.name));
  } else {
    additionalKeywords.forEach(addKw);
    categories.slice(0, 6).forEach((c) => addKw(c.name));
    activeProducts.slice(0, 6).forEach((p) => addKw(p.name));
  }

  const keywordsString = Array.from(keywordSet).join(', ');

  // 4. Social Image & Twitter
  const primaryImage =
    toHttpAbsoluteUrl(
      getProductPrimaryImage(selectedProduct) ||
        store.bannerUrl ||
        store.mobileBannerUrl ||
        store.logoUrl ||
        '',
      cleanOrigin
    ) || null;

  const absLogoUrl = toHttpAbsoluteUrl(store.logoUrl, cleanOrigin);
  const customDomainFaviconUrl = isCustomDomain
    ? absLogoUrl ||
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        buildStoreMonogramSvg(businessName, store.primaryColor)
      )}`
    : null;
  const siteBrandName = isCustomDomain ? businessName : 'Lidini';

  const twitterHandle = store.twitterUser?.trim()
    ? store.twitterUser.trim().startsWith('http')
      ? null
      : `@${store.twitterUser.trim().replace(/^@/, '')}`
    : null;

  let productPriceAmount: string | null = null;
  let productPriceCurrency: string | null = null;
  if (selectedProduct && !isProductConsultation(selectedProduct.productType)) {
    const prodPrice =
      typeof selectedProduct.price === 'string'
        ? parseFloat(selectedProduct.price)
        : Number(selectedProduct.price || 0);
    if (!isNaN(prodPrice)) {
      productPriceAmount = prodPrice.toFixed(2);
      productPriceCurrency = currencyCode;
    }
  }

  // 5. Schema.org JSON-LD (isolates platform WebSite from each Store & Page entity)
  const storeImages = [store.bannerUrl, store.mobileBannerUrl, store.logoUrl]
    .map((u) => toHttpAbsoluteUrl(u, cleanOrigin))
    .filter(Boolean);
  const sameAs = buildSocialUrls(store);
  const openingHoursSpecification = buildOpeningHoursSpec(store.schedules, store.hasBusinessHours);

  const websiteNode: Record<string, any> = {
    '@type': 'WebSite',
    '@id': `${cleanOrigin}/#website`,
    name: siteBrandName,
    url: cleanOrigin,
  };

  const storeNode: Record<string, any> = {
    '@type': 'Store',
    '@id': `${storeBaseUrl}#store`,
    name: businessName,
    url: storeBaseUrl,
    description: storeDescription || metaDescription,
    currenciesAccepted: currencyCode,
  };

  if (storeImages.length > 0) storeNode.image = Array.from(new Set(storeImages));
  if (absLogoUrl) storeNode.logo = absLogoUrl;
  if (store.whatsappNumber?.trim()) storeNode.telephone = store.whatsappNumber.trim();
  if (store.email?.trim()) storeNode.email = store.email.trim();
  if (store.address?.trim() || countryCode || storeCountry) {
    storeNode.address = {
      '@type': 'PostalAddress',
      ...(store.address?.trim() ? { streetAddress: store.address.trim() } : {}),
      ...(countryCode || storeCountry ? { addressCountry: countryCode || storeCountry } : {}),
    };
  }
  if (storeCountry) storeNode.areaServed = storeCountry;
  if (storeCategory || additionalKeywords.length > 0) {
    storeNode.knowsAbout = Array.from(
      new Set([storeCategory, ...additionalKeywords].filter(Boolean))
    );
  }
  if (keywordsString) storeNode.keywords = keywordsString;
  if (sameAs.length > 0) storeNode.sameAs = sameAs;
  if (openingHoursSpecification) storeNode.openingHoursSpecification = openingHoursSpecification;

  const breadcrumbItems: Array<Record<string, any>> = [
    {
      '@type': 'ListItem',
      position: 1,
      name: businessName,
      item: storeBaseUrl,
    },
  ];
  const productCategoryObj =
    selectedProduct && selectedProduct.categoryId
      ? categories.find((c) => c.id === selectedProduct.categoryId) || null
      : null;
  const breadcrumbCategoryObj = activeCategoryObj || productCategoryObj;
  if (breadcrumbCategoryObj) {
    const catSlug = slugify(breadcrumbCategoryObj.name);
    if (catSlug) {
      breadcrumbItems.push({
        '@type': 'ListItem',
        position: breadcrumbItems.length + 1,
        name: breadcrumbCategoryObj.name,
        item: `${storeBaseUrl}/${encodeURIComponent(catSlug)}`,
      });
    }
  }
  if (selectedProduct) {
    breadcrumbItems.push({
      '@type': 'ListItem',
      position: breadcrumbItems.length + 1,
      name: selectedProduct.name,
      item: canonicalUrl,
    });
  }

  const webPageNode: Record<string, any> = {
    '@type': selectedProduct ? 'ItemPage' : 'CollectionPage',
    '@id': `${canonicalUrl}#webpage`,
    url: canonicalUrl,
    name: pageTitle,
    description: metaDescription,
    isPartOf: { '@id': `${cleanOrigin}/#website` },
    about: { '@id': `${storeBaseUrl}#store` },
  };

  const graph: Array<Record<string, any>> = [
    websiteNode,
    webPageNode,
    storeNode,
    {
      '@type': 'BreadcrumbList',
      itemListElement: breadcrumbItems,
    },
  ];

  if (selectedProduct) {
    webPageNode.mainEntity = { '@id': `${canonicalUrl}#product` };
    graph.push(
      buildProductSchemaNode(
        selectedProduct,
        store,
        storeBaseUrl,
        currencyCode,
        canonicalUrl,
        cleanOrigin
      )
    );
  } else {
    const catalogProducts = (
      activeCategoryObj
        ? activeProducts.filter((p) => p.categoryId === activeCategoryObj.id)
        : activeProducts
    ).slice(0, 50);

    const itemListNode: Record<string, any> = {
      '@type': 'ItemList',
      '@id': `${canonicalUrl}#catalog`,
      name: activeCategoryObj
        ? `${activeCategoryObj.name} – ${businessName}`
        : `Catálogo de ${businessName}`,
      numberOfItems: catalogProducts.length,
      itemListElement: catalogProducts.map((prod, idx) => {
        const prodPath = `${storeBaseUrl}/${encodeURIComponent(prod.id)}`;
        return {
          '@type': 'ListItem',
          position: idx + 1,
          item: buildProductSchemaNode(prod, store, storeBaseUrl, currencyCode, prodPath, cleanOrigin),
        };
      }),
    };

    webPageNode.mainEntity = { '@id': `${canonicalUrl}#catalog` };
    graph.push(itemListNode);
  }

  return {
    title: pageTitle,
    description: metaDescription,
    keywords: keywordsString,
    robots: 'index, follow',
    canonicalUrl,
    faviconUrl: customDomainFaviconUrl,
    ogType: selectedProduct ? 'product' : 'website',
    ogTitle: pageTitle,
    ogDescription: metaDescription,
    ogSiteName: siteBrandName,
    ogUrl: canonicalUrl,
    ogLocale: locale,
    ogImage: primaryImage,
    productPriceAmount,
    productPriceCurrency,
    twitterCard: primaryImage ? 'summary_large_image' : 'summary',
    twitterTitle: pageTitle,
    twitterDescription: metaDescription,
    twitterImage: primaryImage,
    twitterSite: twitterHandle,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': graph,
    },
  };
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function injectSeoIntoHtml(html: string, seo: StoreSeoPayload): string {
  // Remove static fallback tags so there are never duplicate SEO/OG tags
  // Keep platform <link rel="icon"> on platform/subdomain hosts, and replace it on custom domains
  let cleaned = html
    .replace(/<title>[\s\S]*?<\/title>\s*/gi, '')
    .replace(/<meta\s+name="(?:description|keywords|robots|twitter:[^"]+)"[^>]*>\s*/gi, '')
    .replace(/<meta\s+property="(?:og:[^"]+|product:price:[^"]+)"[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '')
    .replace(/<script\s+type="application\/ld\+json"[^>]*id="lidini-store-jsonld"[^>]*>[\s\S]*?<\/script>\s*/gi, '');

  if (seo.faviconUrl) {
    cleaned = cleaned.replace(
      /<link\b[^>]*\brel=["'](?:icon|shortcut icon|apple-touch-icon)["'][^>]*>\s*/gi,
      ''
    );
  }

  const lines: string[] = [
    `<title>${escapeHtmlText(seo.title)}</title>`,
    `<meta name="robots" content="${escapeHtmlAttr(seo.robots || 'index, follow')}" />`,
    `<meta name="description" content="${escapeHtmlAttr(seo.description)}" />`,
  ];

  if (seo.faviconUrl) {
    const iconType = inferIconMimeType(seo.faviconUrl);
    const typeAttr = iconType ? ` type="${iconType}"` : '';
    lines.push(`<link rel="icon"${typeAttr} href="${escapeHtmlAttr(seo.faviconUrl)}" />`);
    lines.push(`<link rel="shortcut icon"${typeAttr} href="${escapeHtmlAttr(seo.faviconUrl)}" />`);
    lines.push(`<link rel="apple-touch-icon" href="${escapeHtmlAttr(seo.faviconUrl)}" />`);
  }

  if (seo.keywords) {
    lines.push(`<meta name="keywords" content="${escapeHtmlAttr(seo.keywords)}" />`);
  }

  lines.push(`<link rel="canonical" href="${escapeHtmlAttr(seo.canonicalUrl)}" />`);

  // OpenGraph
  lines.push(`<meta property="og:type" content="${escapeHtmlAttr(seo.ogType)}" />`);
  lines.push(`<meta property="og:site_name" content="${escapeHtmlAttr(seo.ogSiteName)}" />`);
  lines.push(`<meta property="og:title" content="${escapeHtmlAttr(seo.ogTitle)}" />`);
  lines.push(`<meta property="og:description" content="${escapeHtmlAttr(seo.ogDescription)}" />`);
  lines.push(`<meta property="og:url" content="${escapeHtmlAttr(seo.ogUrl)}" />`);
  lines.push(`<meta property="og:locale" content="${escapeHtmlAttr(seo.ogLocale)}" />`);

  if (seo.ogImage) {
    lines.push(`<meta property="og:image" content="${escapeHtmlAttr(seo.ogImage)}" />`);
    lines.push(`<meta property="og:image:alt" content="${escapeHtmlAttr(seo.ogTitle)}" />`);
  }
  if (seo.productPriceAmount && seo.productPriceCurrency) {
    lines.push(
      `<meta property="product:price:amount" content="${escapeHtmlAttr(seo.productPriceAmount)}" />`
    );
    lines.push(
      `<meta property="product:price:currency" content="${escapeHtmlAttr(seo.productPriceCurrency)}" />`
    );
  }

  // Twitter / X Cards
  lines.push(`<meta name="twitter:card" content="${escapeHtmlAttr(seo.twitterCard)}" />`);
  lines.push(`<meta name="twitter:title" content="${escapeHtmlAttr(seo.twitterTitle)}" />`);
  lines.push(
    `<meta name="twitter:description" content="${escapeHtmlAttr(seo.twitterDescription)}" />`
  );
  if (seo.twitterImage) {
    lines.push(`<meta name="twitter:image" content="${escapeHtmlAttr(seo.twitterImage)}" />`);
  }
  if (seo.twitterSite) {
    lines.push(`<meta name="twitter:site" content="${escapeHtmlAttr(seo.twitterSite)}" />`);
  }

  // Schema.org JSON-LD (escape "<" to prevent closing </script> injection)
  const jsonLdString = JSON.stringify(seo.jsonLd).replace(/</g, '\\u003c');
  lines.push(
    `<script type="application/ld+json" id="lidini-store-jsonld">${jsonLdString}</script>`
  );

  const injection = `    ${lines.join('\n    ')}\n  </head>`;
  return cleaned.replace(/<\/head>/i, injection);
}

export function injectNoIndexIntoHtml(
  html: string,
  options: { title: string; description?: string; canonicalUrl?: string }
): string {
  const cleaned = html
    .replace(/<title>[\s\S]*?<\/title>\s*/gi, '')
    .replace(/<meta\s+name="(?:description|keywords|robots|twitter:[^"]+)"[^>]*>\s*/gi, '')
    .replace(/<meta\s+property="(?:og:[^"]+|product:price:[^"]+)"[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '')
    .replace(/<script\s+type="application\/ld\+json"[^>]*id="lidini-store-jsonld"[^>]*>[\s\S]*?<\/script>\s*/gi, '');

  const lines: string[] = [
    `<title>${escapeHtmlText(options.title)}</title>`,
    `<meta name="robots" content="noindex, nofollow" />`,
  ];

  if (options.description) {
    lines.push(`<meta name="description" content="${escapeHtmlAttr(options.description)}" />`);
  }
  if (options.canonicalUrl) {
    lines.push(`<link rel="canonical" href="${escapeHtmlAttr(options.canonicalUrl)}" />`);
  }

  const injection = `    ${lines.join('\n    ')}\n  </head>`;
  return cleaned.replace(/<\/head>/i, injection);
}
