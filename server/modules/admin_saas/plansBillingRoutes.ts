import express from 'express';
import { sendWithConditionalEtag } from '../../core';
import {
  DEFAULT_SAAS_CONFIG,
  getPublicSaasConfig,
  invalidateSaasConfigCache,
  listAdminPlans,
  listAdminRecharges,
  recordAdminAuditLog,
  reviewAdminRecharge,
  updateAdminPlan,
  updateAdminSaasConfig,
} from './adminSaasService';
import { broadcastGlobalRealtimeEvent } from '../../chatbot/chatbotRealtime';
import {
  getAdminPlatformMpConfig,
  testAdminPlatformMpConnection,
  upsertAdminPlatformMpConfig,
} from '../plans_billing/platformMercadoPagoService';
import {
  reviewAdminRechargeRequestSchema,
  testAdminPlatformMpConfigSchema,
  updateAdminPlanRequestSchema,
  updateAdminPlatformMpConfigSchema,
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

  router.get('/api/admin/platform-mercadopago', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }
      const config = await getAdminPlatformMpConfig(prisma);
      res.set('Cache-Control', 'private, no-store');
      return res.json({ success: true, config });
    } catch (err: any) {
      console.error('Error in GET /api/admin/platform-mercadopago:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error al cargar credenciales de Mercado Pago Suscripciones',
      });
    }
  });

  router.put('/api/admin/platform-mercadopago', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }
      const parsed = updateAdminPlatformMpConfigSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos inválidos para Mercado Pago Suscripciones',
        });
      }

      const config = await upsertAdminPlatformMpConfig(prisma, parsed.data);
      invalidateSaasConfigCache();
      broadcastGlobalRealtimeEvent('saas_config');

      recordAdminAuditLog(prisma, {
        audit: buildAuditContext(req, adminCheck.user),
        action: 'EDITAR_CONFIG_SAAS',
        targetEntity: 'SaasSetting',
        targetId: 'platform_mercadopago',
        targetName: 'Mercado Pago Suscripciones',
        details: {
          enabled: config.enabled,
          environment: config.environment,
          publicKeyConfigured: Boolean(config.publicKey),
          accessTokenUpdated: Boolean(parsed.data.accessToken || parsed.data.clearAccessToken),
          webhookSecretUpdated: Boolean(parsed.data.webhookSecret || parsed.data.clearWebhookSecret),
        },
      });

      return res.json({ success: true, config });
    } catch (err: any) {
      console.error('Error in PUT /api/admin/platform-mercadopago:', err);
      return res.status(400).json({
        success: false,
        error: err?.message || 'No se pudieron guardar las credenciales de Mercado Pago',
      });
    }
  });

  router.post('/api/admin/platform-mercadopago/test', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }
      const parsed = testAdminPlatformMpConfigSchema.safeParse(req.body || {});
      const result = await testAdminPlatformMpConnection(
        prisma,
        parsed.success ? parsed.data.accessToken : undefined
      );
      return res.status(result.ok ? 200 : 400).json({
        success: result.ok,
        collectorId: result.collectorId,
        accountLabel: result.accountLabel,
        siteId: result.siteId,
        error: result.error,
        config: result.config,
      });
    } catch (err: any) {
      console.error('Error in POST /api/admin/platform-mercadopago/test:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error al probar conexión con Mercado Pago',
      });
    }
  });
}
