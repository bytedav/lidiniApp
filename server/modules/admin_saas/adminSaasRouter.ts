import express from 'express';
import type { PrismaClient } from '@prisma/client';
import type { S3Client } from '@aws-sdk/client-s3';
import type { MaintenanceR2Config } from '../../maintenanceAudit';
import {
  type AdminAuditContext,
  DEFAULT_SAAS_CONFIG,
  adjustAdminStoreBalance,
  createStoreFeedback,
  deleteAdminNews,
  deleteAdminRubro,
  deleteAdminStore,
  getAdminSaasMetrics,
  getAdminStoreHistory,
  getPublicNews,
  getPublicSaasConfig,
  invalidateNewsGlobalCache,
  listAdminAuditLogs,
  listAdminFeedbacks,
  listAdminNews,
  listAdminPlans,
  listAdminRecharges,
  listAdminRubros,
  listAdminStores,
  listAdminUsers,
  recordAdminAuditLog,
  reviewAdminRecharge,
  runDatabaseOrphansAudit,
  runR2AndMediaAudit,
  toggleAdminStoreStatus,
  updateAdminPlan,
  updateAdminSaasConfig,
  updateAdminStoreNotes,
  updateAdminStoreSubscription,
  updateAdminUserRole,
  upsertAdminNews,
  upsertAdminRubro,
} from './adminSaasService';

export interface AdminSaasRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: express.Request, res: express.Response) => Promise<any>;
  getVerifiedAdminUser: (req: express.Request, res: express.Response) => Promise<any>;
  getCachedStoreSummary: (slugOrId: string) => Promise<any>;
  isStoreAdminSuspended: (store: { isDisabled?: boolean | null; disabledReason?: string | null }) => boolean;
  invalidateStoreLookupCache: (keyOrId?: string) => void;
  invalidateUserCache: (userId: string) => void;
  invalidateRubrosCache?: () => void;
  cleanupChatbotStoreState: (storeId: string) => void;
  deleteFromStorage: (urlOrKey: string) => Promise<boolean>;
  getS3Client: () => { s3: S3Client | null; config: MaintenanceR2Config };
  localUploadsDir: string;
  privateUploadsDir: string;
  pendingPrivateUploadOwners: Map<string, { userId: string; expiresAt: number }>;
}

function buildAuditContext(req: express.Request, adminUser: any): AdminAuditContext {
  return {
    adminUserId: adminUser?.id,
    adminEmail: adminUser?.email,
    ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
    userAgent: (req.headers['user-agent'] as string) || undefined,
  };
}

export function createAdminSaasRouter(deps: AdminSaasRouterDeps) {
  const router = express.Router();
  const {
    prisma,
    getVerifiedAuth,
    getVerifiedAdminUser,
    getCachedStoreSummary,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
    invalidateUserCache,
    invalidateRubrosCache,
    cleanupChatbotStoreState,
    deleteFromStorage,
    getS3Client,
    localUploadsDir,
    privateUploadsDir,
    pendingPrivateUploadOwners,
  } = deps;

  router.post('/api/feedbacks', async (req, res) => {
    try {
      const auth = await getVerifiedAuth(req, res);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }

      const { storeSlug, message } = req.body || {};
      const cleanMessage = String(message || '').trim();
      if (!cleanMessage) return res.status(400).json({ success: false, error: 'Falta el mensaje' });

      const cleanSlug = String(storeSlug || '').toLowerCase().trim();
      const store = cleanSlug ? await getCachedStoreSummary(cleanSlug) : null;

      await createStoreFeedback(prisma, {
        storeId: store?.id || null,
        userId: auth.user.id,
        message: cleanMessage,
      });
      return res.json({ success: true });
    } catch (err: any) {
      console.error('Error in POST /api/feedbacks:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al enviar comentario' });
    }
  });

  router.post('/api/admin/news/delete', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const { newsId } = req.body;
      if (!newsId) {
        return res.status(400).json({ success: false, error: 'Falta newsId' });
      }

      console.log(`[API /api/admin/news/delete] Admin ${adminCheck.user?.email} eliminando novedad ${newsId}...`);
      const result = await deleteAdminNews(prisma, newsId, buildAuditContext(req, adminCheck.user));
      console.log(`[API /api/admin/news/delete] Novedad ${newsId} eliminada con éxito.`);
      return res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('Error in /api/admin/news/delete:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar novedad' });
    }
  });

  router.post('/api/admin/stores/delete', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const { storeId, hardDelete = true } = req.body;
      if (!storeId || typeof storeId !== 'string') {
        return res.status(400).json({ success: false, error: 'Falta storeId' });
      }

      console.log(`[API /api/admin/stores/delete] Admin ${adminCheck.user?.email} eliminando tienda ${storeId}...`);

      const result = await deleteAdminStore(
        prisma,
        {
          invalidateStoreLookupCache,
          invalidateUserCache,
          cleanupChatbotStoreState,
          deleteFromStorage,
        },
        {
          storeId,
          hardDelete: Boolean(hardDelete),
          audit: buildAuditContext(req, adminCheck.user),
        }
      );

      if (!result.found) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }

      return res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('Error in /api/admin/stores/delete:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar tienda y usuario' });
    }
  });

  router.get('/api/news', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      const { storeId, username } = req.query;
      let targetStoreId: string | null = null;

      if (typeof storeId === 'string' && storeId.trim()) {
        targetStoreId = storeId.trim();
      } else if (typeof username === 'string' && username.trim()) {
        const store = await getCachedStoreSummary(username.trim().toLowerCase());
        if (store) targetStoreId = store.id;
      }

      const forceFresh = req.query.fresh === '1';
      const news = await getPublicNews(prisma, { targetStoreId, forceFresh });
      return res.json({ success: true, news });
    } catch (err: any) {
      console.error('Error in GET /api/news:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al obtener novedades' });
    }
  });

  router.post('/api/admin/recharges/review', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const { txId, newStatus, adminNotes, badge } = req.body;
      if (!txId || !newStatus) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos (txId, newStatus)' });
      }

      const result = await reviewAdminRecharge(prisma, {
        txId,
        newStatus,
        adminNotes,
        badge,
        audit: buildAuditContext(req, adminCheck.user),
      });

      if (!result.ok) {
        return res.status(result.status).json({ success: false, error: result.error });
      }

      return res.json({
        success: true,
        status: result.status,
        newBalance: result.newBalance,
        newsId: result.newsId,
      });
    } catch (err: any) {
      console.error('Error in /api/admin/recharges/review:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al procesar recarga' });
    }
  });

  router.get('/api/saas/config', async (req, res) => {
    try {
      const forceFresh = req.query.fresh === '1';
      const config = await getPublicSaasConfig(prisma, forceFresh);
      return res.json({ success: true, config });
    } catch (err: any) {
      console.warn('Error in GET /api/saas/config:', err?.message);
      return res.json({ success: true, config: DEFAULT_SAAS_CONFIG });
    }
  });

  router.put('/api/admin/saas-config', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const config = await updateAdminSaasConfig(
        prisma,
        req.body || {},
        buildAuditContext(req, adminCheck.user)
      );
      return res.json({ success: true, config });
    } catch (err: any) {
      console.error('Error in PUT /api/admin/saas-config:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al guardar configuración SaaS' });
    }
  });

  router.get('/api/admin/metrics', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const metrics = await getAdminSaasMetrics(prisma, isStoreAdminSuspended);
      return res.json({ success: true, metrics });
    } catch (err: any) {
      console.error('Error in GET /api/admin/metrics:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error cargando métricas' });
    }
  });

  router.get('/api/admin/stores/:storeId/history', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const history = await getAdminStoreHistory(prisma, req.params.storeId);
      return res.json({ success: true, ...history });
    } catch (err: any) {
      console.error('Error in GET /api/admin/stores/:storeId/history:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al obtener historial' });
    }
  });

  router.post('/api/admin/stores/notes', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const { storeId, adminNotes } = req.body || {};
      if (!storeId) {
        return res.status(400).json({ success: false, error: 'Falta storeId' });
      }

      const savedNotes = await updateAdminStoreNotes(prisma, {
        storeId,
        adminNotes,
        audit: buildAuditContext(req, adminCheck.user),
      });
      return res.json({ success: true, adminNotes: savedNotes });
    } catch (err: any) {
      console.error('Error in POST /api/admin/stores/notes:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al guardar notas' });
    }
  });

  router.post('/api/admin/stores/balance', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const { storeId, mode = 'credit', amount, bonusAmount = 0, reason } = req.body || {};
      if (!storeId) {
        return res.status(400).json({ success: false, error: 'Falta storeId' });
      }

      const numericAmount = Number(amount);
      const cleanReason = String(reason || '').trim();

      if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        return res.status(400).json({ success: false, error: 'El monto debe ser mayor a 0' });
      }
      if (!cleanReason) {
        return res.status(400).json({ success: false, error: 'Debes indicar el motivo del movimiento' });
      }

      const newBalance = await adjustAdminStoreBalance(prisma, {
        storeId,
        mode,
        amount: numericAmount,
        bonusAmount,
        reason: cleanReason,
        audit: buildAuditContext(req, adminCheck.user),
      });

      return res.json({ success: true, newBalance });
    } catch (err: any) {
      console.error('Error in POST /api/admin/stores/balance:', err);
      return res.status(400).json({ success: false, error: err?.message || 'Error al actualizar saldo' });
    }
  });

  router.post('/api/admin/stores/subscription', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const { storeId, planName, billingCycle, planExpiryDate, planIsActive = true, reason } =
        req.body || {};
      if (!storeId || !planName) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos (storeId, planName)' });
      }

      const validPlans = ['PLAN_GRATUITO', 'PLAN_INICIAL', 'PLAN_COMERCIAL', 'PLAN_PREMIUM'];
      const normalizedPlan = String(planName).toUpperCase();
      if (!validPlans.includes(normalizedPlan)) {
        return res.status(400).json({ success: false, error: 'Plan no válido' });
      }

      const validCycles = ['mensual', 'trimestral', 'anual'];
      const normalizedCycle = validCycles.includes(billingCycle) ? billingCycle : 'mensual';

      const subscription = await updateAdminStoreSubscription(prisma, {
        storeId,
        normalizedPlan,
        normalizedCycle,
        planExpiryDate,
        planIsActive,
        reason,
        audit: buildAuditContext(req, adminCheck.user),
      });

      if (!subscription) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }

      return res.json({ success: true, subscription });
    } catch (err: any) {
      console.error('Error in POST /api/admin/stores/subscription:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al modificar suscripción' });
    }
  });

  router.get('/api/admin/rubros', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }
      const rubros = await listAdminRubros(prisma);
      return res.json({ success: true, rubros });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar rubros' });
    }
  });

  router.post('/api/admin/rubros', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const { id, name, sortOrder, isActive } = req.body || {};
      const cleanName = String(name || '').trim();
      if (!cleanName) {
        return res.status(400).json({ success: false, error: 'El nombre del rubro es obligatorio' });
      }

      const result = await upsertAdminRubro(prisma, {
        id,
        name: cleanName,
        sortOrder,
        isActive,
        invalidateRubrosCache,
        audit: buildAuditContext(req, adminCheck.user),
      });
      if (!result.ok) {
        return res.status(result.status).json({ success: false, error: result.error });
      }

      return res.json({ success: true, rubro: result.rubro });
    } catch (err: any) {
      console.error('Error in POST /api/admin/rubros:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al guardar rubro' });
    }
  });

  router.delete('/api/admin/rubros/:id', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const deleted = await deleteAdminRubro(prisma, {
        id: req.params.id,
        invalidateRubrosCache,
        audit: buildAuditContext(req, adminCheck.user),
      });
      if (!deleted) {
        return res.status(404).json({ success: false, error: 'Rubro no encontrado' });
      }

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar rubro' });
    }
  });

  router.get('/api/admin/stores', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const stores = await listAdminStores(prisma, {
        q: String(req.query.q || ''),
        filter: String(req.query.filter || 'todas'),
        isStoreAdminSuspended,
      });

      return res.json({ success: true, stores });
    } catch (err: any) {
      console.error('Error in GET /api/admin/stores:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar tiendas' });
    }
  });

  router.post('/api/admin/stores/toggle', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const { storeId, isDisabled, reason } = req.body || {};
      if (!storeId) {
        return res.status(400).json({ success: false, error: 'Falta storeId' });
      }

      const store = await toggleAdminStoreStatus(prisma, {
        storeId,
        isDisabled: Boolean(isDisabled),
        reason,
        invalidateStoreLookupCache,
        audit: buildAuditContext(req, adminCheck.user),
      });

      return res.json({ success: true, store });
    } catch (err: any) {
      console.error('Error in POST /api/admin/stores/toggle:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cambiar estado' });
    }
  });

  router.get('/api/admin/recharges', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const recharges = await listAdminRecharges(prisma, String(req.query.filter || 'todas'));
      return res.json({ success: true, recharges });
    } catch (err: any) {
      console.error('Error in GET /api/admin/recharges:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar recargas' });
    }
  });

  router.get('/api/admin/plans', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const plans = await listAdminPlans(prisma);
      return res.json({ success: true, plans });
    } catch (err: any) {
      console.error('Error in GET /api/admin/plans:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar planes' });
    }
  });

  router.post('/api/admin/plans/update', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const { planId, planData } = req.body || {};
      if (!planId || !planData) {
        return res.status(400).json({ success: false, error: 'Falta planId o planData' });
      }

      const plan = await updateAdminPlan(prisma, {
        planId,
        planData,
        audit: buildAuditContext(req, adminCheck.user),
      });

      return res.json({ success: true, plan });
    } catch (err: any) {
      console.error('Error in POST /api/admin/plans/update:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar plan' });
    }
  });

  router.get('/api/admin/news', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const data = await listAdminNews(prisma);
      return res.json({ success: true, ...data });
    } catch (err: any) {
      console.error('Error in GET /api/admin/news:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar novedades' });
    }
  });

  router.post('/api/admin/news', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const { id, badge, title, description, targetAudience, isPublished, storeId } = req.body || {};
      const cleanTitle = String(title || '').trim();
      const cleanDesc = String(description || '').trim();
      if (!cleanTitle || !cleanDesc) {
        return res.status(400).json({ success: false, error: 'El título y la descripción son obligatorios' });
      }

      const news = await upsertAdminNews(
        prisma,
        {
          id,
          badge,
          title: cleanTitle,
          description: cleanDesc,
          targetAudience,
          isPublished,
          storeId,
        },
        buildAuditContext(req, adminCheck.user)
      );

      return res.json({ success: true, news });
    } catch (err: any) {
      console.error('Error in POST /api/admin/news:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al guardar novedad' });
    }
  });

  router.get('/api/admin/feedbacks', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const feedbacks = await listAdminFeedbacks(prisma);
      return res.json({ success: true, feedbacks });
    } catch (err: any) {
      console.error('Error in GET /api/admin/feedbacks:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar feedbacks' });
    }
  });

  router.get('/api/admin/audit-logs', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const logs = await listAdminAuditLogs(prisma, Number(req.query.limit) || 100);
      return res.json({ success: true, logs });
    } catch (err: any) {
      console.error('Error in GET /api/admin/audit-logs:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar auditoría' });
    }
  });

  router.get('/api/admin/users', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const users = await listAdminUsers(prisma, {
        q: String(req.query.q || ''),
        role: String(req.query.role || 'admins'),
      });
      return res.json({ success: true, users });
    } catch (err: any) {
      console.error('Error in GET /api/admin/users:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar usuarios' });
    }
  });

  router.post('/api/admin/users/role', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      if (adminCheck.user?.role !== 'superadmin') {
        return res.status(403).json({
          success: false,
          error: 'Solo un SuperAdmin puede modificar roles o estados de administradores.',
        });
      }

      const { userId, role, isActive } = req.body || {};
      if (!userId) {
        return res.status(400).json({ success: false, error: 'Falta userId' });
      }

      if (userId === adminCheck.user.id) {
        return res.status(400).json({
          success: false,
          error: 'No puedes cambiar tu propio rol ni desactivar tu propia cuenta por seguridad.',
        });
      }

      const result = await updateAdminUserRole(prisma, {
        targetUserId: userId,
        role,
        isActive,
        invalidateUserCache,
        audit: buildAuditContext(req, adminCheck.user),
      });
      if (!result.ok) {
        return res.status(result.status).json({ success: false, error: result.error });
      }

      return res.json({ success: true, user: result.user });
    } catch (err: any) {
      console.error('Error in POST /api/admin/users/role:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar usuario' });
    }
  });

  router.post('/api/admin/maintenance/r2-audit', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const dryRun = req.body?.dryRun !== false;
      const graceMinutes =
        typeof req.body?.graceMinutes === 'number' && Number.isFinite(req.body.graceMinutes)
          ? req.body.graceMinutes
          : 15;
      const checkExternalUrls = Boolean(req.body?.checkExternalUrls);

      const { s3, config } = getS3Client();
      const report = await runR2AndMediaAudit(
        {
          prisma,
          s3,
          r2Config: config,
          localUploadsDir,
          privateUploadsDir,
          pendingPrivateUploadOwners,
          onStoresModified: () => invalidateStoreLookupCache(),
        },
        { dryRun, graceMinutes, checkExternalUrls }
      );

      if (!dryRun && process.env.DATABASE_URL) {
        recordAdminAuditLog(prisma, {
          audit: buildAuditContext(req, adminCheck.user),
          action: 'EDITAR_CONFIG_SAAS',
          targetEntity: 'SaasSetting',
          targetId: 'r2-audit',
          targetName: 'Auditoría R2 y Fotos',
          details: {
            maintenanceType: 'r2_audit',
            graceMinutes: report.graceMinutes,
            checkExternalUrls: report.checkExternalUrls,
            summary: report.summary,
            executedBy: adminCheck.user?.email,
          },
        });
      }

      return res.json({ success: true, report });
    } catch (err: any) {
      console.error('Error in POST /api/admin/maintenance/r2-audit:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al auditar almacenamiento R2' });
    }
  });

  router.post('/api/admin/maintenance/db-orphans-audit', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const dryRun = req.body?.dryRun !== false;
      const cleanSoftDeletedStores = req.body?.cleanSoftDeletedStores !== false;
      const cleanOrphanUsers = req.body?.cleanOrphanUsers !== false;
      const cleanAuthOrphanUsers = req.body?.cleanAuthOrphanUsers !== false;

      const report = await runDatabaseOrphansAudit(
        {
          prisma,
          deleteStorageUrl: (urlOrKey) => deleteFromStorage(urlOrKey),
          cleanupStoreMemory: (storeId) => cleanupChatbotStoreState(storeId),
          invalidateStoreCache: (keyOrId) => invalidateStoreLookupCache(keyOrId),
          invalidateUserCache: (userId) => invalidateUserCache(userId),
          invalidateNewsCache: invalidateNewsGlobalCache,
        },
        {
          dryRun,
          cleanSoftDeletedStores,
          cleanOrphanUsers,
          cleanAuthOrphanUsers,
        }
      );

      if (!dryRun && process.env.DATABASE_URL) {
        recordAdminAuditLog(prisma, {
          audit: buildAuditContext(req, adminCheck.user),
          action: 'EDITAR_CONFIG_SAAS',
          targetEntity: 'SaasSetting',
          targetId: 'db-orphans-audit',
          targetName: 'Auditoría BD Huérfanos',
          details: {
            maintenanceType: 'db_orphans_audit',
            options: report.options,
            counts: report.counts,
            executed: report.executed,
            executedBy: adminCheck.user?.email,
          },
        });
      }

      return res.json({ success: true, report });
    } catch (err: any) {
      console.error('Error in POST /api/admin/maintenance/db-orphans-audit:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al auditar huérfanos en BD' });
    }
  });

  return router;
}
