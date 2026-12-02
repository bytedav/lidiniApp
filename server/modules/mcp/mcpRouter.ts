import express from 'express';
import type { PrismaClient } from '@prisma/client';
import { mcpJsonRpcRequestSchema } from './mcpSchemas';
import {
  MCP_PROTOCOL_VERSION,
  MCP_TOOL_DEFINITIONS,
  authenticateMcpRequest,
  handleMcpJsonRpc,
} from './mcpService';

export interface McpRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth?: (req: express.Request, res: express.Response) => Promise<any>;
  isStoreManagerOrAdmin?: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreAdminSuspended?: (store: any) => boolean;
}

export function createMcpRouter(deps: McpRouterDeps): express.Router {
  const router = express.Router();

  router.get('/api/mcp', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      name: 'lidini-mcp-server',
      version: '1.0.0',
      protocolVersion: MCP_PROTOCOL_VERSION,
      transport: 'streamable-http',
      endpoint: '/api/mcp',
      authentication: 'Authorization: Bearer sk_live_... (o x-lidini-secret-key)',
      tools: MCP_TOOL_DEFINITIONS.map((t) => ({ name: t.name, description: t.description })),
    });
  });

  router.post('/api/mcp', async (req, res) => {
    try {
      const auth = await authenticateMcpRequest(deps, req, res);
      if (!auth.ok) {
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

      const out = await handleMcpJsonRpc(deps.prisma, auth.store, parsed.data, req);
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
