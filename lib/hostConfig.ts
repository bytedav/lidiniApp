export type HostGroup = 'accounts' | 'app' | 'admin' | 'api' | 'storefront' | 'preview';

export interface ParsedHostContext {
  rawHost: string;
  normalizedHost: string;
  hostWithoutWww: string;
  port: string;
  group: HostGroup;
  isLocalhost: boolean;
  isPreview: boolean;
}

const PREVIEW_SUFFIXES = ['.run.app', '.aistudio.dev', '.web.app', '.firebaseapp.com'];

/**
 * Normaliza un header Host o hostname:
 * - Toma el primer valor si viene lista separada por comas (X-Forwarded-Host)
 * - Extrae el puerto por separado
 * - Elimina el prefijo opcional `www.`
 */
export function parseHostHeader(rawHostHeader: string | undefined | null): ParsedHostContext {
  const first = String(rawHostHeader || '')
    .split(',')[0]
    .trim()
    .toLowerCase();

  let hostNoPort = first;
  let port = '';
  if (first && !first.startsWith('[')) {
    const idx = first.lastIndexOf(':');
    if (idx > 0 && /^\d+$/.test(first.slice(idx + 1))) {
      hostNoPort = first.slice(0, idx);
      port = first.slice(idx + 1);
    }
  }
  hostNoPort = hostNoPort.replace(/\.+$/, '');
  const hostWithoutWww = hostNoPort.startsWith('www.') ? hostNoPort.slice(4) : hostNoPort;

  const isLocalSubdomain =
    hostWithoutWww === 'accounts.localhost' ||
    hostWithoutWww === 'app.localhost' ||
    hostWithoutWww === 'admin.localhost' ||
    hostWithoutWww === 'api.localhost';

  const isPlainLocal =
    !hostWithoutWww ||
    hostWithoutWww === 'localhost' ||
    hostWithoutWww === '127.0.0.1' ||
    hostWithoutWww === '0.0.0.0';

  const isPreview =
    isPlainLocal || PREVIEW_SUFFIXES.some((suffix) => hostWithoutWww.endsWith(suffix));

  let group: HostGroup = 'storefront';

  if (
    hostWithoutWww === 'accounts.localhost' ||
    hostWithoutWww.startsWith('accounts.')
  ) {
    group = 'accounts';
  } else if (hostWithoutWww === 'app.localhost' || hostWithoutWww.startsWith('app.')) {
    group = 'app';
  } else if (hostWithoutWww === 'admin.localhost' || hostWithoutWww.startsWith('admin.')) {
    group = 'admin';
  } else if (hostWithoutWww === 'api.localhost' || hostWithoutWww.startsWith('api.')) {
    group = 'api';
  } else if (isPreview) {
    group = 'preview';
  }

  return {
    rawHost: first,
    normalizedHost: hostNoPort,
    hostWithoutWww,
    port,
    group,
    isLocalhost: isLocalSubdomain || isPlainLocal,
    isPreview,
  };
}

export function getEnvUrls(rawOrigin?: string): {
  oauthIssuer: string;
  accountsUrl: string;
  appUrl: string;
  adminUrl: string;
  apiUrl: string;
} {
  const env = typeof process !== 'undefined' && process.env ? process.env : ({} as Record<string, string | undefined>);
  const metaEnv =
    typeof import.meta !== 'undefined' && (import.meta as any).env
      ? ((import.meta as any).env as Record<string, string | undefined>)
      : ({} as Record<string, string | undefined>);

  const pick = (key: string): string => String(env[key] || metaEnv[key] || '').trim().replace(/\/+$/, '');

  if (rawOrigin) {
    try {
      const u = new URL(rawOrigin);
      const parsed = parseHostHeader(u.host);
      if (parsed.isLocalhost && parsed.group !== 'preview') {
        const p = u.port ? `:${u.port}` : ':3000';
        const proto = u.protocol || 'http:';
        return {
          oauthIssuer: pick('OAUTH_ISSUER') || `${proto}//accounts.localhost${p}`,
          accountsUrl: pick('ACCOUNTS_URL') || `${proto}//accounts.localhost${p}`,
          appUrl: pick('NEXT_PUBLIC_APP_URL') || pick('APP_URL') || `${proto}//app.localhost${p}`,
          adminUrl: pick('ADMIN_URL') || `${proto}//admin.localhost${p}`,
          apiUrl: pick('API_URL') || `${proto}//api.localhost${p}`,
        };
      }
      if (parsed.isPreview) {
        return {
          oauthIssuer: pick('OAUTH_ISSUER') || u.origin,
          accountsUrl: pick('ACCOUNTS_URL') || u.origin,
          appUrl: pick('NEXT_PUBLIC_APP_URL') || pick('APP_URL') || u.origin,
          adminUrl: pick('ADMIN_URL') || u.origin,
          apiUrl: pick('API_URL') || u.origin,
        };
      }
    } catch {}
  }

  const oauthIssuer = pick('OAUTH_ISSUER') || 'https://accounts.lidini.com';
  return {
    oauthIssuer,
    accountsUrl: pick('ACCOUNTS_URL') || oauthIssuer,
    appUrl: pick('NEXT_PUBLIC_APP_URL') || pick('APP_URL') || 'https://app.lidini.com',
    adminUrl: pick('ADMIN_URL') || 'https://admin.lidini.com',
    apiUrl: pick('API_URL') || 'https://api.lidini.com',
  };
}

export const FIRST_PARTY_CLIENTS = {
  APP: 'lidini-app',
  ADMIN: 'lidini-admin',
} as const;
