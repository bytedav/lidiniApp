import express from 'express';
import { FIRST_PARTY_CLIENTS } from '../../../lib/hostConfig';
import { requireHostGroups } from '../../middleware/hostRouter';
import { APP_SESSION_COOKIE, OIDC_TX_COOKIE } from './oidcService';
import { createFirstPartyOidcHandlers, type OidcRouterDeps } from './oidcShared';

export function createAppOidcClientRouter(deps: OidcRouterDeps): express.Router {
  const { prisma } = deps;
  const router = express.Router();
  const appOnly = requireHostGroups(['app', 'preview']);

  const handlers = createFirstPartyOidcHandlers({
    prisma,
    group: 'app',
    clientId: FIRST_PARTY_CLIENTS.APP,
    callbackPath: '/api/auth/oidc/callback',
    defaultNextPath: '/dashboard/inicio',
    txCookieName: OIDC_TX_COOKIE,
    sessionCookieName: APP_SESSION_COOKIE,
    scope: 'openid profile email offline_access',
  });

  router.get('/api/auth/oidc/login', appOnly, handlers.handleLogin);
  router.get('/api/auth/oidc/callback', appOnly, handlers.handleCallback);
  router.get('/api/auth/oidc/session', appOnly, handlers.handleSession);
  router.post('/api/auth/oidc/logout', appOnly, handlers.handleLogout);

  return router;
}
