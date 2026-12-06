import { Router, type Request, type Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import { LIDINI_ROOT_DOMAIN, validarNombre } from '../../../lib/reserved';
import { sendWithConditionalEtag } from '../../core';
import {
  createStoreInvitationSchema,
  markStoreNewsSeenRequestSchema,
  teamModulesPatchSchema,
  updateStoreSettingsRequestSchema,
  updateWorkspaceSettingsRequestSchema,
} from './storeSettingsSchemas';
import {
  createStoreInvitationForStore,
  fetchFullStoreEnvelopeBySlug,
  fetchPublicStorefrontEnvelopeBySlug,
  fetchStoreSectionsEnvelopeBySlug,
  getActiveRubros,
  getCachedStoreSummary,
  getTeamModulesState,
  markStoreNewsSeen,
  parseRequestedStoreSections,
  revokeStoreInvitationForStore,
  saveStoreWorkspaceSettings,
  updateStoreSettings,
  updateTeamModulesState,
} from './storeSettingsService';

import { redactStorePayloadForAccessRole } from '../auth';

export interface StoreSettingsRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (
    req: Request,
    res: Response
  ) => Promise<{
    authenticated: boolean;
    user?: any;
    dbUser?: { id?: string } | null;
    isAdmin?: boolean;
    memberStoreRoles?: Record<string, 'Admin' | 'Usuario'>;
  }>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreManagerOrAdmin?: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreOwnerOnly?: (auth: any, storeUserId: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  selfPauseReason: string;
  deleteUnreferencedMediaUrls: (urls: string[]) => Promise<any>;
  invalidateMemberUserCaches?: (targets: {
    userIds?: string[];
    emails?: string[];
  }) => Promise<any>;
}

function resolveAccessRoleFromAuth(
  auth: {
    user?: { id?: string } | null;
    dbUser?: { id?: string } | null;
    isAdmin?: boolean;
    memberStoreRoles?: Record<string, 'Admin' | 'Usuario'>;
  },
  ownerUserId: string,
  storeId: string
): 'Propietario' | 'Admin' | 'Usuario' {
  if (ownerUserId === auth.user?.id || ownerUserId === auth.dbUser?.id) {
    return 'Propietario';
  }
  const memberRole = auth.memberStoreRoles?.[storeId];
  if (memberRole === 'Admin' || memberRole === 'Usuario') {
    return memberRole;
  }
  if (auth.isAdmin) {
    return 'Admin';
  }
  return 'Propietario';
}

export function createStoreSettingsRouter(deps: StoreSettingsRouterDeps) {
  const {
    prisma,
    getVerifiedAuth,
    isStoreOwnerOrAdmin,
    isStoreManagerOrAdmin,
    isStoreOwnerOnly,
    isStoreAdminSuspended,
    selfPauseReason,
    deleteUnreferencedMediaUrls,
    invalidateMemberUserCaches,
  } = deps;

  const router = Router();

  // API: Catálogo de rubros comerciales vigentes desde PostgreSQL (con cache en memoria)
  router.get('/api/rubros', async (req, res) => {
    try {
      const forceFresh = req.query.fresh === '1';
      const rubros = await getActiveRubros(prisma, forceFresh);
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, rubros },
        {
          cacheControl: forceFresh ? 'no-store' : 'public, max-age=15, stale-while-revalidate=30',
          vary: 'Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in GET /api/rubros:', err);
      return res.status(500).json({
        success: false,
        rubros: [],
        error: err?.message || 'Error al obtener rubros',
      });
    }
  });

  // API: Verificación en vivo de disponibilidad de subdominio/slug (espacio de nombres compartido)
  router.get('/api/domains/availability', async (req, res) => {
    try {
      const auth = await getVerifiedAuth(req, res);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }

      const rawName = String(req.query.name || '').trim();
      const excludeStoreId = String(req.query.excludeStoreId || '').trim();
      const excludeStoreSlug = String(req.query.excludeStoreSlug || '').trim().toLowerCase();

      const check = validarNombre(rawName);
      if (!check.valid) {
        return res.json({
          success: true,
          name: check.normalized,
          valid: false,
          available: false,
          reason: check.reason === 'reserved' ? 'reserved' : 'invalid',
          message: check.error || 'Nombre inválido.',
        });
      }

      const normalized = check.normalized;
      if (process.env.DATABASE_URL) {
        let effectiveExcludeStoreId = excludeStoreId;
        if (!effectiveExcludeStoreId && excludeStoreSlug) {
          const excludedStore = await getCachedStoreSummary(prisma, excludeStoreSlug).catch(
            () => null
          );
          if (excludedStore?.id) {
            effectiveExcludeStoreId = excludedStore.id;
          }
        }

        const existingStore = await prisma.store
          .findFirst({
            where: {
              username: normalized,
              ...(effectiveExcludeStoreId ? { id: { not: effectiveExcludeStoreId } } : {}),
            },
            select: { id: true, username: true },
          })
          .catch(() => null);

        if (
          existingStore &&
          existingStore.id !== effectiveExcludeStoreId &&
          existingStore.username.toLowerCase() !== excludeStoreSlug
        ) {
          return res.json({
            success: true,
            name: normalized,
            valid: true,
            available: false,
            reason: 'taken',
            message: `"${normalized}" ya está ocupado por otra tienda.`,
          });
        }

        const existingDomain = await (prisma as any).storeDomain
          ?.findUnique?.({
            where: { hostname: `${normalized}.${LIDINI_ROOT_DOMAIN}` },
            select: { storeId: true },
          })
          .catch(() => null);

        if (existingDomain && existingDomain.storeId !== effectiveExcludeStoreId) {
          return res.json({
            success: true,
            name: normalized,
            valid: true,
            available: false,
            reason: 'taken',
            message: `El subdominio ${normalized}.${LIDINI_ROOT_DOMAIN} ya está en uso.`,
          });
        }
      }

      return res.json({
        success: true,
        name: normalized,
        valid: true,
        available: true,
        reason: null,
        message: `${normalized}.${LIDINI_ROOT_DOMAIN} está disponible.`,
      });
    } catch (err: any) {
      console.error('Error in GET /api/domains/availability:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error verificando disponibilidad',
      });
    }
  });

  // API: Carga directa de tienda (fast-path cacheado sin PII para visitantes públicos; full store solo para dueño/admin/miembro activo)
  router.get('/api/store/:slug', async (req, res) => {
    try {
      const rawSlug = req.params.slug;
      if (!rawSlug) return res.status(400).json({ error: 'Falta slug' });
      const cleanSlug = rawSlug.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      if (!cleanSlug) return res.status(400).json({ error: 'Falta slug' });

      const hasAuthHints = Boolean(
        req.headers.authorization ||
          Object.keys(req.cookies || {}).some(
            (k) => k.startsWith('sb-') || k.includes('auth-token') || k.includes('supabase')
          )
      );

      if (!hasAuthHints) {
        const publicEnvelope = await fetchPublicStorefrontEnvelopeBySlug(prisma, cleanSlug);
        if (!publicEnvelope?.store) {
          return res.status(404).json({ error: 'Tienda no encontrada' });
        }
        return sendWithConditionalEtag(
          req,
          res,
          { success: true, store: publicEnvelope.store },
          {
            etag: publicEnvelope.etag,
            cacheControl: 'public, max-age=5, stale-while-revalidate=20',
            vary: 'Accept-Encoding',
          }
        );
      }

      const [summary, auth] = await Promise.all([
        getCachedStoreSummary(prisma, cleanSlug),
        getVerifiedAuth(req, res),
      ]);

      if (!summary) {
        return res.status(404).json({ error: 'Tienda no encontrada' });
      }

      if (auth.authenticated && isStoreOwnerOrAdmin(auth, summary.userId, summary.id)) {
        const currentUserAccessRole = resolveAccessRoleFromAuth(auth, summary.userId, summary.id);
        const requestedSections = parseRequestedStoreSections(req.query.sections);
        if (requestedSections.length > 0) {
          const partialEnvelope = await fetchStoreSectionsEnvelopeBySlug(
            prisma,
            cleanSlug,
            requestedSections
          );
          if (!partialEnvelope?.store) {
            return res.status(404).json({ error: 'Tienda no encontrada' });
          }
          const scopedSectionEtag = partialEnvelope.etag
            ? `${partialEnvelope.etag.slice(0, -1)}-${currentUserAccessRole}"`
            : undefined;
          const safePartialStore = redactStorePayloadForAccessRole(
            { ...partialEnvelope.store, currentUserAccessRole },
            currentUserAccessRole
          );
          return sendWithConditionalEtag(
            req,
            res,
            {
              success: true,
              store: safePartialStore,
              sections: requestedSections,
            },
            {
              etag: scopedSectionEtag,
              cacheControl: 'private, no-cache',
              vary: 'Authorization, Cookie, Accept-Encoding',
            }
          );
        }
        const fullEnvelope = await fetchFullStoreEnvelopeBySlug(prisma, cleanSlug);
        if (!fullEnvelope?.store) {
          return res.status(404).json({ error: 'Tienda no encontrada' });
        }
        const scopedFullEtag = fullEnvelope.etag
          ? `${fullEnvelope.etag.slice(0, -1)}-${currentUserAccessRole}"`
          : undefined;
        const safeFullStore = redactStorePayloadForAccessRole(
          { ...fullEnvelope.store, currentUserAccessRole },
          currentUserAccessRole
        );
        return sendWithConditionalEtag(
          req,
          res,
          {
            success: true,
            store: safeFullStore,
          },
          {
            etag: scopedFullEtag,
            cacheControl: 'private, no-cache',
            vary: 'Authorization, Cookie, Accept-Encoding',
          }
        );
      }

      const publicEnvelope = await fetchPublicStorefrontEnvelopeBySlug(prisma, cleanSlug);
      if (!publicEnvelope?.store) {
        return res.status(404).json({ error: 'Tienda no encontrada' });
      }
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, store: publicEnvelope.store },
        {
          etag: publicEnvelope.etag,
          cacheControl: 'public, max-age=5, stale-while-revalidate=20',
          vary: 'Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error fetching store from DB:', err);
      return res.status(500).json({ error: err?.message || 'Error cargando tienda' });
    }
  });

  // AJAX API: Actualización rápida de configuración de tienda en PostgreSQL (Prisma + Bulk SQL)
  router.post('/api/store/settings', async (req, res) => {
    try {
      const parsed = updateStoreSettingsRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }

      const { storeSlug, settings: updatedSettings, originClientId: bodyClientId } = parsed.data;
      const cleanSlug = String(storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      const headerClientId = String(req.headers['x-lidini-client-id'] || '').trim();
      const originClientId = headerClientId || bodyClientId || null;

      const [store, auth] = await Promise.all([
        getCachedStoreSummary(prisma, cleanSlug),
        getVerifiedAuth(req, res),
      ]);

      const result = await updateStoreSettings({
        prisma,
        cleanSlug,
        store,
        auth,
        updatedSettings,
        originClientId,
        isStoreOwnerOrAdmin,
        isStoreManagerOrAdmin,
        isStoreOwnerOnly,
        isStoreAdminSuspended,
        selfPauseReason,
        deleteUnreferencedMediaUrls,
      });

      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in /api/store/settings:', err);
      const status = err?.statusCode || 500;
      return res
        .status(status)
        .json({ success: false, error: err?.message || 'Error al actualizar configuración' });
    }
  });

  // AJAX API: Persistencia de módulos workspace (Equipo, Maya, Tarjetas, API Keys, Integraciones, Notificaciones, Métricas)
  router.post('/api/store/workspace-settings', async (req, res) => {
    try {
      const parsed = updateWorkspaceSettingsRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Parámetros inválidos' });
      }
      const { storeSlug, ...payload } = parsed.data;
      const cleanSlug = String(storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');

      const [store, auth] = await Promise.all([
        getCachedStoreSummary(prisma, cleanSlug),
        getVerifiedAuth(req, res),
      ]);

      const result = await saveStoreWorkspaceSettings({
        prisma,
        cleanSlug,
        store,
        auth,
        payload,
        isStoreOwnerOrAdmin,
        isStoreManagerOrAdmin,
        isStoreAdminSuspended,
        invalidateMemberUserCaches,
      });
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in /api/store/workspace-settings:', err);
      return res
        .status(err?.statusCode || 500)
        .json({ success: false, error: err?.message || 'Error al guardar configuración del workspace' });
    }
  });

  // Crear invitación pendiente de miembro y devolver enlace firmado
  router.post('/api/store/:slug/invitations', async (req, res) => {
    try {
      const cleanSlug = String(req.params.slug || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9_-]/g, '');
      if (!cleanSlug) {
        return res.status(400).json({ success: false, error: 'Falta storeSlug' });
      }
      const parsed = createStoreInvitationSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Ingresa un correo electrónico válido.',
        });
      }
      const [store, auth] = await Promise.all([
        getCachedStoreSummary(prisma, cleanSlug),
        getVerifiedAuth(req, res),
      ]);
      const result = await createStoreInvitationForStore({
        prisma,
        cleanSlug,
        store,
        auth,
        email: parsed.data.email,
        role: parsed.data.role,
        isStoreOwnerOrAdmin: isStoreManagerOrAdmin || isStoreOwnerOrAdmin,
        isStoreAdminSuspended,
        invalidateMemberUserCaches,
      });
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in POST /api/store/:slug/invitations:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error al crear la invitación.',
      });
    }
  });

  // Revocar invitación pendiente de miembro (invalida el enlace inmediatamente)
  router.delete('/api/store/:slug/invitations/:memberId', async (req, res) => {
    try {
      const cleanSlug = String(req.params.slug || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9_-]/g, '');
      const memberId = String(req.params.memberId || '').trim();
      if (!cleanSlug || !memberId) {
        return res.status(400).json({ success: false, error: 'Parámetros requeridos.' });
      }
      const [store, auth] = await Promise.all([
        getCachedStoreSummary(prisma, cleanSlug),
        getVerifiedAuth(req, res),
      ]);
      const result = await revokeStoreInvitationForStore({
        prisma,
        cleanSlug,
        store,
        auth,
        memberId,
        isStoreOwnerOrAdmin: isStoreManagerOrAdmin || isStoreOwnerOrAdmin,
        isStoreAdminSuspended,
        invalidateMemberUserCaches,
      });
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in DELETE /api/store/:slug/invitations/:memberId:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error al revocar la invitación.',
      });
    }
  });

  // AJAX API: Persistencia del timestamp de última lectura de novedades
  router.post('/api/store/news-seen', async (req, res) => {
    try {
      const parsed = markStoreNewsSeenRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Falta storeSlug' });
      }
      const cleanSlug = String(parsed.data.storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      const [store, auth] = await Promise.all([
        getCachedStoreSummary(prisma, cleanSlug),
        getVerifiedAuth(req, res),
      ]);
      const result = await markStoreNewsSeen({
        prisma,
        cleanSlug,
        store,
        auth,
        seenAt: parsed.data.seenAt,
        isStoreOwnerOrAdmin,
      });
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in /api/store/news-seen:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al marcar novedades vistas' });
    }
  });

  // GET /api/store/team-modules?storeSlug=...
  router.get('/api/store/team-modules', async (req, res) => {
    try {
      const rawSlug = String(req.query.storeSlug || '').trim();
      if (!rawSlug) {
        return res.status(400).json({ success: false, error: 'Falta storeSlug' });
      }
      const cleanSlug = rawSlug.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      const [store, auth] = await Promise.all([
        getCachedStoreSummary(prisma, cleanSlug),
        getVerifiedAuth(req, res),
      ]);
      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }
      if (!isStoreOwnerOrAdmin(auth, store.userId, store.id)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }
      const teamModules = await getTeamModulesState(prisma, store.id);
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, teamModules },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar tu equipo' });
    }
  });

  // PATCH /api/store/team-modules
  router.patch('/api/store/team-modules', async (req, res) => {
    try {
      const parsed = teamModulesPatchSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Datos inválidos para Tu equipo' });
      }
      const { storeSlug, sellerActive, showMiWebModule } = parsed.data;
      const cleanSlug = String(storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      const [store, auth] = await Promise.all([
        getCachedStoreSummary(prisma, cleanSlug),
        getVerifiedAuth(req, res),
      ]);
      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }
      if (!(isStoreManagerOrAdmin || isStoreOwnerOrAdmin)(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden modificar módulos del equipo',
        });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const teamModules = await updateTeamModulesState(
        prisma,
        store.id,
        {
          ...(typeof sellerActive === 'boolean' ? { sellerActive } : {}),
          ...(typeof showMiWebModule === 'boolean' ? { showMiWebModule } : {}),
        },
        auth.user?.email || auth.user?.id || 'owner'
      );

      return res.json({ success: true, teamModules });
    } catch (err: any) {
      console.error('Error in PATCH /api/store/team-modules:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar Tu equipo' });
    }
  });

  return router;
}
