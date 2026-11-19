import express, { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { listStoreVisits, recordPublicStoreVisit } from './reportsService';

export interface ReportsRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: Request, res: Response) => Promise<{
    authenticated: boolean;
    user: { id: string; email?: string; role?: string } | null;
    dbUser?: { id: string } | null;
    isAdmin: boolean;
  }>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string) => boolean;
  enforceIpRateLimit: (
    limiter: any,
    req: Request,
    res: express.Response,
    bucket: string,
    message: string
  ) => boolean;
  publicVisitRateLimiter: any;
}

export function createReportsRouter(deps: ReportsRouterDeps) {
  const {
    prisma,
    getVerifiedAuth,
    isStoreOwnerOrAdmin,
    enforceIpRateLimit,
    publicVisitRateLimiter,
  } = deps;

  const router = express.Router();

  /**
   * API PÚBLICA PARA REGISTRAR VISITAS POR SESIÓN DE NAVEGADOR
   * Evita inflar visitas por recargas en la misma sesión y excluye pruebas del dueño autenticado.
   */
  router.post('/api/visits', async (req: Request, res: Response) => {
    if (
      !enforceIpRateLimit(
        publicVisitRateLimiter,
        req,
        res,
        'visits',
        'Demasiadas solicitudes de visita.'
      )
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
      const { storeSlug, storeId: providedStoreId, sessionKey: rawSessionKey } = body || {};

      let targetStore: {
        id: string;
        userId: string;
        isDisabled: boolean;
        deletedAt: Date | null;
      } | null = null;
      if (providedStoreId) {
        targetStore = await prisma.store.findUnique({
          where: { id: String(providedStoreId) },
          select: { id: true, userId: true, isDisabled: true, deletedAt: true },
        });
      } else if (storeSlug) {
        const cleanSlug = String(storeSlug)
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9_-]/g, '');
        if (cleanSlug) {
          targetStore = await prisma.store.findFirst({
            where: {
              deletedAt: null,
              OR: [
                { username: cleanSlug },
                { id: cleanSlug },
                { businessName: { equals: cleanSlug, mode: 'insensitive' } },
              ],
            },
            select: { id: true, userId: true, isDisabled: true, deletedAt: true },
          });
        }
      }

      if (!targetStore || targetStore.deletedAt) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      if (targetStore.isDisabled) {
        return res.json({ success: true, recorded: false, reason: 'disabled' });
      }

      // Si el dueño está autenticado en este navegador probando su propia tienda, no contar la visita
      const hasAuthCookieOrHeader = Boolean(
        req.headers.authorization ||
          Object.keys(req.cookies || {}).some((k) => k.startsWith('sb-'))
      );
      if (hasAuthCookieOrHeader) {
        const auth = await getVerifiedAuth(req, res).catch(() => ({
          authenticated: false,
          user: null,
          dbUser: null,
          isAdmin: false,
        }));
        if (
          auth.authenticated &&
          (auth.user?.id === targetStore.userId || auth.dbUser?.id === targetStore.userId)
        ) {
          return res.json({ success: true, recorded: false, reason: 'owner' });
        }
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

  /**
   * API PROTEGIDA PARA CONSULTAR VISITAS DE LA TIENDA
   */
  router.get('/api/visits', async (req: Request, res: Response) => {
    try {
      const auth = await getVerifiedAuth(req, res);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }

      const storeSlug = String(req.query.storeSlug || '').toLowerCase().trim();
      const providedStoreId = String(req.query.storeId || '').trim();

      const targetStore = providedStoreId
        ? await prisma.store.findUnique({
            where: { id: providedStoreId },
            select: { id: true, userId: true },
          })
        : storeSlug
          ? await prisma.store.findFirst({
              where: { username: storeSlug, deletedAt: null },
              select: { id: true, userId: true },
            })
          : await prisma.store.findFirst({
              where: { userId: auth.dbUser?.id || auth.user.id, deletedAt: null },
              select: { id: true, userId: true },
            });

      if (!targetStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      if (!isStoreOwnerOrAdmin(auth, targetStore.userId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }

      const visits = await listStoreVisits(prisma, targetStore.id);
      return res.json({ success: true, visits });
    } catch (err: any) {
      console.error('Error fetching visits:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al obtener visitas' });
    }
  });

  return router;
}
