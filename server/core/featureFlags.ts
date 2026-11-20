import type { PrismaClient } from '@prisma/client';
import {
  PLAN_TIER_ORDER,
  type PlanTierKey,
  type PlatformModule,
} from './types';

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
    showCampaignsModule: boolean;
    showMiWebModule: boolean;
  };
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
  showCampaignsModule: true,
  showMiWebModule: true,
};

const STORE_TOGGLE_TO_MODULE: Record<string, keyof StorePlanSnapshot['storeToggles']> = {
  chatbot: 'sellerActive',
  campaigns: 'showCampaignsModule',
  mi_web: 'showMiWebModule',
};

const RUNTIME_FLAG_OVERRIDES = new Map<string, boolean>();
const SNAPSHOT_CACHE = new Map<string, { expiresAt: number; snapshot: StorePlanSnapshot }>();
const SNAPSHOT_TTL_MS = 15_000;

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
  const k = `${storeId}:${moduleKey}`;
  if (enabled === null) {
    RUNTIME_FLAG_OVERRIDES.delete(k);
  } else {
    RUNTIME_FLAG_OVERRIDES.set(k, enabled);
  }
}

export function invalidateStoreFeatureFlagsCache(storeId?: string): void {
  if (!storeId) {
    SNAPSHOT_CACHE.clear();
    return;
  }
  SNAPSHOT_CACHE.delete(storeId);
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
 * Resuelve el snapshot de plan, features de `PlanConfig`, toggles en `ChatbotConfig`
 * y configuración SaaS en `SaasSetting` para una tienda sin crear tablas nuevas.
 */
export async function resolveStorePlanSnapshot(
  prisma: PrismaClient,
  storeId: string,
  options?: { skipCache?: boolean }
): Promise<StorePlanSnapshot> {
  if (!options?.skipCache) {
    const cached = SNAPSHOT_CACHE.get(storeId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.snapshot;
    }
  }

  const [sub, storeFlags, chatbotCfg, saasCfg] = await Promise.all([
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
        showCampaignsModule: true,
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
      showCampaignsModule: storeFlags?.showCampaignsModule ?? DEFAULT_STORE_TOGGLES.showCampaignsModule,
      showMiWebModule: storeFlags?.showMiWebModule ?? DEFAULT_STORE_TOGGLES.showMiWebModule,
    },
    saasFlags: extractSaasModuleFlags(saasCfg),
  };

  SNAPSHOT_CACHE.set(storeId, {
    expiresAt: Date.now() + SNAPSHOT_TTL_MS,
    snapshot,
  });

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

  // 5. Toggles propios de la tienda ("Tu equipo" persistido en ChatbotConfig)
  const toggleField = STORE_TOGGLE_TO_MODULE[moduleDef.key];
  if (toggleField && snapshot.storeToggles[toggleField] === false) {
    return {
      enabled: false,
      source: 'store_toggle',
      reason: `Desactivado por el dueño de la tienda en "Tu equipo" (${toggleField}=false).`,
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
