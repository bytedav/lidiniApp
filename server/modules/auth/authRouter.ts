import { Router, type Request, type Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import { requireHostGroups } from '../../middleware/hostRouter';
import type { SlidingWindowRateLimiter } from '../../privateMediaCrypto';
import {
  acceptStoreInvitationTokenSchema,
  capturePhoneSchema,
  completeStoreRequestSchema,
  loginAuthRequestSchema,
  registerAuthRequestSchema,
  registerUserOnlySchema,
  respondStoreInvitationSchema,
  saveOnboardingProfileSchema,
} from './authSchemas';
import {
  acceptStoreInvitationByTokenForUser,
  buildGoogleOAuthCallbackHtml,
  capturePhoneForUser,
  completePendingStoreForUser,
  extractVerifiedUser,
  getCurrentAuthSession,
  getOnboardingStateForUser,
  getStoreInvitationPreviewByToken,
  getVerifiedAuth,
  loginUserAndLoadStore,
  logoutAuthSession,
  registerUserAccount,
  registerUserAndStore,
  respondStoreInvitationForUser,
  saveOnboardingProgressForUser,
} from './authService';
import {
  handleDirectGoogleOAuthCallback,
  startDirectGoogleOAuth,
} from './googleOAuthService';

export interface AuthRouterDeps {
  prisma: PrismaClient;
  enforceIpRateLimit: (
    limiter: SlidingWindowRateLimiter,
    req: Request,
    res: Response,
    prefix: string,
    errorMessage: string
  ) => boolean;
  authRegisterRateLimiter: SlidingWindowRateLimiter;
  authLoginRateLimiter: SlidingWindowRateLimiter;
}

export function createAuthRouter(deps: AuthRouterDeps) {
  const {
    prisma,
    enforceIpRateLimit,
    authRegisterRateLimiter,
    authLoginRateLimiter,
  } = deps;

  const router = Router();
  const appOrPreview = requireHostGroups(['app', 'preview']);
  const googleOAuthHosts = requireHostGroups(['accounts', 'app', 'preview']);

  router.get('/api/auth/onboarding', appOrPreview, async (req, res) => {
    try {
      const auth = await getVerifiedAuth(prisma, req, res);
      if (!auth.authenticated) {
        return res.status(401).json({ success: false, error: 'No hay sesión de usuario activa.' });
      }
      const result = await getOnboardingStateForUser(prisma, auth);
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in GET /api/auth/onboarding:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al cargar el onboarding.' });
    }
  });

  router.post('/api/auth/capture-phone', appOrPreview, async (req, res) => {
    try {
      const auth = await getVerifiedAuth(prisma, req, res);
      if (!auth.authenticated) {
        return res.status(401).json({ success: false, error: 'No hay sesión de usuario activa.' });
      }
      const parsed = capturePhoneSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res
          .status(400)
          .json({ success: false, error: 'Ingresa un número de teléfono válido.' });
      }
      const result = await capturePhoneForUser(prisma, auth, parsed.data);
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in POST /api/auth/capture-phone:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al guardar tu teléfono.' });
    }
  });

  router.post('/api/auth/onboarding', appOrPreview, async (req, res) => {
    try {
      const auth = await getVerifiedAuth(prisma, req, res);
      if (!auth.authenticated) {
        return res.status(401).json({ success: false, error: 'No hay sesión de usuario activa.' });
      }
      const parsed = saveOnboardingProfileSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res
          .status(400)
          .json({ success: false, error: 'Datos de onboarding inválidos.' });
      }
      const result = await saveOnboardingProgressForUser(prisma, auth, parsed.data);
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in POST /api/auth/onboarding:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al guardar tu progreso.' });
    }
  });

  router.post('/api/auth/complete-store', appOrPreview, async (req, res) => {
    try {
      const auth = await getVerifiedAuth(prisma, req, res);
      if (!auth.authenticated) {
        return res.status(401).json({ success: false, error: 'No hay sesión de usuario activa.' });
      }
      const rawBody = req.body && typeof req.body === 'object' ? req.body : {};
      const hasStorePayload = Object.keys(rawBody).length > 0;
      let parsedStoreInput: ReturnType<typeof completeStoreRequestSchema.parse> | null = null;
      if (hasStorePayload) {
        const parsed = completeStoreRequestSchema.safeParse(rawBody);
        if (!parsed.success) {
          return res
            .status(400)
            .json({ success: false, error: 'Por favor completa todos los campos requeridos.' });
        }
        parsedStoreInput = parsed.data;
      }
      const result = await completePendingStoreForUser(prisma, auth, parsedStoreInput);
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in POST /api/auth/complete-store:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al completar el registro.' });
    }
  });

  router.get('/api/auth/store-invitations/preview', appOrPreview, async (req, res) => {
    try {
      const token = String(req.query.token || '').trim();
      if (!token || token.length > 2048) {
        return res.status(400).json({ success: false, error: 'El enlace de invitación no es válido.' });
      }
      const result = await getStoreInvitationPreviewByToken(prisma, token);
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in GET /api/auth/store-invitations/preview:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error al verificar la invitación.',
      });
    }
  });

  router.post('/api/auth/store-invitations/accept-token', appOrPreview, async (req, res) => {
    try {
      const auth = await getVerifiedAuth(prisma, req, res);
      if (!auth.authenticated) {
        return res.status(401).json({ success: false, error: 'Inicia sesión o crea tu cuenta para aceptar.' });
      }
      const parsed = acceptStoreInvitationTokenSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Token de invitación inválido.' });
      }
      const result = await acceptStoreInvitationByTokenForUser(prisma, auth, parsed.data.token);
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in POST /api/auth/store-invitations/accept-token:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error al aceptar la invitación.',
      });
    }
  });

  router.post('/api/auth/store-invitations/:memberId/respond', appOrPreview, async (req, res) => {
    try {
      const auth = await getVerifiedAuth(prisma, req, res);
      if (!auth.authenticated) {
        return res.status(401).json({ success: false, error: 'No hay sesión de usuario activa.' });
      }
      const memberId = String(req.params.memberId || '').trim();
      if (!memberId) {
        return res.status(400).json({ success: false, error: 'Identificador de invitación requerido.' });
      }
      const parsed = respondStoreInvitationSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res
          .status(400)
          .json({ success: false, error: 'Acción inválida. Debe ser aceptar o rechazar.' });
      }
      const result = await respondStoreInvitationForUser(prisma, auth, memberId, parsed.data.action);
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in POST /api/auth/store-invitations/:memberId/respond:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al responder a la invitación.' });
    }
  });

  // Auth API: Registro atómico de usuario y tienda con verificación y auto-activación
  router.post('/api/auth/register', appOrPreview, async (req, res) => {
    if (
      !enforceIpRateLimit(
        authRegisterRateLimiter,
        req,
        res,
        'register',
        'Demasiados intentos de registro desde esta IP. Intenta nuevamente en un minuto.'
      )
    ) {
      return;
    }
    try {
      const parsed = registerAuthRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res
          .status(400)
          .json({ success: false, error: 'Por favor completa todos los campos requeridos.' });
      }

      const result = await registerUserAndStore({
        prisma,
        req,
        res,
        body: parsed.data,
      });
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in /api/auth/register:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al registrar comercio' });
    }
  });

  // Auth API: Registro exclusivo de usuario (sin crear tienda; la tienda se crea aparte)
  router.post('/api/auth/register-user', appOrPreview, async (req, res) => {
    if (
      !enforceIpRateLimit(
        authRegisterRateLimiter,
        req,
        res,
        'register',
        'Demasiados intentos de registro desde esta IP. Intenta nuevamente en un minuto.'
      )
    ) {
      return;
    }
    try {
      const parsed = registerUserOnlySchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res
          .status(400)
          .json({ success: false, error: 'Por favor completa tu nombre, correo válido y contraseña (mín. 8 caracteres).' });
      }

      const result = await registerUserAccount({
        prisma,
        req,
        res,
        body: parsed.data,
      });
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in /api/auth/register-user:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al registrar usuario' });
    }
  });

  // Auth API: Iniciar sesión en el servidor con verificación en PostgreSQL (y carga completa de tienda en 1 paso)
  router.post('/api/auth/login', appOrPreview, async (req, res) => {
    if (
      !enforceIpRateLimit(
        authLoginRateLimiter,
        req,
        res,
        'login',
        'Demasiados intentos de inicio de sesión. Espera un minuto e intenta nuevamente.'
      )
    ) {
      return;
    }
    try {
      const parsed = loginAuthRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res
          .status(400)
          .json({ success: false, error: 'Por favor ingresa tu e-mail y contraseña.' });
      }

      const result = await loginUserAndLoadStore({
        prisma,
        req,
        res,
        email: parsed.data.email,
        password: parsed.data.password,
      });
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in /api/auth/login:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al iniciar sesión' });
    }
  });

  // Auth API: Verificar usuario actual usando supabase.auth.getUser() y rol en DB
  router.get('/api/auth/me', appOrPreview, async (req, res) => {
    try {
      const tAuth0 = performance.now();
      const user = (req as any)._authChecked
        ? (req as any).authUser
        : await extractVerifiedUser(req, res);
      if ((res.locals as any).addServerTiming) {
        (res.locals as any).addServerTiming('auth', performance.now() - tAuth0);
      }
      if (!user) {
        return res.status(401).json({ authenticated: false, user: null });
      }

      const includeStore = req.query.includeStore === '1';
      const preferredSlug =
        typeof req.query.storeSlug === 'string' ? req.query.storeSlug.trim().toLowerCase() : undefined;
      const sessionData = await getCurrentAuthSession({
        prisma,
        user,
        includeStore,
        preferredSlug,
        res,
      });

      return res.json(sessionData);
    } catch (err: any) {
      console.error('Error in GET /api/auth/me:', err);
      return res.status(500).json({
        authenticated: false,
        user: null,
        error: err?.message || 'Error al verificar la sesión actual.',
      });
    }
  });

  // Auth API: Inicio directo de Google OAuth (Opción B -> id_token en Supabase; fallback si falta env)
  router.post('/api/auth/google/start', googleOAuthHosts, (req, res) => {
    if (
      !enforceIpRateLimit(
        authLoginRateLimiter,
        req,
        res,
        'google-oauth-start',
        'Demasiados intentos de conexión con Google. Espera un minuto e intenta nuevamente.'
      )
    ) {
      return;
    }
    const clientOrigin =
      typeof req.body?.origin === 'string' ? req.body.origin : undefined;
    const isPopup = typeof req.body?.isPopup === 'boolean' ? req.body.isPopup : false;
    const purpose = req.body?.mode === 'idp_oidc' ? 'idp_oidc' : 'merchant';
    const idpReturnPath = typeof req.body?.redirectTo === 'string' ? req.body.redirectTo : undefined;
    const result = startDirectGoogleOAuth({ req, clientOrigin, isPopup, purpose, idpReturnPath });
    return res.status(result.status).json(result.body);
  });

  // Auth API: Callback directo de Google OAuth (intercambio code -> id_token -> Supabase signInWithIdToken)
  router.get(['/api/auth/google/callback', '/api/auth/google/callback/'], googleOAuthHosts, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const result = await handleDirectGoogleOAuthCallback({ prisma, req, res });
    return res.status(result.status).type('html').send(result.html);
  });

  // Auth API: Puente HTML ligero para callback de Google OAuth (popup en iframe o redirección SPA)
  router.get(['/api/auth/oauth/callback', '/api/auth/oauth/callback/'], googleOAuthHosts, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const html = buildGoogleOAuthCallbackHtml({
      code: typeof req.query.code === 'string' ? req.query.code : undefined,
      error: typeof req.query.error === 'string' ? req.query.error : undefined,
      errorCode: typeof req.query.error_code === 'string' ? req.query.error_code : undefined,
      errorDescription:
        typeof req.query.error_description === 'string' ? req.query.error_description : undefined,
    });
    return res.status(200).type('html').send(html);
  });

  // Auth API: Cerrar sesión en el servidor y limpiar de inmediato todas las cookies de autenticación
  router.post('/api/auth/logout', appOrPreview, (req, res) => {
    logoutAuthSession(req, res);
    return res.json({ success: true });
  });

  return router;
}
