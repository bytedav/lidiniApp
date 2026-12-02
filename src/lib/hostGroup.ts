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
  const loginPath = group === 'admin' ? '/api/admin/oidc/login' : '/api/auth/oidc/login';
  const url = new URL(loginPath, window.location.origin);
  if (nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//')) {
    url.searchParams.set('next', nextPath);
  }
  if (reauth && group === 'admin') {
    url.searchParams.set('reauth', '1');
  }
  return url.toString();
}

const OIDC_BOUNCE_WINDOW_MS = 15_000;
const OIDC_BOUNCE_MAX_ATTEMPTS = 2;

export function tryConsumeAutoOidcRedirectBudget(group: 'app' | 'admin'): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const key = `lidini_oidc_bounce_${group}`;
    const raw = window.sessionStorage.getItem(key);
    const now = Date.now();
    let count = 0;
    let ts = now;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.ts === 'number' && now - parsed.ts < OIDC_BOUNCE_WINDOW_MS) {
        count = typeof parsed.count === 'number' ? parsed.count : 0;
        ts = parsed.ts;
      }
    }
    if (count >= OIDC_BOUNCE_MAX_ATTEMPTS) {
      return false;
    }
    window.sessionStorage.setItem(key, JSON.stringify({ count: count + 1, ts }));
    return true;
  } catch {
    return true;
  }
}

export function resetAutoOidcRedirectBudget(group: 'app' | 'admin'): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(`lidini_oidc_bounce_${group}`);
  } catch {}
}
