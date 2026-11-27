import express from 'express';
import { sendWithConditionalEtag } from '../../core';
import {
  adjustAdminStoreBalance,
  bulkToggleAdminStores,
  deleteAdminStore,
  getAdminSaasMetrics,
  getAdminStoreHistory,
  grantOrUpdateAdminStoreMember,
  listAdminStoreMembers,
  listAdminStores,
  notifyAdminStores,
  revokeAdminStoreMember,
  toggleAdminStoreStatus,
  updateAdminStoreModules,
  updateAdminStoreNotes,
  updateAdminStoreSubscription,
} from './adminSaasService';
import {
  adjustAdminStoreBalanceRequestSchema,
  bulkNotifyStoresRequestSchema,
  bulkToggleStoresRequestSchema,
  deleteAdminStoreRequestSchema,
  toggleAdminStoreStatusRequestSchema,
  updateAdminStoreModulesRequestSchema,
  updateAdminStoreNotesRequestSchema,
  updateAdminStoreSubscriptionRequestSchema,
  upsertAdminStoreMemberRequestSchema,
} from './adminSaasSchemas';
import type { AdminSubRouterContext } from './adminSaasRouter';

export function registerAdminStoresRoutes(router: express.Router, ctx: AdminSubRouterContext) {
  const {
    prisma,
    getVerifiedAdminUser,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
    invalidateUserCache,
    invalidateUserCacheForUsersOrEmails,
    cleanupChatbotStoreState,
    deleteFromStorage,
    buildAuditContext,
  } = ctx;

  router.get('/api/admin/metrics', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const metrics = await getAdminSaasMetrics(prisma, isStoreAdminSuspended);
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, metrics },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in GET /api/admin/metrics:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error cargando métricas' });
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
        plan: String(req.query.plan || 'todos'),
        isStoreAdminSuspended,
      });

      return sendWithConditionalEtag(
        req,
        res,
        { success: true, stores },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in GET /api/admin/stores:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar tiendas' });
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

  router.get('/api/admin/stores/:storeId/members', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const result = await listAdminStoreMembers(prisma, req.params.storeId);
      if (!result.ok) {
        return res.status(result.status).json({ success: false, error: result.error });
      }
      return res.json({ success: true, owner: result.owner, members: result.members });
    } catch (err: any) {
      console.error('Error in GET /api/admin/stores/:storeId/members:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar miembros' });
    }
  });

  router.post('/api/admin/stores/:storeId/members', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const parsed = upsertAdminStoreMemberRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos inválidos para el miembro',
        });
      }

      const result = await grantOrUpdateAdminStoreMember(
        prisma,
        {
          invalidateStoreLookupCache,
          invalidateUserCache,
          invalidateUserCacheForUsersOrEmails,
        },
        {
          storeId: req.params.storeId,
          email: parsed.data.email,
          name: parsed.data.name,
          phone: parsed.data.phone,
          role: parsed.data.role,
          status: parsed.data.status,
          audit: buildAuditContext(req, adminCheck.user),
        }
      );

      if (!result.ok) {
        return res.status(result.status).json({ success: false, error: result.error });
      }
      return res.json({ success: true, member: result.member, members: result.members });
    } catch (err: any) {
      console.error('Error in POST /api/admin/stores/:storeId/members:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al asignar acceso a la tienda' });
    }
  });

  router.delete('/api/admin/stores/:storeId/members/:memberId', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const result = await revokeAdminStoreMember(
        prisma,
        {
          invalidateStoreLookupCache,
          invalidateUserCache,
          invalidateUserCacheForUsersOrEmails,
        },
        {
          storeId: req.params.storeId,
          memberId: req.params.memberId,
          audit: buildAuditContext(req, adminCheck.user),
        }
      );

      if (!result.ok) {
        return res.status(result.status).json({ success: false, error: result.error });
      }
      return res.json({ success: true, members: result.members });
    } catch (err: any) {
      console.error('Error in DELETE /api/admin/stores/:storeId/members/:memberId:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al revocar acceso' });
    }
  });

  router.post('/api/admin/stores/notes', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const parsed = updateAdminStoreNotesRequestSchema.safeParse({
        storeId: req.body?.storeId ?? '',
        adminNotes: req.body?.adminNotes,
      });
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Falta storeId' });
      }

      const savedNotes = await updateAdminStoreNotes(prisma, {
        storeId: parsed.data.storeId,
        adminNotes: typeof parsed.data.adminNotes === 'string' ? parsed.data.adminNotes : '',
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

      const body = req.body || {};
      const parsed = adjustAdminStoreBalanceRequestSchema.safeParse({
        storeId: body.storeId ?? '',
        mode: body.mode ?? 'credit',
        amount: body.amount,
        bonusAmount: body.bonusAmount ?? 0,
        reason: typeof body.reason === 'string' ? body.reason : String(body.reason || ''),
      });
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0];
        return res.status(400).json({
          success: false,
          error: firstIssue?.message || 'Parámetros inválidos',
        });
      }

      const newBalance = await adjustAdminStoreBalance(prisma, {
        storeId: parsed.data.storeId,
        mode: parsed.data.mode,
        amount: parsed.data.amount,
        bonusAmount: parsed.data.bonusAmount,
        reason: parsed.data.reason,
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

      const body = req.body || {};
      const parsed = updateAdminStoreSubscriptionRequestSchema.safeParse({
        storeId: body.storeId ?? '',
        planName: body.planName ?? '',
        billingCycle: body.billingCycle,
        planExpiryDate: body.planExpiryDate,
        planIsActive: body.planIsActive ?? true,
        reason: body.reason,
      });
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: 'Faltan parámetros requeridos (storeId, planName)',
        });
      }

      const validPlans = ['PLAN_GRATUITO', 'PLAN_INICIAL', 'PLAN_COMERCIAL', 'PLAN_PREMIUM'];
      const normalizedPlan = parsed.data.planName.toUpperCase();
      if (!validPlans.includes(normalizedPlan)) {
        return res.status(400).json({ success: false, error: 'Plan no válido' });
      }

      const validCycles = ['mensual', 'trimestral', 'anual'];
      const normalizedCycle =
        parsed.data.billingCycle && validCycles.includes(parsed.data.billingCycle)
          ? parsed.data.billingCycle
          : 'mensual';

      const subscription = await updateAdminStoreSubscription(prisma, {
        storeId: parsed.data.storeId,
        normalizedPlan,
        normalizedCycle,
        planExpiryDate: parsed.data.planExpiryDate || undefined,
        planIsActive: parsed.data.planIsActive,
        reason: parsed.data.reason || undefined,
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

  router.post('/api/admin/stores/toggle', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const body = req.body || {};
      const parsed = toggleAdminStoreStatusRequestSchema.safeParse({
        storeId: body.storeId ?? '',
        isDisabled: body.isDisabled,
        reason: body.reason,
      });
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Falta storeId' });
      }

      const store = await toggleAdminStoreStatus(prisma, {
        storeId: parsed.data.storeId,
        isDisabled: Boolean(parsed.data.isDisabled),
        reason: parsed.data.reason || undefined,
        invalidateStoreLookupCache,
        audit: buildAuditContext(req, adminCheck.user),
      });

      return res.json({ success: true, store });
    } catch (err: any) {
      console.error('Error in POST /api/admin/stores/toggle:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cambiar estado' });
    }
  });

  router.post('/api/admin/stores/delete', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const rawStoreId = req.body?.storeId;
      const parsed = deleteAdminStoreRequestSchema.safeParse({
        storeId: typeof rawStoreId === 'string' ? rawStoreId : '',
        hardDelete: req.body?.hardDelete,
      });
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Falta storeId' });
      }

      const hardDelete = parsed.data.hardDelete ?? true;
      console.log(
        `[API /api/admin/stores/delete] Admin ${adminCheck.user?.email} eliminando tienda ${parsed.data.storeId}...`
      );

      const result = await deleteAdminStore(
        prisma,
        {
          invalidateStoreLookupCache,
          invalidateUserCache,
          cleanupChatbotStoreState,
          deleteFromStorage,
        },
        {
          storeId: parsed.data.storeId,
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

  router.post('/api/admin/stores/bulk-toggle', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const parsed = bulkToggleStoresRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Parámetros inválidos',
        });
      }

      const result = await bulkToggleAdminStores(prisma, {
        storeIds: parsed.data.storeIds,
        isDisabled: parsed.data.isDisabled,
        reason: parsed.data.reason || undefined,
        invalidateStoreLookupCache,
        audit: buildAuditContext(req, adminCheck.user),
      });

      return res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('Error in POST /api/admin/stores/bulk-toggle:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error en acción masiva' });
    }
  });

  router.post('/api/admin/stores/notify', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const parsed = bulkNotifyStoresRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Parámetros inválidos para el aviso',
        });
      }

      const result = await notifyAdminStores(prisma, {
        storeIds: parsed.data.storeIds,
        badge: parsed.data.badge,
        title: parsed.data.title,
        description: parsed.data.description,
        audit: buildAuditContext(req, adminCheck.user),
      });

      return res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('Error in POST /api/admin/stores/notify:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al enviar avisos' });
    }
  });

  router.post('/api/admin/stores/modules', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const parsed = updateAdminStoreModulesRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos inválidos',
        });
      }

      const store = await updateAdminStoreModules(prisma, {
        storeId: parsed.data.storeId,
        showMiWebModule: parsed.data.showMiWebModule,
        moduleMayoristas: parsed.data.moduleMayoristas,
        moduleAsesores: parsed.data.moduleAsesores,
        invalidateStoreLookupCache,
        audit: buildAuditContext(req, adminCheck.user),
      });

      return res.json({ success: true, store });
    } catch (err: any) {
      console.error('Error in POST /api/admin/stores/modules:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar módulos' });
    }
  });
}
