import { Router, type Request, type Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import type { SlidingWindowRateLimiter } from '../../privateMediaCrypto';
import { loginAuthRequestSchema, registerAuthRequestSchema } from './authSchemas';
import {
  completePendingStoreForUser,
  extractVerifiedUser,
  getCurrentAuthSession,
  getVerifiedAuth,
  loginUserAndLoadStore,
  logoutAuthSession,
  registerUserAndStore,
} from './authService';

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

  router.post('/api/auth/complete-store', async (req, res) => {
    try {
      const auth = await getVerifiedAuth(prisma, req, res);
      const result = await completePendingStoreForUser(prisma, auth);
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in POST /api/auth/complete-store:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al completar el registro.' });
    }
  });

  // Auth API: Registro atómico de usuario y tienda con verificación y auto-activación
  router.post('/api/auth/register', async (req, res) => {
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

  // Auth API: Iniciar sesión en el servidor con verificación en PostgreSQL (y carga completa de tienda en 1 paso)
  router.post('/api/auth/login', async (req, res) => {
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
  router.get('/api/auth/me', async (req, res) => {
    const user = (req as any)._authChecked
      ? (req as any).authUser
      : await extractVerifiedUser(req, res);
    if (!user) {
      return res.status(401).json({ authenticated: false, user: null });
    }

    const includeStore = req.query.includeStore === '1';
    const sessionData = await getCurrentAuthSession({
      prisma,
      user,
      includeStore,
    });

    return res.json(sessionData);
  });

  // Auth API: Cerrar sesión en el servidor y limpiar de inmediato todas las cookies de autenticación
  router.post('/api/auth/logout', (req, res) => {
    logoutAuthSession(req, res);
    return res.json({ success: true });
  });

  return router;
}
