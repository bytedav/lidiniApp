import express from 'express';
import { z } from 'zod';
import { FIRST_PARTY_CLIENTS } from '../../../lib/hostConfig';
import { requireHostGroups } from '../../middleware/hostRouter';
import { SlidingWindowRateLimiter } from '../../privateMediaCrypto';
import { createExpressSupabaseClient, invalidateUserCache, primeUserCache } from '../auth/authService';
import { confirmAuthUserEmailById, upsertDbUserSafe } from '../auth/authRepo';
import { listManageableStoresForUserInRepo } from '../mcp/mcpRepo';
import {
  decryptOidcSecret,
  generateRandomToken,
  openSignedEnvelope,
  sealSignedEnvelope,
  verifyTotpCode,
} from './oidcCrypto';
import { checkAndSetDistributedDedupKey } from '../../core/distributedStore';
import { IDP_GOOGLE_HANDOFF_PURPOSE } from '../auth/googleOAuthService';
import {
  ADMIN_REAUTH_MAX_AGE_SECONDS,
  IDP_SESSION_COOKIE,
  IDP_SESSION_TTL_MS,
  createAuthorizeCodeForSession,
  createIdpSessionInRepo,
  ensureFirstPartyClientsInRepo,
  findActiveConsentInRepo,
  findOAuthClientByIdInRepo,
  findUserIdentityByIdInRepo,
  generateMfaEnrollmentBundle,
  getActiveIdpContext,
  getDiscoveryMetadata,
  getRequestClientIp,
  hashOidcToken,
  insertOAuthAuditLogInRepo,
  isScopeRequiringStore,
  listUserConsentsInRepo,
  listUserIdpSessionsInRepo,
  normalizeRequestedScopes,
  parseHostGroupFromReq,
  resolveIdpSessionTokenFromReq,
  resolvePlatformUrlsForRequest,
  revokeIdpSessionByIdInRepo,
  revokeIdpSessionByTokenInRepo,
  revokeUserConsentInRepo,
  setHostOnlyCookie,
  clearHostOnlyCookie,
  updateUserMfaInRepo,
  upsertConsentInRepo,
  validateExactClientRedirectUri,
  validateRedirectToWhitelist,
  verifyAndActivateUserTotp,
} from './oidcService';
import { applyApiOAuthCors, type OidcRouterDeps } from './oidcShared';

const idpAuthRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxHits: 20,
});

const signinSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(1).max(255),
  totpCode: z.string().max(12).optional(),
  redirect_to: z.string().max(2048).optional(),
});

const signinMfaSchema = z.object({
  challengeToken: z.string().min(10).max(2048),
  totpCode: z.string().min(6).max(12),
});

const supabaseExchangeSchema = z.object({
  accessToken: z.string().min(20).max(8192),
});

const registerSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email().max(255),
  password: z.string().min(8).max(255),
  redirect_to: z.string().max(2048).optional(),
});

const forgotPasswordSchema = z.object({
  email: z.string().email().max(255),
});

const resetPasswordSchema = z.object({
  accessToken: z.string().min(10).max(4096),
  newPassword: z.string().min(8).max(255),
});

const verifyEmailSchema = z.object({
  tokenHash: z.string().min(6).max(512).optional(),
  token: z.string().min(6).max(512).optional(),
  email: z.string().email().max(255).optional(),
  type: z.enum(['signup', 'email', 'magiclink', 'recovery', 'email_change']).optional(),
});

const mfaCodeSchema = z.object({
  code: z.string().min(6).max(12),
});

const authorizeDecisionSchema = z.object({
  action: z.enum(['approve', 'deny']),
  client_id: z.string().min(1).max(512),
  redirect_uri: z.string().url().max(2048),
  code_challenge: z.string().min(43).max(256),
  code_challenge_method: z.literal('S256').default('S256'),
  state: z.string().max(512).optional(),
  nonce: z.string().max(512).optional(),
  scope: z.string().max(1024).optional(),
  resource: z.string().max(1024).optional(),
  acr_values: z.string().max(256).optional(),
  storeId: z.string().max(128).optional(),
});

export function createAccountsIdpRouter(deps: OidcRouterDeps): express.Router {
  const { prisma } = deps;
  const router = express.Router();
  const accountsOnly = requireHostGroups(['accounts', 'preview']);

  void ensureFirstPartyClientsInRepo(prisma).catch(() => {});

  // ---------------------------------------------------------------------------
  // 1. OIDC Discovery (accounts.lidini.com/.well-known/openid-configuration)
  // ---------------------------------------------------------------------------
  router.options('/.well-known/openid-configuration', (req, res) => {
    applyApiOAuthCors(req, res);
    return res.status(204).end();
  });

  router.get('/.well-known/openid-configuration', (req, res) => {
    const hostCtx = parseHostGroupFromReq(req);
    if (hostCtx.group !== 'accounts' && hostCtx.group !== 'api' && hostCtx.group !== 'preview') {
      return res.status(404).json({ error: 'not_found' });
    }
    applyApiOAuthCors(req, res);
    res.setHeader('Cache-Control', 'no-store');
    return res.json(getDiscoveryMetadata(req));
  });

  // ---------------------------------------------------------------------------
  // 2. Identity Provider APIs (accounts.lidini.com /api/idp/* & end_session)
  // ---------------------------------------------------------------------------
  router.get('/api/idp/session', accountsOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const ctx = await getActiveIdpContext(prisma, req);
      if (!ctx) {
        return res.json({ authenticated: false, user: null, session: null });
      }
      return res.json({
        authenticated: true,
        user: {
          id: ctx.user.id,
          email: ctx.user.email,
          fullName: ctx.user.fullName,
          accountRole: ctx.user.accountRole,
          mfaEnabled: ctx.user.mfaEnabled,
          emailVerifiedAt: ctx.user.emailVerifiedAt,
        },
        session: {
          id: ctx.session.id,
          authTime: ctx.session.authTime.toISOString(),
          mfaVerified: Boolean(ctx.session.mfaVerifiedAt),
          amr: ctx.session.amr,
        },
      });
    } catch (err) {
      console.error('[IdP] Error in GET /api/idp/session:', err);
      return res.json({ authenticated: false, user: null, session: null });
    }
  });

  // Intercambia una sesión Supabase OAuth válida (p.ej. Google fallback) por una sesión IdP en accounts.*
  router.post('/api/idp/session/exchange-supabase', accountsOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ip = getRequestClientIp(req);
    const rl = idpAuthRateLimiter.check(`idp-sb-exchange:${ip}`);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      return res.status(429).json({ success: false, error: 'Demasiados intentos. Espera un minuto.' });
    }

    const parsed = supabaseExchangeSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'Token de sesión inválido.' });
    }

    const supabaseClient = createExpressSupabaseClient(req, res, {
      ignoreRequestCookies: true,
      skipCodeVerifierCookies: true,
    });
    const { data: userData, error: userErr } = await supabaseClient.auth.getUser(parsed.data.accessToken);
    const authUser = userData?.user;
    if (userErr || !authUser || !authUser.email) {
      return res.status(401).json({
        success: false,
        error: 'No se pudo validar tu sesión con Google. Inténtalo nuevamente.',
      });
    }

    const cleanEmail = authUser.email.trim().toLowerCase();
    const fullName = String(
      (authUser.user_metadata as any)?.full_name ||
        (authUser.user_metadata as any)?.name ||
        ''
    ).trim();

    const dbUser = await upsertDbUserSafe(prisma, authUser.id, cleanEmail, fullName).catch(() => null);
    if (dbUser) {
      invalidateUserCache(authUser.id);
      primeUserCache(dbUser, authUser.id);
    }

    const identity =
      (await findUserIdentityByIdInRepo(prisma, dbUser?.id || authUser.id)) ||
      ({
        id: dbUser?.id || authUser.id,
        email: cleanEmail,
        fullName: fullName || cleanEmail,
        phone: '',
        phoneCountryCode: '+51',
        isActive: true,
        role: dbUser?.role || 'user',
        accountRole:
          dbUser?.role === 'superadmin' || dbUser?.role === 'admin' ? 'super_admin' : 'owner',
        mfaEnabled: false,
        mfaSecretEncrypted: null,
        mfaVerifiedAt: null,
        emailVerifiedAt: authUser.email_confirmed_at ? new Date(authUser.email_confirmed_at) : new Date(),
      } as const);

    await updateUserMfaInRepo(prisma, identity.id, {
      email: identity.email,
      fullName: identity.fullName,
      role: identity.role,
      accountRole: identity.accountRole,
    });

    if (!identity.isActive) {
      return res.status(403).json({ success: false, error: 'Tu cuenta se encuentra deshabilitada.' });
    }

    const rawSessionToken = generateRandomToken('ldn_idp_', 36);
    await createIdpSessionInRepo(prisma, {
      rawToken: rawSessionToken,
      userId: identity.id,
      amr: ['google'],
      mfaVerifiedAt: null,
      userAgent: String(req.headers['user-agent'] || '').slice(0, 300) || null,
      ipHash: hashOidcToken(ip),
      expiresAt: new Date(Date.now() + IDP_SESSION_TTL_MS),
    });

    setHostOnlyCookie(req, res, IDP_SESSION_COOKIE, rawSessionToken, IDP_SESSION_TTL_MS);

    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: identity.id,
      action: 'IDP_SIGNIN_GOOGLE_SUPABASE',
      ip,
      userAgent: req.headers['user-agent'] || null,
    });

    return res.json({
      success: true,
      user: {
        id: identity.id,
        email: identity.email,
        fullName: identity.fullName,
        accountRole: identity.accountRole,
        mfaEnabled: identity.mfaEnabled,
      },
    });
  });

  // Completa el inicio de sesión con Google en accounts.* cuando el callback de Google corrió en otro subdominio (ej. app.*)
  router.get('/api/idp/google/complete', accountsOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const urls = resolvePlatformUrlsForRequest(req);
    const signinFallback = `${urls.accountsUrl.replace(/\/+$/, '')}/signin?error=google_session_expired`;

    const rawTicket = typeof req.query.ticket === 'string' ? req.query.ticket.trim() : '';
    const ticket = openSignedEnvelope<{
      jti?: string;
      userId?: string;
      next?: string;
      exp?: number;
    }>(IDP_GOOGLE_HANDOFF_PURPOSE, rawTicket);

    if (
      !ticket ||
      !ticket.jti ||
      !ticket.userId ||
      typeof ticket.exp !== 'number' ||
      ticket.exp <= Math.floor(Date.now() / 1000)
    ) {
      return res.redirect(302, signinFallback);
    }

    const isReplay = await checkAndSetDistributedDedupKey(
      'idp_google_handoff',
      ticket.jti,
      120_000
    ).catch(() => true);
    if (isReplay) {
      return res.redirect(302, signinFallback);
    }

    const identity = await findUserIdentityByIdInRepo(prisma, ticket.userId);
    if (!identity || !identity.isActive) {
      return res.redirect(302, signinFallback);
    }

    const ip = getRequestClientIp(req);
    const rawSessionToken = generateRandomToken('ldn_idp_', 36);
    await createIdpSessionInRepo(prisma, {
      rawToken: rawSessionToken,
      userId: identity.id,
      amr: ['pwd', 'google'],
      mfaVerifiedAt: null,
      userAgent: String(req.headers['user-agent'] || '').slice(0, 300) || null,
      ipHash: hashOidcToken(ip),
      expiresAt: new Date(Date.now() + IDP_SESSION_TTL_MS),
    });

    setHostOnlyCookie(req, res, IDP_SESSION_COOKIE, rawSessionToken, IDP_SESSION_TTL_MS);

    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: identity.id,
      action: 'IDP_GOOGLE_SIGNIN',
      ip,
      userAgent: req.headers['user-agent'] || null,
    });

    const safeNext = validateRedirectToWhitelist(ticket.next, req) || '/settings';
    return res.redirect(302, safeNext);
  });

  router.post('/api/idp/signin', accountsOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ip = getRequestClientIp(req);
    const rl = idpAuthRateLimiter.check(`idp-signin:${ip}`);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      return res.status(429).json({ success: false, error: 'Demasiados intentos. Espera un minuto.' });
    }

    const parsed = signinSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'Ingresa un correo y contraseña válidos.' });
    }

    const cleanEmail = parsed.data.email.trim().toLowerCase();
    const supabaseClient = createExpressSupabaseClient(req, res, {
      ignoreRequestCookies: true,
      skipCodeVerifierCookies: true,
    });

    const { data: authData, error: authErr } = await supabaseClient.auth.signInWithPassword({
      email: cleanEmail,
      password: parsed.data.password,
    });

    if (authErr || !authData?.user) {
      return res.status(401).json({
        success: false,
        error: 'Credenciales inválidas. Verifica tu correo y contraseña.',
      });
    }

    const fullName = String(
      (authData.user.user_metadata as any)?.full_name ||
        (authData.user.user_metadata as any)?.name ||
        ''
    ).trim();
    const dbUser = await upsertDbUserSafe(prisma, authData.user.id, cleanEmail, fullName).catch(() => null);
    if (dbUser) {
      invalidateUserCache(authData.user.id);
      primeUserCache(dbUser, authData.user.id);
    }

    const identity =
      (await findUserIdentityByIdInRepo(prisma, dbUser?.id || authData.user.id)) ||
      ({
        id: dbUser?.id || authData.user.id,
        email: cleanEmail,
        fullName: fullName || cleanEmail,
        phone: '',
        phoneCountryCode: '+51',
        isActive: true,
        role: dbUser?.role || 'user',
        accountRole:
          dbUser?.role === 'superadmin' || dbUser?.role === 'admin' ? 'super_admin' : 'owner',
        mfaEnabled: false,
        mfaSecretEncrypted: null,
        mfaVerifiedAt: null,
        emailVerifiedAt: authData.user.email_confirmed_at ? new Date(authData.user.email_confirmed_at) : null,
      } as const);

    await updateUserMfaInRepo(prisma, identity.id, {
      email: identity.email,
      fullName: identity.fullName,
      role: identity.role,
      accountRole: identity.accountRole,
    });

    if (!identity.isActive) {
      return res.status(403).json({ success: false, error: 'Tu cuenta se encuentra deshabilitada.' });
    }

    let amr: string[] = ['pwd'];
    let mfaVerifiedAt: Date | null = null;

    if (identity.mfaEnabled && identity.mfaSecretEncrypted) {
      if (!parsed.data.totpCode) {
        const challengeToken = sealSignedEnvelope('lidini_mfa_challenge_v1', {
          userId: identity.id,
          exp: Math.floor(Date.now() / 1000) + 300,
        });
        return res.json({
          success: true,
          mfaRequired: true,
          challengeToken,
        });
      }
      let secret = '';
      try {
        secret = decryptOidcSecret(identity.mfaSecretEncrypted);
      } catch {}
      if (!secret || !verifyTotpCode(secret, parsed.data.totpCode)) {
        await insertOAuthAuditLogInRepo(prisma, {
          actorUserId: identity.id,
          action: 'IDP_SIGNIN_MFA_FAILED',
          ip,
          userAgent: req.headers['user-agent'] || null,
        });
        return res.status(401).json({ success: false, error: 'El código de verificación no es válido.' });
      }
      amr = ['pwd', 'otp'];
      mfaVerifiedAt = new Date();
    }

    const rawSessionToken = generateRandomToken('ldn_idp_', 36);
    await createIdpSessionInRepo(prisma, {
      rawToken: rawSessionToken,
      userId: identity.id,
      amr,
      mfaVerifiedAt,
      userAgent: String(req.headers['user-agent'] || '').slice(0, 300) || null,
      ipHash: hashOidcToken(ip),
      expiresAt: new Date(Date.now() + IDP_SESSION_TTL_MS),
    });

    setHostOnlyCookie(req, res, IDP_SESSION_COOKIE, rawSessionToken, IDP_SESSION_TTL_MS);

    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: identity.id,
      action: 'IDP_SIGNIN',
      ip,
      userAgent: req.headers['user-agent'] || null,
      metadata: { amr },
    });

    const safeRedirect = validateRedirectToWhitelist(parsed.data.redirect_to, req);
    return res.json({
      success: true,
      mfaRequired: false,
      user: {
        id: identity.id,
        email: identity.email,
        fullName: identity.fullName,
        accountRole: identity.accountRole,
        mfaEnabled: identity.mfaEnabled,
      },
      redirectTo: safeRedirect || '/',
    });
  });

  router.post('/api/idp/signin/mfa', accountsOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ip = getRequestClientIp(req);
    const parsed = signinMfaSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'Código de 6 dígitos requerido.' });
    }
    const challenge = openSignedEnvelope<{ userId: string; exp: number }>(
      'lidini_mfa_challenge_v1',
      parsed.data.challengeToken
    );
    if (!challenge || challenge.exp <= Math.floor(Date.now() / 1000)) {
      return res.status(401).json({ success: false, error: 'La verificación expiró. Vuelve a iniciar sesión.' });
    }
    const identity = await findUserIdentityByIdInRepo(prisma, challenge.userId);
    if (!identity || !identity.isActive || !identity.mfaSecretEncrypted) {
      return res.status(401).json({ success: false, error: 'Usuario no válido.' });
    }
    let secret = '';
    try {
      secret = decryptOidcSecret(identity.mfaSecretEncrypted);
    } catch {}
    if (!secret || !verifyTotpCode(secret, parsed.data.totpCode)) {
      await insertOAuthAuditLogInRepo(prisma, {
        actorUserId: identity.id,
        action: 'IDP_SIGNIN_MFA_FAILED',
        ip,
        userAgent: req.headers['user-agent'] || null,
      });
      return res.status(401).json({ success: false, error: 'El código de verificación no es válido o expiró.' });
    }

    const rawSessionToken = generateRandomToken('ldn_idp_', 36);
    await createIdpSessionInRepo(prisma, {
      rawToken: rawSessionToken,
      userId: identity.id,
      amr: ['pwd', 'otp'],
      mfaVerifiedAt: new Date(),
      userAgent: String(req.headers['user-agent'] || '').slice(0, 300) || null,
      ipHash: hashOidcToken(ip),
      expiresAt: new Date(Date.now() + IDP_SESSION_TTL_MS),
    });

    setHostOnlyCookie(req, res, IDP_SESSION_COOKIE, rawSessionToken, IDP_SESSION_TTL_MS);

    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: identity.id,
      action: 'IDP_SIGNIN_MFA',
      ip,
      userAgent: req.headers['user-agent'] || null,
    });

    return res.json({
      success: true,
      user: {
        id: identity.id,
        email: identity.email,
        fullName: identity.fullName,
        accountRole: identity.accountRole,
        mfaEnabled: identity.mfaEnabled,
      },
    });
  });

  router.post('/api/idp/register', accountsOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ip = getRequestClientIp(req);
    const rl = idpAuthRateLimiter.check(`idp-reg:${ip}`);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      return res.status(429).json({ success: false, error: 'Demasiados intentos de registro.' });
    }
    const parsed = registerSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: 'Completa nombre, correo válido y contraseña de al menos 8 caracteres.',
      });
    }

    const cleanName = parsed.data.fullName.trim();
    const cleanEmail = parsed.data.email.trim().toLowerCase();
    const urls = resolvePlatformUrlsForRequest(req);
    const supabaseClient = createExpressSupabaseClient(req, res, {
      ignoreRequestCookies: true,
      skipCodeVerifierCookies: true,
    });

    const { data: authData, error: authErr } = await supabaseClient.auth.signUp({
      email: cleanEmail,
      password: parsed.data.password,
      options: {
        emailRedirectTo: `${urls.accountsUrl}/verify-email`,
        data: {
          full_name: cleanName,
          name: cleanName,
        },
      },
    });

    if (authErr || !authData?.user) {
      return res.status(400).json({
        success: false,
        error: authErr?.message || 'No se pudo registrar la cuenta.',
      });
    }

    if (!authData.session) {
      await confirmAuthUserEmailById(prisma, authData.user.id).catch(() => {});
    }

    const dbUser = await upsertDbUserSafe(prisma, authData.user.id, cleanEmail, cleanName).catch(() => null);
    const userId = dbUser?.id || authData.user.id;
    await updateUserMfaInRepo(prisma, userId, {
      email: cleanEmail,
      fullName: cleanName,
      accountRole: 'owner',
    });

    const rawSessionToken = generateRandomToken('ldn_idp_', 36);
    await createIdpSessionInRepo(prisma, {
      rawToken: rawSessionToken,
      userId,
      amr: ['pwd'],
      userAgent: String(req.headers['user-agent'] || '').slice(0, 300) || null,
      ipHash: hashOidcToken(ip),
      expiresAt: new Date(Date.now() + IDP_SESSION_TTL_MS),
    });

    setHostOnlyCookie(req, res, IDP_SESSION_COOKIE, rawSessionToken, IDP_SESSION_TTL_MS);

    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: userId,
      action: 'IDP_REGISTER',
      ip,
      userAgent: req.headers['user-agent'] || null,
    });

    const safeRedirect = validateRedirectToWhitelist(parsed.data.redirect_to, req);
    return res.status(201).json({
      success: true,
      needsEmailConfirmation: !authData.session && !authData.user.email_confirmed_at,
      redirectTo: safeRedirect || '/',
    });
  });

  router.post('/api/idp/forgot-password', accountsOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ip = getRequestClientIp(req);
    const rl = idpAuthRateLimiter.check(`idp-forgot:${ip}`);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      return res.status(429).json({ success: false, error: 'Espera un minuto antes de reintentar.' });
    }
    const parsed = forgotPasswordSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'Ingresa un correo válido.' });
    }
    const urls = resolvePlatformUrlsForRequest(req);
    const supabaseClient = createExpressSupabaseClient(req, res, {
      ignoreRequestCookies: true,
      skipCodeVerifierCookies: true,
    });
    await supabaseClient.auth
      .resetPasswordForEmail(parsed.data.email.trim().toLowerCase(), {
        redirectTo: `${urls.accountsUrl}/reset-password`,
      })
      .catch(() => {});

    return res.json({
      success: true,
      message: 'Si el correo está registrado, enviaremos instrucciones para restablecer tu contraseña.',
    });
  });

  router.post('/api/idp/reset-password', accountsOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const parsed = resetPasswordSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: 'La nueva contraseña debe tener al menos 8 caracteres.',
      });
    }
    const supabaseClient = createExpressSupabaseClient(req, res, {
      ignoreRequestCookies: true,
      skipCodeVerifierCookies: true,
    });
    const { data: userData, error: userErr } = await supabaseClient.auth.getUser(parsed.data.accessToken);
    if (userErr || !userData?.user) {
      return res.status(401).json({
        success: false,
        error: 'El enlace de recuperación expiró o no es válido.',
      });
    }
    if (typeof supabaseClient.auth.setSession === 'function') {
      await supabaseClient.auth
        .setSession({ access_token: parsed.data.accessToken, refresh_token: parsed.data.accessToken })
        .catch(() => {});
    }
    const { error: updErr } = await supabaseClient.auth.updateUser({
      password: parsed.data.newPassword,
    });
    if (updErr) {
      return res.status(400).json({
        success: false,
        error: updErr.message || 'No se pudo actualizar la contraseña.',
      });
    }
    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: userData.user.id,
      action: 'IDP_PASSWORD_RESET',
      ip: getRequestClientIp(req),
      userAgent: req.headers['user-agent'] || null,
    });
    return res.json({ success: true });
  });

  router.post('/api/idp/verify-email', accountsOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const parsed = verifyEmailSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'Parámetros de verificación inválidos.' });
    }
    const supabaseClient = createExpressSupabaseClient(req, res, {
      ignoreRequestCookies: true,
      skipCodeVerifierCookies: true,
    });

    if (parsed.data.tokenHash) {
      const { data, error } = await supabaseClient.auth.verifyOtp({
        token_hash: parsed.data.tokenHash,
        type: parsed.data.type || 'email',
      });
      if (error || !data?.user) {
        return res.status(400).json({
          success: false,
          error: error?.message || 'No se pudo verificar el correo electrónico.',
        });
      }
      await prisma.user
        .updateMany({
          where: { id: data.user.id },
          data: { emailVerifiedAt: new Date() } as any,
        })
        .catch(() => {});
      return res.json({ success: true, email: data.user.email });
    }

    if (parsed.data.token && parsed.data.email) {
      const { data, error } = await supabaseClient.auth.verifyOtp({
        email: parsed.data.email.trim().toLowerCase(),
        token: parsed.data.token,
        type: parsed.data.type || 'email',
      });
      if (error || !data?.user) {
        return res.status(400).json({
          success: false,
          error: error?.message || 'Código de verificación inválido.',
        });
      }
      await prisma.user
        .updateMany({
          where: { id: data.user.id },
          data: { emailVerifiedAt: new Date() } as any,
        })
        .catch(() => {});
      return res.json({ success: true, email: data.user.email });
    }

    return res.status(400).json({ success: false, error: 'Falta token_hash o código de verificación.' });
  });

  // Account Settings & MFA
  router.get('/api/idp/settings', accountsOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ctx = await getActiveIdpContext(prisma, req);
    if (!ctx) {
      return res.status(401).json({ success: false, error: 'Inicia sesión para continuar.' });
    }
    const [sessions, consents] = await Promise.all([
      listUserIdpSessionsInRepo(prisma, ctx.user.id),
      listUserConsentsInRepo(prisma, ctx.user.id),
    ]);
    return res.json({
      success: true,
      user: {
        id: ctx.user.id,
        email: ctx.user.email,
        fullName: ctx.user.fullName,
        accountRole: ctx.user.accountRole,
        mfaEnabled: ctx.user.mfaEnabled,
        mfaVerifiedAt: ctx.user.mfaVerifiedAt,
        emailVerifiedAt: ctx.user.emailVerifiedAt,
      },
      sessions: sessions.map((s) => ({
        id: s.id,
        current: s.id === ctx.session.id,
        userAgent: s.userAgent,
        authTime: s.authTime,
        mfaVerifiedAt: s.mfaVerifiedAt,
        expiresAt: s.expiresAt,
      })),
      consents,
    });
  });

  router.post('/api/idp/mfa/enroll', accountsOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ctx = await getActiveIdpContext(prisma, req);
    if (!ctx) {
      return res.status(401).json({ success: false, error: 'Sesión requerida.' });
    }
    const bundle = await generateMfaEnrollmentBundle(prisma, ctx.user);
    return res.json({
      success: true,
      secret: bundle.secret,
      otpauthUri: bundle.otpauthUri,
      qrDataUrl: bundle.qrDataUrl,
    });
  });

  router.post('/api/idp/mfa/verify', accountsOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ctx = await getActiveIdpContext(prisma, req);
    if (!ctx) {
      return res.status(401).json({ success: false, error: 'Sesión requerida.' });
    }
    const parsed = mfaCodeSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'Ingresa el código de 6 dígitos.' });
    }
    const verified = await verifyAndActivateUserTotp({
      prisma,
      user: ctx.user,
      code: parsed.data.code,
      idpSessionToken: ctx.token,
      req,
    });
    if (!verified.ok) {
      return res.status(400).json({ success: false, error: verified.error });
    }
    return res.json({ success: true, mfaEnabled: true });
  });

  router.post('/api/idp/mfa/disable', accountsOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ctx = await getActiveIdpContext(prisma, req);
    if (!ctx) {
      return res.status(401).json({ success: false, error: 'Sesión requerida.' });
    }
    if (ctx.user.accountRole === 'super_admin') {
      return res.status(403).json({
        success: false,
        error: 'Las cuentas de administración requieren verificación en dos pasos activa.',
      });
    }
    const parsed = mfaCodeSchema.safeParse(req.body || {});
    if (!parsed.success || !ctx.user.mfaSecretEncrypted) {
      return res.status(400).json({ success: false, error: 'Confirma con tu código de verificación actual.' });
    }
    let secret = '';
    try {
      secret = decryptOidcSecret(ctx.user.mfaSecretEncrypted);
    } catch {}
    if (!secret || !verifyTotpCode(secret, parsed.data.code)) {
      return res.status(401).json({ success: false, error: 'Código de verificación inválido.' });
    }
    await updateUserMfaInRepo(prisma, ctx.user.id, {
      mfaEnabled: false,
      mfaSecretEncrypted: null,
      mfaVerifiedAt: null,
    });
    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: ctx.user.id,
      action: 'MFA_DISABLED',
      ip: getRequestClientIp(req),
      userAgent: req.headers['user-agent'] || null,
    });
    return res.json({ success: true, mfaEnabled: false });
  });

  router.post('/api/idp/sessions/:sessionId/revoke', accountsOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ctx = await getActiveIdpContext(prisma, req);
    if (!ctx) {
      return res.status(401).json({ success: false, error: 'Sesión requerida.' });
    }
    const sessionId = String(req.params.sessionId || '').trim();
    if (!sessionId) {
      return res.status(400).json({ success: false, error: 'Falta sessionId.' });
    }
    await revokeIdpSessionByIdInRepo(prisma, sessionId, ctx.user.id);
    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: ctx.user.id,
      action: 'IDP_SESSION_REVOKED',
      targetType: 'idp_session',
      targetId: sessionId,
      ip: getRequestClientIp(req),
      userAgent: req.headers['user-agent'] || null,
    });
    return res.json({ success: true });
  });

  router.post('/api/idp/consents/:clientId/revoke', accountsOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ctx = await getActiveIdpContext(prisma, req);
    if (!ctx) {
      return res.status(401).json({ success: false, error: 'Sesión requerida.' });
    }
    const clientId = String(req.params.clientId || '').trim();
    if (!clientId) {
      return res.status(400).json({ success: false, error: 'Falta clientId.' });
    }
    await revokeUserConsentInRepo(prisma, ctx.user.id, clientId);
    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: ctx.user.id,
      clientId,
      action: 'OAUTH_CONSENT_REVOKED',
      targetType: 'oauth_client',
      targetId: clientId,
      ip: getRequestClientIp(req),
      userAgent: req.headers['user-agent'] || null,
    });
    return res.json({ success: true });
  });

  // ---------------------------------------------------------------------------
  // 3. OIDC /authorize Context & Decision (accounts.lidini.com)
  // ---------------------------------------------------------------------------
  router.get('/api/idp/authorize/context', accountsOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
    const clientId = String(req.query.client_id || '').trim();
    const redirectUri = String(req.query.redirect_uri || '').trim();
    const responseType = String(req.query.response_type || 'code').trim();
    const codeChallenge = String(req.query.code_challenge || '').trim();
    const codeChallengeMethod = String(req.query.code_challenge_method || 'S256').trim();
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const nonce = typeof req.query.nonce === 'string' ? req.query.nonce : '';
    const rawScope = typeof req.query.scope === 'string' ? req.query.scope : 'openid profile email';
    const resource = typeof req.query.resource === 'string' ? req.query.resource : '';
    const acrValues = typeof req.query.acr_values === 'string' ? req.query.acr_values : '';
    const prompt = typeof req.query.prompt === 'string' ? req.query.prompt.trim() : '';

    if (!clientId || !redirectUri || responseType !== 'code') {
      return res.status(400).json({
        success: false,
        error: 'La solicitud de acceso está incompleta o no es válida.',
      });
    }
    if (!codeChallenge || codeChallengeMethod !== 'S256') {
      return res.status(400).json({
        success: false,
        error: 'La solicitud de acceso no es válida.',
      });
    }

    const client = await findOAuthClientByIdInRepo(prisma, clientId);
    if (!client || !client.isActive) {
      return res.status(400).json({ success: false, error: 'La aplicación solicitante no está disponible.' });
    }
    if (!validateExactClientRedirectUri(client, redirectUri, req)) {
      return res.status(400).json({
        success: false,
        error: 'La dirección de retorno no está autorizada para esta aplicación.',
      });
    }

    const requestedScopes = normalizeRequestedScopes(rawScope, client);
    const scopeStr = requestedScopes.join(' ');
    const clientSummary = {
      clientId: client.clientId,
      name: client.name,
      logoUrl: client.logoUrl,
      firstParty: client.firstParty,
      redirectOrigin: new URL(redirectUri).origin,
    };

    const ctx = await getActiveIdpContext(prisma, req);
    if (!ctx || prompt === 'login') {
      return res.json({
        success: true,
        authenticated: false,
        requiresLogin: true,
        client: clientSummary,
        requestedScopes,
      });
    }

    const isAdminFlow =
      client.clientId === FIRST_PARTY_CLIENTS.ADMIN ||
      requestedScopes.includes('admin:super') ||
      acrValues.includes('urn:lidini:mfa');

    if (
      (client.clientId === FIRST_PARTY_CLIENTS.ADMIN || requestedScopes.includes('admin:super')) &&
      ctx.user.accountRole !== 'super_admin'
    ) {
      return res.status(403).json({
        success: false,
        error: 'No tienes permisos de administrador para acceder a esta sección.',
        user: { email: ctx.user.email, accountRole: ctx.user.accountRole },
      });
    }

    if (isAdminFlow) {
      if (!ctx.user.mfaEnabled) {
        return res.json({
          success: true,
          authenticated: true,
          requiresMfaSetup: true,
          client: clientSummary,
          requestedScopes,
          user: {
            id: ctx.user.id,
            email: ctx.user.email,
            fullName: ctx.user.fullName,
            accountRole: ctx.user.accountRole,
            mfaEnabled: false,
          },
        });
      }
      const ageSec = Math.floor((Date.now() - ctx.session.authTime.getTime()) / 1000);
      const hasMfaInSession = Boolean(ctx.session.mfaVerifiedAt && ctx.session.amr.includes('otp'));
      if (!hasMfaInSession || ageSec > ADMIN_REAUTH_MAX_AGE_SECONDS) {
        return res.json({
          success: true,
          authenticated: true,
          requiresReauth: true,
          client: clientSummary,
          requestedScopes,
          user: {
            id: ctx.user.id,
            email: ctx.user.email,
            fullName: ctx.user.fullName,
            accountRole: ctx.user.accountRole,
            mfaEnabled: true,
          },
        });
      }
    }

    // Clientes de primera parte (app y admin): sin pantalla de consentimiento
    if (client.firstParty && prompt !== 'select_account') {
      const issued = await createAuthorizeCodeForSession({
        prisma,
        client,
        user: ctx.user,
        idpSession: ctx.session,
        redirectUri,
        codeChallenge,
        state: state || null,
        nonce: nonce || null,
        scope: scopeStr,
        resource: resource || null,
        acrValues: acrValues || null,
      });
      await insertOAuthAuditLogInRepo(prisma, {
        actorUserId: ctx.user.id,
        clientId: client.clientId,
        action: 'AUTHORIZATION_CODE_ISSUED',
        targetType: 'oauth_client',
        targetId: client.clientId,
        ip: getRequestClientIp(req),
        userAgent: req.headers['user-agent'] || null,
        metadata: { firstParty: true, scope: scopeStr },
      });
      return res.json({
        success: true,
        authenticated: true,
        autoApprove: true,
        redirectTo: issued.redirectTo,
        client: clientSummary,
        requestedScopes,
      });
    }

    const needsStore = !client.firstParty && isScopeRequiringStore(requestedScopes);
    const stores = needsStore
      ? await listManageableStoresForUserInRepo(prisma, {
          userId: ctx.user.id,
          dbUserId: ctx.user.id,
          cleanEmail: ctx.user.email,
          isAdmin: ctx.user.accountRole === 'super_admin',
        })
      : [];

    if (!client.firstParty && prompt !== 'consent' && !needsStore) {
      const existingConsent = await findActiveConsentInRepo(prisma, ctx.user.id, client.clientId);
      if (
        existingConsent &&
        requestedScopes.every((s) => existingConsent.scopes.includes(s))
      ) {
        const issued = await createAuthorizeCodeForSession({
          prisma,
          client,
          user: ctx.user,
          idpSession: ctx.session,
          redirectUri,
          codeChallenge,
          state: state || null,
          nonce: nonce || null,
          scope: scopeStr,
          storeId: existingConsent.storeId || null,
          resource: resource || null,
          acrValues: acrValues || null,
        });
        return res.json({
          success: true,
          authenticated: true,
          autoApprove: true,
          redirectTo: issued.redirectTo,
          client: clientSummary,
          requestedScopes,
        });
      }
    }

    return res.json({
      success: true,
      authenticated: true,
      requiresConsent: !client.firstParty,
      selectAccountOnly: client.firstParty && prompt === 'select_account',
      client: clientSummary,
      requestedScopes,
      needsStore,
      stores,
      user: {
        id: ctx.user.id,
        email: ctx.user.email,
        fullName: ctx.user.fullName,
        accountRole: ctx.user.accountRole,
        mfaEnabled: ctx.user.mfaEnabled,
      },
    });
    } catch (err) {
      console.error('[IdP] Error in GET /api/idp/authorize/context:', err);
      return res.status(500).json({
        success: false,
        error: 'Ocurrió un error al verificar tu solicitud de acceso. Inténtalo nuevamente.',
      });
    }
  });

  router.post('/api/idp/authorize/decision', accountsOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
    const ctx = await getActiveIdpContext(prisma, req);
    if (!ctx) {
      return res.status(401).json({ success: false, error: 'Inicia sesión para autorizar.' });
    }
    const parsed = authorizeDecisionSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: parsed.error.issues[0]?.message || 'Parámetros de autorización inválidos.',
      });
    }

    const client = await findOAuthClientByIdInRepo(prisma, parsed.data.client_id);
    if (!client || !client.isActive) {
      return res.status(400).json({ success: false, error: 'La aplicación solicitante no es válida.' });
    }
    if (!validateExactClientRedirectUri(client, parsed.data.redirect_uri, req)) {
      return res.status(400).json({ success: false, error: 'La dirección de retorno no está autorizada.' });
    }

    if (parsed.data.action === 'deny') {
      const denyUrl = new URL(parsed.data.redirect_uri);
      denyUrl.searchParams.set('error', 'access_denied');
      denyUrl.searchParams.set('error_description', 'El usuario rechazó la solicitud.');
      if (parsed.data.state) denyUrl.searchParams.set('state', parsed.data.state);
      return res.json({ success: true, redirectTo: denyUrl.toString() });
    }

    const requestedScopes = normalizeRequestedScopes(parsed.data.scope, client);
    const scopeStr = requestedScopes.join(' ');
    let selectedStoreId: string | null = null;
    if (!client.firstParty && isScopeRequiringStore(requestedScopes)) {
      const stores = await listManageableStoresForUserInRepo(prisma, {
        userId: ctx.user.id,
        dbUserId: ctx.user.id,
        cleanEmail: ctx.user.email,
        isAdmin: ctx.user.accountRole === 'super_admin',
      });
      if (stores.length === 0) {
        return res.status(403).json({
          success: false,
          error: 'No tienes una tienda activa para conceder permisos.',
        });
      }
      const chosen = parsed.data.storeId
        ? stores.find((s) => s.id === parsed.data.storeId)
        : stores.length === 1
          ? stores[0]
          : undefined;
      if (!chosen) {
        return res.status(400).json({
          success: false,
          error: 'Selecciona una tienda válida para autorizar este acceso.',
        });
      }
      selectedStoreId = chosen.id;
    }

    if (!client.firstParty) {
      await upsertConsentInRepo(prisma, {
        userId: ctx.user.id,
        clientId: client.clientId,
        storeId: selectedStoreId,
        scopes: requestedScopes,
      });
    }

    const issued = await createAuthorizeCodeForSession({
      prisma,
      client,
      user: ctx.user,
      idpSession: ctx.session,
      redirectUri: parsed.data.redirect_uri,
      codeChallenge: parsed.data.code_challenge,
      state: parsed.data.state || null,
      nonce: parsed.data.nonce || null,
      scope: scopeStr,
      storeId: selectedStoreId,
      resource: parsed.data.resource || null,
      acrValues: parsed.data.acr_values || null,
    });

    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: ctx.user.id,
      clientId: client.clientId,
      action: 'AUTHORIZATION_CODE_ISSUED',
      targetType: 'oauth_client',
      targetId: client.clientId,
      ip: getRequestClientIp(req),
      userAgent: req.headers['user-agent'] || null,
      metadata: { firstParty: client.firstParty, scope: scopeStr, storeId: selectedStoreId },
    });

    return res.json({ success: true, redirectTo: issued.redirectTo });
    } catch (err) {
      console.error('[IdP] Error in POST /api/idp/authorize/decision:', err);
      return res.status(500).json({
        success: false,
        error: 'No se pudo completar la autorización. Inténtalo nuevamente.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // 4. IdP End Session (Logout único en accounts.lidini.com)
  // ---------------------------------------------------------------------------
  const handleEndSession = async (req: express.Request, res: express.Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawToken = resolveIdpSessionTokenFromReq(req);
    const ctx = await getActiveIdpContext(prisma, req).catch(() => null);
    if (rawToken) {
      await revokeIdpSessionByTokenInRepo(prisma, rawToken);
    }
    clearHostOnlyCookie(req, res, IDP_SESSION_COOKIE);
    if (ctx) {
      await insertOAuthAuditLogInRepo(prisma, {
        actorUserId: ctx.user.id,
        action: 'IDP_END_SESSION',
        ip: getRequestClientIp(req),
        userAgent: req.headers['user-agent'] || null,
      });
    }

    const postLogout = String(
      req.query.post_logout_redirect_uri || req.body?.post_logout_redirect_uri || ''
    ).trim();
    const safeWhitelisted = validateRedirectToWhitelist(postLogout, req);
    const urls = resolvePlatformUrlsForRequest(req);
    const target = safeWhitelisted || `${urls.accountsUrl}/signin`;

    if (req.method === 'POST' && req.headers.accept?.includes('application/json')) {
      return res.json({ success: true, redirectTo: target });
    }
    return res.redirect(302, target);
  };

  router.get('/oauth/end_session', accountsOnly, handleEndSession);
  router.post('/oauth/end_session', accountsOnly, handleEndSession);
  router.post('/api/idp/signout', accountsOnly, handleEndSession);

  return router;
}
