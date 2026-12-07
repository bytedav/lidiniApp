import type { PlatformModule } from '../../core';
import { normalizePublicIntegrationOrigin } from '../../../lib/publicOrigin';
import { createMcpRouter, type McpRouterDeps } from './mcpRouter';
import {
  MCP_TOOL_DEFINITIONS,
  authenticateMcpRequest,
  executeMcpTool,
  handleMcpJsonRpc,
} from './mcpService';
import {
  mcpGetApiContractsInputSchema,
  mcpGetOrCreatePublishableKeyInputSchema,
  mcpGetStoreOverviewInputSchema,
  mcpListProductsInputSchema,
} from './mcpSchemas';

function getMcpDefaultBaseUrl(): string {
  return normalizePublicIntegrationOrigin(process.env.APP_URL || process.env.PUBLIC_APP_URL);
}

export {
  MCP_TOOL_DEFINITIONS,
  authenticateMcpRequest,
  createMcpRouter,
  executeMcpTool,
  handleMcpJsonRpc,
  type McpRouterDeps,
};

export const mcpModule: PlatformModule = {
  key: 'mcp',
  name: 'Servidor MCP Remoto para IA Builders',
  description:
    'Expone /api/mcp (JSON-RPC 2.0) autenticado con OAuth 2.1 (PKCE + DCR para Claude.ai) o sk_live_ para inspeccionar catálogo, tienda, contratos API y gestionar llaves pk_live_.',
  version: '1.0.0',
  requiresPlan: null,
  defaultEnabled: true,
  permissions: ['store:read', 'catalog:read', 'store:write'],
  services: {
    authenticateMcpRequest,
    executeMcpTool,
    handleMcpJsonRpc,
  },
  tools: [
    {
      name: 'lidini_get_store_overview',
      description: MCP_TOOL_DEFINITIONS[0].description,
      parameters: { type: 'object', properties: {} },
      inputSchema: mcpGetStoreOverviewInputSchema,
      requiredPermissions: ['store:read'],
      isMutating: false,
      execute: async (ctx) => {
        const res = await executeMcpTool(
          ctx.prisma,
          {
            id: ctx.storeId,
            username: '',
            businessName: '',
            currency: 'PEN',
            country: 'Perú',
            moduleMayoristas: false,
          },
          'lidini_get_store_overview',
          {},
          getMcpDefaultBaseUrl()
        );
        return res.ok
          ? { success: true, data: res.data, summary: 'Resumen de tienda obtenido.' }
          : { success: false, summary: res.message, error: 'MCP_ERROR' };
      },
    },
    {
      name: 'lidini_list_products_and_categories',
      description: MCP_TOOL_DEFINITIONS[1].description,
      parameters: {
        type: 'object',
        properties: {
          search: { type: 'string', description: 'Filtro opcional por nombre, descripción, SKU o marca.' },
          category: { type: 'string', description: 'Nombre o ID de la categoría a filtrar.' },
          brand: { type: 'string', description: 'Nombre o ID de la marca a filtrar.' },
          includeUnavailable: {
            type: 'boolean',
            description: 'Si es true incluye productos temporalmente no disponibles.',
          },
          limit: {
            type: 'number',
            description: 'Máximo de productos a devolver (1 a 200, por defecto 100).',
          },
        },
      },
      inputSchema: mcpListProductsInputSchema,
      requiredPermissions: ['catalog:read'],
      isMutating: false,
      execute: async (ctx, args) => {
        const res = await executeMcpTool(
          ctx.prisma,
          {
            id: ctx.storeId,
            username: '',
            businessName: '',
            currency: 'PEN',
            country: 'Perú',
            moduleMayoristas: false,
          },
          'lidini_list_products_and_categories',
          args,
          getMcpDefaultBaseUrl()
        );
        return res.ok
          ? { success: true, data: res.data, summary: 'Catálogo listado.' }
          : { success: false, summary: res.message, error: 'MCP_ERROR' };
      },
    },
    {
      name: 'lidini_get_or_create_publishable_key',
      description: MCP_TOOL_DEFINITIONS[2].description,
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Nombre descriptivo si se crea una nueva llave.' },
          allowedOrigins: {
            type: 'array',
            items: {
              type: 'string',
              description: 'Origen permitido https://... o http://localhost:puerto',
            },
            description:
              'Orígenes CORS a habilitar (https://... o http://localhost:puerto). Se agregan sin borrar orígenes existentes.',
          },
        },
      },
      inputSchema: mcpGetOrCreatePublishableKeyInputSchema,
      requiredPermissions: ['store:write'],
      isMutating: true,
      requiresConfirmation: false,
      execute: async (ctx, args) => {
        const res = await executeMcpTool(
          ctx.prisma,
          {
            id: ctx.storeId,
            username: '',
            businessName: '',
            currency: 'PEN',
            country: 'Perú',
            moduleMayoristas: false,
          },
          'lidini_get_or_create_publishable_key',
          args,
          getMcpDefaultBaseUrl()
        );
        return res.ok
          ? { success: true, data: res.data, summary: 'Llave pública pk_live_ lista.' }
          : { success: false, summary: res.message, error: 'MCP_ERROR' };
      },
    },
    {
      name: 'lidini_get_api_contracts',
      description: MCP_TOOL_DEFINITIONS[3].description,
      parameters: { type: 'object', properties: {} },
      inputSchema: mcpGetApiContractsInputSchema,
      requiredPermissions: ['store:read'],
      isMutating: false,
      execute: async (ctx) => {
        const res = await executeMcpTool(
          ctx.prisma,
          {
            id: ctx.storeId,
            username: '',
            businessName: '',
            currency: 'PEN',
            country: 'Perú',
            moduleMayoristas: false,
          },
          'lidini_get_api_contracts',
          {},
          getMcpDefaultBaseUrl()
        );
        return res.ok
          ? { success: true, data: res.data, summary: 'Contratos API y SKILL.md generados.' }
          : { success: false, summary: res.message, error: 'MCP_ERROR' };
      },
    },
  ],
  emits: [],
  subscribesTo: {},
};
