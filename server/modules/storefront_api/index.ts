import type { PlatformModule } from '../../core';
import {
  createStorefrontApiRouter,
  type StorefrontApiRouterDeps,
} from './storefrontApiRouter';
import {
  createRequirePublishableKeyMiddleware,
  optionalCustomerAuth,
  requireCustomerAuth,
  signCustomerJwt,
  verifyCustomerJwt,
} from './storefrontApiService';
import {
  buildStorefrontSdkSource,
  buildStorefrontSkillMarkdown,
} from './storefrontSkillTemplate';

export {
  buildStorefrontSdkSource,
  buildStorefrontSkillMarkdown,
  createRequirePublishableKeyMiddleware,
  createStorefrontApiRouter,
  optionalCustomerAuth,
  requireCustomerAuth,
  signCustomerJwt,
  verifyCustomerJwt,
  type StorefrontApiRouterDeps,
};

export const storefrontApiModule: PlatformModule = {
  key: 'storefront_api',
  name: 'Storefront Headless API v1 y Customer Auth',
  description:
    'Expone catálogo público, checkout server-authoritative, autenticación con contraseña y Google, OAuth 2.0 + PKCE y perfil/pedidos del comprador aislados por tienda mediante llaves pk_live_.',
  version: '1.0.0',
  requiresPlan: null,
  defaultEnabled: true,
  permissions: ['store:read', 'catalog:read', 'orders:write', 'crm:read'],
  services: {
    signCustomerJwt,
    verifyCustomerJwt,
    buildStorefrontSdkSource,
    buildStorefrontSkillMarkdown,
  },
  tools: [],
  emits: [],
  subscribesTo: {},
};
