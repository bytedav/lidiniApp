import type express from 'express';
import { getEnvUrls, parseHostHeader, type HostGroup } from '../../lib/hostConfig';
import { isHttpsRequest } from '../modules/oidc/oidcService';

const STATIC_OR_VITE_PREFIXES = [
  '/assets/',
  '/uploads/',
  '/@vite/',
  '/@fs/',
  '/@id/',
  '/@react-refresh',
  '/src/',
  '/node_modules/',
  '/dev-dist/',
];

const STATIC_ROOT_FILES = new Set([
  '/favicon.ico',
  '/icon.svg',
  '/apple-touch-icon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/manifest.webmanifest',
  '/sw.js',
  '/sw-push.js',
  '/registerSW.js',
  '/robots.txt',
  '/sitemap.xml',
]);

function isStaticAssetPath(pathname: string): boolean {
  if (STATIC_ROOT_FILES.has(pathname)) return true;
  if (/^\/workbox-[^/]+\.js$/i.test(pathname)) return true;
  if (STATIC_OR_VITE_PREFIXES.some((p) => pathname.startsWith(p))) return true;
  if (/\.(?:js|mjs|css|map|png|jpg|jpeg|webp|svg|ico|woff2?|ttf|eot|json)$/i.test(pathname)) {
    // No confundir /.well-known/*.json ni /api/* con assets estáticos
    if (!pathname.startsWith('/api/') && !pathname.startsWith('/.well-known/')) {
      return true;
    }
  }
  return false;
}

const ACCOUNTS_ALLOWED_UI_PATHS = new Set([
  '/',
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

function isAccountsPathAllowed(pathname: string): boolean {
  if (ACCOUNTS_ALLOWED_UI_PATHS.has(pathname)) return true;
  if (pathname === '/.well-known/openid-configuration') return true;
  if (pathname === '/oauth/end_session') return true;
  if (pathname.startsWith('/api/idp/')) return true;
  if (pathname.startsWith('/api/storefront/v1/oauth/')) return true;
  if (pathname.startsWith('/api/auth/google/')) return true;
  if (pathname === '/api/auth/oauth/callback') return true;
  if (pathname === '/api/app-version') return true;
  return false;
}

function isAdminPathAllowed(pathname: string): boolean {
  if (pathname === '/' || pathname === '/admin' || pathname.startsWith('/admin/')) return true;
  if (pathname.startsWith('/api/admin/oidc/')) return true;
  if (pathname === '/api/admin' || pathname.startsWith('/api/admin/')) return true;
  if (
    pathname === '/api/app-version' ||
    pathname === '/api/saas/config' ||
    pathname === '/api/plans' ||
    pathname === '/api/rubros' ||
    pathname === '/api/news' ||
    pathname === '/api/feedbacks' ||
    pathname.startsWith('/api/media/') ||
    pathname.startsWith('/api/r2/')
  ) {
    return true;
  }
  return false;
}

function isAppBlockedPath(pathname: string): boolean {
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return true;
  if (pathname === '/api/admin' || pathname.startsWith('/api/admin/')) return true;
  if (pathname.startsWith('/api/admin/oidc/')) return true;
  if (
    pathname === '/signin' ||
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/signup' ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password' ||
    pathname === '/verify-email' ||
    pathname === '/authorize' ||
    pathname === '/consent' ||
    pathname === '/settings' ||
    pathname === '/mcp' ||
    pathname.startsWith('/mcp/') ||
    pathname === '/api/mcp' ||
    pathname.startsWith('/api/mcp/') ||
    pathname.startsWith('/oauth/') ||
    pathname.startsWith('/webhooks/') ||
    pathname.startsWith('/api/webhooks/') ||
    pathname.startsWith('/api/storefront/v1/') ||
    pathname.startsWith('/.well-known/') ||
    pathname.startsWith('/api/idp/') ||
    pathname.startsWith('/api/oauth/')
  ) {
    return true;
  }
  return false;
}

const API_HOST_ALLOWED_PREFIXES = [
  '/api/oauth/',
  '/api/mcp',
  '/api/storefront/',
  '/api/webhooks/',
  '/api/orders',
  '/api/visits',
  '/api/chatbot/webhook',
  '/api/payments/mercadopago/oauth/callback',
  '/api/app-version',
];

function isAllowedApiSubdomainPath(cleanPath: string): boolean {
  return (
    cleanPath === '/.well-known/openid-configuration' ||
    cleanPath.startsWith('/.well-known/oauth-protected-resource') ||
    cleanPath.startsWith('/.well-known/oauth-authorization-server') ||
    API_HOST_ALLOWED_PREFIXES.some((prefix) =>
      prefix.endsWith('/') ? cleanPath.startsWith(prefix) : cleanPath === prefix || cleanPath.startsWith(`${prefix}/`)
    )
  );
}

export function requireHostGroups(allowed: readonly HostGroup[]): express.RequestHandler {
  const allowedSet = new Set<HostGroup>(allowed);
  return (req, res, next) => {
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    const hostCtx = parseHostHeader(rawHost);
    if (!allowedSet.has(hostCtx.group)) {
      return res.status(404).json({
        success: false,
        error: 'Ruta no disponible en este servicio.',
      });
    }
    return next();
  };
}

function applySecurityHeadersForGroup(
  req: express.Request,
  res: express.Response,
  group: HostGroup
) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (isHttpsRequest(req)) {
    res.setHeader(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains; preload'
    );
  }

  // En accounts.* y admin.* aplicamos X-Frame-Options=DENY + CSP estricta (sin romper el iframe de AI Studio preview)
  if (group === 'accounts' || group === 'admin') {
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "base-uri 'self'",
        "object-src 'none'",
        "frame-ancestors 'none'",
        "form-action 'self' https:",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' data: https://fonts.gstatic.com",
        "img-src 'self' data: blob: https:",
        "connect-src 'self' https: wss:",
      ].join('; ')
    );
  }
}

function rewriteApiSubdomainUrl(req: express.Request): boolean {
  const url = req.url || '/';
  const qIdx = url.indexOf('?');
  const rawPath = qIdx === -1 ? url : url.slice(0, qIdx);
  const querySuffix = qIdx === -1 ? '' : url.slice(qIdx);
  const cleanPath = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : rawPath;

  if (cleanPath === '/mcp' || cleanPath.startsWith('/mcp/')) {
    req.url = `/api${cleanPath}${querySuffix}`;
    return true;
  }
  if (cleanPath.startsWith('/oauth/')) {
    req.url = `/api${cleanPath}${querySuffix}`;
    return true;
  }
  if (cleanPath.startsWith('/webhooks/')) {
    req.url = `/api${cleanPath}${querySuffix}`;
    return true;
  }
  if (cleanPath.startsWith('/storefront/')) {
    req.url = `/api${cleanPath}${querySuffix}`;
    return true;
  }
  if (cleanPath === '/orders' || cleanPath.startsWith('/orders/')) {
    req.url = `/api${cleanPath}${querySuffix}`;
    return true;
  }
  if (cleanPath === '/visits') {
    req.url = `/api${cleanPath}${querySuffix}`;
    return true;
  }
  if (isAllowedApiSubdomainPath(cleanPath)) {
    return true;
  }
  return false;
}

/**
 * Middleware de separación por subdominios (adaptado para Express + Vite SPA):
 * - Lee Host / X-Forwarded-Host ignorando puerto y `www.`
 * - Reescribe internamente rutas técnicas en `api.*` (`/mcp` -> `/api/mcp`, `/oauth/*` -> `/api/oauth/*`)
 * - Bloquea acceso cruzado con HTTP 404 entre `accounts.*`, `app.*`, `admin.*`, `api.*` y storefronts
 * - Mantiene `preview` (*.run.app / localhost:3000) operativo dentro del entorno AI Studio
 */
export function createHostRouterMiddleware(): express.RequestHandler {
  return (req, res, next) => {
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    const hostCtx = parseHostHeader(rawHost);
    const group = hostCtx.group;

    (res.locals as Record<string, unknown>).hostContext = hostCtx;
    (res.locals as Record<string, unknown>).hostGroup = group;
    res.setHeader('X-Lidini-Host-Group', group);

    applySecurityHeadersForGroup(req, res, group);

    const pathname =
      req.path.length > 1 ? req.path.replace(/\/+$/, '') : req.path || '/';

    if (group === 'preview') {
      return next();
    }

    if (group === 'api') {
      const allowedApi = rewriteApiSubdomainUrl(req);
      if (!allowedApi) {
        return res.status(404).json({
          success: false,
          error: 'Ruta no disponible.',
        });
      }
      return next();
    }

    if (isStaticAssetPath(pathname)) {
      return next();
    }

    if (group === 'accounts') {
      if (!isAccountsPathAllowed(pathname)) {
        if (pathname.startsWith('/api/')) {
          return res.status(404).json({
            success: false,
            error: 'Ruta no disponible.',
          });
        }
        return res.status(404).type('html').send(render404Html());
      }
      return next();
    }

    if (group === 'admin') {
      if (!isAdminPathAllowed(pathname)) {
        if (pathname.startsWith('/api/')) {
          return res.status(404).json({
            success: false,
            error: 'Ruta no disponible.',
          });
        }
        return res.status(404).type('html').send(render404Html());
      }
      return next();
    }

    if (group === 'app') {
      if (isAppBlockedPath(pathname)) {
        if (pathname.startsWith('/api/') || pathname.startsWith('/.well-known/')) {
          return res.status(404).json({
            success: false,
            error: 'Ruta no disponible.',
          });
        }
        return res.status(404).type('html').send(render404Html());
      }

      return next();
    }

    // Storefronts (*.lidini.com o dominio propio) no deben exponer paneles internos ni IdP/admin APIs
    if (
      pathname.startsWith('/admin') ||
      pathname.startsWith('/dashboard') ||
      pathname.startsWith('/api/admin') ||
      pathname.startsWith('/api/idp/') ||
      pathname.startsWith('/api/oauth/') ||
      pathname === '/signin' ||
      pathname === '/register' ||
      pathname === '/authorize' ||
      pathname === '/consent'
    ) {
      if (pathname.startsWith('/api/')) {
        return res.status(404).json({ success: false, error: 'Ruta API no encontrada' });
      }
      return res.status(404).type('html').send(render404Html());
    }

    return next();
  };
}

function render404Html(): string {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Página no encontrada · Lidini</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #0f172a; color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 24px; }
    .box { max-width: 440px; width: 100%; background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 28px; text-align: center; }
    .code { font-size: 13px; letter-spacing: 0.08em; color: #34d399; font-weight: 700; margin-bottom: 8px; }
    h1 { font-size: 20px; margin: 0 0 10px; }
    p { font-size: 14px; color: #94a3b8; margin: 0; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="box">
    <div class="code">404</div>
    <h1>Página no encontrada</h1>
    <p>Esta dirección no está disponible aquí.</p>
  </div>
</body>
</html>`;
}
