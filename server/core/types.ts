import type { PrismaClient } from '@prisma/client';
import type { ZodTypeAny } from 'zod';

/**
 * Niveles de plan soportados en `PlanConfig.planKey` (prisma/schema.prisma).
 */
export type PlanTierKey = 'gratuito' | 'inicial' | 'comercial' | 'premium';

export const PLAN_TIER_ORDER: Record<PlanTierKey, number> = {
  gratuito: 0,
  inicial: 1,
  comercial: 2,
  premium: 3,
};

/**
 * Permisos granulares verificables antes de invocar servicios o tools de un módulo.
 */
export type ModulePermission =
  | 'store:read'
  | 'store:write'
  | 'catalog:read'
  | 'catalog:write'
  | 'promotions:read'
  | 'promotions:write'
  | 'orders:read'
  | 'orders:write'
  | 'caja:operate'
  | 'crm:read'
  | 'crm:write'
  | 'chatbot:read'
  | 'chatbot:write'
  | 'mi_web:read'
  | 'mi_web:write'
  | 'shipping:read'
  | 'shipping:write'
  | 'payments:read'
  | 'payments:write'
  | 'reports:read'
  | 'billing:read'
  | 'billing:write'
  | 'media:read'
  | 'media:write'
  | 'integrations:read'
  | 'integrations:write'
  | 'auth:read'
  | 'admin:all';

export type ModuleActorRole =
  | 'owner'
  | 'member'
  | 'chatbot_agent'
  | 'public_customer'
  | 'admin'
  | 'system';

/**
 * Contexto multi-tenant obligatorio que recibe cualquier servicio o tool modular.
 */
export interface ModuleExecutionContext {
  storeId: string;
  storeUsername?: string;
  userId?: string;
  actorRole: ModuleActorRole;
  actorLabel: string;
  prisma: PrismaClient;
  planKey: PlanTierKey;
  grantedPermissions: ModulePermission[];
  activeModuleKeys: string[];
}

export interface ModuleToolPropertySchema {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';
  description: string;
  enum?: string[];
  items?: ModuleToolPropertySchema;
}

export interface ModuleToolParametersSchema {
  type: 'object';
  properties: Record<string, ModuleToolPropertySchema>;
  required?: string[];
}

export interface ModuleToolResult<TData = unknown> {
  success: boolean;
  data?: TData;
  summary: string;
  error?: string;
  affectedIds?: string[];
}

/**
 * Herramienta declarativa expuesta por un módulo para que el agente IA
 * (o automatizaciones internas) pueda consultar datos o ejecutar acciones.
 */
export interface ModuleToolDefinition<
  TArgs extends Record<string, any> = Record<string, any>,
  TResult = unknown,
> {
  name: string;
  description: string;
  parameters: ModuleToolParametersSchema;
  inputSchema?: ZodTypeAny;
  requiredPermissions: ModulePermission[];
  /** Si es true, muta estado de negocio y puede requerir confirmación previa del dueño. */
  isMutating?: boolean;
  requiresConfirmation?: boolean;
  execute: (
    ctx: ModuleExecutionContext,
    args: TArgs
  ) => Promise<ModuleToolResult<TResult>>;
}

/**
 * Mapa tipado de eventos de dominio iniciales de la plataforma.
 */
export interface DomainEventMap {
  'product.price_changed': {
    storeId: string;
    productId: string;
    productName?: string;
    variantOptionId?: string | null;
    oldPrice: number;
    newPrice: number;
    previousPrice?: number | null;
    currency?: string;
    reason?: string;
    actor: string;
    changedAt: string;
  };
  'product.stock_changed': {
    storeId: string;
    productId: string;
    productName?: string;
    variantOptionId?: string | null;
    oldStock: number | null;
    newStock: number | null;
    delta?: number | null;
    source: 'manual' | 'order' | 'order_cancel' | 'bulk_import' | 'chatbot_agent';
    orderId?: string | null;
    actor?: string;
    changedAt: string;
  };
  'order.created': {
    storeId: string;
    orderId: string;
    orderNumber?: string | null;
    amount: number;
    currency: string;
    salesChannel: string;
    orderOrigin: string;
    customerId?: string | null;
    customerName?: string | null;
    chatbotConversationId?: string | null;
    promotionId?: string | null;
    itemsCount: number;
    paymentCondition?: string;
    isTestOrder?: boolean;
    createdAt: string;
  };
  'order.status_changed': {
    storeId: string;
    orderId: string;
    orderNumber?: string | null;
    fromStatus: string;
    toStatus: string;
    fromStage?: string | null;
    toStage?: string | null;
    actor: string;
    reason?: string | null;
    changedAt: string;
  };
  'promotion.activated': {
    storeId: string;
    promotionId: string;
    name: string;
    type: string;
    code?: string | null;
    isActive: boolean;
    actor: string;
    activatedAt: string;
  };
  'contact.updated': {
    storeId: string;
    customerId: string;
    changedFields: string[];
    optInStatus?: string;
    source: 'crm' | 'caja' | 'orders' | 'chatbot' | 'import';
    actor?: string;
    updatedAt: string;
  };
  'agent.config_changed': {
    storeId: string;
    scope: 'draft' | 'published' | 'seller_config' | 'channel';
    publishedAt?: string | null;
    sellerActive?: boolean;
    actor: string;
    changedAt: string;
  };
}

export type DomainEventName = keyof DomainEventMap;

export type DomainEventHandler<K extends DomainEventName = DomainEventName> = (
  payload: DomainEventMap[K],
  meta: DomainEventEnvelope<K>
) => void | Promise<void>;

export interface DomainEventEnvelope<K extends DomainEventName = DomainEventName> {
  eventId: string;
  eventName: K;
  emittedAt: string;
  emitterModule?: string;
  originInstanceId?: string;
  originClientId?: string | null;
  isRemote?: boolean;
  payload: DomainEventMap[K];
}

export interface DomainEventEmitResult {
  eventId: string;
  eventName: DomainEventName;
  delivered: number;
  failed: number;
  errors: Array<{ subscriberId: string; message: string }>;
}

export interface IDomainEventBus {
  subscribe<K extends DomainEventName>(
    eventName: K,
    handler: DomainEventHandler<K>,
    subscriberId?: string
  ): () => void;
  emit<K extends DomainEventName>(
    eventName: K,
    payload: DomainEventMap[K],
    emitterModule?: string
  ): Promise<DomainEventEmitResult>;
}

/**
 * Contrato estándar que todo bloque funcional ("módulo") debe implementar
 * para quedar registrado en `server/core/registry.ts`.
 */
export interface PlatformModule<
  TServices extends Record<string, (...args: any[]) => any> = Record<
    string,
    (...args: any[]) => any
  >,
> {
  /** Identificador único estable en snake_case (ej. 'catalog', 'orders', 'promotions'). */
  key: string;
  /** Nombre legible para humanos y UI. */
  name: string;
  /**
   * Descripción clara orientada al agente IA y desarrolladores: explica qué hace
   * el módulo, qué entidades gobierna y en qué casos de negocio usarlo.
   */
  description: string;
  /** Versión SemVer del contrato del módulo. */
  version: string;
  /**
   * Plan mínimo o lista explícita de `PlanConfig.planKey` habilitados.
   * `null` = disponible desde el plan gratuito.
   */
  requiresPlan: PlanTierKey | PlanTierKey[] | null;
  /**
   * Clave de feature flag opcional evaluada contra `PlanConfig.features`,
   * toggles de tienda en `ChatbotConfig` o `SaasSetting`.
   */
  featureFlagKey?: string;
  /** Categoría funcional del módulo para manifest y UI modular. */
  category?: string;
  /** Si el módulo puede ser activado/desactivado por tienda de forma dinámica. */
  toggleable?: boolean;
  /** Esquema Zod opcional para configuración propia del módulo por tienda. */
  settingsSchema?: ZodTypeAny;
  /** Configuración predeterminada cuando el módulo declara `settingsSchema`. */
  defaultSettings?: Record<string, unknown>;
  /** Si el módulo está habilitado por defecto cuando cumple el plan (default: true). */
  defaultEnabled?: boolean;
  /** Permisos que declara/consume este módulo. */
  permissions: ModulePermission[];
  /** Servicios de dominio puros exportados para routers y otros módulos. */
  services: TServices;
  /** Tools declarativas invocables por el agente IA sobre este módulo. */
  tools: ModuleToolDefinition<any, any>[];
  /** Lista de eventos de dominio que este módulo puede emitir. */
  emits: DomainEventName[];
  /** Mapa de suscripciones a eventos de dominio con manejo aislado de errores. */
  subscribesTo: Partial<{
    [K in DomainEventName]: DomainEventHandler<K>;
  }>;
  /** Hook opcional ejecutado una vez al registrarse el módulo en el registry. */
  onRegister?: (deps: { eventBus: IDomainEventBus }) => void | Promise<void>;
}

export interface ResolvedModuleDescriptor {
  key: string;
  name: string;
  description: string;
  version: string;
  category?: string;
  toggleable?: boolean;
  requiresPlan: PlanTierKey | PlanTierKey[] | null;
  enabled: boolean;
  activationSource: 'plan' | 'store_toggle' | 'saas_setting' | 'default' | 'override';
  activationReason: string;
  settings?: Record<string, unknown>;
  permissions: ModulePermission[];
  toolNames: string[];
  emits: DomainEventName[];
  subscribedEvents: DomainEventName[];
}
