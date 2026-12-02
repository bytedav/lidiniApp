import express from 'express';
import { FIRST_PARTY_CLIENTS } from '../../../lib/hostConfig';
import { requireHostGroups } from '../../middleware/hostRouter';
import { ADMIN_OIDC_TX_COOKIE, ADMIN_SESSION_COOKIE } from './oidcService';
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

  // Endpoints dedicados de Admin RP (usados exclusivamente en admin.* y preview sin colisionar con app.*)
  router.get('/api/admin/oidc/login', adminOrPreview, dedicatedHandlers.handleLogin);
  router.get('/api/admin/oidc/callback', adminOrPreview, dedicatedHandlers.handleCallback);
  router.get('/api/admin/oidc/session', adminOrPreview, dedicatedHandlers.handleSession);
  router.post('/api/admin/oidc/logout', adminOrPreview, dedicatedHandlers.handleLogout);

  return router;
}
