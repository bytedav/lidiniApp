import assert from 'node:assert/strict';
import type { PrismaClient } from '@prisma/client';
import {
  domainEventBus,
  evaluateModuleFeatureFlag,
  invalidateStoreFeatureFlagsCache,
  moduleRegistry,
  resolveStorePlanSnapshot,
  setRuntimeModuleOverride,
  type ModulePermission,
} from '../server/core';
import { registerAllPlatformModules } from '../server/modules';

const EXPECTED_MODULE_KEYS = [
  'auth',
  'catalog',
  'promotions',
  'orders',
  'caja',
  'crm',
  'campaigns',
  'mi_web',
  'shipping_payments',
  'reports',
  'plans_billing',
  'chatbot',
  'admin_saas',
  'media_r2',
  'store_settings',
];

function createPlanMockPrisma(planKey: string, overrides: Record<string, any> = {}): PrismaClient {
  return {
    subscription: {
      findUnique: async () => ({
        planIsActive: true,
        isCancelled: false,
        planConfig: {
          planKey,
          name: planKey,
          features: overrides.planFeatures ?? [],
          productLimit: planKey === 'gratuito' ? 15 : 1000,
          isActive: true,
        },
      }),
    },
    store: {
      findUnique: async () => ({
        showCampaignsModule: true,
        showMiWebModule: true,
        ...(overrides.store || {}),
      }),
    },
    chatbotConfig: {
      findUnique: async () => ({
        sellerActive: true,
        ...(overrides.chatbotConfig || {}),
      }),
    },
    saasSetting: {
      findUnique: async () => ({
        yapeEnabled: true,
        transferEnabled: true,
        rechargeTiers: [],
      }),
    },
  } as unknown as PrismaClient;
}

async function runTests() {
  const modules = registerAllPlatformModules();
  const keys = modules.map((m) => m.key);

  // 1. Verificar que los 15 módulos esperados están registrados sin duplicados
  assert.equal(new Set(keys).size, keys.length, 'Las claves de módulos deben ser únicas');
  for (const expectedKey of EXPECTED_MODULE_KEYS) {
    assert.ok(keys.includes(expectedKey), `Falta el módulo registrado: ${expectedKey}`);
  }
  assert.equal(modules.length, 15, 'Deben existir exactamente 15 PlatformModules registrados');

  // 2. Verificar contrato de cada módulo y 100% de tools con Zod inputSchema
  const seenToolNames = new Set<string>();
  for (const mod of modules) {
    assert.ok(mod.name.trim().length > 3, `Nombre inválido en módulo ${mod.key}`);
    assert.ok(mod.description.trim().length > 15, `Descripción insuficiente en módulo ${mod.key}`);
    assert.match(mod.version, /^\d+\.\d+\.\d+$/, `Versión SemVer inválida en ${mod.key}`);
    assert.ok(Array.isArray(mod.permissions) && mod.permissions.length > 0, `Permisos vacíos en ${mod.key}`);
    assert.ok(Array.isArray(mod.tools), `Tools debe ser arreglo en ${mod.key}`);
    assert.ok(Array.isArray(mod.emits), `Emits debe ser arreglo en ${mod.key}`);
    assert.ok(mod.subscribesTo && typeof mod.subscribesTo === 'object', `subscribesTo inválido en ${mod.key}`);

    for (const tool of mod.tools) {
      assert.ok(tool.name.trim().length > 0, `Tool sin nombre en ${mod.key}`);
      assert.ok(!seenToolNames.has(tool.name), `Nombre de tool duplicado: ${tool.name}`);
      seenToolNames.add(tool.name);
      assert.ok(tool.description.trim().length > 10, `Tool "${tool.name}" requiere descripción clara`);
      assert.equal(tool.parameters?.type, 'object', `Tool "${tool.name}" requiere parameters.type="object"`);
      assert.ok(tool.inputSchema, `Tool "${tool.name}" DEBE definir inputSchema Zod`);
      assert.ok(
        Array.isArray(tool.requiredPermissions) && tool.requiredPermissions.length > 0,
        `Tool "${tool.name}" debe declarar requiredPermissions`
      );
      if (tool.isMutating) {
        assert.equal(
          typeof tool.requiresConfirmation,
          'boolean',
          `Tool mutante "${tool.name}" debe explicitar requiresConfirmation`
        );
      }
    }
  }

  // 3. Verificar gating por toggles de tienda, overrides en runtime y jerarquía requiresPlan
  invalidateStoreFeatureFlagsCache('store-plan-free');
  invalidateStoreFeatureFlagsCache('store-plan-pro');
  invalidateStoreFeatureFlagsCache('store-campaigns-off');

  const freePrisma = createPlanMockPrisma('gratuito');
  const proPrisma = createPlanMockPrisma('comercial');
  const campaignsOffPrisma = createPlanMockPrisma('comercial', {
    store: { showCampaignsModule: false },
  });

  const freeCatalog = await moduleRegistry.getAgentCatalogForStore(freePrisma, 'store-plan-free');
  const commercialCatalog = await moduleRegistry.getAgentCatalogForStore(proPrisma, 'store-plan-pro');
  const toggledOffCatalog = await moduleRegistry.getAgentCatalogForStore(
    campaignsOffPrisma,
    'store-campaigns-off'
  );

  assert.equal(freeCatalog.planKey, 'gratuito');
  assert.equal(commercialCatalog.planKey, 'comercial');
  assert.ok(freeCatalog.modules.some((m) => m.key === 'catalog'), 'Plan gratuito debe incluir catalog');
  assert.ok(commercialCatalog.modules.some((m) => m.key === 'campaigns'), 'Campañas debe estar activo por defecto');
  assert.ok(
    !toggledOffCatalog.modules.some((m) => m.key === 'campaigns'),
    'showCampaignsModule=false debe ocultar módulo campaigns en el catálogo del agente'
  );

  // Jerarquía requiresPlan en evaluateModuleFeatureFlag + runtime override
  const [freeSnapshot, proSnapshot] = await Promise.all([
    resolveStorePlanSnapshot(freePrisma, 'store-plan-free'),
    resolveStorePlanSnapshot(proPrisma, 'store-plan-pro'),
  ]);
  const proOnlyFlagFree = evaluateModuleFeatureFlag(
    { key: 'pro_only_probe', requiresPlan: 'comercial', defaultEnabled: true },
    freeSnapshot
  );
  const proOnlyFlagComercial = evaluateModuleFeatureFlag(
    { key: 'pro_only_probe', requiresPlan: 'comercial', defaultEnabled: true },
    proSnapshot
  );
  assert.equal(proOnlyFlagFree.enabled, false, 'Plan gratuito no debe satisfacer requiresPlan="comercial"');
  assert.equal(proOnlyFlagComercial.enabled, true, 'Plan comercial sí debe satisfacer requiresPlan="comercial"');

  setRuntimeModuleOverride('store-plan-pro', 'caja', false);
  try {
    const overriddenCatalog = await moduleRegistry.getAgentCatalogForStore(proPrisma, 'store-plan-pro');
    assert.ok(
      !overriddenCatalog.modules.some((m) => m.key === 'caja'),
      'Override en runtime debe poder desactivar temporalmente el módulo caja'
    );
  } finally {
    setRuntimeModuleOverride('store-plan-pro', 'caja', null);
  }

  // 4. Verificar rechazo por permisos insuficientes y validación Zod en tiempo de ejecución
  const permDenied = await moduleRegistry.executeToolForStore({
    prisma: createPlanMockPrisma('comercial'),
    storeId: 'store-plan-pro',
    actorRole: 'public_customer',
    actorLabel: 'cliente',
    grantedPermissions: ['catalog:read'],
    toolName: 'catalog_update_prices_percent',
    args: { percentDelta: 10 },
  });
  assert.equal(permDenied.success, false);
  assert.ok(permDenied.error?.startsWith('MISSING_PERMISSIONS:'));

  const zodRejected = await moduleRegistry.executeToolForStore({
    prisma: createPlanMockPrisma('comercial'),
    storeId: 'store-plan-pro',
    actorRole: 'owner',
    actorLabel: 'owner@demo.com',
    grantedPermissions: ['catalog:read', 'catalog:write'] as ModulePermission[],
    toolName: 'catalog_update_prices_percent',
    args: { percentDelta: 'no_es_numero' } as any,
  });
  assert.equal(zodRejected.success, false);
  assert.equal(zodRejected.error, 'INVALID_TOOL_ARGS');

  // 5. Verificar aislamiento de fallos en domainEventBus
  let secondListenerCalled = false;
  const unsub1 = domainEventBus.subscribe(
    'product.price_changed',
    async () => {
      throw new Error('fallo simulado de suscriptor');
    },
    'test:faulty'
  );
  const unsub2 = domainEventBus.subscribe(
    'product.price_changed',
    async () => {
      secondListenerCalled = true;
    },
    'test:healthy'
  );
  try {
    const emitResult = await domainEventBus.emit('product.price_changed', {
      storeId: 'store-bus-test',
      productId: 'p-1',
      oldPrice: 10,
      newPrice: 12,
      actor: 'test',
      changedAt: new Date().toISOString(),
    });
    assert.equal(secondListenerCalled, true, 'Fallo de un suscriptor no debe bloquear a los demás');
    assert.ok(emitResult.failed >= 1);
    assert.ok(emitResult.delivered >= 1);
  } finally {
    unsub1();
    unsub2();
  }

  console.log(`ALL ${modules.length} MODULE CONTRACTS & ${seenToolNames.size} TOOLS PASSED`);
}

runTests().catch((err) => {
  console.error('CONTRACT TEST FAILED:', err);
  process.exit(1);
});
