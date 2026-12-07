import express from 'express';
import type { PrismaClient } from '@prisma/client';
import { SlidingWindowRateLimiter } from '../../privateMediaCrypto';
import {
  mcpJsonRpcRequestSchema,
  mcpOAuthAuthorizeQuerySchema,
  mcpOAuthDecisionSchema,
  mcpOAuthRegisterSchema,
  mcpOAuthRevokeSchema,
  mcpOAuthTokenSchema,
} from './mcpSchemas';
import {
  MCP_PROTOCOL_VERSION,
  MCP_TOOL_DEFINITIONS,
  authenticateMcpRequest,
  handleMcpJsonRpc,
} from './mcpService';
import {
  listManageableStoresForUserInRepo,
  verifyUserStoreAccessForMcpTokenInRepo,
} from './mcpRepo';
import {
  MCP_SUPPORTED_SCOPES,
  consumeAndVerifyMcpAuthorizationCode,
  issueMcpAuthorizationCode,
  issueMcpTokens,
  normalizeMcpScopes,
  parseClientBasicAuthHeader,
  registerMcpOAuthClient,
  resolveMcpOrigin,
  revokeMcpToken,
  verifyAndRotateMcpRefreshToken,
  verifyMcpClientAuthentication,
  verifyRegisteredMcpClient,
} from './mcpOAuthService';

export interface McpRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth?: (req: express.Request, res: express.Response) => Promise<any>;
  isStoreManagerOrAdmin?: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreAdminSuspended?: (store: any) => boolean;
}

const mcpOAuthRegisterRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxHits: 20,
});

const mcpOAuthTokenRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxHits: 60,
});

function getClientIp(req: express.Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket?.remoteAddress || 'unknown';
}

function setDiscoveryCorsHeaders(res: express.Response) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Accept, MCP-Protocol-Version, Mcp-Session-Id'
  );
  res.setHeader('Access-Control-Max-Age', '600');
}

function setMcpEndpointCorsHeaders(req: express.Request, res: express.Response) {
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  if (origin) {
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Accept, Mcp-Session-Id, MCP-Protocol-Version, x-lidini-secret-key, x-lidini-key, x-lidini-store'
  );
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id, WWW-Authenticate');
}

function setWwwAuthenticateHeader(req: express.Request, res: express.Response) {
  const origin = resolveMcpOrigin(req);
  res.setHeader(
    'WWW-Authenticate',
    `Bearer realm="lidini-mcp", resource_metadata="${origin}/.well-known/oauth-protected-resource/api/mcp", scope="${MCP_SUPPORTED_SCOPES.join(' ')}"`
  );
}

function isSameOriginConsentRequest(req: express.Request): boolean {
  const origin = String(req.headers.origin || '').trim();
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || '')
    .split(',')[0]
    .trim();
  if (origin) {
    if (!host) return false;
    try {
      if (new URL(origin).host.toLowerCase() !== host.toLowerCase()) {
        return false;
      }
    } catch {
      return false;
    }
    return true;
  }
  const hasCsrfHeader =
    String(req.headers['x-requested-with'] || '').toLowerCase() === 'xmlhttprequest';
  return hasCsrfHeader;
}

export function createMcpRouter(deps: McpRouterDeps): express.Router {
  const router = express.Router();

  // ---------------------------------------------------------------------------
  // 1. Descubrimiento OAuth 2.1 para MCP (RFC 9728 & RFC 8414)
  // ---------------------------------------------------------------------------
  const protectedResourcePaths = [
    '/.well-known/oauth-protected-resource',
    '/.well-known/oauth-protected-resource/api/mcp',
  ];

  router.options(protectedResourcePaths, (_req, res) => {
    setDiscoveryCorsHeaders(res);
    return res.status(204).end();
  });

  router.get(protectedResourcePaths, (req, res) => {
    setDiscoveryCorsHeaders(res);
    res.setHeader('Cache-Control', 'no-store');
    const origin = resolveMcpOrigin(req);
    return res.json({
      resource: `${origin}/api/mcp`,
      authorization_servers: [origin],
      scopes_supported: [...MCP_SUPPORTED_SCOPES],
      bearer_methods_supported: ['header'],
      resource_name: 'Lidini MCP Server',
    });
  });

  const authServerMetadataPaths = [
    '/.well-known/oauth-authorization-server',
    '/.well-known/oauth-authorization-server/api/mcp',
    '/.well-known/openid-configuration',
  ];

  router.options(authServerMetadataPaths, (_req, res) => {
    setDiscoveryCorsHeaders(res);
    return res.status(204).end();
  });

  router.get(authServerMetadataPaths, (req, res) => {
    setDiscoveryCorsHeaders(res);
    res.setHeader('Cache-Control', 'no-store');
    const origin = resolveMcpOrigin(req);
    return res.json({
      issuer: origin,
      authorization_endpoint: `${origin}/mcp/oauth/authorize`,
      token_endpoint: `${origin}/api/mcp/oauth/token`,
      registration_endpoint: `${origin}/api/mcp/oauth/register`,
      revocation_endpoint: `${origin}/api/mcp/oauth/revoke`,
      scopes_supported: [...MCP_SUPPORTED_SCOPES],
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
      code_challenge_methods_supported: ['S256'],
      service_documentation: `${origin}/api/mcp`,
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Dynamic Client Registration (RFC 7591)
  // ---------------------------------------------------------------------------
  router.options('/api/mcp/oauth/register', (_req, res) => {
    setDiscoveryCorsHeaders(res);
    return res.status(204).end();
  });

  router.post('/api/mcp/oauth/register', async (req, res) => {
    setDiscoveryCorsHeaders(res);
    res.setHeader('Cache-Control', 'no-store');

    const rl = await mcpOAuthRegisterRateLimiter.checkAsync(`mcp-dcr:${getClientIp(req)}`);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      return res.status(429).json({
        error: 'too_many_requests',
        error_description: 'Demasiados registros de clientes MCP. Intenta nuevamente en un minuto.',
      });
    }

    const parsed = mcpOAuthRegisterSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'invalid_client_metadata',
        error_description: parsed.error.issues[0]?.message || 'Metadatos de cliente inválidos.',
      });
    }

    const registered = registerMcpOAuthClient(parsed.data);
    if (!registered.ok) {
      return res.status(400).json({
        error: registered.errorCode,
        error_description: registered.error,
      });
    }

    return res.status(201).json(registered.registration);
  });

  // ---------------------------------------------------------------------------
  // 3. Flujo de Consentimiento del Comerciante (/mcp/oauth/authorize -> API)
  // ---------------------------------------------------------------------------
  router.get('/api/mcp/oauth/authorize/context', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const parsed = mcpOAuthAuthorizeQuerySchema.safeParse({
        client_id: req.query.client_id,
        redirect_uri: req.query.redirect_uri,
        response_type: req.query.response_type || 'code',
        code_challenge: req.query.code_challenge,
        code_challenge_method: req.query.code_challenge_method || 'S256',
        state: typeof req.query.state === 'string' ? req.query.state : undefined,
        scope: typeof req.query.scope === 'string' ? req.query.scope : undefined,
        resource: typeof req.query.resource === 'string' ? req.query.resource : undefined,
      });
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Parámetros OAuth PKCE inválidos.',
        });
      }

      const clientCheck = verifyRegisteredMcpClient(
        parsed.data.client_id,
        parsed.data.redirect_uri
      );
      if (!clientCheck.ok) {
        return res.status(400).json({ success: false, error: clientCheck.error });
      }

      const clientSummary = {
        clientId: clientCheck.client.clientId,
        clientName: clientCheck.client.name,
        redirectOrigin: clientCheck.client.redirectOrigin || '',
        scope: normalizeMcpScopes(parsed.data.scope || clientCheck.client.scope),
      };

      if (!deps.getVerifiedAuth) {
        return res.status(503).json({
          success: false,
          error: 'Servicio de autenticación no disponible.',
        });
      }

      const auth = await deps.getVerifiedAuth(req, res);
      if (!auth?.authenticated || !auth.user) {
        return res.json({
          success: true,
          authenticated: false,
          client: clientSummary,
          stores: [],
        });
      }

      const cleanEmail = String(auth.dbUser?.email || auth.user.email || '')
        .trim()
        .toLowerCase();
      const stores = await listManageableStoresForUserInRepo(deps.prisma, {
        userId: auth.user.id,
        dbUserId: auth.dbUser?.id || null,
        cleanEmail,
        isAdmin: Boolean(auth.isAdmin),
      });

      return res.json({
        success: true,
        authenticated: true,
        user: {
          email: cleanEmail,
          fullName: String(auth.dbUser?.fullName || '').trim() || cleanEmail,
        },
        client: clientSummary,
        stores,
      });
    } catch (err) {
      console.error('Error en GET /api/mcp/oauth/authorize/context:', err);
      return res.status(500).json({
        success: false,
        error: 'Error al verificar la solicitud de autorización MCP.',
      });
    }
  });

  router.post('/api/mcp/oauth/authorize/decision', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!isSameOriginConsentRequest(req)) {
        return res.status(403).json({
          success: false,
          error: 'Solicitud de autorización rechazada por política de origen.',
        });
      }

      if (!deps.getVerifiedAuth) {
        return res.status(503).json({
          success: false,
          error: 'Servicio de autenticación no disponible.',
        });
      }

      const auth = await deps.getVerifiedAuth(req, res);
      if (!auth?.authenticated || !auth.user) {
        return res.status(401).json({
          success: false,
          error: 'Inicia sesión en Lidini para autorizar este conector.',
        });
      }

      const parsed = mcpOAuthDecisionSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos de autorización inválidos.',
        });
      }

      const clientCheck = verifyRegisteredMcpClient(
        parsed.data.client_id,
        parsed.data.redirect_uri
      );
      if (!clientCheck.ok) {
        return res.status(400).json({ success: false, error: clientCheck.error });
      }

      const target = new URL(parsed.data.redirect_uri);
      if (parsed.data.action === 'deny') {
        target.searchParams.set('error', 'access_denied');
        target.searchParams.set('error_description', 'El usuario denegó el acceso.');
        if (parsed.data.state) {
          target.searchParams.set('state', parsed.data.state);
        }
        return res.json({ success: true, redirectTo: target.toString() });
      }

      const cleanEmail = String(auth.dbUser?.email || auth.user.email || '')
        .trim()
        .toLowerCase();
      const stores = await listManageableStoresForUserInRepo(deps.prisma, {
        userId: auth.user.id,
        dbUserId: auth.dbUser?.id || null,
        cleanEmail,
        isAdmin: Boolean(auth.isAdmin),
      });

      if (stores.length === 0) {
        return res.status(403).json({
          success: false,
          error: 'No tienes ninguna tienda activa donde seas propietario o administrador.',
        });
      }

      const chosenStore = parsed.data.storeId
        ? stores.find((s) => s.id === parsed.data.storeId)
        : stores.length === 1
          ? stores[0]
          : undefined;

      if (!chosenStore) {
        return res.status(403).json({
          success: false,
          error: 'Selecciona una tienda válida sobre la que tengas permisos de administración.',
        });
      }

      const ownerOrDbUserId = String(auth.dbUser?.id || auth.user.id);
      const issued = issueMcpAuthorizationCode({
        userId: ownerOrDbUserId,
        storeId: chosenStore.id,
        clientId: clientCheck.client.clientId,
        redirectUri: parsed.data.redirect_uri,
        codeChallenge: parsed.data.code_challenge,
        scope: normalizeMcpScopes(parsed.data.scope || clientCheck.client.scope),
        resource: parsed.data.resource,
      });

      target.searchParams.set('code', issued.code);
      if (parsed.data.state) {
        target.searchParams.set('state', parsed.data.state);
      }

      return res.json({
        success: true,
        redirectTo: target.toString(),
        store: chosenStore,
      });
    } catch (err) {
      console.error('Error en POST /api/mcp/oauth/authorize/decision:', err);
      return res.status(500).json({
        success: false,
        error: 'Error al procesar la autorización MCP.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // 4. Token & Revocation Endpoints (OAuth 2.1 + PKCE)
  // ---------------------------------------------------------------------------
  router.options(['/api/mcp/oauth/token', '/api/mcp/oauth/revoke'], (_req, res) => {
    setDiscoveryCorsHeaders(res);
    return res.status(204).end();
  });

  router.post('/api/mcp/oauth/token', async (req, res) => {
    setDiscoveryCorsHeaders(res);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');

    const rl = await mcpOAuthTokenRateLimiter.checkAsync(`mcp-token:${getClientIp(req)}`);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      return res.status(429).json({
        error: 'too_many_requests',
        error_description: 'Demasiadas solicitudes de token. Intenta en un minuto.',
      });
    }

    try {
      const basicAuth = parseClientBasicAuthHeader(req);
      const rawBody = req.body && typeof req.body === 'object' ? req.body : {};
      if (
        basicAuth.clientId &&
        typeof rawBody.client_id === 'string' &&
        rawBody.client_id.trim() &&
        basicAuth.clientId !== rawBody.client_id.trim()
      ) {
        return res.status(400).json({
          error: 'invalid_request',
          error_description: 'client_id en Authorization Basic no coincide con el cuerpo.',
        });
      }
      const parsed = mcpOAuthTokenSchema.safeParse({
        ...rawBody,
        client_id: rawBody.client_id || basicAuth.clientId,
        client_secret: rawBody.client_secret || basicAuth.clientSecret,
      });

      if (!parsed.success) {
        return res.status(400).json({
          error: 'invalid_request',
          error_description:
            parsed.error.issues[0]?.message || 'Parámetros de token OAuth inválidos.',
        });
      }

      const data = parsed.data;
      if (!data.client_id) {
        return res.status(400).json({
          error: 'invalid_client',
          error_description: 'Falta client_id.',
        });
      }

      const clientCheck = verifyRegisteredMcpClient(data.client_id);
      if (!clientCheck.ok) {
        return res.status(401).json({
          error: 'invalid_client',
          error_description: clientCheck.error,
        });
      }

      if (!verifyMcpClientAuthentication(clientCheck.client, data.client_secret)) {
        return res.status(401).json({
          error: 'invalid_client',
          error_description: 'Autenticación de cliente inválida.',
        });
      }

      if (data.grant_type === 'authorization_code') {
        if (!data.code || !data.code_verifier || !data.redirect_uri) {
          return res.status(400).json({
            error: 'invalid_request',
            error_description:
              'authorization_code requiere code, code_verifier y redirect_uri.',
          });
        }

        const codeCheck = await consumeAndVerifyMcpAuthorizationCode({
          code: data.code,
          clientId: clientCheck.client.clientId,
          redirectUri: data.redirect_uri,
          codeVerifier: data.code_verifier,
        });
        if (!codeCheck.ok) {
          return res.status(400).json({
            error: codeCheck.errorCode,
            error_description: codeCheck.error,
          });
        }

        const accessCheck = await verifyUserStoreAccessForMcpTokenInRepo(deps.prisma, {
          userId: codeCheck.userId,
          storeId: codeCheck.storeId,
        });
        if (!accessCheck.ok) {
          return res.status(403).json({
            error: 'access_denied',
            error_description: accessCheck.error,
          });
        }

        const tokens = issueMcpTokens({
          userId: codeCheck.userId,
          storeId: codeCheck.storeId,
          clientId: codeCheck.clientId,
          scope: codeCheck.scope,
          resource: data.resource || codeCheck.resource,
        });

        return res.status(200).json(tokens);
      }

      // grant_type === 'refresh_token'
      if (!data.refresh_token) {
        return res.status(400).json({
          error: 'invalid_request',
          error_description: 'Falta refresh_token.',
        });
      }

      const rtCheck = await verifyAndRotateMcpRefreshToken(
        data.refresh_token,
        clientCheck.client.clientId
      );
      if (!rtCheck.ok) {
        return res.status(400).json({
          error: rtCheck.errorCode,
          error_description: rtCheck.error,
        });
      }

      const accessCheck = await verifyUserStoreAccessForMcpTokenInRepo(deps.prisma, {
        userId: rtCheck.payload.uid,
        storeId: rtCheck.payload.sid,
      });
      if (!accessCheck.ok) {
        return res.status(403).json({
          error: 'access_denied',
          error_description: accessCheck.error,
        });
      }

      const tokens = issueMcpTokens({
        userId: rtCheck.payload.uid,
        storeId: rtCheck.payload.sid,
        clientId: rtCheck.payload.cid,
        scope: rtCheck.payload.sc,
        resource: data.resource || rtCheck.payload.res,
        familyId: rtCheck.payload.fam,
      });

      return res.status(200).json(tokens);
    } catch (err) {
      console.error('Error en POST /api/mcp/oauth/token:', err);
      return res.status(500).json({
        error: 'server_error',
        error_description: 'Error interno emitiendo tokens OAuth MCP.',
      });
    }
  });

  router.post('/api/mcp/oauth/revoke', async (req, res) => {
    setDiscoveryCorsHeaders(res);
    res.setHeader('Cache-Control', 'no-store');
    try {
      const parsed = mcpOAuthRevokeSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          error: 'invalid_request',
          error_description: 'Parámetros de revocación inválidos.',
        });
      }
      await revokeMcpToken(parsed.data.token);
      return res.status(200).json({ success: true });
    } catch {
      return res.status(200).json({ success: true });
    }
  });

  // ---------------------------------------------------------------------------
  // 5. Endpoint Principal MCP Streamable HTTP (/api/mcp)
  // ---------------------------------------------------------------------------
  router.options('/api/mcp', (req, res) => {
    setMcpEndpointCorsHeaders(req, res);
    return res.status(204).end();
  });

  router.get('/api/mcp', async (req, res) => {
    setMcpEndpointCorsHeaders(req, res);
    res.setHeader('Cache-Control', 'no-store');

    const accept = String(req.headers.accept || '').toLowerCase();
    const hasAuthHeader = Boolean(
      req.headers.authorization || req.headers['x-lidini-secret-key'] || req.headers['x-lidini-key']
    );

    if (hasAuthHeader || accept.includes('text/event-stream')) {
      const auth = await authenticateMcpRequest(deps, req, res);
      if (!auth.ok) {
        if (auth.status === 401) {
          setWwwAuthenticateHeader(req, res);
        }
        return res.status(auth.status).json({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32001, message: auth.error },
        });
      }
      if (accept.includes('text/event-stream') && !accept.includes('application/json')) {
        return res.status(405).json({
          jsonrpc: '2.0',
          id: null,
          error: {
            code: -32000,
            message: 'Usa POST /api/mcp para solicitudes Streamable HTTP.',
          },
        });
      }
    }

    const origin = resolveMcpOrigin(req);
    return res.json({
      name: 'lidini-mcp-server',
      version: '1.0.0',
      protocolVersion: MCP_PROTOCOL_VERSION,
      transport: 'streamable-http',
      endpoint: '/api/mcp',
      authentication: ['OAuth 2.1 (PKCE + DCR)', 'Authorization: Bearer sk_live_...'],
      oauth: {
        protectedResourceMetadata: `${origin}/.well-known/oauth-protected-resource/api/mcp`,
        authorizationServerMetadata: `${origin}/.well-known/oauth-authorization-server`,
      },
      tools: MCP_TOOL_DEFINITIONS.map((t) => ({ name: t.name, description: t.description })),
    });
  });

  router.delete('/api/mcp', (req, res) => {
    setMcpEndpointCorsHeaders(req, res);
    return res.status(204).end();
  });

  router.post('/api/mcp', async (req, res) => {
    setMcpEndpointCorsHeaders(req, res);
    res.setHeader('Cache-Control', 'no-store');
    try {
      const auth = await authenticateMcpRequest(deps, req, res);
      if (!auth.ok) {
        if (auth.status === 401) {
          setWwwAuthenticateHeader(req, res);
        }
        return res.status(auth.status).json({
          jsonrpc: '2.0',
          id: req.body?.id ?? null,
          error: {
            code: -32001,
            message: auth.error,
          },
        });
      }

      const parsed = mcpJsonRpcRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          jsonrpc: '2.0',
          id: req.body?.id ?? null,
          error: {
            code: -32600,
            message: parsed.error.issues[0]?.message || 'Solicitud JSON-RPC 2.0 inválida.',
          },
        });
      }

      const out = await handleMcpJsonRpc(
        deps.prisma,
        auth.store,
        parsed.data,
        req,
        auth.scope
      );
      if (!out.body) {
        return res.status(out.status).end();
      }
      return res.status(out.status).json(out.body);
    } catch (err) {
      console.error('Error en POST /api/mcp:', err);
      return res.status(500).json({
        jsonrpc: '2.0',
        id: req.body?.id ?? null,
        error: {
          code: -32603,
          message: 'Error interno ejecutando solicitud MCP.',
        },
      });
    }
  });

  return router;
}
