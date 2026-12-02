import { getEnvUrls, parseHostHeader, type HostGroup } from '../../lib/hostConfig';

const ACCOUNTS_ROUTES = new Set([
  '/signin',
  '/login',
  '/register',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/authorize',
  '/oauth/authorize',
  '/consent',
  '/settings',
  '/auth/callback',
  '/auth/confirm',
  '/auth/recovery',
  '/auth/invite',
  '/auth/email-change',
]);

export function getClientHostGroup(): HostGroup {
  if (typeof window === 'undefined') return 'preview';
  const parsed = parseHostHeader(window.location.host);
  if (parsed.group !== 'preview') {
    return parsed.group;
  }

  const params = new URLSearchParams(window.location.search);
  const override = params.get('preview_group');
  if (override === 'accounts' || override === 'app' || override === 'admin') {
    return override;
  }

  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  if (ACCOUNTS_ROUTES.has(pathname.toLowerCase()) || pathname.toLowerCase().startsWith('/auth/')) {
    return 'accounts';
  }
  if (
    pathname === '/' &&
    (params.has('token_hash') ||
      params.has('error_code') ||
      window.location.hash.includes('access_token='))
  ) {
    return 'accounts';
  }
  return 'preview';
}

export function getClientPlatformUrls() {
  if (typeof window === 'undefined') {
    return getEnvUrls();
  }
  return getEnvUrls(window.location.origin);
}

export function isStrictOidcClientHost(): boolean {
  const g = getClientHostGroup();
  return g === 'app' || g === 'admin';
}

export function buildOidcLoginRedirectHref(group: 'app' | 'admin', nextPath?: string, reauth = false): string {
  const url = new URL('/api/auth/oidc/login', window.location.origin);
  if (group === 'admin') {
    url.searchParams.set('target', 'admin');
  }
  if (nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//')) {
    url.searchParams.set('next', nextPath);
  }
  if (reauth) {
    url.searchParams.set('reauth', '1');
  }
  return url.toString();
}
