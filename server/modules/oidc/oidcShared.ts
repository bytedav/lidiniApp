import crypto from 'node:crypto';
import type express from 'express';
import type { PrismaClient } from '@prisma/client';
import { FIRST_PARTY_CLIENTS, getEnvUrls } from '../../../lib/hostConfig';
import { verifyRs256Jwt } from './oidcCrypto';
import {
  clearHostOnlyCookie,
  exchangeCodeGrant,
  findOAuthClientByIdInRepo,
  getOidcIssuer,
  getRequestClientIp,
  getRequestOrigin,
  insertOAuthAuditLogInRepo,
  isAdminSessionReauthFresh,
  openOidcTxCookie,
  parseHostGroupFromReq,
  readLocalOidcSessionFromReq,
  resolvePlatformUrlsForRequest,
  sealOidcTxCookie,
  setHostOnlyCookie,
  buildLocalOidcSessionCookieValue,
} from './oidcService';
import { getOrCreateSigningKeysInRepo } from './oidcRepo';

export interface OidcRouterDeps {
  prisma: PrismaClient;
}

export function parseBasicAuth(req: express.Request): { clientId?: string; clientSecret?: string } {
  const auth = String(req.headers.authorization || '').trim();
  if (!auth.toLowerCase().startsWith('basic ')) return {};
  try {
    const decoded = Buffer.from(auth.slice(6).trim(), 'base64').toString('utf8');
    const idx = decoded.indexOf(':');
    if (idx === -1) return {};
    return {
      clientId: decodeURIComponent(decoded.slice(0, idx)),
      clientSecret: decodeURIComponent(decoded.slice(idx + 1)),
    };
  } catch {
    return {};
  }
}

export function isOriginInCorsWhitelist(req: express.Request, originHeader: string | undefined): boolean {
  if (!originHeader) return true;
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return false;
  }
  const normalizedOrigin = parsedOrigin.origin.toLowerCase();
  const urls = getEnvUrls(getRequestOrigin(req));
  const builtinAllowed = new Set(
    [urls.accountsUrl, urls.appUrl, urls.adminUrl, urls.apiUrl]
      .map((u) => {
        try {
          return new URL(u).origin.toLowerCase();
        } catch {
          return '';
        }
      })
      .filter(Boolean)
  );
  if (builtinAllowed.has(normalizedOrigin)) return true;

  const envList = String(process.env.ALLOWED_CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase().replace(/\/+$/, ''))
    .filter(Boolean);
  if (envList.includes(normalizedOrigin)) return true;

  const host = parsedOrigin.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.localhost') ||
    host === 'lidini.com' ||
    host.endsWith('.lidini.com') ||
    host.endsWith('.run.app') ||
    host.endsWith('.aistudio.dev')
  ) {
    return true;
  }
  return false;
}

export function applyApiOAuthCors(req: express.Request, res: express.Response): boolean {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (!origin) return true;
  if (!isOriginInCorsWhitelist(req, origin)) {
    return false;
  }
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Accept, X-Requested-With'
  );
  res.setHeader('Access-Control-Max-Age', '600');
  return true;
}

export function isSafeRedirectUriForDcr(rawUri: string): string | null {
  try {
    const u = new URL(rawUri.trim());
    if (u.hash || u.username || u.password) return null;
    const h = u.hostname.toLowerCase();
    const isLoopback = h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
    if (u.protocol === 'https:' || (u.protocol === 'http:' && isLoopback)) {
      return u.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export interface FirstPartyOidcConfig {
  prisma: PrismaClient;
  group: 'app' | 'admin';
  clientId: string;
  callbackPath: string;
  defaultNextPath: string;
  txCookieName: string;
  sessionCookieName: string;
  scope: string;
}

export function createFirstPartyOidcHandlers(cfg: FirstPartyOidcConfig) {
  const { prisma, group, clientId, callbackPath, defaultNextPath, txCookieName, sessionCookieName, scope } = cfg;

  const handleLogin: express.RequestHandler = (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const urls = resolvePlatformUrlsForRequest(req);
    const currentOrigin = getRequestOrigin(req);
    const redirectUri = `${currentOrigin.replace(/\/+$/, '')}${callbackPath}`;

    const rawNext = typeof req.query.next === 'string' ? req.query.next.trim() : '';
    const nextPath =
      rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : defaultNextPath;

    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
    const state = crypto.randomBytes(24).toString('base64url');
    const nonce = crypto.randomBytes(24).toString('base64url');

    const txSealed = sealOidcTxCookie({
      clientId,
      redirectUri,
      codeVerifier,
      state,
      nonce,
      nextPath,
      exp: Math.floor(Date.now() / 1000) + 600,
    });
    setHostOnlyCookie(req, res, txCookieName, txSealed, 600_000);

    const authorizeUrl = new URL(`${urls.accountsUrl}/authorize`);
    authorizeUrl.searchParams.set('client_id', clientId);
    authorizeUrl.searchParams.set('redirect_uri', redirectUri);
    authorizeUrl.searchParams.set('response_type', 'code');
    authorizeUrl.searchParams.set('scope', scope);
    authorizeUrl.searchParams.set('code_challenge', codeChallenge);
    authorizeUrl.searchParams.set('code_challenge_method', 'S256');
    authorizeUrl.searchParams.set('state', state);
    authorizeUrl.searchParams.set('nonce', nonce);
    if (group === 'admin') {
      authorizeUrl.searchParams.set('acr_values', 'urn:lidini:mfa');
      if (req.query.reauth === '1') {
        authorizeUrl.searchParams.set('prompt', 'login');
      }
    }

    return res.redirect(302, authorizeUrl.toString());
  };

  const renderOidcCallbackErrorHtml = (
    req: express.Request,
    title: string,
    description: string
  ): string => {
    const urls = resolvePlatformUrlsForRequest(req);
    const loginPath = group === 'admin' ? '/api/admin/oidc/login' : '/api/auth/oidc/login';
    const retryUrl = `${loginPath}?next=${encodeURIComponent(defaultNextPath)}`;
    const accountsSigninUrl = `${urls.accountsUrl.replace(/\/+$/, '')}/signin`;
    const esc = (v: string) =>
      String(v || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)} · Lidini</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #f0f4f9; color: #1f1f1f; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 20px; }
    .card { max-width: 420px; width: 100%; background: #ffffff; border: 1px solid #dadce0; border-radius: 16px; padding: 28px 24px; text-align: center; }
    .logo { width: 40px; height: 40px; border-radius: 10px; background: #164e43; color: #ffffff; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 14px; font-size: 16px; }
    h1 { font-size: 18px; font-weight: 600; margin: 0 0 8px; }
    p { font-size: 14px; color: #444746; line-height: 1.5; margin: 0 0 20px; }
    .actions { display: flex; flex-direction: column; gap: 10px; }
    a.primary { display: inline-flex; align-items: center; justify-content: center; height: 40px; border-radius: 9999px; background: #0b57d0; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 500; padding: 0 20px; }
    a.secondary { display: inline-flex; align-items: center; justify-content: center; height: 38px; border-radius: 9999px; color: #0b57d0; text-decoration: none; font-size: 13px; font-weight: 500; padding: 0 16px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="logo">L</div>
    <h1>${esc(title)}</h1>
    <p>${esc(description)}</p>
    <div class="actions">
      <a class="primary" href="${esc(retryUrl)}">Reintentar inicio de sesión</a>
      <a class="secondary" href="${esc(accountsSigninUrl)}">Ir a Lidini Accounts</a>
    </div>
  </div>
</body>
</html>`;
  };

  const handleCallback: express.RequestHandler = async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const error = typeof req.query.error === 'string' ? req.query.error : '';
      const code = typeof req.query.code === 'string' ? req.query.code : '';
      const state = typeof req.query.state === 'string' ? req.query.state : '';

      const tx = openOidcTxCookie(req, txCookieName);
      clearHostOnlyCookie(req, res, txCookieName);

      if (error) {
        return res
          .status(403)
          .type('html')
          .send(
            renderOidcCallbackErrorHtml(
              req,
              'Acceso no completado',
              `No se pudo completar el inicio de sesión (${error}).`
            )
          );
      }
      if (!tx || !code || !state || tx.clientId !== clientId) {
        return res
          .status(400)
          .type('html')
          .send(
            renderOidcCallbackErrorHtml(
              req,
              'Solicitud vencida',
              'Tu solicitud de inicio de sesión venció o fue abierta en otra pestaña. Inténtalo nuevamente.'
            )
          );
      }

      const a = Buffer.from(state, 'utf8');
      const b = Buffer.from(tx.state, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res
          .status(400)
          .type('html')
          .send(
            renderOidcCallbackErrorHtml(
              req,
              'Sesión de acceso inválida',
              'La verificación de seguridad no coincide. Intenta iniciar sesión otra vez.'
            )
          );
      }

      const client = await findOAuthClientByIdInRepo(prisma, tx.clientId);
      if (!client) {
        return res
          .status(400)
          .type('html')
          .send(
            renderOidcCallbackErrorHtml(
              req,
              'Aplicación no disponible',
              'No encontramos la configuración de acceso para esta aplicación.'
            )
          );
      }

      const exchanged = await exchangeCodeGrant({
        prisma,
        req,
        client,
        code,
        redirectUri: tx.redirectUri,
        codeVerifier: tx.codeVerifier,
      });

      if (!exchanged.ok || !exchanged.tokens.id_token) {
        return res
          .status(401)
          .type('html')
          .send(
            renderOidcCallbackErrorHtml(
              req,
              'No se pudo validar tu acceso',
              exchanged.ok ? 'No se pudo completar la verificación.' : exchanged.description
            )
          );
      }

      const keys = await getOrCreateSigningKeysInRepo(prisma);
      const byKid = new Map<string, Record<string, unknown>>(keys.map((k) => [k.kid, k.publicJwk]));
      const idClaims = verifyRs256Jwt<{
        sub: string;
        iss: string;
        nonce?: string;
        email: string;
        name: string;
        role: 'owner' | 'staff' | 'customer' | 'super_admin';
        amr?: string[];
        auth_time?: number;
        mfa_enabled?: boolean;
      }>(exchanged.tokens.id_token, byKid);

      if (!idClaims || idClaims.iss !== getOidcIssuer() || idClaims.nonce !== tx.nonce) {
        return res
          .status(401)
          .type('html')
          .send(
            renderOidcCallbackErrorHtml(
              req,
              'Verificación inválida',
              'La validación de tu sesión expiró. Inténtalo nuevamente.'
            )
          );
      }

      const amr = Array.isArray(idClaims.amr) ? idClaims.amr : ['pwd'];
      const mfaVerified = amr.includes('otp');
      const authTime = typeof idClaims.auth_time === 'number' ? idClaims.auth_time : Math.floor(Date.now() / 1000);

      const sessionPayload = {
        sid: crypto.randomBytes(12).toString('hex'),
        sub: idClaims.sub,
        email: idClaims.email,
        name: idClaims.name || idClaims.email,
        role: idClaims.role,
        clientId: tx.clientId,
        amr,
        mfaVerified,
        authTime,
        idToken: exchanged.tokens.id_token,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
      };

      if (group === 'admin' || clientId === FIRST_PARTY_CLIENTS.ADMIN) {
        if (idClaims.role !== 'super_admin') {
          return res
            .status(403)
            .type('html')
            .send(
              renderOidcCallbackErrorHtml(
                req,
                'Acceso restringido',
                'Esta cuenta no tiene permisos de administrador.'
              )
            );
        }
        if (!isAdminSessionReauthFresh(sessionPayload)) {
          return res
            .status(403)
            .type('html')
            .send(
              renderOidcCallbackErrorHtml(
                req,
                'Verificación requerida',
                'Necesitas completar la verificación en dos pasos para acceder.'
              )
            );
        }
      }

      const sealed = buildLocalOidcSessionCookieValue(group, sessionPayload);
      setHostOnlyCookie(req, res, sessionCookieName, sealed, 12 * 3600 * 1000);

      await insertOAuthAuditLogInRepo(prisma, {
        actorUserId: idClaims.sub,
        clientId: tx.clientId,
        action: group === 'admin' ? 'ADMIN_OIDC_SESSION_CREATED' : 'APP_OIDC_SESSION_CREATED',
        ip: getRequestClientIp(req),
        userAgent: req.headers['user-agent'] || null,
        metadata: { role: idClaims.role, amr },
      });

      const target = tx.nextPath.startsWith('/') && !tx.nextPath.startsWith('//') ? tx.nextPath : defaultNextPath;
      return res.redirect(302, target);
    } catch (err) {
      console.error(`[OIDC Callback Error:${group}]`, err);
      return res
        .status(500)
        .type('html')
        .send(
          renderOidcCallbackErrorHtml(
            req,
            'Error iniciando sesión',
            'Ocurrió un problema temporal al completar tu acceso. Intenta nuevamente.'
          )
        );
    }
  };

  const handleSession: express.RequestHandler = (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const session = readLocalOidcSessionFromReq(req, group);
    if (!session) {
      return res.json({ authenticated: false, user: null, group });
    }
    const reauthRequired = group === 'admin' ? !isAdminSessionReauthFresh(session) : false;
    return res.json({
      authenticated: true,
      group,
      user: {
        id: session.sub,
        email: session.email,
        fullName: session.name,
        accountRole: session.role,
      },
      mfaVerified: session.mfaVerified,
      amr: session.amr,
      authTime: session.authTime,
      reauthRequired,
    });
  };

  const handleLogout: express.RequestHandler = (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const hostCtx = parseHostGroupFromReq(req);
    clearHostOnlyCookie(req, res, sessionCookieName);
    clearHostOnlyCookie(req, res, txCookieName);
    const urls = resolvePlatformUrlsForRequest(req);
    const postLogout =
      group === 'admin'
        ? hostCtx.group === 'preview'
          ? `${urls.accountsUrl}/signin`
          : urls.adminUrl
        : hostCtx.group === 'preview'
          ? `${urls.accountsUrl}/signin`
          : urls.appUrl;
    const endSessionUrl = `${urls.accountsUrl}/oauth/end_session?post_logout_redirect_uri=${encodeURIComponent(postLogout)}`;
    return res.json({ success: true, endSessionUrl });
  };

  return { handleLogin, handleCallback, handleSession, handleLogout };
}
