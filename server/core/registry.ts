import type { PrismaClient } from '@prisma/client';
import { domainEventBus, TypedDomainEventBus } from './eventBus';
import {
  evaluateModuleFeatureFlag,
  resolveStorePlanSnapshot,
  type StoreFeatureFlagsResult,
} from './featureFlags';
import type {
  DomainEventName,
  ModuleActorRole,
  ModuleExecutionContext,
  ModuleToolDefinition,
  ModuleToolResult,
  PlatformModule,
  ResolvedModuleDescriptor,
} from './types';

export interface ActiveStoreModulesResult {
  storeId: string;
  planSnapshot: StoreFeatureFlagsResult['snapshot'];
  activeModules: ResolvedModuleDescriptor[];
  inactiveModules: ResolvedModuleDescriptor[];
}

export interface AgentToolManifestEntry {
  moduleKey: string;
  moduleName: string;
  toolName: string;
  description: string;
  parameters: ModuleToolDefinition['parameters'];
  isMutating: boolean;
  requiresConfirmation: boolean;
}

export interface AgentModuleCatalog {
  storeId: string;
  planKey: string;
  modules: Array<{
    key: string;
    name: string;
    version: string;
    description: string;
  }>;
  tools: AgentToolManifestEntry[];
}

/**
 * Registro central de módulos de la plataforma.
 * Desacopla el núcleo de Express y permite descubrir módulos activos por tienda,
 * conectar sus suscripciones al EventBus y exponer herramientas tipadas al agente IA.
 */
export class PlatformModuleRegistry {
  private modules = new Map<string, PlatformModule<any>>();
  private unsubscribeHandlers = new Map<string, Array<() => void>>();

  constructor(private readonly eventBus: TypedDomainEventBus = domainEventBus) {}

  register<TServices extends Record<string, (...args: any[]) => any>>(
    moduleDef: PlatformModule<TServices>
  ): PlatformModule<TServices> {
    const key = String(moduleDef.key || '').trim();
    if (!key) {
      throw new Error('[ModuleRegistry] Todo módulo debe definir un `key` no vacío.');
    }
    if (!moduleDef.name?.trim() || !moduleDef.description?.trim()) {
      throw new Error(`[ModuleRegistry] El módulo "${key}" debe definir \`name\` y \`description\`.`);
    }
    if (!moduleDef.version?.trim()) {
      throw new Error(`[ModuleRegistry] El módulo "${key}" debe definir \`version\`.`);
    }

    // Si se vuelve a registrar (p. ej. recarga o test), limpia suscripciones previas del módulo
    if (this.modules.has(key)) {
      this.unregister(key);
    }

    const unsubs: Array<() => void> = [];
    const subscriptions = moduleDef.subscribesTo || {};
    const subscribeEntry = <K extends DomainEventName>(eventName: K) => {
      const handler = subscriptions[eventName];
      if (typeof handler === 'function') {
        const unsub = this.eventBus.subscribe(
          eventName,
          handler,
          `module:${key}`
        );
        unsubs.push(unsub);
      }
    };
    for (const eventName of Object.keys(subscriptions) as DomainEventName[]) {
      subscribeEntry(eventName);
    }

    this.modules.set(key, moduleDef);
    this.unsubscribeHandlers.set(key, unsubs);

    if (typeof moduleDef.onRegister === 'function') {
      Promise.resolve(moduleDef.onRegister({ eventBus: this.eventBus })).catch((err) => {
        console.error(`[ModuleRegistry] Error en hook onRegister de "${key}":`, err);
      });
    }

    return moduleDef;
  }

  unregister(moduleKey: string): boolean {
    const unsubs = this.unsubscribeHandlers.get(moduleKey) || [];
    for (const unsub of unsubs) {
      try {
        unsub();
      } catch {
        // noop
      }
    }
    this.unsubscribeHandlers.delete(moduleKey);
    return this.modules.delete(moduleKey);
  }

  getModule(moduleKey: string): PlatformModule<any> | undefined {
    return this.modules.get(moduleKey);
  }

  listAllModules(): PlatformModule<any>[] {
    return Array.from(this.modules.values());
  }

  getEventBus(): TypedDomainEventBus {
    return this.eventBus;
  }

  /**
   * Lista módulos activos e inactivos para una tienda según su `PlanConfig`,
   * `Subscription`, toggles de tienda y `SaasSetting`.
   */
  async listModulesForStore(
    prisma: PrismaClient,
    storeId: string,
    options?: { skipCache?: boolean }
  ): Promise<ActiveStoreModulesResult> {
    const snapshot = await resolveStorePlanSnapshot(prisma, storeId, options);
    const activeModules: ResolvedModuleDescriptor[] = [];
    const inactiveModules: ResolvedModuleDescriptor[] = [];

    for (const mod of this.modules.values()) {
      const flag = evaluateModuleFeatureFlag(mod, snapshot);
      const dynamicSettings = snapshot.moduleStates?.[mod.key]?.settings;
      const mergedSettings =
        mod.defaultSettings || dynamicSettings
          ? { ...(mod.defaultSettings || {}), ...(dynamicSettings || {}) }
          : undefined;
      const descriptor: ResolvedModuleDescriptor = {
        key: mod.key,
        name: mod.name,
        description: mod.description,
        version: mod.version,
        ...(mod.category ? { category: mod.category } : {}),
        ...(typeof mod.toggleable === 'boolean' ? { toggleable: mod.toggleable } : {}),
        requiresPlan: mod.requiresPlan,
        enabled: flag.enabled,
        activationSource: flag.source,
        activationReason: flag.reason,
        ...(mergedSettings ? { settings: mergedSettings } : {}),
        permissions: [...mod.permissions],
        toolNames: mod.tools.map((t) => t.name),
        emits: [...mod.emits],
        subscribedEvents: Object.keys(mod.subscribesTo || {}) as DomainEventName[],
      };

      if (flag.enabled) {
        activeModules.push(descriptor);
      } else {
        inactiveModules.push(descriptor);
      }
    }

    return {
      storeId,
      planSnapshot: snapshot,
      activeModules,
      inactiveModules,
    };
  }

  async getActiveModulesForStore(
    prisma: PrismaClient,
    storeId: string,
    options?: { skipCache?: boolean }
  ): Promise<ResolvedModuleDescriptor[]> {
    const res = await this.listModulesForStore(prisma, storeId, options);
    return res.activeModules;
  }

  async isModuleActiveForStore(
    prisma: PrismaClient,
    storeId: string,
    moduleKey: string
  ): Promise<boolean> {
    const mod = this.modules.get(moduleKey);
    if (!mod) return false;
    const snapshot = await resolveStorePlanSnapshot(prisma, storeId);
    return evaluateModuleFeatureFlag(mod, snapshot).enabled;
  }

  /**
   * Construye el catálogo legible para el agente IA con descripción de módulos
   * activos y sus herramientas invocables en esa tienda.
   */
  async getAgentCatalogForStore(
    prisma: PrismaClient,
    storeId: string
  ): Promise<AgentModuleCatalog> {
    const { activeModules, planSnapshot } = await this.listModulesForStore(prisma, storeId);
    const modulesSummary: AgentModuleCatalog['modules'] = [];
    const tools: AgentToolManifestEntry[] = [];

    for (const desc of activeModules) {
      const mod = this.modules.get(desc.key);
      if (!mod) continue;
      modulesSummary.push({
        key: mod.key,
        name: mod.name,
        version: mod.version,
        description: mod.description,
      });

      for (const tool of mod.tools) {
        tools.push({
          moduleKey: mod.key,
          moduleName: mod.name,
          toolName: tool.name,
          description: tool.description,
          parameters: tool.parameters,
          isMutating: Boolean(tool.isMutating),
          requiresConfirmation: Boolean(tool.requiresConfirmation),
        });
      }
    }

    return {
      storeId,
      planKey: planSnapshot.planKey,
      modules: modulesSummary,
      tools,
    };
  }

  /**
   * Resuelve y ejecuta una tool declarada por algún módulo activo, validando
   * aislamiento multi-tenant, feature flags de la tienda y permisos del actor.
   */
  async executeToolForStore<TArgs extends Record<string, any> = Record<string, any>>(params: {
    prisma: PrismaClient;
    storeId: string;
    storeUsername?: string;
    userId?: string;
    actorRole: ModuleActorRole;
    actorLabel: string;
    grantedPermissions: ModuleExecutionContext['grantedPermissions'];
    toolName: string;
    args: TArgs;
  }): Promise<ModuleToolResult> {
    const { activeModules, planSnapshot } = await this.listModulesForStore(
      params.prisma,
      params.storeId
    );
    const activeKeys = activeModules.map((m) => m.key);

    let targetModule: PlatformModule<any> | undefined;
    let targetTool: ModuleToolDefinition<any, any> | undefined;

    for (const key of activeKeys) {
      const mod = this.modules.get(key);
      if (!mod) continue;
      const found = mod.tools.find((t) => t.name === params.toolName);
      if (found) {
        targetModule = mod;
        targetTool = found;
        break;
      }
    }

    if (!targetModule || !targetTool) {
      return {
        success: false,
        summary: `Herramienta "${params.toolName}" no disponible o módulo inactivo para esta tienda.`,
        error: 'TOOL_NOT_AVAILABLE',
      };
    }

    const hasAdmin = params.grantedPermissions.includes('admin:all');
    const missingPermissions = targetTool.requiredPermissions.filter(
      (perm) => !hasAdmin && !params.grantedPermissions.includes(perm)
    );

    if (missingPermissions.length > 0) {
      return {
        success: false,
        summary: `Permisos insuficientes para ejecutar "${params.toolName}".`,
        error: `MISSING_PERMISSIONS:${missingPermissions.join(',')}`,
      };
    }

    const ctx: ModuleExecutionContext = {
      storeId: params.storeId,
      storeUsername: params.storeUsername,
      userId: params.userId,
      actorRole: params.actorRole,
      actorLabel: params.actorLabel,
      prisma: params.prisma,
      planKey: planSnapshot.planKey,
      grantedPermissions: params.grantedPermissions,
      activeModuleKeys: activeKeys,
    };

    let validatedArgs: any = params.args;
    if (targetTool.inputSchema) {
      const parsed = targetTool.inputSchema.safeParse(params.args ?? {});
      if (!parsed.success) {
        const issueMsg = parsed.error.issues
          .map((i) => `${i.path.join('.') || 'args'}: ${i.message}`)
          .join('; ');
        return {
          success: false,
          summary: `Parámetros inválidos para "${params.toolName}": ${issueMsg}`,
          error: 'INVALID_TOOL_ARGS',
        };
      }
      validatedArgs = parsed.data;
    }

    try {
      return await targetTool.execute(ctx, validatedArgs);
    } catch (err: any) {
      console.error(
        `[ModuleRegistry] Error ejecutando tool "${params.toolName}" (module=${targetModule.key}, store=${params.storeId}):`,
        err
      );
      return {
        success: false,
        summary: `Error al ejecutar ${params.toolName}: ${err?.message || 'Error interno'}`,
        error: err?.message || 'TOOL_EXECUTION_ERROR',
      };
    }
  }
}

export const moduleRegistry = new PlatformModuleRegistry(domainEventBus);
