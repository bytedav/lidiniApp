import express from 'express';
import { sendWithConditionalEtag } from '../../core';
import {
  createStoreFeedback,
  deleteAdminFeedback,
  deleteAdminNews,
  deleteAdminRubro,
  getPublicNews,
  listAdminFeedbacks,
  listAdminNews,
  listAdminRubros,
  upsertAdminNews,
  upsertAdminRubro,
} from './adminSaasService';
import {
  createFeedbackRequestSchema,
  deleteAdminNewsRequestSchema,
  upsertAdminNewsRequestSchema,
  upsertAdminRubroRequestSchema,
} from './adminSaasSchemas';
import type { AdminSubRouterContext } from './adminSaasRouter';

export function registerAdminContentRoutes(router: express.Router, ctx: AdminSubRouterContext) {
  const {
    prisma,
    getVerifiedAuth,
    getVerifiedAdminUser,
    getCachedStoreSummary,
    invalidateRubrosCache,
    buildAuditContext,
  } = ctx;

  router.post('/api/feedbacks', async (req, res) => {
    try {
      const parsed = createFeedbackRequestSchema.safeParse({
        storeSlug: req.body?.storeSlug,
        message: typeof req.body?.message === 'string' ? req.body.message : String(req.body?.message || ''),
      });
      const cleanSlug = parsed.success ? String(parsed.data.storeSlug || '').toLowerCase().trim() : '';

      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Falta el mensaje' });
      }

      await createStoreFeedback(prisma, {
        storeId: store?.id || null,
        userId: auth.user.id,
        message: parsed.data.message,
      });
      return res.json({ success: true });
    } catch (err: any) {
      console.error('Error in POST /api/feedbacks:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al enviar comentario' });
    }
  });

  router.get('/api/admin/feedbacks', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const feedbacks = await listAdminFeedbacks(prisma);
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, feedbacks },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in GET /api/admin/feedbacks:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar feedbacks' });
    }
  });

  router.delete('/api/admin/feedbacks/:id', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const deleted = await deleteAdminFeedback(prisma, {
        id: req.params.id,
        audit: buildAuditContext(req, adminCheck.user),
      });
      if (!deleted) {
        return res.status(404).json({ success: false, error: 'Comentario no encontrado' });
      }
      return res.json({ success: true });
    } catch (err: any) {
      console.error('Error in DELETE /api/admin/feedbacks/:id:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar feedback' });
    }
  });

  router.get('/api/news', async (req, res) => {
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
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, news },
        {
          cacheControl: forceFresh ? 'no-store' : 'public, max-age=15, stale-while-revalidate=45',
          vary: 'Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in GET /api/news:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al obtener novedades' });
    }
  });

  router.get('/api/admin/news', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const data = await listAdminNews(prisma);
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, ...data },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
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

      const body = req.body || {};
      const parsed = upsertAdminNewsRequestSchema.safeParse({
        id: body.id,
        badge: body.badge,
        title: typeof body.title === 'string' ? body.title : String(body.title || ''),
        description:
          typeof body.description === 'string' ? body.description : String(body.description || ''),
        targetAudience: body.targetAudience,
        isPublished: body.isPublished,
        storeId: body.storeId,
      });
      if (!parsed.success) {
        return res
          .status(400)
          .json({ success: false, error: 'El título y la descripción son obligatorios' });
      }

      const news = await upsertAdminNews(
        prisma,
        {
          id: parsed.data.id || undefined,
          badge: parsed.data.badge || undefined,
          title: parsed.data.title,
          description: parsed.data.description,
          targetAudience: parsed.data.targetAudience || undefined,
          isPublished: parsed.data.isPublished,
          storeId: parsed.data.storeId,
        },
        buildAuditContext(req, adminCheck.user)
      );

      return res.json({ success: true, news });
    } catch (err: any) {
      console.error('Error in POST /api/admin/news:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al guardar novedad' });
    }
  });

  router.post('/api/admin/news/delete', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const parsed = deleteAdminNewsRequestSchema.safeParse({
        newsId: typeof req.body?.newsId === 'string' ? req.body.newsId : String(req.body?.newsId || ''),
      });
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Falta newsId' });
      }

      console.log(
        `[API /api/admin/news/delete] Admin ${adminCheck.user?.email} eliminando novedad ${parsed.data.newsId}...`
      );
      const result = await deleteAdminNews(
        prisma,
        parsed.data.newsId,
        buildAuditContext(req, adminCheck.user)
      );
      console.log(`[API /api/admin/news/delete] Novedad ${parsed.data.newsId} eliminada con éxito.`);
      return res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('Error in /api/admin/news/delete:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar novedad' });
    }
  });

  router.get('/api/admin/rubros', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }
      const rubros = await listAdminRubros(prisma);
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, rubros },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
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

      const body = req.body || {};
      const parsed = upsertAdminRubroRequestSchema.safeParse({
        id: body.id,
        name: typeof body.name === 'string' ? body.name : String(body.name || ''),
        sortOrder: body.sortOrder,
        isActive: body.isActive,
      });
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'El nombre del rubro es obligatorio' });
      }

      const result = await upsertAdminRubro(prisma, {
        id: parsed.data.id || undefined,
        name: parsed.data.name,
        sortOrder: parsed.data.sortOrder,
        isActive: parsed.data.isActive,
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
}
