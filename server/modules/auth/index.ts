import type { PlatformModule } from '../../core';
import {
  authStoreAccessSummaryToolArgsSchema,
  loginAuthRequestSchema,
  registerAuthRequestSchema,
} from './authSchemas';
import {
  SELF_PAUSE_REASON,
  completePendingStoreForUser,
  createApiAuthContextMiddleware,
  createExpressSupabaseClient,
  decodeJwtPayloadUnsafe,
  extractAccessTokenFromCookies,
  extractVerifiedUser,
  getCachedDbUser,
  getCachedJwks,
  getCurrentAuthSession,
  getStoreAccessSummaryForAgent,
  getVerifiedAdminUser,
  getVerifiedAuth,
  invalidateUserCache,
  invalidateUserCacheForUsersOrEmails,
  isStoreAdminSuspended,
  isStoreManagerOrAdmin,
  isStoreOwnerOnly,
  isStoreOwnerOrAdmin,
  loginUserAndLoadStore,
  logoutAuthSession,
  primeUserCache,
  redactStorePayloadForAccessRole,
  registerUserAndStore,
} from './authService';
import { createAuthRouter, type AuthRouterDeps } from './authRouter';

export {
  SELF_PAUSE_REASON,
  authStoreAccessSummaryToolArgsSchema,
  completePendingStoreForUser,
  createApiAuthContextMiddleware,
  createAuthRouter,
  createExpressSupabaseClient,
  decodeJwtPayloadUnsafe,
  extractAccessTokenFromCookies,
  extractVerifiedUser,
  getCachedDbUser,
  getCachedJwks,
  getCurrentAuthSession,
  getStoreAccessSummaryForAgent,
  getVerifiedAdminUser,
  getVerifiedAuth,
  invalidateUserCache,
  invalidateUserCacheForUsersOrEmails,
  isStoreAdminSuspended,
  isStoreManagerOrAdmin,
  isStoreOwnerOnly,
  isStoreOwnerOrAdmin,
  loginAuthRequestSchema,
  loginUserAndLoadStore,
  logoutAuthSession,
  primeUserCache,
  redactStorePayloadForAccessRole,
  registerAuthRequestSchema,
  registerUserAndStore,
  type AuthRouterDeps,
};

export const authModule: PlatformModule = {
  key: 'auth',
  name: 'Autenticación, Sesión y Control de Acceso',
  description:
    'Gestiona autenticación SSR con Supabase Auth + verificación local JWKS, caché de usuarios, registro atómico de usuario/tienda, roles admin/dueño y cierre de sesión.',
  version: '1.0.0',
  requiresPlan: null,
  defaultEnabled: true,
  permissions: ['auth:read'],
  services: {
    getCachedJwks,
    primeUserCache,
    invalidateUserCache,
    invalidateUserCacheForUsersOrEmails,
    getCachedDbUser,
    extractVerifiedUser,
    createApiAuthContextMiddleware,
    getVerifiedAdminUser,
    getVerifiedAuth,
    isStoreManagerOrAdmin,
    isStoreOwnerOnly,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
    redactStorePayloadForAccessRole,
    completePendingStoreForUser,
    registerUserAndStore,
    loginUserAndLoadStore,
    getCurrentAuthSession,
    logoutAuthSession,
    getStoreAccessSummaryForAgent,
  },
  tools: [
    {
      name: 'auth_get_store_access_summary',
      description:
        'Consulta el estado de cuenta propietaria, rol, activación del usuario y estado de pausa/suspensión de la tienda.',
      parameters: {
        type: 'object',
        properties: {},
      },
      inputSchema: authStoreAccessSummaryToolArgsSchema,
      requiredPermissions: ['auth:read'],
      isMutating: false,
      execute: async (ctx) => {
        const summary = await getStoreAccessSummaryForAgent(ctx.prisma, ctx.storeId);
        if (!summary) {
          return {
            success: false,
            summary: 'No se encontró la tienda.',
            error: 'STORE_NOT_FOUND',
          };
        }
        return {
          success: true,
          data: summary,
          summary: `Propietario @${summary.username}: ${summary.ownerEmail || summary.ownerUserId} (rol=${summary.ownerRole}, activo=${summary.ownerIsActive ? 'sí' : 'no'}, tienda=${summary.storeIsDisabled ? 'deshabilitada' : 'activa'}).`,
        };
      },
    },
  ],
  emits: [],
  subscribesTo: {},
};
