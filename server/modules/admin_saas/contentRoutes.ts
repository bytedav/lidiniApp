import express from 'express';
import { sendWithConditionalEtag } from '../../core';
import {
  createStoreFeedback,
  deleteAdminAnnouncement,
  deleteAdminBlogCategory,
  deleteAdminBlogPost,
  deleteAdminFeedback,
  deleteAdminNews,
  deleteAdminRubro,
  deleteAdminTutorial,
  deleteAdminTutorialCategory,
  getPublicAnnouncements,
  getPublicBlogPostBySlug,
  getPublicNews,
  listAdminAnnouncements,
  listAdminBlogPosts,
  listAdminFeedbacks,
  listAdminNews,
  listAdminRubros,
  listAdminTutorials,
  listBlogCategories,
  listPublicBlogPosts,
  listPublicTutorials,
  listTutorialCategories,
  upsertAdminAnnouncement,
  upsertAdminBlogCategory,
  upsertAdminBlogPost,
  upsertAdminNews,
  upsertAdminRubro,
  upsertAdminTutorial,
  upsertAdminTutorialCategory,
} from './adminSaasService';
import {
  createFeedbackRequestSchema,
  deleteAdminAnnouncementRequestSchema,
  deleteAdminBlogRequestSchema,
  deleteAdminNewsRequestSchema,
  deleteAdminTutorialRequestSchema,
  upsertAdminAnnouncementRequestSchema,
  upsertAdminBlogRequestSchema,
  upsertAdminContentCategoryRequestSchema,
  upsertAdminNewsRequestSchema,
  upsertAdminRubroRequestSchema,
  upsertAdminTutorialRequestSchema,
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
        version: body.version,
        title: typeof body.title === 'string' ? body.title : String(body.title || ''),
        description:
          typeof body.description === 'string' ? body.description : String(body.description || ''),
        isPublished: body.isPublished,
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
          version: parsed.data.version || null,
          title: parsed.data.title,
          description: parsed.data.description,
          isPublished: parsed.data.isPublished,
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

  // -------------------------------------------------------------------------
  // Anuncios y Notificaciones
  // -------------------------------------------------------------------------
  router.get('/api/announcements', async (req, res) => {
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
      const announcements = await getPublicAnnouncements(prisma, { targetStoreId, forceFresh });
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, announcements },
        {
          cacheControl: forceFresh ? 'no-store' : 'public, max-age=15, stale-while-revalidate=45',
          vary: 'Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in GET /api/announcements:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al obtener anuncios' });
    }
  });

  router.get('/api/admin/announcements', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }
      const data = await listAdminAnnouncements(prisma);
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
      console.error('Error in GET /api/admin/announcements:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar anuncios' });
    }
  });

  router.post('/api/admin/announcements', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const body = req.body || {};
      const parsed = upsertAdminAnnouncementRequestSchema.safeParse({
        id: body.id,
        badge: body.badge,
        title: typeof body.title === 'string' ? body.title : String(body.title || ''),
        description:
          typeof body.description === 'string' ? body.description : String(body.description || ''),
        ctaUrl: body.ctaUrl,
        isGlobal: body.isGlobal,
        isPublished: body.isPublished,
        storeId: body.storeId,
        storeIds: Array.isArray(body.storeIds) ? body.storeIds : undefined,
      });
      if (!parsed.success) {
        return res
          .status(400)
          .json({ success: false, error: 'El título y el mensaje del anuncio son obligatorios' });
      }

      const announcement = await upsertAdminAnnouncement(
        prisma,
        {
          id: parsed.data.id || undefined,
          badge: parsed.data.badge || undefined,
          title: parsed.data.title,
          description: parsed.data.description,
          ctaUrl: parsed.data.ctaUrl || null,
          isGlobal: parsed.data.isGlobal,
          isPublished: parsed.data.isPublished,
          storeId: parsed.data.storeId || null,
          storeIds: parsed.data.storeIds,
        },
        buildAuditContext(req, adminCheck.user)
      );

      return res.json({ success: true, announcement });
    } catch (err: any) {
      console.error('Error in POST /api/admin/announcements:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al guardar anuncio' });
    }
  });

  router.post('/api/admin/announcements/delete', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }
      const parsed = deleteAdminAnnouncementRequestSchema.safeParse({
        announcementId:
          typeof req.body?.announcementId === 'string'
            ? req.body.announcementId
            : String(req.body?.announcementId || ''),
      });
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Falta announcementId' });
      }

      const result = await deleteAdminAnnouncement(
        prisma,
        parsed.data.announcementId,
        buildAuditContext(req, adminCheck.user)
      );
      return res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('Error in POST /api/admin/announcements/delete:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar anuncio' });
    }
  });

  // -------------------------------------------------------------------------
  // Blog del Superadministrador
  // -------------------------------------------------------------------------
  router.get('/api/blog', async (req, res) => {
    try {
      const forceFresh = req.query.fresh === '1';
      const [posts, categories] = await Promise.all([
        listPublicBlogPosts(prisma, forceFresh),
        listBlogCategories(prisma),
      ]);
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, posts, categories },
        {
          cacheControl: forceFresh ? 'no-store' : 'public, max-age=15, stale-while-revalidate=60',
          vary: 'Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in GET /api/blog:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar blog' });
    }
  });

  router.get('/api/blog/:slug', async (req, res) => {
    try {
      const post = await getPublicBlogPostBySlug(prisma, String(req.params.slug || '').trim());
      if (!post) {
        return res.status(404).json({ success: false, error: 'Artículo no encontrado' });
      }
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, post },
        {
          cacheControl: 'public, max-age=15, stale-while-revalidate=60',
          vary: 'Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in GET /api/blog/:slug:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar artículo' });
    }
  });

  router.get('/api/admin/blog', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }
      const [posts, categories] = await Promise.all([
        listAdminBlogPosts(prisma),
        listBlogCategories(prisma),
      ]);
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, posts, categories },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in GET /api/admin/blog:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar artículos' });
    }
  });

  router.post('/api/admin/blog', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }
      const body = req.body || {};
      const parsed = upsertAdminBlogRequestSchema.safeParse({
        id: body.id,
        title: typeof body.title === 'string' ? body.title : String(body.title || ''),
        content: typeof body.content === 'string' ? body.content : String(body.content || ''),
        coverImageUrl: body.coverImageUrl,
        categoryId: body.categoryId,
        category: body.category,
        isPublished: body.isPublished,
      });
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Título y contenido obligatorios',
        });
      }

      const post = await upsertAdminBlogPost(
        prisma,
        {
          id: parsed.data.id || undefined,
          title: parsed.data.title,
          content: parsed.data.content,
          coverImageUrl: parsed.data.coverImageUrl || null,
          categoryId: parsed.data.categoryId || null,
          category: parsed.data.category || null,
          isPublished: parsed.data.isPublished,
        },
        buildAuditContext(req, adminCheck.user)
      );

      return res.json({ success: true, post });
    } catch (err: any) {
      console.error('Error in POST /api/admin/blog:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al guardar artículo' });
    }
  });

  router.post('/api/admin/blog/delete', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }
      const parsed = deleteAdminBlogRequestSchema.safeParse({
        postId: typeof req.body?.postId === 'string' ? req.body.postId : String(req.body?.postId || ''),
      });
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Falta postId' });
      }

      const result = await deleteAdminBlogPost(
        prisma,
        parsed.data.postId,
        buildAuditContext(req, adminCheck.user)
      );
      return res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('Error in POST /api/admin/blog/delete:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar artículo' });
    }
  });

  router.post('/api/admin/blog/categories', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }
      const parsed = upsertAdminContentCategoryRequestSchema.safeParse({
        id: req.body?.id,
        name: typeof req.body?.name === 'string' ? req.body.name : String(req.body?.name || ''),
        sortOrder: req.body?.sortOrder,
      });
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'El nombre de la categoría es obligatorio',
        });
      }
      const result = await upsertAdminBlogCategory(
        prisma,
        parsed.data,
        buildAuditContext(req, adminCheck.user)
      );
      if (!result.ok) {
        return res.status(result.status).json({ success: false, error: result.error });
      }
      return res.json({ success: true, category: result.category, categories: result.categories });
    } catch (err: any) {
      console.error('Error in POST /api/admin/blog/categories:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al guardar categoría' });
    }
  });

  router.delete('/api/admin/blog/categories/:id', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }
      const result = await deleteAdminBlogCategory(
        prisma,
        req.params.id,
        buildAuditContext(req, adminCheck.user)
      );
      if (!result.ok) {
        return res.status(result.status).json({ success: false, error: result.error });
      }
      return res.json({ success: true, categories: result.categories });
    } catch (err: any) {
      console.error('Error in DELETE /api/admin/blog/categories/:id:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar categoría' });
    }
  });

  // -------------------------------------------------------------------------
  // Tutoriales en Video del Superadministrador
  // -------------------------------------------------------------------------
  router.get('/api/tutorials', async (req, res) => {
    try {
      const forceFresh = req.query.fresh === '1';
      const [tutorials, categories] = await Promise.all([
        listPublicTutorials(prisma, forceFresh),
        listTutorialCategories(prisma),
      ]);
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, tutorials, categories },
        {
          cacheControl: forceFresh ? 'no-store' : 'public, max-age=15, stale-while-revalidate=60',
          vary: 'Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in GET /api/tutorials:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar tutoriales' });
    }
  });

  router.get('/api/admin/tutorials', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }
      const [tutorials, categories] = await Promise.all([
        listAdminTutorials(prisma),
        listTutorialCategories(prisma),
      ]);
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, tutorials, categories },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in GET /api/admin/tutorials:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar tutoriales' });
    }
  });

  router.post('/api/admin/tutorials', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }
      const body = req.body || {};
      const parsed = upsertAdminTutorialRequestSchema.safeParse({
        id: body.id,
        title: typeof body.title === 'string' ? body.title : String(body.title || ''),
        description: body.description,
        categoryId: body.categoryId,
        category: body.category,
        videoUrl: typeof body.videoUrl === 'string' ? body.videoUrl : String(body.videoUrl || ''),
        isPublished: body.isPublished,
      });
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Título y video obligatorios',
        });
      }

      const tutorial = await upsertAdminTutorial(
        prisma,
        {
          id: parsed.data.id || undefined,
          title: parsed.data.title,
          description: parsed.data.description || null,
          categoryId: parsed.data.categoryId || null,
          category: parsed.data.category || null,
          videoUrl: parsed.data.videoUrl,
          isPublished: parsed.data.isPublished,
        },
        buildAuditContext(req, adminCheck.user)
      );

      return res.json({ success: true, tutorial });
    } catch (err: any) {
      console.error('Error in POST /api/admin/tutorials:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al guardar tutorial' });
    }
  });

  router.post('/api/admin/tutorials/delete', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }
      const parsed = deleteAdminTutorialRequestSchema.safeParse({
        tutorialId:
          typeof req.body?.tutorialId === 'string'
            ? req.body.tutorialId
            : String(req.body?.tutorialId || ''),
      });
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Falta tutorialId' });
      }

      const result = await deleteAdminTutorial(
        prisma,
        parsed.data.tutorialId,
        buildAuditContext(req, adminCheck.user)
      );
      return res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('Error in POST /api/admin/tutorials/delete:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar tutorial' });
    }
  });

  router.post('/api/admin/tutorials/categories', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }
      const parsed = upsertAdminContentCategoryRequestSchema.safeParse({
        id: req.body?.id,
        name: typeof req.body?.name === 'string' ? req.body.name : String(req.body?.name || ''),
        sortOrder: req.body?.sortOrder,
      });
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'El nombre de la categoría es obligatorio',
        });
      }
      const result = await upsertAdminTutorialCategory(
        prisma,
        parsed.data,
        buildAuditContext(req, adminCheck.user)
      );
      if (!result.ok) {
        return res.status(result.status).json({ success: false, error: result.error });
      }
      return res.json({ success: true, category: result.category, categories: result.categories });
    } catch (err: any) {
      console.error('Error in POST /api/admin/tutorials/categories:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al guardar categoría' });
    }
  });

  router.delete('/api/admin/tutorials/categories/:id', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }
      const result = await deleteAdminTutorialCategory(
        prisma,
        req.params.id,
        buildAuditContext(req, adminCheck.user)
      );
      if (!result.ok) {
        return res.status(result.status).json({ success: false, error: result.error });
      }
      return res.json({ success: true, categories: result.categories });
    } catch (err: any) {
      console.error('Error in DELETE /api/admin/tutorials/categories/:id:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar categoría' });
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
