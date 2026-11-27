import express from 'express';
import { sendWithConditionalEtag } from '../../core';
import {
  invalidateNewsGlobalCache,
  listAdminAuditLogs,
  listAdminUsers,
  recordAdminAuditLog,
  runDatabaseOrphansAudit,
  runR2AndMediaAudit,
  updateAdminUserRole,
} from './adminSaasService';
import {
  runDbOrphansAuditRequestSchema,
  runR2AuditRequestSchema,
  updateAdminUserRoleRequestSchema,
} from './adminSaasSchemas';
import type { AdminSubRouterContext } from './adminSaasRouter';

export function registerAdminSecurityMaintenanceRoutes(
  router: express.Router,
  ctx: AdminSubRouterContext
) {
  const {
    prisma,
    getVerifiedAdminUser,
    invalidateStoreLookupCache,
    invalidateUserCache,
    cleanupChatbotStoreState,
    deleteFromStorage,
    getS3Client,
    localUploadsDir,
    privateUploadsDir,
    pendingPrivateUploadOwners,
    buildAuditContext,
  } = ctx;

  router.get('/api/admin/audit-logs', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const logs = await listAdminAuditLogs(prisma, {
        limit: Number(req.query.limit) || 120,
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        action: typeof req.query.action === 'string' ? req.query.action : undefined,
      });
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, logs },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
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
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, users },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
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

      const body = req.body || {};
      const parsed = updateAdminUserRoleRequestSchema.safeParse({
        userId: body.userId ?? '',
        role: body.role,
        isActive: body.isActive,
      });
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Falta userId' });
      }

      if (parsed.data.userId === adminCheck.user.id) {
        return res.status(400).json({
          success: false,
          error: 'No puedes cambiar tu propio rol ni desactivar tu propia cuenta por seguridad.',
        });
      }

      const result = await updateAdminUserRole(prisma, {
        targetUserId: parsed.data.userId,
        role: parsed.data.role,
        isActive: parsed.data.isActive,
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

      const parsed = runR2AuditRequestSchema.safeParse(req.body || {});
      const dryRun = parsed.success ? parsed.data.dryRun !== false : req.body?.dryRun !== false;
      const graceMinutes =
        parsed.success && typeof parsed.data.graceMinutes === 'number'
          ? parsed.data.graceMinutes
          : typeof req.body?.graceMinutes === 'number' && Number.isFinite(req.body.graceMinutes)
            ? req.body.graceMinutes
            : 15;
      const checkExternalUrls = parsed.success
        ? Boolean(parsed.data.checkExternalUrls)
        : Boolean(req.body?.checkExternalUrls);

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

      const parsed = runDbOrphansAuditRequestSchema.safeParse(req.body || {});
      const dryRun = parsed.success ? parsed.data.dryRun !== false : req.body?.dryRun !== false;
      const cleanSoftDeletedStores = parsed.success
        ? parsed.data.cleanSoftDeletedStores !== false
        : req.body?.cleanSoftDeletedStores !== false;
      const cleanOrphanUsers = parsed.success
        ? parsed.data.cleanOrphanUsers !== false
        : req.body?.cleanOrphanUsers !== false;
      const cleanAuthOrphanUsers = parsed.success
        ? parsed.data.cleanAuthOrphanUsers !== false
        : req.body?.cleanAuthOrphanUsers !== false;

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
}
