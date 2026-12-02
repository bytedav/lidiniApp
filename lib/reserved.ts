export const LIDINI_ROOT_DOMAIN = 'lidini.com';

export const RESERVED: ReadonlySet<string> = new Set([
  'accounts',
  'app',
  'web',
  'www',
  'api',
  'admin',
  'panel',
  'dashboard',
  'proxy',
  'origin',
  'connect',
  'orders',
  'wa',
  'rsend',
  'send',
  'cdn',
  'static',
  'assets',
  'mail',
  'smtp',
  'ns1',
  'ns2',
  'ftp',
  'dev',
  'test',
  'staging',
  'beta',
  'demo',
  'sandbox',
  'lidini',
  'soporte',
  'support',
  'help',
  'ayuda',
  'status',
  'blog',
  'docs',
  'login',
  'signup',
  'register',
  'logout',
  'auth',
  'oauth',
  'callback',
  'settings',
  'billing',
  'checkout',
  'webhook',
  'webhooks',
  '_next',
  'favicon.ico',
  'robots.txt',
  'sitemap.xml',
  'terminos',
  'privacidad',
  'precios',
  'planes',
  'marketplace',
  'explore',
  'explorar',
  'deals',
  'ofertas',
  'categories',
  'categorias',
  'saved',
  'cart',
]);

export interface NameValidationResult {
  valid: boolean;
  normalized: string;
  reason?: 'empty' | 'length' | 'charset' | 'hyphen_edge' | 'double_hyphen' | 'reserved';
  error?: string;
}

export function isReservedName(raw: string): boolean {
  const normalized = String(raw || '').trim().toLowerCase();
  if (!normalized) return false;
  return RESERVED.has(normalized);
}

/**
 * Valida slugs de tienda y subdominios (espacio de nombres compartido).
 * Reglas:
 * - minúsculas
 * - 3 a 30 caracteres
 * - solo a-z, 0-9 y guiones (-)
 * - sin guion al inicio/fin ni guiones dobles (--)
 * - rechaza nombres reservados en RESERVED
 */
export function validarNombre(raw: string): NameValidationResult {
  const normalized = String(raw || '').trim().toLowerCase();

  if (!normalized) {
    return {
      valid: false,
      normalized,
      reason: 'empty',
      error: 'Ingresa un nombre válido.',
    };
  }

  if (RESERVED.has(normalized)) {
    return {
      valid: false,
      normalized,
      reason: 'reserved',
      error: `"${normalized}" es un nombre reservado del sistema.`,
    };
  }

  if (normalized.length < 3 || normalized.length > 30) {
    return {
      valid: false,
      normalized,
      reason: 'length',
      error: 'Debe tener entre 3 y 30 caracteres.',
    };
  }

  if (!/^[a-z0-9-]+$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      reason: 'charset',
      error: 'Solo se permiten letras minúsculas (a-z), números (0-9) y guiones (-).',
    };
  }

  if (normalized.startsWith('-') || normalized.endsWith('-')) {
    return {
      valid: false,
      normalized,
      reason: 'hyphen_edge',
      error: 'No puede comenzar ni terminar con un guion (-).',
    };
  }

  if (normalized.includes('--')) {
    return {
      valid: false,
      normalized,
      reason: 'double_hyphen',
      error: 'No se permiten guiones dobles (--).',
    };
  }

  return {
    valid: true,
    normalized,
  };
}

/**
 * Limpia un texto libre (ej. nombre del negocio) para proponer un slug/subdominio válido.
 */
export function sanitizeSlugCandidate(raw: string, fallbackPrefix = 'tienda'): string {
  const cleaned = String(raw || '')
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
    .replace(/-+$/g, '');

  if (cleaned.length < 3 || RESERVED.has(cleaned)) {
    const safeBase = cleaned && !RESERVED.has(cleaned) ? cleaned : fallbackPrefix;
    const suffix = Date.now().toString(36).slice(-4);
    return `${safeBase.slice(0, 24)}-${suffix}`.replace(/-+/g, '-').replace(/^-|-$/g, '');
  }

  return cleaned;
}

/**
 * Normaliza un header Host o dominio ingresado: minúsculas, sin esquema, sin ruta, sin puerto, sin punto final.
 */
export function normalizeHost(rawHost: string): string {
  let value = String(rawHost || '').trim().toLowerCase();
  if (!value) return '';

  // Si llega una lista separada por comas (ej. X-Forwarded-Host), toma el primer valor
  if (value.includes(',')) {
    value = value.split(',')[0].trim();
  }

  value = value.replace(/^https?:\/\//i, '');
  const slashIdx = value.indexOf('/');
  if (slashIdx !== -1) value = value.slice(0, slashIdx);
  const queryIdx = value.indexOf('?');
  if (queryIdx !== -1) value = value.slice(0, queryIdx);
  const hashIdx = value.indexOf('#');
  if (hashIdx !== -1) value = value.slice(0, hashIdx);

  // Quitar puerto (solo cuando no es IPv6 entre corchetes) y punto final FQDN
  if (!value.startsWith('[')) {
    const colonCount = (value.match(/:/g) || []).length;
    if (colonCount === 1) {
      value = value.replace(/:\d+\.?$/, '');
    }
  }

  // Quitar punto final FQDN
  value = value.replace(/\.+$/, '').trim();
  return value;
}

export interface CustomDomainValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

const IPV4_REGEX = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const DNS_LABEL_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * Valida dominios personalizados del cliente (ej. pedidos.mirestaurante.com).
 * Rechaza lidini.com, *.lidini.com, IPs, localhost, wildcards, esquemas/rutas y formatos inválidos.
 */
export function validarDominioPersonalizado(raw: string): CustomDomainValidationResult {
  const trimmed = String(raw || '').trim().toLowerCase();
  if (!trimmed) {
    return { valid: false, normalized: '', error: 'Ingresa tu dominio personalizado.' };
  }

  if (/\s/.test(trimmed)) {
    return { valid: false, normalized: trimmed, error: 'El dominio no puede contener espacios.' };
  }

  if (trimmed.includes('*')) {
    return { valid: false, normalized: trimmed, error: 'No se permiten dominios comodín (*).' };
  }

  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('/')) {
    return {
      valid: false,
      normalized: normalizeHost(trimmed),
      error: 'Escribe solo el dominio sin https:// ni rutas (ej. pedidos.tunegocio.com).',
    };
  }

  const normalized = normalizeHost(trimmed);

  if (!normalized || normalized.length > 253) {
    return {
      valid: false,
      normalized,
      error: 'El dominio debe tener entre 4 y 253 caracteres.',
    };
  }

  if (normalized.includes(':') || normalized.includes('[') || normalized.includes(']')) {
    return {
      valid: false,
      normalized,
      error: 'No se permiten puertos ni direcciones IPv6.',
    };
  }

  if (IPV4_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'No se permiten direcciones IP. Usa un dominio válido.',
    };
  }

  if (normalized === 'localhost' || normalized.endsWith('.localhost')) {
    return {
      valid: false,
      normalized,
      error: 'No se permite localhost como dominio personalizado.',
    };
  }

  if (normalized === LIDINI_ROOT_DOMAIN || normalized.endsWith(`.${LIDINI_ROOT_DOMAIN}`)) {
    return {
      valid: false,
      normalized,
      error: 'No puedes usar subdominios de lidini.com como dominio personalizado.',
    };
  }

  const labels = normalized.split('.');
  if (labels.length < 2) {
    return {
      valid: false,
      normalized,
      error: 'Ingresa un dominio completo con extensión (ej. pedidos.mirestaurante.com).',
    };
  }

  for (const label of labels) {
    if (!DNS_LABEL_REGEX.test(label)) {
      return {
        valid: false,
        normalized,
        error: 'Formato de dominio inválido. Usa solo letras, números, puntos y guiones.',
      };
    }
  }

  const tld = labels[labels.length - 1];
  if (!/^[a-z]{2,24}$/.test(tld)) {
    return {
      valid: false,
      normalized,
      error: 'La extensión del dominio (.com, .pe, etc.) no es válida.',
    };
  }

  return { valid: true, normalized };
}

export type HostClassification =
  | { kind: 'root'; host: string }
  | { kind: 'reserved_subdomain'; host: string; subdomain: string }
  | { kind: 'store_subdomain'; host: string; subdomain: string }
  | { kind: 'invalid_subdomain'; host: string; subdomain: string }
  | { kind: 'custom_domain'; host: string };

/**
 * Clasifica un Host entrante según las reglas de resolución de Lidini:
 * - lidini.com / localhost / 127.0.0.1 -> root (flujo por slug)
 * - *.lidini.com:
 *   - con puntos internos (a.b.lidini.com) -> invalid_subdomain (404)
 *   - en RESERVED -> reserved_subdomain (pasa a app/web/api...)
 *   - válido -> store_subdomain
 * - cualquier otro host -> custom_domain
 */
export function classifyHost(
  rawHost: string,
  rootDomain: string = LIDINI_ROOT_DOMAIN
): HostClassification {
  const host = normalizeHost(rawHost);
  const root = normalizeHost(rootDomain) || LIDINI_ROOT_DOMAIN;

  if (!host || host === root || host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') {
    return { kind: 'root', host };
  }

  const suffix = `.${root}`;
  if (host.endsWith(suffix)) {
    const sub = host.slice(0, -suffix.length);
    if (!sub || sub.includes('.')) {
      return { kind: 'invalid_subdomain', host, subdomain: sub };
    }
    if (RESERVED.has(sub)) {
      return { kind: 'reserved_subdomain', host, subdomain: sub };
    }
    const validation = validarNombre(sub);
    if (!validation.valid) {
      return { kind: 'invalid_subdomain', host, subdomain: sub };
    }
    return { kind: 'store_subdomain', host, subdomain: validation.normalized };
  }

  return { kind: 'custom_domain', host };
}

export type PrimaryStoreLinkKind = 'custom_domain' | 'store_subdomain' | 'slug';

export interface PrimaryStoreLinkInfo {
  kind: PrimaryStoreLinkKind;
  url: string;
  displayHost: string;
}

/**
 * Resuelve el enlace público prioritario de una tienda en toda la plataforma:
 * 1. Dominio propio activo (ej. https://midominio.com)
 * 2. Subdominio activo (ej. https://mitienda.lidini.com)
 * 3. Enlace con nombre (ej. https://lidini.com/mitienda)
 */
export function resolvePrimaryStoreLink(params: {
  slug?: string | null;
  subdomainEnabled?: boolean;
  subdomain?: string | null;
  customDomains?: Array<{ hostname: string; tipo?: string | null; estado?: string | null }> | null;
  rootDomain?: string;
}): PrimaryStoreLinkInfo {
  const root = normalizeHost(params.rootDomain || LIDINI_ROOT_DOMAIN) || LIDINI_ROOT_DOMAIN;

  const activeCustom = (params.customDomains || []).find(
    (d) =>
      d &&
      String(d.estado || '').trim().toLowerCase() === 'activo' &&
      (!d.tipo || String(d.tipo).trim().toLowerCase() === 'personalizado') &&
      Boolean(normalizeHost(d.hostname))
  );
  if (activeCustom) {
    const host = normalizeHost(activeCustom.hostname);
    return {
      kind: 'custom_domain',
      url: `https://${host}`,
      displayHost: host,
    };
  }

  const cleanSub = String(params.subdomain || params.slug || '').trim().toLowerCase();
  if (params.subdomainEnabled && cleanSub && validarNombre(cleanSub).valid) {
    const subHost = `${cleanSub}.${root}`;
    return {
      kind: 'store_subdomain',
      url: `https://${subHost}`,
      displayHost: subHost,
    };
  }

  const cleanSlug = String(params.slug || '').trim().toLowerCase() || 'tienda';
  const slugPath = `${root}/${encodeURIComponent(cleanSlug)}`;
  return {
    kind: 'slug',
    url: `https://${slugPath}`,
    displayHost: slugPath,
  };
}

export function resolvePrimaryStoreLinkFromDomainRows(
  slug: string | null | undefined,
  rows?: Array<{ hostname: string; tipo?: string | null; estado?: string | null }> | null,
  rootDomain: string = LIDINI_ROOT_DOMAIN
): PrimaryStoreLinkInfo {
  const list = Array.isArray(rows) ? rows : [];
  const activeCustom = list.find(
    (r) => r && r.tipo === 'personalizado' && r.estado === 'activo' && Boolean(normalizeHost(r.hostname))
  );
  const subRow = list.find((r) => r && r.tipo === 'subdominio');
  const root = normalizeHost(rootDomain) || LIDINI_ROOT_DOMAIN;

  let subName: string | undefined = slug ? String(slug).trim().toLowerCase() : undefined;

  if (subRow) {
    const normalizedSubHost = normalizeHost(subRow.hostname);
    if (normalizedSubHost) {
      subName = normalizedSubHost.replace(new RegExp(`\\.${root}$`, 'i'), '');
    }
  }

  return resolvePrimaryStoreLink({
    slug,
    subdomainEnabled: true,
    subdomain: subName,
    customDomains: activeCustom ? [activeCustom] : [],
    rootDomain: root,
  });
}

export function buildStorePublicChildUrl(primaryUrl: string, ...segments: string[]): string {
  const base = String(primaryUrl || '').replace(/\/+$/, '');
  const cleanSegments = segments
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .map((s) => encodeURIComponent(s));
  return cleanSegments.length > 0 ? `${base}/${cleanSegments.join('/')}` : base;
}

