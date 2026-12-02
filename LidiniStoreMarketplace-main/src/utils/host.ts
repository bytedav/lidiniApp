export const PLATFORM_APEX_HOSTS = new Set(['lidini.com', 'www.lidini.com']);

export const PLATFORM_RESERVED_SUBDOMAINS = new Set([
  'web',
  'app',
  'www',
  'admin',
  'api',
  'cdn',
  'mail',
  'smtp',
  'static',
  'assets',
  'docs',
  'blog',
  'status',
]);

export function normalizeHostname(rawHost?: string | null): string {
  if (!rawHost || typeof rawHost !== 'string') return '';
  const first = rawHost.split(',')[0].trim().toLowerCase();
  const withoutPort = first.replace(/:\d+$/, '');
  return withoutPort.replace(/\.+$/, '');
}

export function isPlatformRootHost(rawHost?: string | null): boolean {
  const host = normalizeHostname(rawHost);
  return PLATFORM_APEX_HOSTS.has(host);
}

export function isPreviewOrLocalHost(rawHost?: string | null): boolean {
  const host = normalizeHostname(rawHost);
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.endsWith('.run.app')
  ) {
    return true;
  }
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
}

export function extractLidiniSubdomainSlug(rawHost?: string | null): string | null {
  const host = normalizeHostname(rawHost);
  const suffix = '.lidini.com';
  if (!host.endsWith(suffix)) return null;
  const sub = host.slice(0, -suffix.length);
  if (!sub || sub.includes('.') || PLATFORM_RESERVED_SUBDOMAINS.has(sub)) {
    return null;
  }
  return sub;
}

export function isPlatformInfraSubdomain(rawHost?: string | null): boolean {
  const host = normalizeHostname(rawHost);
  const suffix = '.lidini.com';
  if (!host.endsWith(suffix)) return false;
  const sub = host.slice(0, -suffix.length);
  if (!sub) return false;
  const firstLabel = sub.split('.')[0];
  return PLATFORM_RESERVED_SUBDOMAINS.has(firstLabel);
}

/**
 * Returns true when the hostname is NOT one of the primary/preview hosts
 * (lidini.com, www.lidini.com, localhost, 127.0.0.1, *.run.app), meaning it is
 * a store subdomain (<slug>.lidini.com) or custom domain (e.g. test.bytedav.com).
 */
export function isStoreHostDomain(rawHost?: string | null): boolean {
  const host = normalizeHostname(rawHost);
  if (!host) return false;
  if (isPreviewOrLocalHost(host)) return false;
  if (isPlatformRootHost(host)) return false;
  return true;
}

/**
 * Returns true only when the hostname is a merchant's own connected custom domain
 * (e.g. catalogo.kaelos.com), excluding *.lidini.com subdomains, platform root, and preview hosts.
 */
export function isCustomStoreDomain(rawHost?: string | null): boolean {
  const host = normalizeHostname(rawHost);
  if (!isStoreHostDomain(host)) return false;
  return !host.endsWith('.lidini.com');
}
