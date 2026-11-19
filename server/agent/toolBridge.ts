import { Type, type FunctionDeclaration, type Schema } from '@google/genai';
import {
  moduleRegistry,
  type AgentToolManifestEntry,
  type ModuleToolPropertySchema,
} from '../core';
import { createPendingConfirmation } from './confirmationStore';
import { searchPlatformHelp } from './platformHelp';
import { isToolAllowedForMode } from './promptGuard';
import type {
  AgentExecutionMode,
  AgentPendingConfirmation,
  AgentToolCallTrace,
  RunPlatformAgentTurnParams,
} from './types';

export const PLATFORM_HELP_TOOL_NAME = 'platform_help_search';

function mapPropertyType(rawType: ModuleToolPropertySchema['type']): Type {
  switch (rawType) {
    case 'number':
      return Type.NUMBER;
    case 'integer':
      return Type.INTEGER;
    case 'boolean':
      return Type.BOOLEAN;
    case 'array':
      return Type.ARRAY;
    case 'object':
      return Type.OBJECT;
    default:
      return Type.STRING;
  }
}

function mapPropertySchema(prop: ModuleToolPropertySchema): Schema {
  const mapped: Schema = {
    type: mapPropertyType(prop.type),
    description: prop.description,
  };
  if (Array.isArray(prop.enum) && prop.enum.length > 0) {
    mapped.enum = prop.enum;
  }
  if (prop.type === 'array' && prop.items) {
    mapped.items = mapPropertySchema(prop.items);
  }
  return mapped;
}

export function buildFunctionDeclarationFromManifest(
  entry: AgentToolManifestEntry
): FunctionDeclaration {
  const properties: Record<string, Schema> = {};
  for (const [k, v] of Object.entries(entry.parameters?.properties || {})) {
    properties[k] = mapPropertySchema(v);
  }
  return {
    name: entry.toolName,
    description: `[Módulo ${entry.moduleName}] ${entry.description}${
      entry.requiresConfirmation ? ' (Requiere confirmación previa del dueño antes de aplicar cambios).' : ''
    }`,
    parameters: {
      type: Type.OBJECT,
      properties,
      ...(Array.isArray(entry.parameters?.required) && entry.parameters.required.length > 0
        ? { required: entry.parameters.required }
        : {}),
    },
  };
}

export const PLATFORM_HELP_DECLARATION: FunctionDeclaration = {
  name: PLATFORM_HELP_TOOL_NAME,
  description:
    'Consulta la documentación interna de la plataforma y los módulos activos de la tienda para responder dudas sobre cómo configurar o utilizar cualquier función (catálogo, envíos, promociones, chatbot, campañas, CRM, caja POS, Mi Web, planes).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: 'Pregunta o tema a buscar (ej. "envios", "promociones 2x1", "chatbot whatsapp").',
      },
      moduleKey: {
        type: Type.STRING,
        description: 'Clave opcional del módulo (catalog, orders, promotions, chatbot, etc.).',
      },
    },
    required: ['query'],
  },
};

export interface BridgedToolCatalog {
  manifestEntries: AgentToolManifestEntry[];
  declarations: FunctionDeclaration[];
  allowedToolNames: Set<string>;
}

export async function buildBridgedToolsForStoreMode(
  params: Pick<RunPlatformAgentTurnParams, 'prisma' | 'storeId' | 'mode' | 'grantedPermissions'>
): Promise<BridgedToolCatalog> {
  const catalog = await moduleRegistry.getAgentCatalogForStore(params.prisma, params.storeId);
  const actorIsSuperAdmin = params.grantedPermissions.includes('admin:all');

  const manifestEntries = catalog.tools.filter((t) =>
    isToolAllowedForMode(params.mode, t, actorIsSuperAdmin)
  );

  const declarations: FunctionDeclaration[] = manifestEntries.map(buildFunctionDeclarationFromManifest);
  const allowedToolNames = new Set(manifestEntries.map((t) => t.toolName));

  if (params.mode === 'administracion') {
    declarations.push(PLATFORM_HELP_DECLARATION);
    allowedToolNames.add(PLATFORM_HELP_TOOL_NAME);
  }

  return {
    manifestEntries,
    declarations,
    allowedToolNames,
  };
}

export async function invokeBridgedTool(params: {
  turnParams: RunPlatformAgentTurnParams;
  bridgedCatalog: BridgedToolCatalog;
  toolName: string;
  rawArgs: Record<string, any>;
}): Promise<{
  trace: AgentToolCallTrace;
  responsePayload: Record<string, any>;
  pendingConfirmation?: AgentPendingConfirmation;
}> {
  const { turnParams, bridgedCatalog, toolName, rawArgs } = params;

  if (toolName === PLATFORM_HELP_TOOL_NAME) {
    if (turnParams.mode !== 'administracion') {
      return {
        trace: {
          toolName,
          moduleKey: 'platform_help',
          args: rawArgs,
          isMutating: false,
          requiresConfirmation: false,
          status: 'blocked',
          summary: 'Ayuda interna solo disponible en modo administración.',
        },
        responsePayload: { success: false, error: 'MODE_FORBIDDEN' },
      };
    }

    const helpResult = await searchPlatformHelp({
      prisma: turnParams.prisma,
      storeId: turnParams.storeId,
      query: String(rawArgs?.query || turnParams.message),
      moduleKey: rawArgs?.moduleKey ? String(rawArgs.moduleKey) : undefined,
    });
    return {
      trace: {
        toolName,
        moduleKey: 'platform_help',
        args: rawArgs,
        isMutating: false,
        requiresConfirmation: false,
        status: 'executed',
        summary: helpResult.answerSummary,
      },
      responsePayload: {
        success: true,
        ...helpResult,
      },
    };
  }

  const manifestEntry = bridgedCatalog.manifestEntries.find((t) => t.toolName === toolName);
  if (!manifestEntry || !bridgedCatalog.allowedToolNames.has(toolName)) {
    return {
      trace: {
        toolName,
        moduleKey: manifestEntry?.moduleKey || 'unknown',
        args: rawArgs,
        isMutating: Boolean(manifestEntry?.isMutating),
        requiresConfirmation: Boolean(manifestEntry?.requiresConfirmation),
        status: 'blocked',
        summary: `Herramienta "${toolName}" no permitida en modo ${turnParams.mode}.`,
      },
      responsePayload: {
        success: false,
        error: 'TOOL_NOT_ALLOWED_IN_MODE',
        message: `La herramienta "${toolName}" no está autorizada en el modo actual.`,
      },
    };
  }

  // En modo administración, toda herramienta mutante con requiresConfirmation=true
  // DEBE detenerse en vista previa y generar token de confirmación explícita (salvo dryRun explícito).
  const isExplicitDryRun = Boolean(rawArgs?.dryRun === true);
  if (manifestEntry.requiresConfirmation && !isExplicitDryRun) {
    if (turnParams.mode !== ('administracion' as AgentExecutionMode) || !turnParams.userId) {
      return {
        trace: {
          toolName,
          moduleKey: manifestEntry.moduleKey,
          args: rawArgs,
          isMutating: true,
          requiresConfirmation: true,
          status: 'blocked',
          summary: 'Las mutaciones requieren un usuario dueño autenticado en modo administración.',
        },
        responsePayload: { success: false, error: 'OWNER_AUTH_REQUIRED' },
      };
    }

    const pending = await createPendingConfirmation({
      prisma: turnParams.prisma,
      storeId: turnParams.storeId,
      storeUsername: turnParams.storeUsername,
      userId: turnParams.userId,
      actorRole: turnParams.actorRole,
      actorLabel: turnParams.actorLabel,
      grantedPermissions: turnParams.grantedPermissions,
      moduleKey: manifestEntry.moduleKey,
      toolName,
      args: rawArgs,
    });

    return {
      trace: {
        toolName,
        moduleKey: manifestEntry.moduleKey,
        args: rawArgs,
        isMutating: true,
        requiresConfirmation: true,
        status: 'pending_confirmation',
        summary: pending.previewSummary,
      },
      responsePayload: {
        success: true,
        pendingConfirmation: true,
        confirmationId: pending.confirmationId,
        previewSummary: pending.previewSummary,
        instructionForAssistant:
          'Presenta al dueño el resumen exacto del cambio (previewSummary) y pídele que confirme usando el botón/confirmación antes de afirmar que el cambio ya se aplicó.',
      },
      pendingConfirmation: pending,
    };
  }

  const execRes = await moduleRegistry.executeToolForStore({
    prisma: turnParams.prisma,
    storeId: turnParams.storeId,
    storeUsername: turnParams.storeUsername,
    userId: turnParams.userId,
    actorRole: turnParams.actorRole,
    actorLabel: turnParams.actorLabel,
    grantedPermissions: turnParams.grantedPermissions,
    toolName,
    args: rawArgs,
  });

  return {
    trace: {
      toolName,
      moduleKey: manifestEntry.moduleKey,
      args: rawArgs,
      isMutating: Boolean(manifestEntry.isMutating),
      requiresConfirmation: Boolean(manifestEntry.requiresConfirmation),
      status: execRes.success ? 'executed' : 'failed',
      summary: execRes.summary,
    },
    responsePayload: {
      success: execRes.success,
      summary: execRes.summary,
      data: execRes.data ?? null,
      ...(execRes.error ? { error: execRes.error } : {}),
    },
  };
}
