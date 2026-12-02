import type { Store, Product } from '../types/store.ts';
import { buildStoreSeoPayload, inferIconMimeType } from './seoPayload.ts';

interface ClientSeoParams {
  store: Store;
  selectedCategory?: string;
  selectedProduct?: Product | null;
  isHostScoped?: boolean;
  isCustomDomain?: boolean;
}

function upsertMeta(attrName: 'name' | 'property', attrValue: string, content?: string | null) {
  if (typeof document === 'undefined') return;
  const selector = `meta[${attrName}="${attrValue}"]`;
  const existing = document.head.querySelector(selector) as HTMLMetaElement | null;
  const clean = (content || '').trim();

  if (!clean) {
    if (existing) existing.remove();
    return;
  }

  if (existing) {
    existing.setAttribute('content', clean);
  } else {
    const meta = document.createElement('meta');
    meta.setAttribute(attrName, attrValue);
    meta.setAttribute('content', clean);
    document.head.appendChild(meta);
  }
}

function upsertLink(rel: string, href?: string | null) {
  if (typeof document === 'undefined') return;
  const selector = `link[rel="${rel}"]`;
  const existing = document.head.querySelector(selector) as HTMLLinkElement | null;
  const clean = (href || '').trim();

  if (!clean) {
    if (existing) existing.remove();
    return;
  }

  if (existing) {
    existing.setAttribute('href', clean);
  } else {
    const link = document.createElement('link');
    link.setAttribute('rel', rel);
    link.setAttribute('href', clean);
    document.head.appendChild(link);
  }
}

function upsertCustomDomainFavicon(href?: string | null) {
  if (typeof document === 'undefined') return;
  const clean = (href || '').trim();
  if (!clean) return;

  const iconType = inferIconMimeType(clean);
  const rels = ['icon', 'shortcut icon', 'apple-touch-icon'] as const;

  for (const rel of rels) {
    const existingList = document.head.querySelectorAll(`link[rel="${rel}"]`);
    existingList.forEach((node) => node.remove());

    const link = document.createElement('link');
    link.setAttribute('rel', rel);
    if (rel !== 'apple-touch-icon' && iconType) {
      link.setAttribute('type', iconType);
    }
    link.setAttribute('href', clean);
    document.head.appendChild(link);
  }
}

function upsertJsonLd(id: string, payload: Record<string, any>) {
  if (typeof document === 'undefined') return;
  let script = document.head.querySelector(
    `script#${id}[type="application/ld+json"]`
  ) as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.type = 'application/ld+json';
    script.id = id;
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(payload);
}

export function applyStoreSeo({
  store,
  selectedCategory = 'all',
  selectedProduct = null,
  isHostScoped = false,
  isCustomDomain = false,
}: ClientSeoParams) {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !store) return;

  const seo = buildStoreSeoPayload({
    store,
    selectedCategory,
    selectedProduct,
    origin: window.location.origin,
    pathname: window.location.pathname,
    search: window.location.search,
    isHostScoped,
    isCustomDomain,
  });

  document.title = seo.title;

  if (seo.faviconUrl) {
    upsertCustomDomainFavicon(seo.faviconUrl);
  }

  upsertMeta('name', 'robots', seo.robots || 'index, follow');
  upsertMeta('name', 'description', seo.description);
  upsertMeta('name', 'keywords', seo.keywords);
  upsertLink('canonical', seo.canonicalUrl);

  // OpenGraph
  upsertMeta('property', 'og:type', seo.ogType);
  upsertMeta('property', 'og:title', seo.ogTitle);
  upsertMeta('property', 'og:description', seo.ogDescription);
  upsertMeta('property', 'og:site_name', seo.ogSiteName);
  upsertMeta('property', 'og:url', seo.ogUrl);
  upsertMeta('property', 'og:locale', seo.ogLocale);
  upsertMeta('property', 'og:image', seo.ogImage);
  upsertMeta('property', 'og:image:alt', seo.ogImage ? seo.ogTitle : null);
  upsertMeta('property', 'product:price:amount', seo.productPriceAmount);
  upsertMeta('property', 'product:price:currency', seo.productPriceCurrency);

  // Twitter / X Cards
  upsertMeta('name', 'twitter:card', seo.twitterCard);
  upsertMeta('name', 'twitter:title', seo.twitterTitle);
  upsertMeta('name', 'twitter:description', seo.twitterDescription);
  upsertMeta('name', 'twitter:image', seo.twitterImage);
  upsertMeta('name', 'twitter:site', seo.twitterSite);

  // Schema.org JSON-LD
  upsertJsonLd('lidini-store-jsonld', seo.jsonLd);
}

export function applyNoIndexSeo(title: string) {
  if (typeof document === 'undefined') return;
  document.title = title;
  upsertMeta('name', 'robots', 'noindex, nofollow');
  upsertLink('canonical', null);
  const jsonLd = document.head.querySelector('script#lidini-store-jsonld[type="application/ld+json"]');
  if (jsonLd) jsonLd.remove();
}
