import express from 'express';
import { FIRST_PARTY_CLIENTS } from '../../../lib/hostConfig';
import { requireHostGroups } from '../../middleware/hostRouter';
import { ADMIN_OIDC_TX_COOKIE, ADMIN_SESSION_COOKIE, parseHostGroupFromReq } from './oidcService';
import { createFirstPartyOidcHandlers, type OidcRouterDeps } from './oidcShared';

export function createAdminOidcClientRouter(deps: OidcRouterDeps): express.Router {
  const { prisma } = deps;
  const router = express.Router();
  const adminOrPreview = requireHostGroups(['admin', 'preview']);

  const dedicatedHandlers = createFirstPartyOidcHandlers({
    prisma,
    group: 'admin',
    clientId: FIRST_PARTY_CLIENTS.ADMIN,
    callbackPath: '/api/admin/oidc/callback',
    defaultNextPath: '/admin',
    txCookieName: ADMIN_OIDC_TX_COOKIE,
    sessionCookieName: ADMIN_SESSION_COOKIE,
    scope: 'openid profile email offline_access admin:super',
  });

  // Endpoints dedicados de Admin RP (usados en admin.* y preview sin colisionar con app.*)
  router.get('/api/admin/oidc/login', adminOrPreview, dedicatedHandlers.handleLogin);
  router.get('/api/admin/oidc/callback', adminOrPreview, dedicatedHandlers.handleCallback);
  router.get('/api/admin/oidc/session', adminOrPreview, dedicatedHandlers.handleSession);
  router.post('/api/admin/oidc/logout', adminOrPreview, dedicatedHandlers.handleLogout);

  // Compatibilidad estricta en subdominio admin.* únicamente (nunca en preview para no mezclar con app)
  const legacyAdminSubdomainHandlers = createFirstPartyOidcHandlers({
    prisma,
    group: 'admin',
    clientId: FIRST_PARTY_CLIENTS.ADMIN,
    callbackPath: '/api/auth/oidc/callback',
    defaultNextPath: '/admin',
    txCookieName: ADMIN_OIDC_TX_COOKIE,
    sessionCookieName: ADMIN_SESSION_COOKIE,
    scope: 'openid profile email offline_access admin:super',
  });
  const strictAdminHostOnly: express.RequestHandler = (req, _res, next) => {
    if (parseHostGroupFromReq(req).group !== 'admin') {
      return next('route');
    }
    return next();
  };

  router.get('/api/auth/oidc/login', strictAdminSubdomainHandlersGuard(strictAdminHostOnly, legacyAdminSubdomainHandlers.handleLogin));
  router.get('/api/auth/oidc/callback', strictAdminSubdomainHandlersGuard(strictAdminHostOnly, legacyAdminSubdomainHandlers.handleCallback));
  router.get('/api/auth/oidc/session', strictAdminSubdomainHandlersGuard(strictAdminHostOnly, legacyAdminSubdomainHandlers.handleSession));
  router.post('/api/auth/oidc/logout', strictAdminSubdomainHandlersGuard(strictAdminHostOnly, legacyAdminSubdomainHandlers.handleLogout));

  return router;
}

function strictAdminSubdomainHandlersGuard(
  guard: express.RequestHandler,
  handler: express.RequestHandler
): express.RequestHandler[] {
  return [guard, handler];
}
