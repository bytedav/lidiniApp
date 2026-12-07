import type { PrismaClient } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import {
  classifyHost,
  LIDINI_ROOT_DOMAIN,
  normalizeHost,
  type HostClassification,
} from '../../../lib/reserved';
import { resolveHostToStore } from './domainsService';

export interface ResolvedHostContext {
  normalizedHost: string;
  classification: HostClassification;
  isPlatformPreviewHost: boolean;
}

const PREVIEW_HOST_SUFFIXES = ['.run.app', '.aistudio.dev', '.web.app', '.firebaseapp.com'];

export function isPreviewOrLocalHost(normalizedHost: string): boolean {
  if (!normalizedHost) return true;
  if (normalizedHost === 'localhost' || normalizedHost === '127.0.0.1' || normalizedHost === '0.0.0.0') {
    return true;
  }
  return PREVIEW_HOST_SUFFIXES.some((suffix) => normalizedHost.endsWith(suffix));
}

export function resolveRequestHost(
  rawHostHeader: string | undefined,
  rootDomain: string = LIDINI_ROOT_DOMAIN
): ResolvedHostContext {
  const normalizedHost = normalizeHost(rawHostHeader || '');
  const isPlatformPreviewHost = isPreviewOrLocalHost(normalizedHost);
  const classification = isPlatformPreviewHost
    ? { kind: 'root' as const, host: normalizedHost }
    : classifyHost(normalizedHost, rootDomain);

  return {
    normalizedHost,
    classification,
    isPlatformPreviewHost,
  };
}

export function resolvePublicWebRedirectUrl(
  rootDomain: string = LIDINI_ROOT_DOMAIN
): string {
  const explicitWeb = String(process.env.PUBLIC_WEB_URL || '').trim().replace(/\/+$/, '');
  if (explicitWeb) return explicitWeb;

  const publicAppUrl = String(process.env.PUBLIC_APP_URL || '').trim();
  if (publicAppUrl) {
    try {
      const parsed = new URL(publicAppUrl);
      const host = parsed.hostname.toLowerCase();
      if (host && !isPreviewOrLocalHost(host)) {
        const baseHost = host.replace(/^(?:www|app|web)\./, '');
        const portSuffix = parsed.port ? `:${parsed.port}` : '';
        return `${parsed.protocol}//web.${baseHost}${portSuffix}`;
      }
    } catch {
      // fallback below
    }
  }

  return `https://web.${rootDomain}`;
}

/**
 * Middleware de resolución por Host:
 * - Rechaza subdominios multi-nivel inválidos (a.b.lidini.com) con 404.
 * - Redirige la raíz lidini.com/ (y www.lidini.com/) hacia PUBLIC_WEB_URL o https://web.<rootDomain>.
 * - Permite hosts reservados (app, web, origin, connect, orders, wa, cdn...).
 * - Resuelve subdominios de tienda (*.lidini.com) y dominios propios contra store_domains.
 */
export function createHostResolutionMiddleware(options?: {
  rootDomain?: string;
  prisma?: PrismaClient;
}) {
  const rootDomain = options?.rootDomain || LIDINI_ROOT_DOMAIN;
  const prisma = options?.prisma;

  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
      const context = resolveRequestHost(rawHost, rootDomain);
      (res.locals as Record<string, unknown>).resolvedHost = context;

      if (context.classification.kind === 'invalid_subdomain') {
        return res.status(404).send('Subdominio no encontrado');
      }

      if (context.isPlatformPreviewHost) {
        return next();
      }

      const isApiOrAsset =
        req.path.startsWith('/api/') ||
        req.path.startsWith('/assets/') ||
        req.path.startsWith('/uploads/');

      if (
        !isApiOrAsset &&
        req.method === 'GET' &&
        req.path === '/' &&
        (context.classification.kind === 'root' ||
          (context.classification.kind === 'reserved_subdomain' &&
            context.classification.subdomain === 'www'))
      ) {
        return res.redirect(302, resolvePublicWebRedirectUrl(rootDomain));
      }

      if (
        prisma &&
        !isApiOrAsset &&
        (context.classification.kind === 'store_subdomain' ||
          context.classification.kind === 'custom_domain')
      ) {
        const resolved = await resolveHostToStore(prisma, context.normalizedHost);
        if (
          (resolved.kind === 'store_subdomain' || resolved.kind === 'custom_domain') &&
          resolved.found &&
          resolved.storeSlug
        ) {
          (res.locals as Record<string, unknown>).resolvedStore = resolved;
          res.setHeader('X-Lidini-Store-Slug', resolved.storeSlug);
          return next();
        }
        return res.status(404).send('Tienda no encontrada');
      }

      return next();
    } catch {
      return next();
    }
  };
}
