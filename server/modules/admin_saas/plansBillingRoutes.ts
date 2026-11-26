import express from 'express';
import { sendWithConditionalEtag } from '../../core';
import {
  DEFAULT_SAAS_CONFIG,
  getPublicSaasConfig,
  listAdminPlans,
  listAdminRecharges,
  reviewAdminRecharge,
  updateAdminPlan,
  updateAdminSaasConfig,
} from './adminSaasService';
import {
  reviewAdminRechargeRequestSchema,
  updateAdminPlanRequestSchema,
  updateAdminSaasConfigRequestSchema,
} from './adminSaasSchemas';
import type { AdminSubRouterContext } from './adminSaasRouter';

export function registerAdminPlansBillingRoutes(router: express.Router, ctx: AdminSubRouterContext) {
  const { prisma, getVerifiedAdminUser, buildAuditContext } = ctx;

  router.get('/api/saas/config', async (req, res) => {
    try {
      const forceFresh = req.query.fresh === '1';
      const config = await getPublicSaasConfig(prisma, forceFresh);
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, config },
        {
          cacheControl: forceFresh ? 'no-store' : 'public, max-age=15, stale-while-revalidate=45',
          vary: 'Accept-Encoding',
        }
      );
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

      const parsed = updateAdminSaasConfigRequestSchema.safeParse(req.body || {});
      const body = parsed.success ? parsed.data : {};

      const config = await updateAdminSaasConfig(
        prisma,
        body,
        buildAuditContext(req, adminCheck.user)
      );
      return res.json({ success: true, config });
    } catch (err: any) {
      console.error('Error in PUT /api/admin/saas-config:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al guardar configuración SaaS' });
    }
  });

  router.get('/api/admin/recharges', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const recharges = await listAdminRecharges(prisma, String(req.query.filter || 'todas'));
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, recharges },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in GET /api/admin/recharges:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar recargas' });
    }
  });

  router.post('/api/admin/recharges/review', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const body = req.body || {};
      const parsed = reviewAdminRechargeRequestSchema.safeParse({
        txId: body.txId ?? '',
        newStatus: body.newStatus,
        adminNotes: body.adminNotes,
        badge: body.badge,
      });
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: 'Faltan parámetros requeridos (txId, newStatus)',
        });
      }

      const result = await reviewAdminRecharge(prisma, {
        txId: parsed.data.txId,
        newStatus: parsed.data.newStatus,
        adminNotes: parsed.data.adminNotes || undefined,
        badge: parsed.data.badge || undefined,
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

  router.get('/api/admin/plans', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const plans = await listAdminPlans(prisma);
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, plans },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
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

      const body = req.body || {};
      const parsed = updateAdminPlanRequestSchema.safeParse({
        planId: body.planId ?? '',
        planData: body.planData,
      });
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Falta planId o planData' });
      }

      const plan = await updateAdminPlan(prisma, {
        planId: parsed.data.planId,
        planData: parsed.data.planData,
        audit: buildAuditContext(req, adminCheck.user),
      });

      return res.json({ success: true, plan });
    } catch (err: any) {
      console.error('Error in POST /api/admin/plans/update:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar plan' });
    }
  });
}
