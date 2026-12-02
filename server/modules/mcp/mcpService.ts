import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type { Request, Response } from 'express';
import { resolveStorePlanSnapshot } from '../../core';
import { publishStoreInvalidate } from '../../chatbot/chatbotRealtime';
import {
  getCachedStoreSummary,
  invalidateStoreLookupCache,
  normalizeAllowedOriginUrl,
} from '../store_settings';
import {
  buildStorefrontSdkSource,
  buildStorefrontSkillMarkdown,
  verifyCustomerJwt,
} from '../storefront_api';
import {
  findSecretApiKeyInRepo,
  getOrCreatePublishableKeyInRepo,
  getStoreOverviewForMcpInRepo,
  listManageableStoresForUserInRepo,
  listProductsAndCategoriesForMcpInRepo,
  touchSecretApiKeyLastUsedInRepo,
  verifyUserStoreAccessForMcpTokenInRepo,
} from './mcpRepo';
import { resolvePlatformUrlsForRequest, verifyOidcBearerToken } from '../oidc/oidcService';
import {
  MCP_ACCESS_TOKEN_PREFIX,
  verifyMcpAccessToken,
} from './mcpOAuthService';
import {
  mcpGetApiContractsInputSchema,
  mcpGetOrCreatePublishableKeyInputSchema,
  mcpGetStoreOverviewInputSchema,
  mcpListProductsInputSchema,
} from './mcpSchemas';

export const MCP_PROTOCOL_VERSION = '2025-03-26';
const SUPPORTED_MCP_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

export interface McpStoreContext {
  id: string;
  username: string;
  businessName: string;
  currency: string;
  country: string;
  moduleMayoristas: boolean;
}

export interface McpAuthDeps {
  prisma: PrismaClient;
  getVerifiedAuth?: (req: Request, res: Response) => Promise<any>;
  isStoreManagerOrAdmin?: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreAdminSuspended?: (store: any) => boolean;
}

const secretLastUsedCache = new Map<string, number>();

export const MCP_TOOL_DEFINITIONS = [
  {
    name: 'lidini_get_store_overview',
    description:
      'Obtiene la configuración general de la tienda en Lidini: moneda, métodos de pago activos, zonas/tarifas de envío, dominios y datos públicos del negocio.',
    inputSchema: {
      type: 'object' as const,
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'lidini_list_products_and_categories',
    description:
      'Lista categorías, productos reales, precios, stock, variantes/opciones y precios mayoristas de la tienda para diseñar el storefront con datos reales.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        search: { type: 'string' as const, description: 'Filtro opcional por nombre, descripción o SKU.' },
        category: { type: 'string' as const, description: 'Nombre exacto de la categoría a filtrar.' },
        includeUnavailable: {
          type: 'boolean' as const,
          description: 'Si es true incluye productos temporalmente no disponibles.',
        },
        limit: {
          type: 'number' as const,
          description: 'Máximo de productos a devolver (1 a 200, por defecto 100).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'lidini_get_or_create_publishable_key',
    description:
      'Obtiene la llave pública pk_live_ activa de la tienda o crea una automáticamente, agregando los orígenes CORS permitidos (ej. http://localhost:3000, https://mitienda.com).',
    inputSchema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string' as const, description: 'Nombre descriptivo si se crea una nueva llave.' },
        allowedOrigins: {
          type: 'array' as const,
          items: { type: 'string' as const, description: 'Origen permitido https://... o http://localhost:puerto' },
          description:
            'Orígenes CORS a habilitar (https://... o http://localhost:puerto). Se agregan sin borrar orígenes existentes.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'lidini_get_api_contracts',
    description:
      'Devuelve el contrato actualizado de endpoints /api/storefront/v1/*, reglas de seguridad, el SKILL.md completo y el mini-SDK TypeScript (lib/lidiniClient.ts).',
    inputSchema: {
      type: 'object' as const,
      properties: {},
      additionalProperties: false,
    },
  },
];

function extractSecretKeyCandidate(req: Request): string {
  const headerKey = String(req.headers['x-lidini-secret-key'] || req.headers['x-lidini-key'] || '').trim();
  if (headerKey) return headerKey;
  const auth = String(req.headers.authorization || '').trim();
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

export async function authenticateMcpRequest(
  deps: McpAuthDeps,
  req: Request,
  res: Response
): Promise<
  | {
      ok: true;
      store: McpStoreContext;
      authMode: 'oauth_token' | 'secret_key' | 'merchant_session';
      scope?: string;
    }
  | { ok: false; status: number; error: string }
> {
  const { prisma } = deps;
  const candidate = extractSecretKeyCandidate(req);

  if (candidate.startsWith('pk_live_')) {
    return {
      ok: false,
      status: 403,
      error:
        'Las llaves públicas (pk_live_) no pueden usarse para conectar al servidor MCP. Usa OAuth 2.1 o una llave secreta (sk_live_).',
    };
  }

  // Bloquea explícitamente Customer JWT en el servidor MCP
  if (candidate && verifyCustomerJwt(candidate)) {
    return {
      ok: false,
      status: 403,
      error: 'Los tokens de comprador no tienen acceso al servidor MCP.',
    };
  }

  // Token OAuth 2.1 unificado emitido por accounts.lidini.com / api.lidini.com/oauth/token
  if (candidate && candidate.split('.').length === 3) {
    const oidcCheck = await verifyOidcBearerToken(prisma, candidate);
    if (oidcCheck.ok) {
      const scopes = String(oidcCheck.claims.scope || '').split(/\s+/).filter(Boolean);
      if (!scopes.includes('mcp:read') && !scopes.includes('mcp:write') && !scopes.includes('store:read')) {
        return {
          ok: false,
          status: 403,
          error: 'El token OAuth no incluye alcances mcp:read o mcp:write.',
        };
      }
      let targetStoreId = String(oidcCheck.claims.sid || req.headers['x-lidini-store'] || '').trim();
      if (!targetStoreId) {
        const manageable = await listManageableStoresForUserInRepo(prisma, {
          userId: oidcCheck.claims.sub,
          dbUserId: oidcCheck.claims.sub,
          cleanEmail: '',
          isAdmin: oidcCheck.claims.role === 'super_admin',
        });
        if (manageable.length === 1) {
          targetStoreId = manageable[0].id;
        }
      }
      if (!targetStoreId) {
        return {
          ok: false,
          status: 400,
          error: 'El token no tiene una tienda asociada ni se indicó el header x-lidini-store.',
        };
      }
      const accessCheck = await verifyUserStoreAccessForMcpTokenInRepo(prisma, {
        userId: oidcCheck.claims.sub,
        storeId: targetStoreId,
      });
      if (!accessCheck.ok) {
        return { ok: false, status: accessCheck.status, error: accessCheck.error };
      }
      return {
        ok: true,
        authMode: 'oauth_token',
        scope: oidcCheck.claims.scope,
        store: accessCheck.store,
      };
    }
  }

  if (candidate.startsWith(MCP_ACCESS_TOKEN_PREFIX)) {
    const tokenCheck = await verifyMcpAccessToken(candidate);
    if (!tokenCheck.ok) {
      return { ok: false, status: 401, error: tokenCheck.error };
    }
    const accessCheck = await verifyUserStoreAccessForMcpTokenInRepo(prisma, {
      userId: tokenCheck.payload.uid,
      storeId: tokenCheck.payload.sid,
    });
    if (!accessCheck.ok) {
      return { ok: false, status: accessCheck.status, error: accessCheck.error };
    }
    return {
      ok: true,
      authMode: 'oauth_token',
      scope: tokenCheck.payload.sc,
      store: accessCheck.store,
    };
  }

  if (candidate.startsWith('sk_live_') || candidate.startsWith('ldn_live_')) {
    const keyHash = crypto.createHash('sha256').update(candidate).digest('hex');
    const keyRecord = await findSecretApiKeyInRepo(prisma, keyHash);
    if (!keyRecord || !keyRecord.store || keyRecord.store.deletedAt) {
      return { ok: false, status: 401, error: 'Llave secreta inválida o revocada.' };
    }
    if (keyRecord.store.isDisabled) {
      return { ok: false, status: 403, error: 'La tienda asociada se encuentra suspendida.' };
    }

    const planSnap = await resolveStorePlanSnapshot(prisma, keyRecord.store.id);
    if (planSnap.planKey !== 'premium') {
      return {
        ok: false,
        status: 403,
        error: 'Las integraciones con clave API están disponibles solo en el Plan Premium.',
      };
    }

    const nowMs = Date.now();
    const prev = secretLastUsedCache.get(keyRecord.id) || 0;
    if (nowMs - prev > 60_000) {
      secretLastUsedCache.set(keyRecord.id, nowMs);
      void touchSecretApiKeyLastUsedInRepo(prisma, keyRecord.id);
    }

    return {
      ok: true,
      authMode: 'secret_key',
      scope: 'mcp:read mcp:write',
      store: {
        id: keyRecord.store.id,
        username: keyRecord.store.username,
        businessName: keyRecord.store.businessName,
        currency: keyRecord.store.currency,
        country: keyRecord.store.country,
        moduleMayoristas: Boolean(keyRecord.store.moduleMayoristas),
      },
    };
  }

  // Respaldo opcional con sesión autenticada del comerciante + header x-lidini-store
  if (deps.getVerifiedAuth && deps.isStoreManagerOrAdmin) {
    const auth = await deps.getVerifiedAuth(req, res);
    if (auth?.authenticated && auth.user) {
      const storeKey = String(
        req.headers['x-lidini-store'] || req.query.store || ''
      )
        .trim()
        .toLowerCase();
      if (!storeKey) {
        return {
          ok: false,
          status: 400,
          error: 'Indica tu tienda con el header x-lidini-store o autentícate con tu llave sk_live_.',
        };
      }
      const summary = await getCachedStoreSummary(prisma, storeKey);
      if (!summary) {
        return { ok: false, status: 404, error: 'Tienda no encontrada.' };
      }
      if (!deps.isStoreManagerOrAdmin(auth, summary.userId, summary.id)) {
        return { ok: false, status: 403, error: 'No tienes permisos para administrar esta tienda.' };
      }
      if (!auth.isAdmin && deps.isStoreAdminSuspended?.(summary)) {
        return { ok: false, status: 403, error: 'La tienda se encuentra suspendida.' };
      }
      const overview = await getStoreOverviewForMcpInRepo(prisma, summary.id);
      if (!overview) {
        return { ok: false, status: 404, error: 'Tienda no encontrada.' };
      }
      return {
        ok: true,
        authMode: 'merchant_session',
        store: {
          id: overview.id,
          username: overview.username,
          businessName: overview.businessName,
          currency: overview.currency,
          country: overview.country,
          moduleMayoristas: Boolean(overview.moduleMayoristas),
        },
      };
    }
  }

  return {
    ok: false,
    status: 401,
    error:
      'Autenticación requerida. Usa OAuth 2.1 o envía Authorization: Bearer sk_live_... (o header x-lidini-secret-key).',
  };
}

function resolveBaseUrlForMcp(req: Request): string {
  return resolvePlatformUrlsForRequest(req).apiUrl.replace(/\/+$/, '');
}

function resolveAccountsUrlForMcp(req: Request): string {
  return resolvePlatformUrlsForRequest(req).accountsUrl.replace(/\/+$/, '');
}

export async function executeMcpTool(
  prisma: PrismaClient,
  store: McpStoreContext,
  toolName: string,
  rawArgs: Record<string, any> | undefined,
  baseUrl: string,
  accountsUrl = (
    process.env.ACCOUNTS_URL ||
    process.env.OAUTH_ISSUER ||
    'https://accounts.lidini.com'
  ).replace(/\/+$/, '')
): Promise<
  | { ok: true; data: any; summaryText: string }
  | { ok: false; code: number; message: string }
> {
  if (toolName === 'lidini_get_store_overview') {
    const parsed = mcpGetStoreOverviewInputSchema.safeParse(rawArgs || {});
    if (!parsed.success) {
      return { ok: false, code: -32602, message: parsed.error.issues[0]?.message || 'Argumentos inválidos.' };
    }
    const overview = await getStoreOverviewForMcpInRepo(prisma, store.id);
    if (!overview) {
      return { ok: false, code: -32004, message: 'Tienda no encontrada.' };
    }
    const serialized = {
      ...overview,
      minOrderGeneral: Number(overview.minOrderGeneral || 0),
    };
    return {
      ok: true,
      data: serialized,
      summaryText: JSON.stringify(serialized, null, 2),
    };
  }

  if (toolName === 'lidini_list_products_and_categories') {
    const parsed = mcpListProductsInputSchema.safeParse(rawArgs || {});
    if (!parsed.success) {
      return { ok: false, code: -32602, message: parsed.error.issues[0]?.message || 'Argumentos inválidos.' };
    }
    const raw = await listProductsAndCategoriesForMcpInRepo(prisma, store.id, parsed.data);
    const data = {
      currency: store.currency,
      moduleMayoristas: store.moduleMayoristas,
      categories: raw.categories,
      products: raw.products.map((p) => ({
        ...p,
        price: Number(p.price),
        previousPrice: p.previousPrice != null ? Number(p.previousPrice) : null,
        categoryName: p.category?.name || 'General',
        variants: (p.variants || []).map((v) => ({
          ...v,
          options: (v.options || []).map((o) => ({
            id: o.id,
            name: o.name,
            priceDelta: Number(o.price),
            hasStock: o.hasStock,
            stockQuantity: o.stockQuantity,
            manageStock: o.manageStock,
          })),
        })),
        wholesaleTiers: (p.wholesaleTiers || []).map((t) => ({
          ...t,
          unitPrice: Number(t.unitPrice),
        })),
      })),
    };
    return {
      ok: true,
      data,
      summaryText: JSON.stringify(data, null, 2),
    };
  }

  if (toolName === 'lidini_get_or_create_publishable_key') {
    const parsed = mcpGetOrCreatePublishableKeyInputSchema.safeParse(rawArgs || {});
    if (!parsed.success) {
      return { ok: false, code: -32602, message: parsed.error.issues[0]?.message || 'Argumentos inválidos.' };
    }
    const planSnap = await resolveStorePlanSnapshot(prisma, store.id);
    if (planSnap.planKey !== 'premium') {
      return {
        ok: false,
        code: -32003,
        message: 'Las claves API (pk_live_) y Storefront Headless están disponibles solo en el Plan Premium.',
      };
    }
    const rawOrigins = parsed.data.allowedOrigins || [];
    const normalizedOrigins: string[] = [];
    const rejectedOrigins: string[] = [];
    for (const orig of rawOrigins) {
      const clean = normalizeAllowedOriginUrl(orig);
      if (clean) normalizedOrigins.push(clean);
      else rejectedOrigins.push(orig);
    }

    const res = await getOrCreatePublishableKeyInRepo(prisma, store.id, {
      name: parsed.data.name,
      normalizedOrigins: Array.from(new Set(normalizedOrigins)),
    });

    if (res.mutated) {
      invalidateStoreLookupCache(store.id);
      invalidateStoreLookupCache(store.username);
      publishStoreInvalidate(store.id, ['workspace', 'settings', 'core']);
    }

    const payload = {
      created: res.created,
      key: res.key,
      rejectedOrigins,
      envSnippet: {
        VITE_LIDINI_API_URL: baseUrl,
        VITE_LIDINI_ACCOUNTS_URL: accountsUrl,
        VITE_LIDINI_PUBLISHABLE_KEY: res.key.publishableKey,
        NEXT_PUBLIC_LIDINI_API_URL: baseUrl,
        NEXT_PUBLIC_LIDINI_ACCOUNTS_URL: accountsUrl,
        NEXT_PUBLIC_LIDINI_PUBLISHABLE_KEY: res.key.publishableKey,
      },
    };
    return {
      ok: true,
      data: payload,
      summaryText: JSON.stringify(payload, null, 2),
    };
  }

  if (toolName === 'lidini_get_api_contracts') {
    const parsed = mcpGetApiContractsInputSchema.safeParse(rawArgs || {});
    if (!parsed.success) {
      return { ok: false, code: -32602, message: 'Argumentos inválidos.' };
    }
    const keyRes = await prisma.storeApiKey.findFirst({
      where: { storeId: store.id, keyType: 'publishable', active: true },
      orderBy: { createdAt: 'asc' },
      select: { publicKey: true, allowedOrigins: true },
    });
    const pk = keyRes?.publicKey || null;
    const contracts = {
      baseUrl,
      accountsUrl,
      storefrontApiBase: `${baseUrl}/api/storefront/v1`,
      oauthAuthorizeUrl: `${accountsUrl}/oauth/authorize`,
      publishableKey: pk,
      allowedOrigins: keyRes?.allowedOrigins || [],
      requiredHeaders: {
        'x-lidini-key': pk || 'pk_live_...',
        Authorization: 'Bearer <customerJwt> (solo en rutas autenticadas del comprador)',
      },
      securityRules: [
        'Nunca exponer sk_live_ ni credenciales de administrador en el navegador.',
        'Totales, envío y descuentos en POST /api/storefront/v1/orders los calcula el servidor.',
        'Los pedidos del comprador se consultan mediante GET /api/storefront/v1/my-orders con Bearer Customer JWT.',
      ],
      endpoints: [
        { method: 'GET', path: '/api/storefront/v1/store', auth: 'pk_live_' },
        { method: 'GET', path: '/api/storefront/v1/products', auth: 'pk_live_', query: ['category', 'search', 'featured'] },
        { method: 'GET', path: '/api/storefront/v1/products/:id', auth: 'pk_live_' },
        { method: 'POST', path: '/api/storefront/v1/auth/password/register', auth: 'pk_live_', body: { identifier: 'email | phone', password: 'string (min 8)', fullName: 'string?' } },
        { method: 'POST', path: '/api/storefront/v1/auth/password/login', auth: 'pk_live_', body: { identifier: 'email | phone', password: 'string' } },
        { method: 'POST', path: '/api/storefront/v1/auth/password/set', auth: 'pk_live_ + Bearer customerJwt', body: { newPassword: 'string (min 8)', currentPassword: 'string?' } },
        { method: 'POST', path: '/api/storefront/v1/auth/google', auth: 'pk_live_', body: { idToken: 'string' } },
        { method: 'POST', path: '/api/storefront/v1/auth/refresh', auth: 'pk_live_', body: { refreshToken: 'string' } },
        { method: 'POST', path: '/api/storefront/v1/auth/logout', auth: 'pk_live_', body: { refreshToken: 'string?' } },
        { method: 'POST', path: '/api/storefront/v1/oauth/token', auth: 'PKCE (Google, Contraseña)', body: { grant_type: 'authorization_code', code: 'string', code_verifier: 'string', client_id: 'pk_live_...', redirect_uri: 'url' } },
        { method: 'GET', path: '/api/storefront/v1/me', auth: 'pk_live_ + Bearer customerJwt' },
        { method: 'PATCH', path: '/api/storefront/v1/me', auth: 'pk_live_ + Bearer customerJwt' },
        { method: 'GET', path: '/api/storefront/v1/me/addresses', auth: 'pk_live_ + Bearer customerJwt' },
        { method: 'POST', path: '/api/storefront/v1/me/addresses', auth: 'pk_live_ + Bearer customerJwt' },
        { method: 'PATCH', path: '/api/storefront/v1/me/addresses/:id', auth: 'pk_live_ + Bearer customerJwt' },
        { method: 'DELETE', path: '/api/storefront/v1/me/addresses/:id', auth: 'pk_live_ + Bearer customerJwt' },
        { method: 'GET', path: '/api/storefront/v1/my-orders', auth: 'pk_live_ + Bearer customerJwt' },
        { method: 'GET', path: '/api/storefront/v1/my-orders/:orderId', auth: 'pk_live_ + Bearer customerJwt' },
        { method: 'POST', path: '/api/storefront/v1/orders', auth: 'pk_live_ (+ Bearer customerJwt opcional)' },
      ],
      sdkSource: buildStorefrontSdkSource(baseUrl, accountsUrl),
      skillMarkdown: buildStorefrontSkillMarkdown({
        baseUrl,
        accountsUrl,
        storeSlug: store.username,
        storeName: store.businessName,
        currency: store.currency,
        publishableKey: pk,
        includeSdk: false,
      }),
    };
    return {
      ok: true,
      data: contracts,
      summaryText: JSON.stringify(contracts, null, 2),
    };
  }

  return { ok: false, code: -32601, message: `Herramienta MCP desconocida: ${toolName}` };
}

export async function handleMcpJsonRpc(
  prisma: PrismaClient,
  store: McpStoreContext,
  rpc: { id?: string | number | null; method: string; params?: Record<string, any> },
  req: Request,
  authScope?: string
): Promise<{ status: number; body?: Record<string, any> }> {
  const id = rpc.id ?? null;
  const method = rpc.method;

  if (method === 'notifications/initialized' || method.startsWith('notifications/')) {
    return { status: 202 };
  }

  if (method === 'initialize') {
    const requestedVersion = String(rpc.params?.protocolVersion || '').trim();
    const protocolVersion = SUPPORTED_MCP_PROTOCOL_VERSIONS.includes(requestedVersion)
      ? requestedVersion
      : MCP_PROTOCOL_VERSION;
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: 'lidini-mcp-server',
            version: '1.0.0',
          },
          instructions:
            'Usa lidini_get_store_overview, lidini_list_products_and_categories, lidini_get_or_create_publishable_key y lidini_get_api_contracts para construir storefronts headless conectados a Lidini.',
        },
      },
    };
  }

  if (method === 'ping') {
    return {
      status: 200,
      body: { jsonrpc: '2.0', id, result: {} },
    };
  }

  if (method === 'tools/list') {
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          tools: MCP_TOOL_DEFINITIONS,
        },
      },
    };
  }

  if (method === 'tools/call') {
    const toolName = String(rpc.params?.name || '').trim();
    const args =
      rpc.params?.arguments && typeof rpc.params.arguments === 'object'
        ? rpc.params.arguments
        : {};
    if (!toolName) {
      return {
        status: 200,
        body: {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: 'Falta params.name en tools/call.' },
        },
      };
    }

    if (toolName === 'lidini_get_or_create_publishable_key' && authScope) {
      const scopes = authScope.split(/\s+/).filter(Boolean);
      if (!scopes.includes('mcp:write')) {
        return {
          status: 200,
          body: {
            jsonrpc: '2.0',
            id,
            error: {
              code: -32003,
              message: 'Esta herramienta requiere el permiso mcp:write.',
            },
          },
        };
      }
    }

    const baseUrl = resolveBaseUrlForMcp(req);
    const accountsUrl = resolveAccountsUrlForMcp(req);
    const exec = await executeMcpTool(prisma, store, toolName, args, baseUrl, accountsUrl);
    if (!exec.ok) {
      return {
        status: 200,
        body: {
          jsonrpc: '2.0',
          id,
          error: { code: exec.code, message: exec.message },
        },
      };
    }

    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: exec.summaryText }],
          structuredContent: exec.data,
          isError: false,
        },
      },
    };
  }

  return {
    status: 200,
    body: {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Método MCP no soportado: ${method}` },
    },
  };
}
