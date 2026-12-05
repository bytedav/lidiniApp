import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type { Request, Response } from 'express';
import { normalizePublicIntegrationOrigin } from '../../../lib/publicOrigin';
import {
  resolveProductEffectiveImages,
  resolveVariantOptionImages,
} from '../../../lib/variantImages';
import { resolveVariantOptionDisplayPrice } from '../../../lib/variantPricing';
import { publishStoreInvalidate } from '../../chatbot/chatbotRealtime';
import { bumpStoreEtagVersion } from '../../core';
import { updateProductCatalogAttributes } from '../catalog';
import { listStoreOrdersForAgent, updateOrderStatusForAgent } from '../orders';
import { getStoreSalesAndVisitsReport, getTopSellingProductsReport } from '../reports';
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
  listProductsAndCategoriesForMcpInRepo,
  touchSecretApiKeyLastUsedInRepo,
  verifyUserStoreAccessForMcpTokenInRepo,
} from './mcpRepo';
import {
  MCP_ACCESS_TOKEN_PREFIX,
  verifyMcpAccessToken,
} from './mcpOAuthService';
import {
  mcpGetApiContractsInputSchema,
  mcpGetOrCreatePublishableKeyInputSchema,
  mcpGetSalesSummaryInputSchema,
  mcpGetStoreOverviewInputSchema,
  mcpListOrdersInputSchema,
  mcpListProductsInputSchema,
  mcpUpdateOrderStatusInputSchema,
  mcpUpdateProductInputSchema,
} from './mcpSchemas';

export const MCP_PROTOCOL_VERSION = '2025-03-26';
const SUPPORTED_MCP_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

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
      'Lista categorías, marcas (con logo), productos reales, precios, stock, variantes/opciones y precios mayoristas de la tienda para diseñar el storefront con datos reales.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        search: { type: 'string' as const, description: 'Filtro opcional por nombre, descripción, SKU o marca.' },
        category: { type: 'string' as const, description: 'Nombre o ID de la categoría a filtrar.' },
        brand: { type: 'string' as const, description: 'Nombre o ID de la marca a filtrar.' },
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
  {
    name: 'lidini_list_orders',
    description:
      'Lista y busca pedidos recientes de la tienda (por número #123, nombre o teléfono del cliente, estado, etapa o solo pedidos de hoy).',
    inputSchema: {
      type: 'object' as const,
      properties: {
        search: { type: 'string' as const, description: 'Número (#123), nombre o teléfono del cliente.' },
        status: {
          type: 'string' as const,
          enum: ['Pendiente', 'Confirmado', 'Cobrado', 'Enviado', 'Entregado', 'Cancelado', 'Rechazado'],
          description: 'Estado legado del pedido.',
        },
        workflowStage: {
          type: 'string' as const,
          enum: [
            'en_validacion',
            'en_preparacion',
            'listo_para_envio',
            'enviado',
            'entregado',
            'finalizado',
            'rechazado',
            'cancelado',
          ],
          description: 'Etapa normalizada del flujo comercial.',
        },
        onlyToday: { type: 'boolean' as const, description: 'Si es true devuelve solo los pedidos de hoy.' },
        limit: { type: 'number' as const, description: 'Máximo de pedidos a devolver (1 a 100, default 25).' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'lidini_update_order_status',
    description:
      'Actualiza el estado o etapa de flujo de un pedido de la tienda (por ID o número #123) y registra la auditoría en el historial.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        orderIdOrNumber: { type: 'string' as const, description: 'ID o número del pedido (ej. "177501" o "#177501").' },
        status: {
          type: 'string' as const,
          enum: ['Pendiente', 'Confirmado', 'Cobrado', 'Enviado', 'Entregado', 'Cancelado', 'Rechazado'],
          description: 'Nuevo estado del pedido.',
        },
        workflowStage: {
          type: 'string' as const,
          enum: [
            'en_validacion',
            'en_preparacion',
            'listo_para_envio',
            'enviado',
            'entregado',
            'finalizado',
            'rechazado',
            'cancelado',
          ],
          description: 'Nueva etapa normalizada opcional.',
        },
        reason: { type: 'string' as const, description: 'Motivo en caso de cancelación o rechazo.' },
        comment: { type: 'string' as const, description: 'Comentario adicional para el historial.' },
      },
      required: ['orderIdOrNumber'],
      additionalProperties: false,
    },
  },
  {
    name: 'lidini_update_product',
    description:
      'Actualiza stock, disponibilidad o precio de un producto de la tienda (por productId o productName) registrando movimientos e historial.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        productId: { type: 'string' as const, description: 'ID del producto.' },
        productName: { type: 'string' as const, description: 'Nombre del producto si no se tiene el ID.' },
        stockQuantity: { type: 'number' as const, description: 'Nuevo stock disponible (entero >= 0).' },
        isAvailable: { type: 'boolean' as const, description: 'true para activar o false para desactivar el producto.' },
        price: { type: 'number' as const, description: 'Nuevo precio unitario (>= 0).' },
        previousPrice: { type: 'number' as const, description: 'Precio anterior opcional para mostrar descuento.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'lidini_get_sales_summary',
    description:
      'Obtiene métricas operativas de la tienda: ventas totales, cantidad de pedidos, ticket promedio, visitas, conversión, desglose por canal, clientes registrados y productos más vendidos.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        period: {
          type: 'string' as const,
          enum: ['today', '7d', '30d', 'month', 'all'],
          description: 'Periodo del reporte (default: today).',
        },
        days: { type: 'number' as const, description: 'Número exacto de días hacia atrás (1 a 365).' },
        includeTopProducts: {
          type: 'boolean' as const,
          description: 'Si es true incluye el top 10 de productos más vendidos (default: true).',
        },
      },
      additionalProperties: false,
    },
  },
];

const MUTATING_MCP_TOOLS = new Set([
  'lidini_get_or_create_publishable_key',
  'lidini_update_order_status',
  'lidini_update_product',
]);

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
  const proto = req.headers['x-forwarded-proto']
    ? String(req.headers['x-forwarded-proto']).split(',')[0].trim()
    : req.protocol || 'https';
  const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || '')
    .split(',')[0]
    .trim();
  if (rawHost && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawHost)) {
    return normalizePublicIntegrationOrigin(`${proto}://${rawHost}`);
  }
  const envUrl = String(process.env.APP_URL || process.env.PUBLIC_APP_URL || '').trim();
  if (envUrl) return normalizePublicIntegrationOrigin(envUrl);
  if (rawHost) return `${proto}://${rawHost}`;
  return 'https://app.lidini.com';
}

export async function executeMcpTool(
  prisma: PrismaClient,
  store: McpStoreContext,
  toolName: string,
  rawArgs: Record<string, any> | undefined,
  baseUrl: string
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
      brands: raw.brands,
      products: raw.products.map((p) => ({
        ...p,
        images: resolveProductEffectiveImages(p),
        price: Number(p.price),
        previousPrice: p.previousPrice != null ? Number(p.previousPrice) : null,
        categoryName: p.category?.name || 'General',
        brandId: p.brandId ?? null,
        brandName: p.brand?.name || null,
        brand: p.brand
          ? { id: p.brand.id, name: p.brand.name, imageUrl: p.brand.imageUrl ?? null }
          : null,
        variants: (p.variants || []).map((v) => ({
          ...v,
          options: (v.options || []).map((o) => {
            const optImages = resolveVariantOptionImages(o);
            return {
              id: o.id,
              name: o.name,
              price: resolveVariantOptionDisplayPrice(Number(p.price), Number(o.price)),
              hasCustomPrice: Number(o.price) > 0,
              priceDelta: 0,
              hasStock: o.hasStock,
              stockQuantity: o.stockQuantity,
              manageStock: o.manageStock,
              imageUrl: optImages[0] ?? null,
              images: optImages,
            };
          }),
        })),
        wholesaleStepQuantity: Number((p as any).wholesaleStepQuantity) || 1,
        skus: ((p as any).skus || []).map((s: any) => ({
          id: s.id,
          combinationKey: s.combinationKey,
          optionIds: Array.isArray(s.optionIds) ? s.optionIds : [],
          label: s.label || '',
          price: resolveVariantOptionDisplayPrice(Number(p.price), Number(s.price) || 0),
          hasStock: s.hasStock !== false,
          manageStock: Boolean(s.manageStock),
          stockQuantity: s.stockQuantity ?? null,
          sku: s.sku || null,
          wholesaleTiers: (s.wholesaleTiers || []).map((t: any) => ({
            id: t.id,
            minQuantity: t.minQuantity,
            discountType: t.discountType === 'percent' ? 'percent' : 'fixed',
            unitPrice: Number(t.unitPrice),
            discountPercent: t.discountPercent != null ? Number(t.discountPercent) : null,
          })),
        })),
        wholesaleTiers: (p.wholesaleTiers || []).map((t: any) => ({
          ...t,
          discountType: t.discountType === 'percent' ? 'percent' : 'fixed',
          unitPrice: Number(t.unitPrice),
          discountPercent: t.discountPercent != null ? Number(t.discountPercent) : null,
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
        VITE_LIDINI_PUBLISHABLE_KEY: res.key.publishableKey,
        NEXT_PUBLIC_LIDINI_API_URL: baseUrl,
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
      storefrontApiBase: `${baseUrl}/api/storefront/v1`,
      oauthAuthorizeUrl: `${baseUrl}/oauth/authorize`,
      publishableKey: pk,
      allowedOrigins: keyRes?.allowedOrigins || [],
      requiredHeaders: {
        'x-lidini-key': pk || 'pk_live_...',
        Authorization: 'Bearer <customerJwt> (solo en rutas autenticadas del comprador)',
      },
      securityRules: [
        'Nunca exponer sk_live_ ni credenciales de administrador en código navegador.',
        'Todos los totales y descuentos en POST /api/storefront/v1/orders los calcula el servidor desde PostgreSQL.',
        'Los pedidos del comprador deben consultarse únicamente mediante GET /api/storefront/v1/my-orders con Bearer Customer JWT.',
      ],
      endpoints: [
        { method: 'GET', path: '/api/storefront/v1/store', auth: 'pk_live_' },
        { method: 'GET', path: '/api/storefront/v1/products', auth: 'pk_live_', query: ['category', 'brand', 'search', 'featured'] },
        { method: 'GET', path: '/api/storefront/v1/products/:id', auth: 'pk_live_' },
        { method: 'POST', path: '/api/storefront/v1/auth/login', auth: 'pk_live_', body: { phone: 'string', password: 'string' } },
        { method: 'POST', path: '/api/storefront/v1/auth/register/send-otp', auth: 'pk_live_', body: { fullName: 'string', phone: 'string', password: 'string (min 8)' } },
        { method: 'POST', path: '/api/storefront/v1/auth/register/verify', auth: 'pk_live_', body: { phone: 'string', code: '5 digits' } },
        { method: 'POST', path: '/api/storefront/v1/auth/password-reset/send-otp', auth: 'pk_live_', body: { phone: 'string' } },
        { method: 'POST', path: '/api/storefront/v1/auth/password-reset/verify', auth: 'pk_live_', body: { phone: 'string', code: '5 digits', newPassword: 'string (min 8)' } },
        { method: 'POST', path: '/api/storefront/v1/auth/refresh', auth: 'pk_live_', body: { refreshToken: 'string' } },
        { method: 'POST', path: '/api/storefront/v1/auth/logout', auth: 'pk_live_', body: { refreshToken: 'string?' } },
        { method: 'POST', path: '/api/storefront/v1/oauth/token', auth: 'PKCE', body: { grant_type: 'authorization_code', code: 'string', code_verifier: 'string', client_id: 'pk_live_...', redirect_uri: 'url' } },
        { method: 'GET', path: '/api/storefront/v1/me', auth: 'pk_live_ + Bearer customerJwt' },
        { method: 'PATCH', path: '/api/storefront/v1/me', auth: 'pk_live_ + Bearer customerJwt' },
        { method: 'GET', path: '/api/storefront/v1/me/addresses', auth: 'pk_live_ + Bearer customerJwt' },
        { method: 'POST', path: '/api/storefront/v1/me/addresses', auth: 'pk_live_ + Bearer customerJwt' },
        { method: 'PATCH', path: '/api/storefront/v1/me/addresses/:id', auth: 'pk_live_ + Bearer customerJwt' },
        { method: 'DELETE', path: '/api/storefront/v1/me/addresses/:id', auth: 'pk_live_ + Bearer customerJwt' },
        { method: 'GET', path: '/api/storefront/v1/my-orders', auth: 'pk_live_ + Bearer customerJwt' },
        { method: 'GET', path: '/api/storefront/v1/my-orders/:orderId', auth: 'pk_live_ + Bearer customerJwt' },
        { method: 'POST', path: '/api/storefront/v1/checkout/preview', auth: 'pk_live_ (+ Bearer customerJwt opcional)' },
        { method: 'POST', path: '/api/storefront/v1/orders', auth: 'pk_live_ (+ Bearer customerJwt opcional)' },
        { method: 'GET', path: '/api/store/:slug', auth: 'público (resumen tienda por slug)' },
        { method: 'GET', path: '/api/public/store-by-host?host=...', auth: 'público (custom domain)' },
        { method: 'GET', path: '/api/orders/track/:orderId', auth: 'público (seguimiento de pedido)' },
      ],
      sdkSource: buildStorefrontSdkSource(baseUrl),
      skillMarkdown: buildStorefrontSkillMarkdown({
        baseUrl,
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

  if (toolName === 'lidini_list_orders') {
    const parsed = mcpListOrdersInputSchema.safeParse(rawArgs || {});
    if (!parsed.success) {
      return { ok: false, code: -32602, message: parsed.error.issues[0]?.message || 'Argumentos inválidos.' };
    }
    const orders = await listStoreOrdersForAgent(prisma, store.id, {
      search: parsed.data.search,
      status: parsed.data.status,
      workflowStage: parsed.data.workflowStage,
      onlyToday: Boolean(parsed.data.onlyToday),
      limit: parsed.data.limit,
    });
    const payload = { count: orders.length, orders };
    return {
      ok: true,
      data: payload,
      summaryText: JSON.stringify(payload, null, 2),
    };
  }

  if (toolName === 'lidini_update_order_status') {
    const parsed = mcpUpdateOrderStatusInputSchema.safeParse(rawArgs || {});
    if (!parsed.success) {
      return { ok: false, code: -32602, message: parsed.error.issues[0]?.message || 'Argumentos inválidos.' };
    }
    const res = await updateOrderStatusForAgent(
      { prisma },
      {
        storeId: store.id,
        orderIdentifier: parsed.data.orderIdOrNumber,
        status: parsed.data.status,
        workflowStage: parsed.data.workflowStage,
        rejectionReason: parsed.data.reason,
        rejectionComment: parsed.data.comment,
        actorLabel: 'MCP (IA)',
      }
    );
    if (!res.ok) {
      return {
        ok: false,
        code: res.httpStatus === 404 ? -32004 : -32602,
        message: res.error,
      };
    }
    bumpStoreEtagVersion(`orders:${store.id}`);
    const payload = { updated: true, order: res.order };
    return {
      ok: true,
      data: payload,
      summaryText: JSON.stringify(payload, null, 2),
    };
  }

  if (toolName === 'lidini_update_product') {
    const parsed = mcpUpdateProductInputSchema.safeParse(rawArgs || {});
    if (!parsed.success) {
      return { ok: false, code: -32602, message: parsed.error.issues[0]?.message || 'Argumentos inválidos.' };
    }
    const res = await updateProductCatalogAttributes(
      { prisma, invalidateStoreLookupCache },
      {
        storeId: store.id,
        productId: parsed.data.productId,
        productName: parsed.data.productName,
        stockQuantity: parsed.data.stockQuantity,
        isAvailable: parsed.data.isAvailable,
        price: parsed.data.price,
        previousPrice: parsed.data.previousPrice,
        actorLabel: 'MCP (IA)',
      }
    );
    if (!res) {
      return { ok: false, code: -32004, message: 'No se encontró ningún producto coincidente en la tienda.' };
    }
    return {
      ok: true,
      data: res,
      summaryText: JSON.stringify(res, null, 2),
    };
  }

  if (toolName === 'lidini_get_sales_summary') {
    const parsed = mcpGetSalesSummaryInputSchema.safeParse(rawArgs || {});
    if (!parsed.success) {
      return { ok: false, code: -32602, message: parsed.error.issues[0]?.message || 'Argumentos inválidos.' };
    }
    const period = parsed.data.period || 'today';
    const includeTop = parsed.data.includeTopProducts !== false;
    const topDays = parsed.data.days || (period === 'today' ? 1 : period === '7d' ? 7 : 30);

    const [salesReport, topProductsReport, storeCustomersCount] = await Promise.all([
      getStoreSalesAndVisitsReport(prisma, store.id, {
        period,
        days: parsed.data.days,
      }),
      includeTop
        ? getTopSellingProductsReport(prisma, store.id, { days: topDays, limit: 10 })
        : Promise.resolve(null),
      prisma.storeCustomer.count({ where: { storeId: store.id } }).catch(() => 0),
    ]);

    if (!salesReport) {
      return { ok: false, code: -32004, message: 'Tienda no encontrada.' };
    }

    const payload = {
      ...salesReport,
      totalStoreCustomers: storeCustomersCount,
      ...(topProductsReport ? { topProducts: topProductsReport.topProducts } : {}),
    };
    return {
      ok: true,
      data: payload,
      summaryText: JSON.stringify(payload, null, 2),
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
            'Usa las herramientas de lectura (lidini_get_store_overview, lidini_list_products_and_categories, lidini_get_api_contracts, lidini_list_orders, lidini_get_sales_summary) y operación (lidini_get_or_create_publishable_key, lidini_update_order_status, lidini_update_product) para construir storefronts headless y administrar la tienda conectada a Lidini.',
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

    if (MUTATING_MCP_TOOLS.has(toolName) && authScope) {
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
    const exec = await executeMcpTool(prisma, store, toolName, args, baseUrl);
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
