import type { NextFunction, Request, Response } from 'express';
import {
  classifyHost,
  LIDINI_ROOT_DOMAIN,
  normalizeHost,
  type HostClassification,
} from '../../../lib/reserved';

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

/**
 * Middleware ligero de clasificación por Host (fase sin conexión a Cloudflare).
 * Adjunta `resolvedHost` en `req.locals` y rechaza subdominios multi-nivel inválidos (a.b.lidini.com).
 * No realiza llamadas externas ni bloquea hosts locales o de vista previa.
 */
export function createHostResolutionMiddleware(options?: { rootDomain?: string }) {
  const rootDomain = options?.rootDomain || LIDINI_ROOT_DOMAIN;

  return (req: Request, res: Response, next: NextFunction) => {
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    const context = resolveRequestHost(rawHost, rootDomain);
    (res.locals as Record<string, unknown>).resolvedHost = context;

    if (context.classification.kind === 'invalid_subdomain') {
      return res.status(404).send('Subdominio no encontrado');
    }

    return next();
  };
}
