import express, { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { sendWithConditionalEtag } from '../../core';
import { publishStoreInvalidate } from '../../chatbot/chatbotRealtime';
import {
  listStoreConversationMetrics,
  listStoreVisits,
  recordPublicStoreVisit,
  resolveProtectedVisitsStore,
  resolvePublicVisitStore,
} from './reportsService';
import { recordPublicVisitRequestSchema } from './reportsSchemas';

export interface ReportsRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: Request, res: Response) => Promise<{
    authenticated: boolean;
    user: { id: string; email?: string; role?: string } | null;
    dbUser?: { id: string } | null;
    isAdmin: boolean;
    memberStoreRoles?: Record<string, 'Admin' | 'Usuario'>;
  }>;
  getCachedStoreSummary?: (slugOrId: string) => Promise<{
    id: string;
    username: string;
    userId: string;
    isDisabled: boolean;
    disabledReason: string | null;
    suspensionReason?: string | null;
  } | null>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
  enforceIpRateLimit: (
    limiter: any,
    req: Request,
    res: express.Response,
    bucket: string,
    message: string
  ) => Promise<boolean>;
  publicVisitRateLimiter: any;
  invalidateStoreLookupCache?: (storeIdOrSlug?: string) => void;
}

export function createReportsRouter(deps: ReportsRouterDeps) {
  const {
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    enforceIpRateLimit,
    publicVisitRateLimiter,
    invalidateStoreLookupCache,
  } = deps;

  const router = express.Router();

  /**
   * API PÚBLICA PARA REGISTRAR VISITAS POR SESIÓN DE NAVEGADOR
   * Evita inflar visitas por recargas en la misma sesión y excluye pruebas del dueño autenticado.
   */
  router.post('/api/visits', async (req: Request, res: Response) => {
    if (
      !(await enforceIpRateLimit(
        publicVisitRateLimiter,
        req,
        res,
        'visits',
        'Demasiadas solicitudes de visita.'
      ))
    ) {
      return;
    }
    try {
      let body = req.body;
      if (typeof body === 'string') {
        try {
          body = JSON.parse(body);
        } catch {
          body = {};
        }
      }

      const parsed = recordPublicVisitRequestSchema.safeParse(body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Datos de visita inválidos' });
      }
      const { storeSlug, storeId: providedStoreId, sessionKey: rawSessionKey } = parsed.data;
      const hasAuthCookieOrHeader = Boolean(
        req.headers.authorization ||
          Object.keys(req.cookies || {}).some((k) => k.startsWith('sb-'))
      );

      const lookupKey = providedStoreId || storeSlug || '';
      const storeLookupPromise =
        getCachedStoreSummary && lookupKey
          ? getCachedStoreSummary(lookupKey).then((s) =>
              s ? { ...s, deletedAt: null } : null
            )
          : resolvePublicVisitStore(prisma, {
              storeId: providedStoreId,
              storeSlug,
            });

      const [targetStore, auth] = await Promise.all([
        storeLookupPromise,
        hasAuthCookieOrHeader
          ? getVerifiedAuth(req, res).catch(() => ({
              authenticated: false,
              user: null,
              dbUser: null,
              isAdmin: false,
            }))
          : Promise.resolve(null),
      ]);

      if (!targetStore || targetStore.deletedAt) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      if (targetStore.isDisabled) {
        return res.json({ success: true, recorded: false, reason: 'disabled' });
      }

      // Si el dueño está autenticado en este navegador probando su propia tienda, no contar la visita
      if (
        auth &&
        auth.authenticated &&
        isStoreOwnerOrAdmin(auth, targetStore.userId, targetStore.id)
      ) {
        return res.json({ success: true, recorded: false, reason: 'owner' });
      }

      // Deduplicación por sesión del navegador: usa sessionKey enviado o cookie de sesión generada
      let sessionKey = typeof rawSessionKey === 'string' ? rawSessionKey.trim().slice(0, 128) : '';
      if (!sessionKey) {
        const existingCookie =
          typeof req.cookies?.lidini_visit_sid === 'string'
            ? req.cookies.lidini_visit_sid.trim()
            : '';
        if (existingCookie) {
          sessionKey = existingCookie.slice(0, 128);
        } else {
          sessionKey = `sid_${globalThis.crypto.randomUUID()}`;
          const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
          res.cookie('lidini_visit_sid', sessionKey, {
            httpOnly: true,
            sameSite: isHttps ? 'none' : 'lax',
            secure: isHttps,
            path: '/',
          });
        }
      }

      if (process.env.DATABASE_URL) {
        const { recorded, id: visitId } = await recordPublicStoreVisit(
          prisma,
          targetStore.id,
          sessionKey
        );
        if (recorded) {
          invalidateStoreLookupCache?.(targetStore.id);
          publishStoreInvalidate(targetStore.id, ['visits']);
        }
        return res.status(visitId ? 201 : 200).json({
          success: true,
          recorded,
          id: visitId,
        });
      }

      return res.json({ success: true, recorded: false });
    } catch (err: any) {
      console.error('Error recording visit via API:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al registrar visita' });
    }
  });

  const resolveAuthorizedReportsStore = async (req: Request, res: Response) => {
    const storeSlug = String(req.query.storeSlug || '').toLowerCase().trim();
    const providedStoreId = String(req.query.storeId || '').trim();
    const explicitKey = providedStoreId || storeSlug;

    const [auth, prefetchedStore] = await Promise.all([
      getVerifiedAuth(req, res),
      explicitKey
        ? getCachedStoreSummary
          ? getCachedStoreSummary(explicitKey)
          : resolveProtectedVisitsStore(prisma, {
              storeId: providedStoreId || undefined,
              storeSlug: storeSlug || undefined,
              ownerId: '',
            })
        : Promise.resolve(null),
    ]);
    if (!auth.authenticated || !auth.user) {
      res.status(401).json({ success: false, error: 'No autenticado' });
      return null;
    }

    let targetStore = explicitKey
      ? prefetchedStore
      : await resolveProtectedVisitsStore(prisma, {
          ownerId: auth.dbUser?.id || auth.user.id,
        });
    if (!targetStore && !explicitKey) {
      const firstMemberStoreId = Object.keys(auth.memberStoreRoles || {}).find(Boolean);
      if (firstMemberStoreId) {
        targetStore = await resolveProtectedVisitsStore(prisma, {
          storeId: firstMemberStoreId,
          ownerId: '',
        });
      }
    }

    if (!targetStore) {
      res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      return null;
    }
    if (!isStoreOwnerOrAdmin(auth, targetStore.userId, targetStore.id)) {
      res.status(403).json({ success: false, error: 'Acceso denegado' });
      return null;
    }

    return targetStore;
  };

  /**
   * API PROTEGIDA PARA CONSULTAR VISITAS DE LA TIENDA
   */
  router.get('/api/visits', async (req: Request, res: Response) => {
    try {
      const targetStore = await resolveAuthorizedReportsStore(req, res);
      if (!targetStore) return;

      const visits = await listStoreVisits(prisma, targetStore.id);
      return sendWithConditionalEtag(req, res, { success: true, visits });
    } catch (err: any) {
      console.error('Error fetching visits:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al obtener visitas' });
    }
  });

  /**
   * API PROTEGIDA PARA CONSULTAR MÉTRICAS REALES DE CONVERSACIONES
   */
  router.get('/api/reports/conversations', async (req: Request, res: Response) => {
    try {
      const targetStore = await resolveAuthorizedReportsStore(req, res);
      if (!targetStore) return;

      const metrics = await listStoreConversationMetrics(prisma, targetStore.id);
      return sendWithConditionalEtag(req, res, { success: true, ...metrics });
    } catch (err: any) {
      console.error('Error fetching conversation metrics:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al obtener métricas de conversaciones' });
    }
  });

  return router;
}
