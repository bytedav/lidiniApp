import type { PrismaClient } from '@prisma/client';
import { createDistributedCache, distributedPubSub } from './distributedStore';
import {
  PLAN_TIER_ORDER,
  type PlanTierKey,
  type PlatformModule,
} from './types';

export const MODULE_STATE_PROVIDER_PREFIX = '__module:';

export interface StoreModuleStateEntry {
  enabled?: boolean;
  settings?: Record<string, unknown>;
}

export interface StorePlanSnapshot {
  storeId: string;
  planKey: PlanTierKey;
  planName: string;
  isPlanActive: boolean;
  isCancelled: boolean;
  productLimit: number | null;
  planFeatures: string[];
  storeToggles: {
    sellerActive: boolean;
    showMiWebModule: boolean;
  };
  moduleStates: Record<string, StoreModuleStateEntry>;
  saasFlags: Record<string, boolean>;
}

export interface ModuleFlagEvaluation {
  enabled: boolean;
  source: 'plan' | 'store_toggle' | 'saas_setting' | 'default' | 'override';
  reason: string;
}

export interface StoreFeatureFlagsResult {
  snapshot: StorePlanSnapshot;
  modules: Record<string, ModuleFlagEvaluation>;
}

const DEFAULT_STORE_TOGGLES = {
  sellerActive: true,
  showMiWebModule: true,
};

const STORE_TOGGLE_TO_MODULE: Record<string, keyof StorePlanSnapshot['storeToggles']> = {
  chatbot: 'sellerActive',
  mi_web: 'showMiWebModule',
};

const RUNTIME_OVERRIDE_CHANNEL = 'lidini:feature_flags:override';
const RUNTIME_FLAG_OVERRIDES = new Map<string, boolean>();
const snapshotCache = createDistributedCache<{ snapshot: StorePlanSnapshot }>({
  namespace: 'store_plan_snapshot',
  max: 1500,
  ttlMs: 15_000,
});

function applyLocalRuntimeOverride(storeId: string, moduleKey: string, enabled: boolean | null) {
  const k = `${storeId}:${moduleKey}`;
  if (enabled === null) {
    RUNTIME_FLAG_OVERRIDES.delete(k);
  } else {
    RUNTIME_FLAG_OVERRIDES.set(k, enabled);
  }
}

distributedPubSub.subscribe(
  RUNTIME_OVERRIDE_CHANNEL,
  (msg: { storeId?: string; moduleKey?: string; enabled?: boolean | null }) => {
    if (!msg?.storeId || !msg?.moduleKey) return;
    applyLocalRuntimeOverride(msg.storeId, msg.moduleKey, msg.enabled ?? null);
  }
);

export function normalizePlanKey(raw?: string | null): PlanTierKey {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^plan_/, '');
  if (clean.includes('premium')) return 'premium';
  if (clean.includes('comercial')) return 'comercial';
  if (clean.includes('inicial')) return 'inicial';
  return 'gratuito';
}

export function isPlanTierSatisfied(
  currentPlan: PlanTierKey,
  requiredPlan: PlanTierKey | PlanTierKey[] | null
): boolean {
  if (!requiredPlan) return true;
  if (Array.isArray(requiredPlan)) {
    return requiredPlan.includes(currentPlan);
  }
  return PLAN_TIER_ORDER[currentPlan] >= PLAN_TIER_ORDER[requiredPlan];
}

export function setRuntimeModuleOverride(
  storeId: string,
  moduleKey: string,
  enabled: boolean | null
): void {
  if (distributedPubSub.isRedisEnabled()) {
    void distributedPubSub.publish(RUNTIME_OVERRIDE_CHANNEL, { storeId, moduleKey, enabled });
    return;
  }
  applyLocalRuntimeOverride(storeId, moduleKey, enabled);
}

export function invalidateStoreFeatureFlagsCache(storeId?: string): void {
  if (!storeId) {
    snapshotCache.clear();
    return;
  }
  snapshotCache.invalidateAcrossInstances([storeId]);
}

/**
 * Extrae flags globales opcionales desde `SaasSetting.rechargeTiers` / campos existentes
 * sin agregar tablas nuevas a PostgreSQL.
 */
function extractSaasModuleFlags(saasRow: {
  yapeEnabled?: boolean;
  transferEnabled?: boolean;
  rechargeTiers?: unknown;
} | null): Record<string, boolean> {
  const flags: Record<string, boolean> = {
    saas_yape: saasRow?.yapeEnabled ?? true,
    saas_transfer: saasRow?.transferEnabled ?? true,
  };

  // Permite alojar flags opcionales dentro de `SaasSetting.rechargeTiers` si alguna vez
  // viene como objeto enriquecido, conservando compatibilidad cuando es un array estándar.
  const rt = saasRow?.rechargeTiers as any;
  if (rt && !Array.isArray(rt) && typeof rt === 'object' && rt.featureFlags && typeof rt.featureFlags === 'object') {
    for (const [key, val] of Object.entries(rt.featureFlags)) {
      if (typeof val === 'boolean') {
        flags[key] = val;
      }
    }
  }
  return flags;
}

/**
 * Resuelve el snapshot de plan, features de `PlanConfig`, toggles en `ChatbotConfig`,
 * configuración modular en `StoreIntegration (__module:*)` y configuración SaaS en `SaasSetting`.
 */
export async function resolveStorePlanSnapshot(
  prisma: PrismaClient,
  storeId: string,
  options?: { skipCache?: boolean }
): Promise<StorePlanSnapshot> {
  if (!options?.skipCache) {
    const cached = await snapshotCache.get(storeId);
    if (cached?.snapshot) {
      return cached.snapshot;
    }
  }

  const hasStoreIntegrationModel =
    typeof (prisma as any)?.storeIntegration?.findMany === 'function';

  const [sub, storeFlags, chatbotCfg, saasCfg, moduleIntegrationRows] = await Promise.all([
    prisma.subscription.findUnique({
      where: { storeId },
      include: {
        planConfig: {
          select: {
            planKey: true,
            name: true,
            productLimit: true,
            features: true,
            isActive: true,
          },
        },
      },
    }),
    prisma.store.findUnique({
      where: { id: storeId },
      select: {
        showMiWebModule: true,
      },
    }),
    prisma.chatbotConfig.findUnique({
      where: { storeId },
      select: {
        sellerActive: true,
      },
    }),
    prisma.saasSetting.findUnique({
      where: { id: 'default' },
      select: {
        yapeEnabled: true,
        transferEnabled: true,
        rechargeTiers: true,
      },
    }),
    hasStoreIntegrationModel
      ? prisma.storeIntegration
          .findMany({
            where: {
              storeId,
              providerKey: { startsWith: MODULE_STATE_PROVIDER_PREFIX },
            },
            select: {
              providerKey: true,
              isConnected: true,
              configJson: true,
            },
          })
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  let isPlanActive = Boolean(sub?.planIsActive ?? true);
  const isCancelled = Boolean(sub?.isCancelled ?? false);

  if (sub?.planExpiryDate) {
    const parsedExpiry =
      sub.planExpiryDate instanceof Date
        ? sub.planExpiryDate.getTime()
        : Date.parse(String(sub.planExpiryDate));
    if (!Number.isNaN(parsedExpiry) && parsedExpiry < Date.now()) {
      isPlanActive = false;
    }
  }

  const rawPlanKey =
    isPlanActive && !isCancelled
      ? sub?.planConfig?.planKey || 'gratuito'
      : 'gratuito';

  const planKey = normalizePlanKey(rawPlanKey);

  let resolvedFeatures = Array.isArray(sub?.planConfig?.features)
    ? sub!.planConfig!.features
    : [];
  let resolvedLimit: number | null = sub?.planConfig?.productLimit ?? null;
  let resolvedPlanName = sub?.planConfig?.name || 'PLAN GRATUITO';

  // Fallback si la suscripción degradó a gratuito o no tiene planConfig cargado
  if (planKey === 'gratuito' && (!sub?.planConfig || sub.planConfig.planKey !== 'gratuito')) {
    const freePlan = await prisma.planConfig.findUnique({
      where: { planKey: 'gratuito' },
      select: { name: true, productLimit: true, features: true },
    });
    if (freePlan) {
      resolvedFeatures = freePlan.features || [];
      resolvedLimit = freePlan.productLimit ?? 25;
      resolvedPlanName = freePlan.name || 'PLAN GRATUITO';
    } else if (resolvedLimit === null) {
      resolvedLimit = 25;
    }
  }

  const moduleStates: Record<string, StoreModuleStateEntry> = {};
  if (Array.isArray(moduleIntegrationRows)) {
    for (const row of moduleIntegrationRows) {
      const modKey = String(row.providerKey || '')
        .slice(MODULE_STATE_PROVIDER_PREFIX.length)
        .trim();
      if (!modKey) continue;
      const rawCfg =
        row.configJson && typeof row.configJson === 'object' && !Array.isArray(row.configJson)
          ? (row.configJson as Record<string, unknown>)
          : undefined;
      const extractedSettings =
        rawCfg &&
        rawCfg.settings &&
        typeof rawCfg.settings === 'object' &&
        !Array.isArray(rawCfg.settings)
          ? (rawCfg.settings as Record<string, unknown>)
          : rawCfg;
      moduleStates[modKey] = {
        enabled: typeof row.isConnected === 'boolean' ? row.isConnected : undefined,
        ...(extractedSettings ? { settings: extractedSettings } : {}),
      };
    }
  }

  const snapshot: StorePlanSnapshot = {
    storeId,
    planKey,
    planName: resolvedPlanName,
    isPlanActive,
    isCancelled,
    productLimit: resolvedLimit,
    planFeatures: resolvedFeatures,
    storeToggles: {
      sellerActive: chatbotCfg?.sellerActive ?? DEFAULT_STORE_TOGGLES.sellerActive,
      showMiWebModule: storeFlags?.showMiWebModule ?? DEFAULT_STORE_TOGGLES.showMiWebModule,
    },
    moduleStates,
    saasFlags: extractSaasModuleFlags(saasCfg),
  };

  await snapshotCache.set(storeId, { snapshot });

  return snapshot;
}

/**
 * Evalúa si un módulo específico está activo para el snapshot dado.
 */
export function evaluateModuleFeatureFlag(
  moduleDef: Pick<
    PlatformModule,
    'key' | 'requiresPlan' | 'featureFlagKey' | 'defaultEnabled'
  >,
  snapshot: StorePlanSnapshot
): ModuleFlagEvaluation {
  // 1. Override en runtime (testing / rollout puntual)
  const runtimeKey = `${snapshot.storeId}:${moduleDef.key}`;
  if (RUNTIME_FLAG_OVERRIDES.has(runtimeKey)) {
    const enabled = Boolean(RUNTIME_FLAG_OVERRIDES.get(runtimeKey));
    return {
      enabled,
      source: 'override',
      reason: enabled
        ? 'Habilitado por override en tiempo de ejecución.'
        : 'Deshabilitado por override en tiempo de ejecución.',
    };
  }

  // 2. Kill-switch global en SaasSetting (si aplica)
  const saasKillKey = `module:${moduleDef.key}`;
  if (Object.prototype.hasOwnProperty.call(snapshot.saasFlags, saasKillKey)) {
    const saasEnabled = snapshot.saasFlags[saasKillKey];
    if (!saasEnabled) {
      return {
        enabled: false,
        source: 'saas_setting',
        reason: `Deshabilitado globalmente en configuración SaaS (${saasKillKey}).`,
      };
    }
  }

  // 3. Requisito de plan según PlanConfig / Subscription
  if (!isPlanTierSatisfied(snapshot.planKey, moduleDef.requiresPlan)) {
    const needed = Array.isArray(moduleDef.requiresPlan)
      ? moduleDef.requiresPlan.join(', ')
      : moduleDef.requiresPlan;
    return {
      enabled: false,
      source: 'plan',
      reason: `Requiere plan "${needed}" (plan actual de la tienda: "${snapshot.planKey}").`,
    };
  }

  // 4. Feature específica en PlanConfig.features (prefijo "flag:<key>" si se usa como gate explícito)
  if (moduleDef.featureFlagKey) {
    const explicitDisableToken = `!${moduleDef.featureFlagKey}`;
    if (snapshot.planFeatures.includes(explicitDisableToken)) {
      return {
        enabled: false,
        source: 'plan',
        reason: `Excluido explícitamente en features del plan (${explicitDisableToken}).`,
      };
    }
  }

  // 5. Toggles propios de la tienda ("Tu equipo" o Mi Web en columns clásicas + toggles modulares genéricos)
  const toggleField = STORE_TOGGLE_TO_MODULE[moduleDef.key];
  if (toggleField && snapshot.storeToggles[toggleField] === false) {
    return {
      enabled: false,
      source: 'store_toggle',
      reason: `Desactivado por el dueño de la tienda en "Tu equipo" (${toggleField}=false).`,
    };
  }

  const dynamicState = snapshot.moduleStates?.[moduleDef.key];
  if (dynamicState && typeof dynamicState.enabled === 'boolean') {
    return {
      enabled: dynamicState.enabled,
      source: 'store_toggle',
      reason: dynamicState.enabled
        ? `Activado explícitamente para la tienda (${moduleDef.key}).`
        : `Desactivado por la tienda (${moduleDef.key}).`,
    };
  }

  // 6. Default del módulo
  const defaultEnabled = moduleDef.defaultEnabled ?? true;
  return {
    enabled: defaultEnabled,
    source: moduleDef.requiresPlan ? 'plan' : 'default',
    reason: defaultEnabled
      ? `Activo para el plan "${snapshot.planKey}".`
      : 'Deshabilitado por configuración predeterminada del módulo.',
  };
}
