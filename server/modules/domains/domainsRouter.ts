import express from 'express';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import {
  connectCustomDomain,
  getPrimaryStoreUrlForStore,
  getStoreDomainsOverview,
  removeCustomDomain,
  resolveHostToStore,
  setCanonicalRedirectForStore,
  setStoreSubdomain,
  verifyCustomDomain,
} from './domainsService';
import { verifyCloudflareToken } from './cloudflareClient';
import { resolvePublicWebRedirectUrl } from './hostResolution';

import type { StoreInvalidateScope } from '../../chatbot/chatbotRealtime';

export interface DomainsRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: express.Request, res: express.Response) => Promise<any>;
  getCachedStoreSummary: (slugOrId: string) => Promise<any>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreManagerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreOwnerOnly?: (auth: any, storeUserId: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  invalidateStoreLookupCache?: (
    keyOrId?: string,
    scopes?: StoreInvalidateScope[],
    extraAliases?: string[]
  ) => void;
  fetchPublicStorefrontBySlug: (prisma: PrismaClient, cleanSlug: string) => Promise<any>;
}

const subdomainBodySchema = z.object({
  storeSlug: z.string().trim().min(1).max(60),
  enabled: z.boolean(),
  subdomain: z.string().trim().max(40).optional(),
});

const customDomainBodySchema = z.object({
  storeSlug: z.string().trim().min(1).max(60),
  hostname: z.string().trim().min(4).max(253),
});

const canonicalBodySchema = z.object({
  storeSlug: z.string().trim().min(1).max(60),
  canonicalRedirect: z.boolean(),
});

const storeSlugQuerySchema = z.object({
  storeSlug: z.string().trim().min(1).max(60),
});

export function createDomainsRouter(deps: DomainsRouterDeps): express.Router {
  const {
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreManagerOrAdmin,
    isStoreOwnerOnly,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
    fetchPublicStorefrontBySlug,
  } = deps;

  const router = express.Router();

  async function resolveAuthorizedStore(
    req: express.Request,
    res: express.Response,
    rawSlug: string
  ) {
    const cleanSlug = String(rawSlug || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_-]/g, '');
    if (!cleanSlug) {
      res.status(400).json({ success: false, error: 'Falta storeSlug' });
      return null;
    }

    const [store, auth] = await Promise.all([
      getCachedStoreSummary(cleanSlug),
      getVerifiedAuth(req, res),
    ]);

    if (!store) {
      res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      return null;
    }
    if (!auth.authenticated || !auth.user) {
      res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      return null;
    }
    if (!(isStoreManagerOrAdmin || isStoreOwnerOrAdmin)(auth, store.userId, store.id)) {
      res.status(403).json({
        success: false,
        error: 'Acceso denegado: Solo propietarios o administradores pueden configurar dominios.',
      });
      return null;
    }
    if (!auth.isAdmin && isStoreAdminSuspended(store)) {
      res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      return null;
    }
    return { store, auth, cleanSlug };
  }

  // GET /api/domains?storeSlug=...
  router.get('/api/domains', async (req, res) => {
    try {
      const parsed = storeSlugQuerySchema.safeParse(req.query || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Falta storeSlug' });
      }
      const ctx = await resolveAuthorizedStore(req, res, parsed.data.storeSlug);
      if (!ctx) return;

      const overview = await getStoreDomainsOverview(prisma, ctx.store.id, ctx.store.username);
      return res.json({ success: true, ...overview });
    } catch (err: any) {
      console.error('Error in GET /api/domains:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error al cargar dominios',
      });
    }
  });

  // POST /api/domains/subdomain
  router.post('/api/domains/subdomain', async (req, res) => {
    try {
      const parsed = subdomainBodySchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Parámetros inválidos' });
      }
      const ctx = await resolveAuthorizedStore(req, res, parsed.data.storeSlug);
      if (!ctx) return;

      const isOwnerOrPlatformAdmin = isStoreOwnerOnly
        ? isStoreOwnerOnly(ctx.auth, ctx.store.userId)
        : Boolean(
            ctx.auth.isAdmin ||
              ctx.store.userId === ctx.auth.user?.id ||
              ctx.store.userId === ctx.auth.dbUser?.id
          );
      const originClientId = String(req.headers['x-lidini-client-id'] || '').trim() || null;

      const result = await setStoreSubdomain(prisma, {
        storeId: ctx.store.id,
        enabled: parsed.data.enabled,
        requestedName: parsed.data.subdomain,
        isOwnerOrPlatformAdmin,
        originClientId,
        invalidateStoreLookupCache,
      });

      if (!result.ok) {
        return res.status(result.status).json({ success: false, error: result.error });
      }

      return res.json({
        success: true,
        subdomainEnabled: result.subdomainEnabled,
        subdomain: result.subdomain,
        newUsername: result.newUsername,
      });
    } catch (err: any) {
      console.error('Error in POST /api/domains/subdomain:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error al configurar subdominio',
      });
    }
  });

  // POST /api/domains/custom
  router.post('/api/domains/custom', async (req, res) => {
    try {
      const parsed = customDomainBodySchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: 'Ingresa un dominio válido (ej. pedidos.mirestaurante.com).',
        });
      }
      const ctx = await resolveAuthorizedStore(req, res, parsed.data.storeSlug);
      if (!ctx) return;

      const result = await connectCustomDomain(prisma, {
        storeId: ctx.store.id,
        rawHostname: parsed.data.hostname,
      });

      if (!result.ok) {
        return res.status(result.status).json({ success: false, error: result.error });
      }

      return res.status(201).json({ success: true, domain: result.domain });
    } catch (err: any) {
      console.error('Error in POST /api/domains/custom:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error al conectar dominio propio',
      });
    }
  });

  // POST /api/domains/custom/:domainId/verify
  router.post('/api/domains/custom/:domainId/verify', async (req, res) => {
    try {
      const domainId = String(req.params.domainId || '').trim();
      const rawSlug = String(req.body?.storeSlug || req.query?.storeSlug || '').trim();
      if (!domainId || !rawSlug) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      const ctx = await resolveAuthorizedStore(req, res, rawSlug);
      if (!ctx) return;

      const result = await verifyCustomDomain(prisma, {
        storeId: ctx.store.id,
        domainId,
      });

      if (!result.ok) {
        return res.status(result.status).json({ success: false, error: result.error });
      }

      return res.json({ success: true, domain: result.domain });
    } catch (err: any) {
      console.error('Error in POST /api/domains/custom/:domainId/verify:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error al verificar dominio',
      });
    }
  });

  // DELETE /api/domains/custom/:domainId?storeSlug=...
  router.delete('/api/domains/custom/:domainId', async (req, res) => {
    try {
      const domainId = String(req.params.domainId || '').trim();
      const rawSlug = String(req.query?.storeSlug || req.body?.storeSlug || '').trim();
      if (!domainId || !rawSlug) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      const ctx = await resolveAuthorizedStore(req, res, rawSlug);
      if (!ctx) return;

      const result = await removeCustomDomain(prisma, {
        storeId: ctx.store.id,
        domainId,
      });

      if (!result.ok) {
        return res.status(result.status).json({ success: false, error: result.error });
      }

      return res.json({ success: true });
    } catch (err: any) {
      console.error('Error in DELETE /api/domains/custom/:domainId:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error al eliminar dominio',
      });
    }
  });

  // PATCH /api/domains/canonical
  router.patch('/api/domains/canonical', async (req, res) => {
    try {
      const parsed = canonicalBodySchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Parámetros inválidos' });
      }
      const ctx = await resolveAuthorizedStore(req, res, parsed.data.storeSlug);
      if (!ctx) return;

      const result = await setCanonicalRedirectForStore(prisma, {
        storeId: ctx.store.id,
        canonicalRedirect: parsed.data.canonicalRedirect,
      });
      return res.json({ success: true, canonicalRedirect: result.canonicalRedirect });
    } catch (err: any) {
      console.error('Error in PATCH /api/domains/canonical:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error al actualizar redirección',
      });
    }
  });

  // GET /api/domains/cloudflare-status (diagnóstico autenticado para admins/owners)
  router.get('/api/domains/cloudflare-status', async (req, res) => {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado' });
    }
    const status = await verifyCloudflareToken();
    return res.status(status.ok ? 200 : status.status).json({
      success: status.ok,
      tokenStatus: status.tokenStatus || null,
      error: status.error || null,
    });
  });

  // GET /api/domains/resolve?host=... (resolución pública por Host para storefront/proxy/worker)
  router.get('/api/domains/resolve', async (req, res) => {
    try {
      const rawHost = String(
        req.query.host || req.headers['x-forwarded-host'] || req.headers.host || ''
      );
      const resolved = await resolveHostToStore(prisma, rawHost);

      if (resolved.kind === 'invalid_subdomain') {
        return res.status(404).json({
          success: false,
          kind: resolved.kind,
          error: 'Subdominio inválido',
        });
      }

      if (resolved.kind === 'root') {
        return res.json({
          success: true,
          kind: 'root',
          host: resolved.host,
          redirectUrl: resolvePublicWebRedirectUrl(),
        });
      }

      if (resolved.kind === 'reserved_subdomain') {
        return res.json({
          success: true,
          kind: 'reserved_subdomain',
          host: resolved.host,
          subdomain: resolved.subdomain,
        });
      }

      if (resolved.kind !== 'store_subdomain' && resolved.kind !== 'custom_domain') {
        return res.status(404).json({
          success: false,
          kind: resolved.kind,
          host: resolved.host,
          error: 'Tienda no encontrada para este dominio.',
        });
      }

      if (!resolved.found || !resolved.storeSlug) {
        return res.status(404).json({
          success: false,
          kind: resolved.kind,
          host: resolved.host,
          error: 'Tienda no encontrada para este dominio.',
        });
      }

      const includeStore = String(req.query.includeStore || '') === '1';
      const [store, primary] = await Promise.all([
        includeStore ? fetchPublicStorefrontBySlug(prisma, resolved.storeSlug) : Promise.resolve(undefined),
        resolved.storeId
          ? getPrimaryStoreUrlForStore(prisma, resolved.storeId, resolved.storeSlug)
          : Promise.resolve(null),
      ]);

      return res.json({
        success: true,
        kind: resolved.kind,
        host: resolved.host,
        storeId: resolved.storeId,
        storeSlug: resolved.storeSlug,
        canonicalRedirect: Boolean(resolved.canonicalRedirect),
        ...(primary ? { primaryUrl: primary.url, primaryKind: primary.kind } : {}),
        ...(includeStore ? { store } : {}),
      });
    } catch (err: any) {
      console.error('Error in GET /api/domains/resolve:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error al resolver dominio',
      });
    }
  });

  // GET /api/public/store-by-host (entrega directa de storefront público por Host)
  router.get('/api/public/store-by-host', async (req, res) => {
    try {
      const rawHost = String(
        req.query.host || req.headers['x-forwarded-host'] || req.headers.host || ''
      );
      const resolved = await resolveHostToStore(prisma, rawHost);
      if (
        (resolved.kind !== 'store_subdomain' && resolved.kind !== 'custom_domain') ||
        !resolved.found ||
        !resolved.storeSlug
      ) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      const [publicStore, primary] = await Promise.all([
        fetchPublicStorefrontBySlug(prisma, resolved.storeSlug),
        resolved.storeId
          ? getPrimaryStoreUrlForStore(prisma, resolved.storeId, resolved.storeSlug)
          : Promise.resolve(null),
      ]);
      if (!publicStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      res.setHeader('Cache-Control', 'public, max-age=5, stale-while-revalidate=20');
      return res.json({
        success: true,
        kind: resolved.kind,
        storeSlug: resolved.storeSlug,
        ...(primary ? { primaryUrl: primary.url, primaryKind: primary.kind } : {}),
        store: publicStore,
      });
    } catch (err: any) {
      console.error('Error in GET /api/public/store-by-host:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error cargando tienda' });
    }
  });

  return router;
}
